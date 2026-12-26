"""Linux-only isolated boot and disaster drill for the original V6_BO application."""
import ctypes as C
import errno
import hashlib
import http.client
import json
import os
from pathlib import Path
import secrets
import shutil
import signal
import socket
import subprocess as sp
import sys
import tarfile
import tempfile
import time

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
NODE = shutil.which('node')
WORK = Path(os.environ.get('DR_WORK', '/workspace')).resolve()
HISTORIC = 'd6b9211a62ee1adc145f79b592a3efe3508f7364'
CANDIDATE = '464507439b5ab7f1cebd55fc1fb35b7af557c7f7'
BACKUP = HERE / 'fayo-secure-backup.cjs'


def require(condition, reason):
    if not condition:
        raise RuntimeError(reason)


def deny_egress():
    # Inherited by Node and all children. Incoming HTTP responses use write/writev.
    lib = C.CDLL('libseccomp.so.2')
    lib.seccomp_init.restype = C.c_void_p
    ctx = C.c_void_p(lib.seccomp_init(0x7fff0000))
    require(ctx.value, 'seccomp unavailable')
    for name in (b'connect', b'sendto', b'sendmsg', b'sendmmsg', b'io_uring_setup'):
        number = lib.seccomp_syscall_resolve_name(name)
        require(number >= 0 and lib.seccomp_rule_add(ctx, 0x50000 | errno.EPERM, number, 0) == 0,
                'seccomp rule failed')
    require(lib.seccomp_load(ctx) == 0, 'cannot enforce isolation')
    lib.seccomp_release(ctx)
    with socket.socket() as sock:
        require(sock.connect_ex(('127.0.0.1', 1)) == errno.EPERM, 'outbound network available')


def env(home, **extra):
    return dict(PATH=str(Path(NODE).parent)+':/usr/bin:/bin', HOME=str(home), TMPDIR=str(home),
                TZ='Asia/Shanghai', LANG='C.UTF-8', **extra)


def digest(file):
    with file.open('rb') as stream:
        return hashlib.file_digest(stream, 'sha256').hexdigest()


def inventory(root):
    out = {}
    for f in root.rglob('*'):
        require(not f.is_symlink(), 'link in recovery tree')
        if not f.is_dir():
            require(f.is_file(), 'special file')
            out[str(f.relative_to(root))] = [digest(f), f.stat().st_mode & 0o777]
    return out


def fingerprint(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, separators=(',', ':')).encode()).hexdigest()


class App:
    def __init__(self, root):
        self.root = root
        self.home = root.parent / 'runtime'
        self.home.mkdir(mode=0o700, exist_ok=True)
        self.setup = secrets.token_hex(32)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            self.port = sock.getsockname()[1]
        self.log = self.home / 'boot.log'

    def start(self):
        opts = env(self.home, HOST='127.0.0.1', PORT=str(self.port),
                   V6_ISOLATED_BOOT_SMOKE='1', V6_AUTO_STOCK_OBSERVATIONS='0',
                   QD_REQUIRE_SETUP_TOKEN='1', QD_SETUP_TOKEN=self.setup)
        with self.log.open('wb') as output:
            self.proc = sp.Popen([NODE, 'server.js'], cwd=self.root, env=opts, preexec_fn=deny_egress,
                                 stdout=output, stderr=sp.STDOUT, stdin=sp.DEVNULL, start_new_session=True)
        try:
            for _ in range(200):
                require(self.proc.poll() is None, 'original application exited')
                try:
                    state = self.request('/api/lock/status')
                    require('appVer' in state and 'hasPassword' in state, 'bad lock/status response')
                    return state
                except ConnectionRefusedError:
                    time.sleep(.1)
            raise RuntimeError('boot timeout')
        except BaseException:
            self.stop()
            raise

    def stop(self, sig=signal.SIGTERM):
        try:
            os.killpg(self.proc.pid, sig)
            self.proc.wait(timeout=6)
        except sp.TimeoutExpired:
            os.killpg(self.proc.pid, signal.SIGKILL)
            self.proc.wait()
        except ProcessLookupError:
            self.proc.wait()

    def request(self, url, data=None, token=''):
        conn = http.client.HTTPConnection('127.0.0.1', self.port, timeout=15)
        try:
            headers = {'Content-Type':'application/json', 'Origin':f'http://127.0.0.1:{self.port}'}
            if token:
                headers['Authorization'] = 'Bearer '+token
            conn.request('POST' if data else 'GET', url, json.dumps(data) if data else None, headers)
            response = conn.getresponse()
            require(response.status == 200, f'{url} HTTP {response.status}')
            return json.loads(response.read())
        finally:
            conn.close()


