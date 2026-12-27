"""Recover a temporary authorized installation to an empty directory. No outbound channels."""
from collections import Counter
from contextlib import contextmanager
import json
import os
import secrets
import selectors
from pathlib import Path
import runpy
import shutil
import socket
import subprocess
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair

HERE=Path(__file__).resolve().parent
launch=runpy.run_path(str(HERE/'check-close-workbench.py'))['launch']


@contextmanager
def instance(root,restored=False,*,restore_log=False):
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    child,password=launch(root,None,None,None,port,measure_wash=True,restored=restored,restore_log=restore_log)
    try:
        for _ in range(120):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=.9):break
            except OSError:time.sleep(.25)
        else:raise TimeoutError('launch')
        (root/'wash-events').write_text('')
        yield base,password
        assert not (root/'wash-events').read_text()
    finally:
        child.terminate()
        child.wait(timeout=20)


def roundtrip(work):
    secret=secrets.token_hex(32)
    output=work/'rotation'
    env={'PATH':os.environ['PATH'],'V6_BACKUP_PASSWORD':secret}
    job=subprocess.Popen(['node',str(HERE/'secure-backup.js'),'schedule',str(work/'original'),str(output),'1','2'],
        env=env,stdout=subprocess.PIPE,stderr=subprocess.STDOUT,text=True)
    ticks=[]
    try:
        with selectors.DefaultSelector() as selector:
            selector.register(job.stdout,selectors.EVENT_READ)
            for expected in [1,2,2]:
                assert selector.select(timeout=15)
                state=json.loads(job.stdout.readline())
                assert state['verified'] and state['encrypted'] and state['retained']==expected
                ticks.append(state)
        assert [r['removed'] for r in ticks]==[0,0,1]
    finally:
        job.terminate()
        job.wait(timeout=10)
    code="""
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const secure=require('./secure-backup'),recovery=require('./disaster-recovery');
const work=process.argv[1],dir=name=>path.join(work,name);
const names=['config.json','access.json','pushgov.json','pushlog.json'];
const archiveFile=base=>dir(base+'/durable/pushlog-original-audit.json');
const archive=require('../src/server/pushlog-original-archive');
const state=archive.createPushLogArchive(archiveFile('original')).scanRecords(()=>{});
const count=names.length+state.files.length;
const password=process.env.V6_BACKUP_PASSWORD;
const artifacts=fs.readdirSync(dir('rotation')).filter(n=>n.endsWith('.v6backup')).sort();
assert.equal(artifacts.length,2);
for(const file of artifacts)assert.equal(secure.verifyEncrypted(dir('rotation/'+file),password).files,count);
const pack=dir('rotation/'+artifacts.at(-1));
assert.equal(secure.verifyEncrypted(pack,password).files,count);
secure.decrypt(pack,dir('verified'),password);
const target=dir('restored');
fs.mkdirSync(target,{mode:0o700});
assert.deepEqual(fs.readdirSync(target),[]);
assert.equal(recovery.restore(dir('verified'),target,{apply:true}).restored,true);
for(const name of names){
 const file=path.join(target,name);
 assert.ok(fs.readFileSync(file).equals(fs.readFileSync(dir('original/'+name))));
 assert.equal(fs.statSync(file).mode&0o077,0);
}
const reopened=archive.createPushLogArchive(archiveFile('restored')).scanRecords(()=>{});
assert.equal(reopened.total,state.total);
assert.equal(reopened.head,state.head);
for(const file of state.files){
 const copy=path.join(target,path.relative(dir('original'),file));
 assert.ok(fs.readFileSync(file).equals(fs.readFileSync(copy)));
 assert.equal(fs.statSync(copy).mode&0o077,0);
}
assert.throws(()=>recovery.restore(dir('verified'),target,{apply:true}));
console.log(JSON.stringify({encrypted:true,verified:true,emptyTarget:true,originalEvents:state.total,originalFiles:state.files.length,archiveHeadMatched:true,identical:names,overwriteRefused:true}));
"""
    proof=json.loads(subprocess.check_output(['node','-e',code,str(work)],cwd=HERE,text=True,env=env))
    proof['automaticRotation']=ticks
    return proof


