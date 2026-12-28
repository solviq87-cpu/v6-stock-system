"""SITE02 / REPORT09. Disposable authority and loopback-only error recovery.
Run from the Git root as Node 22 on PATH plus Python and the fixture prerequisites.
Inject file-system errors only into the child writing its temporary access.json.
No live identities, notifications, brokerage or external network involved.
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.error import HTTPError
from urllib.request import Request, urlopen

root=Path.cwd()/'V6_BO'
sys.path.insert(0,str(root/'scripts'))
from verify_wash55 import seed_owner
origin='http://127.0.0.1:4005'

observer="""
'use strict';
const fs=require('node:fs'),path=require('node:path');
const access=path.resolve('access.json'),enabled=path.resolve('fixture-on');
const rename=fs.renameSync,sync=fs.fsyncSync;
let published=false, failed=false;
const eio=()=>Object.assign(Error('synthetic private-volume I/O failure'),{code:'EIO'});
function mark(tag){fs.appendFileSync('fixture-record',tag+'\\n',{mode:0o600});}
fs.renameSync=function(src,dest){
  if(dest!==access||!fs.existsSync(enabled))return rename.apply(this,arguments);
  if(src.endsWith('.bak')&&failed){
    if(process.env.SECOND_IO_FAULT==='1'){
      mark('restore-fault');
      throw eio();
    }
    mark('restore');
    return rename.apply(this,arguments);
  }
  const result=rename.apply(this,arguments);
  if(src.endsWith('.tmp')&&!failed){published=true;mark('publish');}
  return result;
};
fs.fsyncSync=function(fd){
  if(published&&!failed&&fs.fstatSync(fd).isDirectory()){
    failed=true;mark('directory-fault');throw eio();
  }
  return sync.apply(this,arguments);
};
"""

def api(resource,token=None,data=None):
    headers={'Origin':origin,'Content-Type':'application/json'}
    if token:headers['Authorization']='Bearer '+token
    req=Request(origin+'/api/'+resource,headers=headers,data=json.dumps(data).encode() if data else None)
    try:response=urlopen(req,timeout=8)
    except HTTPError as err:response=err
    with response:
        return response.status,json.load(response)


def scenario(second):
    with tempfile.TemporaryDirectory() as folder,tempfile.TemporaryFile() as log:
        w=Path(folder)
        for name in ['public','src','config','scripts','strategies','server']:
            shutil.copytree(root/name,w/name)
        for source in [*root.glob('*.js'),root/'package.json',root/'package-lock.json']:
            shutil.copy(source,w)
        owner=seed_owner(w)
        access=w/'access.json'
        (w/'fixture.cjs').write_text(observer)
        env=dict(HOME=folder,PATH=os.environ['PATH'],LANG='C.UTF-8',TZ='Asia/Shanghai',
            HOST='127.0.0.1', PORT='4005',QD_CLOUD='1',V6_USER_SETTINGS_DIR=folder,
            V6_ISOLATED_BOOT_SMOKE='1',SECOND_IO_FAULT=str(int(second)))
        def start(inject):
            args=['node']+(['--require',str(w/'fixture.cjs')] if inject else [])+['server.js']
            proc=subprocess.Popen(args,cwd=w,env=env,stdout=log,stderr=subprocess.STDOUT)
            for _ in range(150):
                if proc.poll()!=None:raise RuntimeError('server exited before it was ready')
                try:
                    if api('lock/status')[1].get('hasPassword'):return proc
                except OSError:time.sleep(.1)
            proc.terminate()
            proc.wait(timeout=12)
            raise RuntimeError('server did not become ready')
        proc=start(True)
        try:
            status,devices=api('lock/devices',owner.desktop)
            assert status==200 and devices['ok']
            phone=next(row for row in devices['items'] if row['fp']=='FAYO_OWNER_PHONE')
            assert api('state',owner.mobile)[1]['authenticated']
            assert api('state',owner.retired)[0] in (401,403)
            streams=[]
            if second:
                for token in (owner.desktop,owner.mobile):
                    req=Request(origin+'/api/stream',headers={'Origin':origin,'Authorization':'Bearer '+token})
                    live_feed=urlopen(req,timeout=5)
                    assert live_feed.status==200 and live_feed.readline().strip()==b': connected'
                    assert live_feed.readline()==b'\n'
                    streams.append(live_feed)
            original=access.read_bytes()
            (w/'fixture-on').touch()
            status,body=api('lock/revoke',owner.desktop,dict(id=phone['id'],confirm=True))
            assert not body.get('ok')
            events=(w/'fixture-record').read_text().splitlines()
            assert events==['publish','directory-fault','restore-fault' if second else 'restore']
            changed=original!=access.read_bytes()
            digest=hashlib.sha256(owner.mobile.encode()).hexdigest()
            stored=json.loads(access.read_bytes())
            retired=digest not in stored['devices'] and digest in stored.get('revoked',{})
            assert changed==second and retired==second
            backups=list(w.glob('.access.json.*.bak'))
            assert len(backups)==int(second)
            if second:assert backups[0].read_bytes()==original
            def observe():
                try:
                    code,response=api('state',owner.mobile)
                    return dict(http=code,private=bool(response.get('authenticated') or response.get('dashboard')))
                except OSError:
                    assert proc.poll() is not None
                    return dict(serviceExited=True,private=False)
            live=observe()
            if second:
                assert status==503 and body.get('code')=='ACCESS_RECOVERY_REQUIRED' and body['locked']
                for feed in streams:
                    assert feed.read()==b''
                    feed.close()
                before=access.read_bytes()
                for resource,data in [('state',None),('config',None),('lock/devices',None),('lock/status',None),
                                      ('lock/unlock',{}),('lock/setup',{}),('lock/revoke',dict(id=phone['id'],confirm=True))]:
                    http,result=api(resource,owner.desktop,data)
                    assert http==503 and result.get('code')=='ACCESS_RECOVERY_REQUIRED'
                    assert result['locked'] and set(result)=={'ok','locked','error','code'}
                assert access.read_bytes()==before
            else:
                assert status==200 and '已回滚' in body.get('error','')
        finally:
            if proc.poll() is None:proc.terminate()
            proc.wait(timeout=12)
        proc=start(False)
        try:
            after=observe()
            assert after['private']!=second
            assert api('state',owner.desktop)[1]['authenticated']
            assert api('state',owner.retired)[0] in (401,403)
        finally:
            if proc.poll() is None:proc.terminate()
            proc.wait(timeout=12)
        summary=dict(stages=events,revocationHTTP=status,claimsRestored='已回滚' in str(body.get('error')),
            readBeforeRestart=live,readAfterRestart=after,originalCopies=len(backups),changed=changed)
        print(json.dumps(summary,ensure_ascii=False),flush=True)
        if not second:assert live['private'] and not changed
        return not second or not live['private'] and not summary['claimsRestored']


if __name__=='__main__':
    if not __debug__ or [n for _,n in socket.if_nameindex()]!=['lo']:raise SystemExit('isolated loopback required')
    assert all(scenario(second) for second in [False,True])
