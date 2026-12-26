"""Exercise real release interruptions. This runner accepts no live destination."""
import ctypes as C
import errno
import fcntl
import json
import os
from pathlib import Path
import secrets
import signal
import subprocess as sp
import tempfile
from offline_drill import (App, CANDIDATE, HISTORIC, NODE, REPO, WORK, boot_read,
                           deny_egress, digest, env, fingerprint, git, require, seed, snapshot)

MIDDLE = '00f819aa8f3e67a3ebc3cf7f10d9152723082848'
REVISIONS = (HISTORIC, MIDDLE, CANDIDATE)
DR = REPO/'V6_BO/scripts/disaster-recovery.js'


def sync_dir(path):
    fd = os.open(path, os.O_DIRECTORY)
    try:
        os.fsync(fd)
    finally:
        os.close(fd)


def put(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name('.'+path.name+'.dr-new')
    try:
        with tmp.open('xb') as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        tmp.replace(path)
        sync_dir(path.parent)
    finally:
        tmp.unlink(missing_ok=True)


def disk_fault():
    # ENOSPC at the atomic publication boundary, confined to one child.
    lib = C.CDLL('libseccomp.so.2')
    lib.seccomp_init.restype = C.c_void_p
    ctx = C.c_void_p(lib.seccomp_init(0x7fff0000))
    for name in (b'rename', b'renameat', b'renameat2'):
        num = lib.seccomp_syscall_resolve_name(name)
        require(num >= 0 and lib.seccomp_rule_add(ctx,0x50000|errno.ENOSPC,num,0)==0,'fault unavailable')
    require(lib.seccomp_load(ctx)==0,'fault injection failed')
    lib.seccomp_release(ctx)


def package_programs(base):
    paths = set()
    for rev in REVISIONS[1:]:
        diff = git('diff','--name-only','-z',HISTORIC,rev,'--','V6_BO').decode().split('\0')
        paths.update(p[6:] for p in diff if p and not p.startswith(('V6_BO/tests/','V6_BO/docs/')))
    require('server.js' in paths and all(Path(p).suffix in ('.js','.html','.cjs') and
            not p.startswith(('data/','deploy-gateway/')) for p in paths), 'unreviewed paths')
    packages = {}
    for rev in REVISIONS:
        files = set(git('ls-tree','-r','--name-only','-z',rev+':V6_BO').decode().split('\0'))
        manifest = {}
        for p in sorted(paths):
            if p in files:
                target = base/rev/p
                put(target,git('show',rev+':V6_BO/'+p))
                manifest[p] = digest(target)
            else:
                manifest[p] = None
        packages[rev] = manifest
    return packages


def scan(root, manifest):
    return {p:(digest(root/p) if (root/p).exists() else None) for p in manifest}


def apply(base, root, revision, manifest, fault=None):
    require(scan(base/revision,manifest)==manifest,'rollback package damaged')
    for i,(p,sha) in enumerate(manifest.items()):
        if i==2 and fault=='full':
            disk_fault()
        if i==len(manifest)//2 and fault=='kill':
            os.kill(os.getpid(),signal.SIGKILL)
        if sha:
            put(root/p,(base/revision/p).read_bytes())
        elif (root/p).exists():
            (root/p).unlink()
            sync_dir((root/p).parent)
    require(scan(root,manifest)==manifest,'release mismatch')


def reconcile(base, root, packages):
    journal = base/'pending'
    tx = json.loads(journal.read_bytes())
    old, new = tx['from'],tx['to']
    require(old in packages and new in packages and old != new and
            tx['oldDigest']==fingerprint(packages[old]) and tx['newDigest']==fingerprint(packages[new]),
            'RECOVERY_REQUIRED invalid release journal')
    current = scan(root,packages[old])
    require(all(v in (packages[old][p],packages[new][p]) for p,v in current.items()),
            'RECOVERY_REQUIRED unknown bytes')
    apply(base,root,old,packages[old])
    journal.unlink()
    sync_dir(base)
    return old


def change(base, root, packages, old, new, fault=None):
    require(scan(root,packages[old])==packages[old], 'wrong start version')
    journal = base/'pending'
    require(not journal.exists(), 'active transaction')
    put(journal,json.dumps(dict(**{'from':old},to=new,oldDigest=fingerprint(packages[old]),
                                newDigest=fingerprint(packages[new]))).encode())
    pid = os.fork()
    if pid == 0:
        try:
            deny_egress()
            apply(base,root,new,packages[new],fault)
            if fault=='after':
                os.kill(os.getpid(),signal.SIGKILL)
        except OSError as e:
            os._exit(75 if e.errno==errno.ENOSPC else 76)
        except BaseException:
            os._exit(77)
        os._exit(0)
    result = os.waitstatus_to_exitcode(os.waitpid(pid,0)[1])
    if result:
        partial = scan(root,packages[old])
        require(reconcile(base,root,packages)==old, 'automatic recovery failed')
        require(result=={'kill':-9,'full':75,'after':-9}.get(fault), 'unexpected fault outcome')
        if fault=='after':
            require(partial==packages[new], 'wrong fault boundary')
        else:
            require(partial not in [packages[old],packages[new]], 'no partial release')
        return old
    require(not fault and scan(root,packages[new])==packages[new], 'wrong release outcome')
    # Keep journal until boot and native readback succeed.
    return new


def health(base,root,packages,revision,password,expected):
    journal = base/'pending'
    try:
        require(scan(root,packages[revision])==packages[revision], 'source drift')
        boot_read(root,password,expected)
    except BaseException:
        if journal.exists():
            reconcile(base,root,packages)
        raise
    if journal.exists():
        journal.unlink()
        sync_dir(base)


def protect_data(base,root,password,expected):
    def dr(*args):
        return json.loads(sp.check_output([NODE, str(DR), *map(str,args)],cwd=base,env=env(base),
                                          preexec_fn=deny_egress,timeout=30))
    backup = base/'settings'
    protected = ['access.json','config.json','access.json.guard','config.json.guard','changes_state.json']
    baseline = scan(root,protected)
    dr('backup',backup,*[root/p for p in protected])
    dr('verify',backup)
    target = root/'access.json'
    put(target,b'{"incomplete":')
    failed = App(root)
    try:
        failed.start()
    except RuntimeError:
        check = sp.run([NODE,'-e',"require('./src/server/access-settings').loadAccessSettings(process.cwd()+'/access.json',process.cwd())"],
                       cwd=root,env=env(base),preexec_fn=deny_egress,capture_output=True,timeout=10)
        require(failed.proc.returncode == 1 and '[fatal-runtime] uncaughtException' in
                failed.log.read_text(errors='replace') and check.returncode != 0 and
                '私有认证配置无效' in check.stderr.decode(), 'unexpected boot fault')
    else:
        failed.stop()
        raise RuntimeError('corrupt authority booted')
    restored = base/'staged'
    require(dr('restore',backup,restored,'--apply')['restored'], 'settings restore failed')
    require(scan(restored,protected)==baseline,'wrong recovery data')
    # Never replace a healthy or more recent live store. Only this exact stopped fault is repairable.
    require(target.read_bytes()==b'{"incomplete":' and
            scan(root,protected[1:])==scan(restored,protected[1:]),'RECOVERY_REQUIRED')
    put(base/'quarantined',target.read_bytes())
    put(target,(restored/'access.json').read_bytes())
    require(scan(root,protected)==baseline,'incorrect settings recovery')
    boot_read(root,password,expected)


def drill(base):
    fd = (base/'writer').open('xb')
    fcntl.flock(fd,fcntl.LOCK_EX|fcntl.LOCK_NB)
    root = base/'app'/'v6-fayo'
    password = secrets.token_hex(30)
    original = seed(root,password,HISTORIC)
    packages = package_programs(base)
    revision = HISTORIC
    events = []
    for new,fault in [(CANDIDATE,'kill'),(CANDIDATE,'full'),(CANDIDATE,'after'),
                      (MIDDLE,None),(CANDIDATE,None),(HISTORIC,None)]:
        protected = ['config.json','access.json','changes_state.json','data/order-accounts/pool.json',
                     'data/order-accounts/pre.json','stats.json']
        before = scan(root,protected)
        revision = change(base,root,packages,revision,new,fault)
        require(before==scan(root,protected),'data changed during program-only transition')
        expected = dict(original, version='20261212am' if revision==HISTORIC else '20261217ao')
        health(base,root,packages,revision,password,expected)
        require(not (base/'pending').exists(),'pending release not reconciled')
        events.append(dict(target=new,fault=fault,verifiedRevision=revision,server=digest(root/'server.js'),
                           programOnly=True,loginAndState=True,settingsRevision=expected['revision']))
        if revision==CANDIDATE:
            app=App(root)
            app.start()
            try:
                result=app.request('/api/config',{'expectedRevision':original['revision'],
                                                   'favoriteWorkspaces':['data','ops','strategy']})
                require(result.get('ok'),'post-release write failed')
                original.update(revision=result['revision'],favorites=result['favoriteWorkspaces'])
                require(snapshot(app,password)==dict(original,version='20261217ao'),'updated settings lost')
            finally:
                app.stop()
    require(revision==HISTORIC and original['revision']==2,'rollback lost later settings')
    protect_data(base,root,password,original)
    fd.close()
    return dict(scope='disposable local original application, no private production transaction engine',
                packages=packages,events=events,diskFault='seccomp ENOSPC on rename, no shared disk filled',
                settingsRecovery='native corrupt access rejection, quarantined and verified stopped restore',
                afterRollbackRevision=original['revision'],strategy=original['strategy'])


if __name__=='__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK,prefix='.third-release-') as folder:
        print(json.dumps(drill(Path(folder)),indent=2))