def verify(browser,work,archive):
    original=work/'original'
    original.mkdir(mode=0o700)
    if archive is not None:
        shutil.copyfile(archive,original/'pushlog.json')
        logs=json.loads(archive.read_text())
    def totals(rows):
        counts=Counter()
        for row in rows:
            counts[(row['title'],row['status'],(row['ts']+28800000)//86400000)]+=row.get('n',1)
        return counts
    with instance(original,restore_log=archive is None) as (base,password):
        devices_before={}
        editor,phone,session,retired,_,headers=local_pair(browser,base,password,devices=devices_before)
        edit,mobile=devices_before['edit'],devices_before['mobile']
        setup=(original/'wash-events').read_text()
        assert not setup
        (original/'wash-events').write_text('')
        def read(key):return editor.request.get(base+'/api/'+key,headers=headers).json()
        settings=read('config')
        removed=editor.request.post(base+'/api/config',headers=headers,
            data={'expectedRevision':settings['revision'],'viewIdleHours':36})
        assert not removed.json().get('ok') and read('config')['revision']==settings['revision']
        changed=editor.request.post(base+'/api/config',headers=headers,
            data={'expectedRevision':settings['revision'],'digestSilent':True}).json()
        assert changed['ok'] and changed['revision']==settings['revision']+1
        before=read('lock/devices')
        assert 'viewIdleHours' not in before
        users={(d['role'],d['id']) for d in before['items']}
        assert len(users)==2 and {x[0] for x in users}=={'edit'}
        if archive is None:
            for _ in range(80):
                if (original/'pushlog.json').is_file():break
                editor.wait_for_timeout(100)
            logs=json.loads((original/'pushlog.json').read_text())
            assert logs and (original/'pushgov.json').is_file()
        assert totals(logs)<=totals(read('push-log?n=200')['log'])
        assert not read('push-log?n=200&only=sent')['log']
        editor.close()
        phone.close()
    proof=roundtrip(work)
    with instance(work/'restored',True) as (base,unused):
        assert unused is None
        admin=browser.new_page(service_workers='block')
        def get(route,token):
            return admin.request.get(base+'/api/'+route,headers={'Origin':base,'Authorization':'Bearer '+token}).json()
        # Only the two previously authorized owner devices survive a restart.
        assert not get('state',session).get('authenticated')
        for path in ['config','push-log','lock/devices']:
            response=admin.request.get(base+'/api/'+path,headers={'Origin':base,'Authorization':'Bearer '+retired})
            assert response.status in (401,403) and not response.json().get('ok')
            assert not set(response.json()).intersection({'items','log','cfgSet','revision'})
        for token in [edit,mobile]:
            reread=get('config',token)
            assert reread['revision']==changed['revision'] and reread['cfgSet']['digestSilent']['value'] is True
            assert 'viewIdleHours' not in reread['cfgSet']
        devices=get('lock/devices',edit)
        assert 'viewIdleHours' not in devices and users=={(d['role'],d['id']) for d in devices['items']}
        restored=get('push-log?n=200',edit)
        assert totals(logs)<=totals(restored['log'])
        assert not get('push-log?n=200&only=sent',edit)['log']
        for role,token,width in [('edit',edit,1440),('edit',mobile,390)]:
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390)
            page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)});")
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            with page.expect_response(lambda r:r.url.startswith(base+'/api/state')) as response:
                page.goto(base+'/nova/index.html#/'+'settings/devices',wait_until='domcontentloaded')
            state=response.value.json()
            assert state['authenticated'] and state['sessionRole']==role
            expect(page.locator('.fy-main')).to_be_visible()
            for _,identity in users:
                expect(page.locator('.fy-main tr').filter(has_text=identity).first).to_be_visible()
            page.close()
        login=admin.request.post(base+'/api/lock/unlock',headers={'Origin':base,'Authorization':'Bearer '+edit},data={'role':'edit','password':password,'fp':'FAYO_WASH_EDITOR'}).json()
        assert login['ok'] and get('config',login['token'])['revision']==changed['revision']
        proof.update(scope='disposable identities and settings, retained non-delivery logs only',
            restoredRoles=sorted({r for r,_ in users}),ownerWidths=[390,1440],retiredCredentialDenied=True,sameDevices=len(users),expiredShortSessions=1,editorLogin=True,privateReadsDenied=3,
            originalRevision=settings['revision'],restoredRevision=changed['revision'],ownerPreference='digestSilent',removedPreferenceDenied=True,
            sourceLogEntries=len(logs),sourceOccurrences=sum(totals(logs).values()),sent=0,setupNoticeAttempts=setup.count('push;'),restorationPushCalls=0)
    return proof


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pl:
        browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
        data=verify(browser,Path(tmp),None if sys.argv[1]=='--fresh' else Path(sys.argv[1]))
        with open(sys.argv[2],'x') as output:json.dump(data,output,ensure_ascii=False,indent=2)
