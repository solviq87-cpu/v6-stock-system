"""OUT01. Check the exact local HEAD package and run its unmodified payload in isolation."""
import hashlib
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import subprocess
import sys
import tempfile
import zipfile
from playwright.sync_api import sync_playwright
from verify_commit161 import wait
from verify_flow55 import verify

HERE = Path(__file__).resolve().parent
REPO = HERE.parents[1]
builder = runpy.run_path(str(HERE/'build-windows-host-bundle.py'))


def check(condition, message):
    if not condition:
        raise ValueError(message)


def git(*args):
    return subprocess.check_output(['git','-C',str(REPO),*args])


def extract(package, target, *, revision='HEAD'):
    sha = git('rev-parse',revision+'^{commit}').decode().strip()
    git('merge-base','--is-ancestor',sha,'HEAD')
    tree = sha+':V6_BO'
    entries = git('ls-tree','-rz',tree).decode().rstrip('\0').split('\0')
    selected = {}
    controls = {}
    for entry in entries:
        info,name = entry.split('\t',1)
        if name.startswith('deploy/windows-host/'):
            controls[name.split('/')[-1]]=git('show',tree+'/'+name)
        elif builder['selected'](name):
            selected[name]=info.split()[-1]
    prefix='tian-shu-windows-host/'
    with zipfile.ZipFile(package) as z:
        expected={prefix+'payload/'+k for k in selected}|{prefix+k for k in controls}
        expected.update(prefix+k for k in ('source.json','manifest.json','SHA256SUMS.txt'))
        check(set(z.namelist())==expected and len(z.namelist())==len(expected),'unexpected or absent files')
        check(sum(i.file_size for i in z.infolist())<100*1024**2,'unbounded archive')
        sums=z.read(prefix+'SHA256SUMS.txt').decode().splitlines()
        actual={n[len(prefix):]:hashlib.sha256(z.read(n)).hexdigest() for n in expected if n!=prefix+'SHA256SUMS.txt'}
        check(sums==[f'{actual[n]}  {n}' for n in sorted(actual)],'digest list')
        manifest=json.loads(z.read(prefix+'manifest.json'))
        source=json.loads(z.read(prefix+'source.json'))
        check(sha==manifest['sourceSha']==source['sourceSha']==source['controlsSourceSha'],'commit mismatch')
        check(source['provenance']==manifest['provenance'] and source['provenance']['builderSha256']==
              hashlib.sha256(git('show',tree+'/scripts/build-windows-host-bundle.py')).hexdigest(),'builder mismatch')
        check(manifest['files']==[dict(path=k,sha256=actual['payload/'+k]) for k in sorted(selected)],'manifest')
        for name,data in controls.items():
            if name.endswith(('.cmd','.ps1')):
                data=data.replace(b'\r\n',b'\n').replace(b'\n',b'\r\n')
            check(z.read(prefix+name)==data,'control mismatch')
        for name,oid in selected.items():
            raw=z.read(prefix+'payload/'+name)
            check(hashlib.sha1(b'blob '+str(len(raw)).encode()+b'\0'+raw).hexdigest()==oid,'source mismatch '+name)
            dest=target/name
            dest.parent.mkdir(parents=True,exist_ok=True)
            with dest.open('xb') as out:
                out.write(raw)
    return dict(sha=sha,sha256=hashlib.sha256(package.read_bytes()).hexdigest(),
                files=len(selected),controls=len(controls),controlsTree=git('rev-parse',tree+'/deploy/windows-host').decode().strip(),
                node=subprocess.check_output(['node','-v'],text=True).strip(),production=False,signed=False)


def check_role(page, base, role, auth):
    # Only call from this script's disposable local installation.
    state=page.request.get(base+'/api/state',headers=auth).json()
    check(state['sessionRole']==role,'unexpected session role')
    radar=page.request.get(base+'/api/opportunity-radar',headers=auth).json()
    if role=='edit':
        check(state['systemReadiness']['readOnly'] and radar['ok'] and
              isinstance(radar['result']['watches'],list),'missing editor readout')
        return {'privateSettingsVisible':True}
    check(role=='view' and 'systemReadiness' not in state and not radar['ok']
          and 'result' not in radar,'private editor data visible')
    denied=[]
    for pool in ('quant-picks','auction-resonance','intraday-strong','wash-trend'):
        path='/api/'+pool+'?board=all&max=50'
        reply=page.request.post(base+path,headers=auth,data={}).json()
        check(reply.get('locked') is True and 'items' not in reply and 'scanCoverage' not in reply,
              'viewer recomputation was not denied '+pool)
        denied.append(pool)
    return {'privateSettingsVisible':False,'deniedRecomputations':denied}


