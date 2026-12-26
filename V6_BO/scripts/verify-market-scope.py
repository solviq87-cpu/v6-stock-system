"""C26. Reject unrelated imports before the supplier, then retry the real editor action."""
import json,runpy
from pathlib import Path
from verify_brief58 import main,local_pair,expect
prepare=runpy.run_path(str(Path(__file__).with_name('verify-shared-market.py')))['prepare']

def verify(browser,base,password,root):
    _,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    rows=[]
    for width,endpoint,label in [(1440,'decision-pipeline','运行决策链'),(390,'live-market','只看公开市场交集')]:
        url=base+'/api/research/'+endpoint
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/desk',wait_until='domcontentloaded')
        run=page.get_by_role('button',name=label,exact=True)
        panel=page.locator('.fy-signal-research-bench').filter(has=run)
        calls=[]
        page.on('request',lambda req:calls.append(req.post_data_json) if req.url==url else None)
        file=panel.locator('input[type=file]')
        def load(data):
            file.set_input_files(dict(name='input.json',mimeType='application/json',buffer=json.dumps(data).encode()))
        for bad in [{},{'candidates':[]},{'minCoverage':.8,'now':1}]:
            load(bad)
            run.click()
            expect(panel).to_contain_text('未请求行情')
            assert not calls
        load({'minCoverage':1.01})
        with page.expect_response(url) as invalid:run.click()
        assert invalid.value.status==422
        expect(panel).to_contain_text('最低覆盖率')
        load({'minCoverage':.8})
        expect(panel).not_to_contain_text('最低覆盖率')
        page.route(url,lambda r:r.abort(),times=1)
        with page.expect_event('requestfailed',predicate=lambda r:r.url==url):run.click()
        expect(run).to_be_enabled()
        with page.expect_response(url,timeout=95000) as retry:run.click()
        response=retry.value
        d=response.json()
        assert calls==[{'minCoverage':1.01},{'minCoverage':.8},{'minCoverage':.8}]
        assert 'no-store' in response.headers['cache-control']
        row=dict(width=width,endpoint=endpoint,rejectedBeforeRequest=3,invalid=invalid.value.status,
                 interrupted=True,retry=response.status,ok=d['ok'])
        if not d['ok']:
            assert d['sourceFailed']=='eastmoney-market-snapshot' and not d['verifiedLive'] and 'ranked' not in d
            expect(panel).to_contain_text('历史收盘宽度')
            expect(panel).to_contain_text('当前决策未判定')
            row.update(failure=d['sourceFailed'],historicalOnly=True)
        else:
            scope=d['candidateInputScope']
            assert scope['selected']+scope['omitted']==scope['provided'] and d['verifiedLive'] is False
            if endpoint=='decision-pipeline':
                assert len(d['ranked'])==scope['selected'] and d['releaseGate']['eligible'] is False
                expect(panel).to_contain_text('研究门禁')
            row.update(provided=scope['provided'],selected=scope['selected'])
        load({'history':{}})
        expect(panel).not_to_contain_text('历史收盘宽度')
        expect(panel).not_to_contain_text('研究门禁')
        rows.append(row)
        page.close()
    assert not events.read_text()
    return dict(views=rows,notifications=0,physicalDevice=False)
if __name__=='__main__':main(verify,prepare)
