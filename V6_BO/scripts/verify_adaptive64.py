"""FN094. Serve one original monitor report from a private temporary copy, no market jobs."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
from unittest.mock import patch
from playwright.sync_api import expect, sync_playwright
from verify_restore61 import instance, local_pair


def digest(f):
    return hashlib.sha256(f.read_bytes()).hexdigest()


def validate(original, archive, server, browser):
    record=json.loads(original.read_text())
    stock=record['stock']
    assert record['identity']==dict(symbol='600519',provider='tencent',priceBasis='unadjusted')
    assert len(stock['bars'])==120 and stock['bars'][-1]['date']=='2026-12-18'
    assert stock['bars'][-1]['close']==1516.44
    check="""
    const fs=require('fs'),assert=require('node:assert/strict');
    const [input,outputRoot]=process.argv.slice(1);
    const {stock:s,observedAt}=JSON.parse(fs.readFileSync(input));
    const m=require('./src/core/adaptive-research-monitor').createAdaptiveMonitor({outputRoot,readOnly:true});
    const r=m.latest();
    const payload={schemaVersion:1,source:'imported',version:'v6-observation-1',provider:s.provider,
      asOf:s.bars.at(-1).date,decisionAt:new Date(observedAt).toISOString(),
      stocks:[{...s,bars:s.bars.map(b=>({...b,knownAt:new Date(b.knownAt).toISOString()}))}]};
    const fingerprint=require('node:crypto').createHash('sha256').update(JSON.stringify(payload)).digest('hex');
    assert.ok(fs.existsSync(outputRoot+'/reports/'+fingerprint+'.json'));
    console.log(JSON.stringify({revision:r.revision,fingerprint:r.reportFingerprint,source:fingerprint}));
    """
    verified=json.loads(subprocess.check_output(['node','-e',check,original,archive],text=True))
    target=server/'adaptive'
    shutil.copytree(archive,target)
    def hashes():
        return {str(f.relative_to(target)):digest(f) for f in target.rglob('*') if f.is_file()}
    before=hashes()
    entry=target/'manifest.json'
    data=entry.read_bytes()
    launch=subprocess.Popen
    def spawn(*args,**kwargs):
        if args[0]==['node','server.js']:
            kwargs['env'].update(V6_ADAPTIVE_RUNS_DIR=str(target),V6_ADAPTIVE_PROVIDERS='tencent')
        return launch(*args,**kwargs)
    with patch.object(subprocess,'Popen',spawn),instance(server) as (base,password):
        editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
        (server/'wash-events').write_text('')
        endpoint=base+'/api/research/adaptive-latest'
        for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            response=editor.request.get(endpoint,headers=auth).json()
            assert response['locked'] and 'result' not in response
        assert editor.request.get(endpoint+'?provider=tencent',headers=headers).status==400
        receipts=[]
        for width in [1440,390]:
            for role,key in [('view',visitor),('edit',token)]:
                print(width,role,flush=True)
                page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),
                                      has_touch=width==390,is_mobile=width==390)
                page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+
                                     ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
                page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                reads=[]
                starts=[]
                page.on('request',lambda r:reads.append(r.method) if r.url==endpoint else
                        starts.append(r.method) if r.url.startswith(base+'/api/research/adaptive-market') and r.method=='POST' else None)
                page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
                page.wait_for_timeout(1000)
                button=page.get_by_role('button',name='读取最新归档',exact=True).first
                row=dict(width=width,role=role,requests=reads,starts=starts)
                receipts.append(row)
                if role=='view':
                    expect(page.locator('main')).to_be_visible()
                    if button.count():expect(button).to_be_disabled()
                    assert not reads and not starts
                    page.close()
                    continue
                pane=page.locator('.fy-signal-research-bench').filter(has=button).first
                expect(button).to_be_enabled(timeout=16000)
                def read(status):
                    with page.expect_response(lambda r:r.url==endpoint) as event:
                        button.click()
                    response=event.value
                    assert response.status==status and 'no-store' in response.headers['cache-control']
                    return response.json()
                saved=read(200)
                assert saved['reportFingerprint']==verified['fingerprint']
                assert saved['status']=='verified' and saved['sourceStatus']=='configured' and saved['revision']==verified['revision']
                ranking=saved['result']['latest']['ranking']
                assert len(ranking)==1 and ranking[0]['symbol']=='600519' and ranking[0]['gate']['eligible']==False
                assert not saved['result']['market']['usable']
                assert set(saved['result']['latest']['labelSamples'].values())=={0}
                expect(pane).to_contain_text(verified['fingerprint'])
                expect(pane).to_contain_text('600519')
                expect(pane).to_contain_text('当时尚未取得该历史证据')
                expect(pane).to_contain_text('来源已配置，未经供应商认证')
                expect(pane.get_by_text('缺少指数历史',exact=True)).to_have_count(4)
                page.route(endpoint,lambda route:route.abort(),times=1)
                button.click()
                expect(pane.locator('[data-research-state="error"]')).to_be_visible()
                expect(pane).not_to_contain_text(verified['fingerprint'])
                try:
                    entry.write_bytes(b'{')
                    failed=read(422)
                    assert not failed['ok'] and 'result' not in failed
                    expect(pane).not_to_contain_text(verified['fingerprint'])
                finally:
                    entry.write_bytes(data)
                assert read(200)==saved and hashes()==before
                expect(pane).to_contain_text(verified['fingerprint'])
                assert set(reads)=={'GET'} and not starts
                row.update(unknownIndices=4,marketKnown=False,eligible=False,stale=saved['stale'],labelSamples=0,
                           rejected=ranking[0]['gate']['reasons'],lostReplyCleared=True,invalidManifest=422,recovered=True)
                page.close()
        assert not (server/'wash-events').read_text()
    assert hashes()==before
    return dict(id='FN094',route='/api/research/adaptive-latest',pages=receipts,archive=verified,archiveUnchanged=True,
                symbol='600519',provider='tencent',originalSha256=digest(original),bars=120,asOf='2026-12-18',
                denied=['anonymous','viewer'],unexpectedQuery=400,notifications=0,
                scope='Original monitor single-security archive from real unadjusted history. No live verification, ranking or strategy execution approval.')


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        receipt=validate(Path(sys.argv[1]),Path(sys.argv[2]),Path(tmp),browser)
        browser.close()
        Path(sys.argv[3]).write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