def snapshot(app, password):
    status = app.request('/api/lock/status')
    require(status['hasPassword'], 'missing restored account')
    login = app.request('/api/lock/unlock', {'password': password})
    require(login.get('ok') and login.get('role') == 'edit', 'original password rejected')
    token = login['token']
    cfg = app.request('/api/config', token=token)
    state = app.request('/api/state', token=token)
    require(cfg['ok'] and cfg['favoriteWorkspaces'] and cfg['revision'] == state['configRevision'],
            'settings did not load')
    fields = ('cfgSet','cfgRange','winRule','needRule','doneRule')
    require(all(k in state for k in fields) and state['cfgSet'] and state['cfgRange'], 'strategy state absent')
    return dict(version=status['appVer'], revision=cfg['revision'], favorites=cfg['favoriteWorkspaces'],
                strategy=fingerprint({k:state[k] for k in fields}), role=login['role'])


def git(*args):
    return sp.check_output(['git','-C',str(REPO),*args])


def source_tree(root, revision):
    root.mkdir(parents=True)
    listing = git('ls-tree','-r','--name-only','-z',revision+':V6_BO').decode().split('\0')
    paths = [f for f in listing if f and f.split('/')[0] not in ('docs','tests')]
    with sp.Popen(['git','-C',str(REPO),'archive',revision+':V6_BO','--',*paths],
                  stdout=sp.PIPE) as proc:
        with tarfile.open(fileobj=proc.stdout,mode='r|') as tar:
            for item in tar:
                require(item.isfile() or item.isdir(),'unexpected archive member')
                tar.extract(item,root,filter='data')
        require(proc.wait()==0,'git export failed')
    require(digest(root/'server.js')==hashlib.sha256(git('show',revision+':V6_BO/server.js')).hexdigest(),
            'wrong source')
    if revision == HISTORIC:
        require(digest(root/'server.js').startswith('f6f8540ec638461bf2cc4011') and
                (root/'server.js').stat().st_size==2090936,'historical source mismatch')


def seed(root, password, revision):
    # The checked-in app is copied verbatim. No substitute listener or account JSON.
    source_tree(root, revision)
    app = App(root)
    status = app.start()
    try:
        require(not status['hasPassword'], 'unexpected existing account')
        auth = app.request('/api/lock/setup', {'password':password,'setupToken':app.setup})
        require(auth.get('ok'), 'isolated setup failed')
        config = app.request('/api/config',token=auth['token'])
        result = app.request('/api/config', {'expectedRevision':config['revision'],
                                              'favoriteWorkspaces':['ops','strategy'],'token':auth['token']})
        require(result.get('ok'), 'settings save failed')
        return snapshot(app,password)
    finally:
        app.stop()


def package(root, archive, key, command, expected_error=None):
    args = [NODE, str(BACKUP), command, '--out' if command == '--backup' else '--in', str(archive)]
    proc = sp.run(args, env=env(archive.parent, FAYO_BACKUP_ROOT=str(root),
                  FAYO_OWNER_PRIVATE_DIR='', FAYO_BACKUP_PASS=key),
                  capture_output=True, timeout=180, preexec_fn=deny_egress)
    if expected_error:
        require(proc.returncode != 0 and expected_error.encode() in proc.stderr, 'expected '+expected_error)
        return
    require(proc.returncode == 0, 'backup command failed: '+command)
    result = json.loads(proc.stdout)
    require(result.get('ok'), 'negative backup receipt')
    return result


