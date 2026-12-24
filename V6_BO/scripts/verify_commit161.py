"""SYS22. Stop disposable child writers at each commit boundary. No host shutdown."""
from pathlib import Path
from unittest.mock import patch
from urllib.request import urlopen
import hashlib,json,os,shutil,socket,subprocess,sys,tempfile,time
from playwright.sync_api import sync_playwright,Error,expect
from verify_restore61 import launch,local_pair
from verify_learning51 import select_records

FAULT="""
const fs=require('node:fs'),path=require('node:path');
const base=process.cwd(),target=path.join(base,'stats.json'),flag=path.join(base,'fault');
let published=false;
function cut(phase){
 if(!fs.existsSync(flag))return;
 const armed=fs.readFileSync(flag,'utf8');
 if(phase==='staged'&&armed==='io-error')throw Error('controlled staging failure');
 if(phase!==armed)return;
 fs.writeFileSync(path.join(base,'witness'),phase);
 process.kill(process.pid,'SIGKILL');
}
const write=fs.writeFileSync,rename=fs.renameSync,sync=fs.fsyncSync;
fs.writeFileSync=function(fd,...args){
 const value=write.call(this,fd,...args);
 if(typeof fd==='number'&&fs.readlinkSync('/proc/self/fd/'+fd)===target+'.tmp')cut('staged');
 return value;
};
fs.fsyncSync=function(fd){
 const dest=fs.readlinkSync('/proc/self/fd/'+fd);
 const value=sync.call(this,fd);
 if(dest===target+'.tmp')cut('file-sync');
 if(published&&dest===base){published=false;cut('directory-sync');}
 return value;
};
fs.renameSync=function(from,to){
 const value=rename.call(this,from,to);
 if(to===target){published=true;cut('rename');}
 return value;
};
"""


def wait(child,base):
    for _ in range(150):
        assert child.poll() is None
        try:
            with urlopen(base+'/api/lock/status',timeout=1):
                return
        except OSError:
            time.sleep(.2)
    raise TimeoutError('startup')


def exercise(browser,root,phase):
    source=Path(os.environ['FAYO_DATA_ROOT'])/'integration'
    path=root/'stats.json'
    stats=json.loads((source/path.name).read_text())
    records=select_records(source/path.name)
    for record in records:
        del record['nd']
    stats['signals']=records
    path.write_text(json.dumps(stats))
    cache=root/'.kline_cache'
    cache.mkdir()
    shutil.copy(source/cache.name/'002077.json',cache)
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    url=base+'/api/learn-status'
    original=subprocess.Popen
    options={}

    def start(cmd,*args,**kw):
        if cmd==['node','server.js']:
            assert kw['cwd']==root and kw['env']['V6_ISOLATED_BOOT_SMOKE']=='1'
            options.update(kw)
            (root/'controlled.cjs').write_text(FAULT)
            cmd=['node','--require','./controlled.cjs','server.js']
        return original(cmd,*args,**kw)
    with patch.object(subprocess,'Popen',start):
        child,password=launch(root,None,None,None,port,measure_wash=True)
    try:
        wait(child,base)
        devices={}
        page,viewer,token,visitor,origin,headers=local_pair(browser,base,password,devices=devices)
        events=root/'wash-events'
        events.write_text('')
        flag=root/'fault'
        before=path.read_bytes()
        previous=json.loads(before)['signals']
        assert len(previous)==2 and not any(r.get('nd') for r in previous)
        flag.write_text(phase)
        try:
            reply=page.request.post(url,headers=headers,data=dict(force=True),timeout=15000).json()
            assert phase=='io-error' and reply['ok'] is False,reply
            state=page.request.get(url,headers=headers).json()['status']
            assert state['operation']['state']=='failed'
        except Error:
            assert phase!='io-error' and child.wait(timeout=10)==-9
            assert (root/'witness').read_text()==phase
        flag.unlink()
        durable=path.read_bytes()
        committed=phase in ('rename','directory-sync')
        assert (durable!=before)==committed
        assert all(bool(r.get('nd'))==committed for r in json.loads(durable)['signals'])
        if phase!='io-error':
            child=original(['node','server.js'],**options)
            wait(child,base)
        headers=dict(origin,Authorization='Bearer '+devices['edit'])
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices['edit'])+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
        page.get_by_role('button',name='已有学习进度',exact=True).click()
        page.on('dialog',lambda dialog:dialog.accept())
        with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as response:
            page.get_by_role('button',name='处理已到期证据',exact=True).click()
        status=response.value.json()
        assert status['ok'] and status['ran']['resolved']==(0 if committed else 2),status
        assert status['ran']['attempted']==0 and status['status']['counts']['matured']==0
        final=json.loads(path.read_text())['signals']
        assert len(final)==2 and all(r.get('nd') for r in final)
        reference=select_records(source/path.name)
        assert all((r['date'],r['nd']['nextPct'],r['nd']['maxGain'])==(o['date'],o['nd']['nextPct'],o['nd']['maxGain']) for r,o in zip(final,reference))
        assert page.request.post(url,headers=headers,data=dict(force=True)).json()['ran']['resolved']==0
        assert not events.read_text()
        page.close()
        viewer.close()
        return dict(phase=phase,childStopped=phase!='io-error',before=hashlib.sha256(before).hexdigest(),
                    recovered=hashlib.sha256(durable).hexdigest(),resolvedAfter=status['ran']['resolved'],
                    count=len(final),repeatResolved=0,matured=0,pushCalls=0)
    finally:
        if child.poll() is None:
            child.terminate()
            child.wait(timeout=15)


if __name__=='__main__':
    results=[]
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        for phase in ['io-error','staged','file-sync','rename','directory-sync']:
            with tempfile.TemporaryDirectory() as tmp:
                results.append(exercise(browser,Path(tmp),phase))
                print(phase,results[-1]['resolvedAfter'])
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(dict(symbol='002077',mode='disposable-process-crash',powerLossTested=False,rows=results),out,indent=2)
