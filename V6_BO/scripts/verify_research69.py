"""RT051/058/064: isolated editor, viewer and product page retry with original observations."""
import hashlib,json,subprocess,sys,tempfile
from datetime import datetime,timezone
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import HERE,instance,local_pair
from verify_strategy_scope import INPUT

def iso(ms):
    return datetime.fromtimestamp(ms/1000,timezone.utc).isoformat(timespec='milliseconds').replace('+00:00','Z')

def exercise(root,base,password,browser,observations):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    assert events.read_text() in ('push;push;','push;','')
    events.write_text('')
    def accounts():
        return {p.relative_to(root):hashlib.sha256(p.read_bytes()).hexdigest()
                for p in (root/'accounts').rglob('*') if p.is_file() and not p.name.endswith('.lock')}
    original=accounts()
    history=json.loads(subprocess.check_output(['node','-e',INPUT,str(observations)],cwd=HERE.parent))
    record=json.loads(next((observations/'600519').glob('*/*.json')).read_text())
    stock=record['stock']
    assert stock['bars']==history['history']['stocks'][1]['bars']
    adaptive=dict(schemaVersion=1,source='imported',version='v6-observation-1',provider=stock['provider'],
        asOf=stock['bars'][-1]['date'],decisionAt=iso(record['observedAt']),
        stocks=[dict(stock,bars=[dict(b,knownAt=iso(b['knownAt'])) for b in stock['bars']])])
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.on('dialog',lambda dialog:dialog.accept())
    editor.set_default_timeout(12000)
    report={}
    for key,path,label in [('RT051','reference-strategy-research','原策略历史对照'),
                           ('RT064','research/complete-run','原策略同条件回放'),
                           ('RT058','research/adaptive-market','运行自适应研究')]:
        url=base+'/api/'+path
        ad=key=='RT058'
        payload=adaptive if ad else history
        raw=json.dumps(payload,ensure_ascii=False).encode()
        job=key!='RT051'
        readonly=dict(origin,Authorization='Bearer '+visitor)
        def status():
            return editor.request.get(url+'?job=status',headers=headers).json()['result']['run']
        before=status() if job else None
        anonymous=viewer.request.post(url,data=payload,headers=origin)
        assert anonymous.json().get('locked') and not anonymous.json().get('ok') and not {'result','research'}.intersection(anonymous.json())
        denied=viewer.request.post(url,data=payload,headers=readonly)
        assert denied.status==403 and not denied.json()['ok'],(key,denied.status)
        method=editor.request.get(url,headers=headers)
        assert method.status==405
        invalid=editor.request.post(url,data=b'{',headers=dict(headers,**{'Content-Type':'application/json'}))
        assert invalid.status==400 and not invalid.json()['ok'],(key,invalid.status,invalid.text()[:120])
        if job:
            assert before==status()
            assert viewer.request.get(url+'?job=status',headers=readonly).status==403
        failed=editor.request.post(url,data={},headers=headers)
        assert failed.status in (400,422) and not failed.json()['ok'],(key,failed.status)
        if job:assert status()['state']=='failed'
        editor.goto(base+'/nova/index.html#/lab/'+('strategies' if ad else 'backtest'))
        editor.get_by_label('带来源与可用时点的自适应证据' if ad else '导入历史研究数据',exact=True).set_input_files(
            dict(name='history.json',mimeType='application/json',buffer=raw))
        action=editor.get_by_role('button',name=label,exact=True)
        panel=action.locator('xpath=ancestor::*[contains(@class,"fy-signal-research-bench")][1]')
        editor.route(url,lambda route:route.abort('connectionreset'),times=1)
        with editor.expect_event('requestfailed',predicate=lambda req:req.url==url):
            action.click()
        expect(panel.locator('[data-research-state=error]')).to_be_visible()
        expect(panel.get_by_text('导出本次证据',exact=True)).to_have_count(0)
        with editor.expect_response(lambda r:r.url==url and r.request.method=='POST',timeout=45000) as got:
            editor.get_by_role('button',name=label,exact=True).click()
        response=got.value
        body=response.json()
        assert response.status==200 and body['ok'] and 'no-store' in response.headers['cache-control'],(key,response.status,body.get('error'))
        result=body.get('research') or body['result']
        assert result['verifiedLive'] is False and result['canTrade'] is False
        if key=='RT051':
            assert len(result['details'])==240 and len(result['signals'])==960
            table=panel.locator('section').filter(has=editor.get_by_role('heading',name='原策略逐日覆盖'))
            for i,system in enumerate(['fourteen','bazi','gpt','python']):
                coverage=result['coverage'][system]
                assert coverage['evaluated']+coverage['unknown']==240
                row=table.locator('tbody tr').nth(i)
                expect(row.locator('td').nth(1)).to_have_text(str(coverage['evaluated']))
                expect(row.locator('td').nth(2)).to_have_text(str(coverage['unknown']))
        elif ad:
            assert result['asOf']=='2026-12-18'
            expect(panel.get_by_text(result['datasetFingerprint'],exact=True).first).to_be_visible()
        else:
            assert result['finalEvaluation80']['dataFingerprint']==report['RT051']['fingerprint']
            expect(panel.get_by_role('heading',name='回测样本与适用范围',exact=True)).to_be_visible()
        with editor.expect_download() as exported:
            panel.get_by_text('导出本次证据',exact=True).last.click()
        assert json.loads(exported.value.path().read_text())==result
        editor.get_by_label('带来源与可用时点的自适应证据' if ad else '导入历史研究数据',exact=True).set_input_files([])
        expect(panel.get_by_text('导出本次证据',exact=True)).to_have_count(0)
        if job:
            run=status()
            assert run['state']=='completed'
            cancel=url+'?job=cancel'
            assert viewer.request.post(cancel,headers=readonly,data=dict(id=run['id'])).status==403
            assert editor.request.post(cancel,headers=headers,data=dict(id=run['id'])).status==409
            assert status()==run
        assert accounts()==original and not events.read_text()
        report[key]=dict(anonymousLocked=True,connectionReset=True,accountsUnchanged=True,noPush=True,inputSHA256=hashlib.sha256(raw).hexdigest(),viewer=denied.status,method=method.status,
            malformed=invalid.status,invalid=failed.status,retry=response.status,private=True,job=job,
            fingerprint=result['datasetFingerprint'] if ad else result['dataFingerprint'] if not job else result['finalEvaluation80']['dataFingerprint'],
            mode=result['mode'],coverage=result.get('coverage') if not job else None,exportMatches=True,
            clearedAfterEdit=True,jobVerified=job,canTrade=False,verifiedLive=False)
    assert not events.read_text()
    return report

with tempfile.TemporaryDirectory() as tmp,sync_playwright() as pw:
    root=Path(tmp)/'app'
    with instance(root) as (base,password):
        browser=pw.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
        print(json.dumps(exercise(root,base,password,browser,Path(sys.argv[1]).resolve()),indent=2,ensure_ascii=False))
        browser.close()