def restore(archive, key, destination, expected):
    require(not destination.exists(), 'destination already exists')
    receipt = package(destination/'v6-fayo', archive, key, '--verify')
    with tempfile.TemporaryDirectory(dir=destination.parent) as staging:
        stage = Path(staging)
        plain = stage/'payload.tar.gz'
        code = """const [lib,src,dst]=process.argv.slice(1);
        require(lib).gcmDecrypt(src,require('fs').readFileSync(0,'utf8'),dst)
          .catch(()=>{process.exitCode=1})"""
        sp.run([NODE,'-e',code,str(BACKUP),str(archive),str(plain)], input=key.encode(),
               env=env(stage),preexec_fn=deny_egress,check=True,timeout=180)
        require(digest(plain) == receipt['plainSha256'], 'plaintext mismatch')
        with tarfile.open(plain) as tar:
            seen = set()
            for member in tar:
                relative = Path(member.name)
                require((member.isfile() or member.isdir()) and relative.parts[0]=='v6-fayo'
                        and '..' not in relative.parts and relative not in seen, 'unsafe member')
                seen.add(relative)
                tar.extract(member, stage, filter='data')
                if member.isfile():
                    (stage/relative).chmod(member.mode & 0o777)
        plain.unlink()
        actual = inventory(stage/'v6-fayo')
        require(actual == expected, 'full inventory mismatch')
        (stage/'v6-fayo').rename(destination)


def boot_read(root, password, original, sig=signal.SIGTERM):
    app = App(root)
    app.start()
    try:
        require(snapshot(app,password) == original, 'restored application state mismatch')
    finally:
        app.stop(sig)
    if sig == signal.SIGKILL:
        require(app.proc.returncode == -signal.SIGKILL, 'fault was not delivered')


def run(base, revision):
    root = base/'source'/'v6-fayo'
    password, key = secrets.token_hex(28), secrets.token_hex(32)
    live = seed(root,password,revision)
    required = ['access.json','access.json.guard','config.json','config.json.guard',
                'data/order-accounts/pre.json','data/order-accounts/pool.json',
                'changes_state.json','stats.json','src/core/strategy-engine.js','server.js']
    before = inventory(root)
    access = json.loads((root/'access.json').read_bytes())
    require(all(p in before for p in required), 'incomplete source')
    archive = base/'full.gcm'
    package(root,archive,key,'--backup')
    sha = digest(archive)
    package(root,archive,key,'--backup','BACKUP_EXISTS')
    require(digest(archive)==sha, 'backup was overwritten')
    package(root,archive,secrets.token_hex(32),'--verify','GCM_AUTH_FAILED')
    with archive.open('r+b') as f:
        f.seek(1024)
        original = f.read(1)
        f.seek(1024)
        f.write(bytes([original[0]^1]))
        f.flush()
        package(root,archive,key,'--verify','SHA256_MISMATCH')
        f.seek(1024)
        f.write(original)
    require(digest(archive)==sha and inventory(root)==before, 'source changed')
    shutil.rmtree(root)
    require(not root.exists(), 'isolated source still present')
    recovered = base/'recovered'/'v6-fayo'
    recovered.parent.mkdir()
    restore(archive,key,recovered,before)
    boot_read(recovered,password,live,signal.SIGKILL)
    boot_read(recovered,password,live)
    after = inventory(recovered)
    current = json.loads((recovered/'access.json').read_bytes())
    existing = access.pop('devices')
    devices = current.pop('devices')
    require(current == access and existing and len(devices) == len(existing)+2 and
            all(devices.get(k)==v for k,v in existing.items()), 'principal or device history changed')
    protected = [p for p in required if p != 'access.json']
    require(all(before[p] == after[p] for p in protected), 'boot altered protected files')
    return dict(scope='isolated V6_BO, generated native account, no production volume or private gateway',
                revision=revision,node=sp.check_output([NODE,'-v'],text=True).strip(),app=live,
                originalServer=before['server.js'][0],encryptedBackup=sha,tree=fingerprint(before),
                files=len(before),diffsBeforeBoot=0,protectedAfterBoot=protected,
                originalAccountAndDevicesPreserved=True,expectedNewLoginRecords=2,
                failuresRejected=['overwrite','wrong passphrase','ciphertext corruption'],
                sourceDeleted=True,restartedAfterKill=True,outboundConnect='EPERM')


if __name__ == '__main__':
    os.umask(0o077)
    with tempfile.TemporaryDirectory(dir=WORK,prefix='.fayo-dr-') as directory:
        revision = HISTORIC if sys.argv[1:]==['--historical'] else CANDIDATE
        require(sys.argv[1:] in ([],['--historical']), 'use --historical or no arguments')
        print(json.dumps(run(Path(directory),revision),indent=2))