def check_history(current):
    # Compare the same pinned historical inputs only. Keep clock-dependent
    # live results and operational metadata outside the comparison.
    prior=json.loads((REPO/'docs/validation/fayo-1149-bundle164.json').read_text())
    fields=('day','snapshotId','market','marketSample','counts','roles','sampleSelection')
    for key in fields:
        a,b=(json.dumps(r[key],sort_keys=True,allow_nan=False) for r in (current,prior['historicalOnly']))
        check(a==b,'historical regression in '+key)
    return {'baseline':prior['sha'],'matched':list(fields)}


def smoke(directory, assets, *, replay=verify, histories=None, replay_at=None):
    salt,password=secrets.token_hex(16),secrets.token_hex(24)
    digest=hashlib.scrypt(password.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=32)
    (directory/'access.json').write_text(json.dumps(dict(salt=salt,hash=digest.hex(),devices={})))
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    breadth=assets/'fayo-history'
    shutil.copytree(assets/'fayo-quotes/.kline_cache',directory/'.kline_cache')
    shutil.copytree(assets/'ob36/observations',directory/'observations')
    env=dict(PATH=os.environ['PATH'],HOME=str(directory),HOST='127.0.0.1',PORT=str(port),QD_CLOUD='1',
             TZ='Asia/Shanghai',V6_ISOLATED_BOOT_SMOKE='1',V6_LOCAL_BREADTH_DIR=str(breadth),
             V6_REVIEW_QUOTES_FILE=str(assets/'fayo-quotes/quotes.json'),
             V6_CLOSE_HISTORY_DIR=os.pathsep.join(str(assets/n) for n in ['ths1149','scan1149']),
             V6_STOCK_OBSERVATIONS_DIR=str(directory/'observations'),V6_ORDER_ACCOUNTS_DIR=str(directory/'accounts'))
    if histories is not None:
        env['V6_CLOSE_HISTORY_DIR']=str(histories)
        # Use a disposable external preload, leaving the package bytes intact.
        guard=directory.parent/'offline.cjs'
        guard.write_text("require('node:net').Socket.prototype.connect=function(){throw Error('offline regression')};")
        if replay_at:
            # Shift only the disposable process, never the archived receipts.
            with guard.open('a') as stream:
                stream.write('''
const Native=Date,offset=Native.now()-Native.parse(%s);
global.Date=class extends Native{
  constructor(...args){super(...(args.length?args:[Native.now()-offset]))}
  static now(){return Native.now()-offset}
};
'''%json.dumps(replay_at))
        env['NODE_OPTIONS']='--require="'+str(guard)+'"'
    child=subprocess.Popen(['node','server.js'],cwd=directory,env=env,stdout=subprocess.DEVNULL)
    try:
        wait(child,base)
        with sync_playwright() as p:
            browser=p.chromium.launch(executable_path=shutil.which('chromium'))
            roles={}
            def audit(page,base,role,auth):
                if replay_at:page.clock.install(time=replay_at)
                roles[role]=check_role(page,base,role,auth)
            result=replay(browser,base,password,breadth,role_check=audit)
            check(set(roles)=={'edit','view'},'missing role coverage')
            browser.close()
            return result,roles
    finally:
        child.terminate()
        child.wait(timeout=15)


if __name__=='__main__':
    if not __debug__:
        raise RuntimeError('Verification requires assertions')
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        proof=extract(Path(sys.argv[1]),root)
        proof['historicalOnly'],proof['permissions']=smoke(root,Path(os.environ['FAYO_DATA_ROOT']).resolve())
        proof['regression']=check_history(proof['historicalOnly'])
        with open(sys.argv[2],'x') as out:
            json.dump(proof,out,ensure_ascii=False,indent=2)
