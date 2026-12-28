"""C30. Follow both real research workers across tab closure in disposable storage."""
import json,sys,subprocess,hashlib
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_strategy_scope import INPUT,ROOT
from verify_cancel79 import prepare,iso

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    observations=Path(sys.argv[2]).resolve()
    history=json.loads(subprocess.check_output(['node','-e',INPUT,str(observations)],cwd=ROOT))
    record=json.loads(next((observations/'600519').glob('*/*.json')).read_text())
    stock=record['stock']
    assert stock['bars']==history['history']['stocks'][1]['bars']
    adaptive=dict(schemaVersion=1,source='imported',version='v6-observation-1',provider=stock['provider'],
        asOf=stock['bars'][-1]['date'],decisionAt=iso(record['observedAt']),
        stocks=[dict(stock,bars=[dict(b,knownAt=iso(b['knownAt'])) for b in stock['bars']])])
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.on('dialog',lambda dialog:dialog.accept())
    page.set_default_timeout(10000)
    out=[]
    for width,name,tab,label,payload in [(390,'adaptive-market','strategies','运行自适应研究',adaptive),
                                         (1440,'complete-run','backtest','原策略同条件回放',history)]:
        page.set_viewport_size({'width':width,'height':960})
        path='/api/research/'+name
        url=base+path
        status=url+'?job=status'
        cancel=url+'?job=cancel'
        raw=json.dumps(payload,ensure_ascii=False).encode()
        page.goto(base+'/nova/index.html#/lab/'+tab,wait_until='domcontentloaded')
        line=page.locator('[data-research-run="'+path+'"]')
        expect(line).to_contain_text('当前会话没有')
        page.get_by_label('带来源与可用时点的自适应证据' if tab=='strategies' else '导入历史研究数据',exact=True).set_input_files(
            dict(name='history.json',mimeType='application/json',buffer=raw))
        page.get_by_role('button',name=label,exact=True).click()
        expect(line).to_contain_text('运行中')
        run=page.request.get(status,headers=headers).json()['result']['run']
        assert run['state']=='running' and run['finishedAt'] is None
        assert run['id'][:8] in line.inner_text()
        # Leave while the POST is pending. No cancellation request is sent.
        replacement=browser.new_page(storage_state=page.context.storage_state())
        replacement.on('dialog',lambda dialog:dialog.accept())
        page.close()
        page=replacement
        page.set_default_timeout(20000)
        page.set_viewport_size({'width':width,'height':960})
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        if width==390:page.locator('#bottomMore').click()
        target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor=card-C30]').first
        group=target.locator('xpath=../..')
        if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
        target.click()
        page.locator('[data-card-load=C30]').click()
        line=page.locator('[data-research-run="'+path+'"]')
        expect(line).to_contain_text('运行中')
        expect(line).to_contain_text(run['id'][:8])
        expect(line).to_contain_text('计算结束',timeout=25000)
        final=page.request.get(status,headers=headers).json()['result']['run']
        assert final['state']=='completed' and final['id']==run['id'] and final['finishedAt']>=run['startedAt']
        display=line.inner_text()
        assert final['id'][:8] in display and '结束 ' in display and '毫秒' in display
        retry=line.locator('..').get_by_role('button',name='查询任务状态')
        with page.expect_request(lambda r: path+'?job=status' in r.url):
            retry.click()
        expect(line).to_have_text(display)
        out.append(dict(width=width,job=name,inputHash=hashlib.sha256(raw).hexdigest(),run=run,final=final,
                        display=display,afterTabClose=True,manualQuery=True))
    response=page.request.post(url,data={},headers=headers,timeout=30000)
    assert response.status==422
    retry.click()
    expect(line).to_contain_text('运行失败')
    failed=page.request.get(status,headers=headers).json()['result']['run']
    assert failed['state']=='failed' and failed['id']!=final['id'] and failed['id'][:8] in line.inner_text()
    workers=(root/'started-workers').read_text().splitlines()
    assert workers==['adaptive-research-job.js','research-worker.js','research-worker.js'] and not events.read_text()
    return dict(rows=out,invalidInputFailure=failed,workers=workers,control='temporary worker startup pause before computation',live=False)

if __name__=='__main__':main(verify,prepare)
