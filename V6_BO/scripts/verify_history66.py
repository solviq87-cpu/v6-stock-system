"""Exercise post-receipt scans and refusal of retroactive fills with retained observations."""
import sys,json,shutil,tempfile,hashlib
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import instance,local_pair

def exercise(root,base,password,browser):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    paths=['/api/research/'+k for k in ('scan','ledger','cache-scan','cache-ledger')]
    report={'pages':[],'denied':[]}
    for endpoint in paths:
        for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            assert editor.request.post(base+endpoint,data={},headers=h).json()['locked']
        report['denied'].append(endpoint)
    for width,code in [(1440,'600519'),(390,'600000')]:
        source,=(root/'observations'/code).glob('*/*.json')
        entry=json.loads(source.read_text())
        stock=entry['stock']
        page=browser.new_page(service_workers='block',viewport={'width':width,'height':960},has_touch=width==390,is_mobile=width==390)
        page.set_default_timeout(25000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='历史实验',exact=True))
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        target=bench.get_by_label('档案证券代码（导入文件优先）')
        target.fill(code)
        out=bench.locator('.fy-signal-research-output')
        scan=bench.get_by_role('button',name='仅扫描形态与条件',exact=True)
        ledger=bench.get_by_role('button',name='仅重建研究账本',exact=True)
        def log(r):
            if '/api/research/automatic-evidence' in r.url or r.url==base+paths[0]:
                print(width,r.status,r.url,flush=True)
        page.on('response',log)
        page.wait_for_timeout(3000)
        try:
            with page.expect_response(base+paths[0]) as ans:scan.click()
        except Exception:
            print(bench.inner_text()[-490:])
            raise
        payload=ans.value.request.post_data_json
        inp,=payload['stocks']
        assert inp['symbol']==code and inp['feed']==dict(source='imported',timestamp=stock['observedAt'])
        assert len(inp['bars'])==len(stock['bars'])==120
        assert all(all(b[k]==s[k] for k in ('date','open','high','low','close','volume','knownAt','priceBasis')) for b,s in zip(inp['bars'],stock['bars']))
        data=ans.value.json()
        assert data['ok'] and data['verifiedLive']==False and data['cacheEvidence'][0]['priceBasis']=='unadjusted',data.get('error')
        result=data['result']
        item,=result['items']
        assert item['symbol']==code and result['screeningFunnel']['total']==1
        proof=item['patterns']['inputs']
        assert item['quality']['usable'] and not item['tradable'] and item['strategy']['pass'] is False
        assert proof['end']==item['patternDate']==stock['bars'][-1]['date'] and proof['close']==stock['bars'][-1]['close']
        for n in (5,20,50):
            assert abs(proof['ma'+str(n)]-sum(b['close'] for b in stock['bars'][-n:])/n)<1e-7
        checks=item['patterns']['checks']
        assert len(checks)==len(set(x['id'] for x in checks))==17
        for marker in ['收盘形态复核',code,'tencent','120','形态筛选']:expect(out).to_contain_text(marker)
        out.get_by_text(code+' · '+proof['end']+' · 形态与策略依据',exact=True).click()
        for k in ('close','ma5','ma20','ma50','atr14','rsi14'):
            display=page.evaluate("n=>n.toLocaleString('zh-CN',{maximumFractionDigits:3})",proof[k])
            expect(out.get_by_text(display,exact=True).first).to_be_visible()
        out.get_by_text('逐项查看形态条件与缺项',exact=True).click()
        for x in checks:expect(out.get_by_text(x['label'],exact=True).first).to_be_visible()
        attempts=[]
        page.on('request',lambda q:attempts.append(q.method) if q.url==base+paths[1] else None)
        ledger.click()
        expect(bench).to_contain_text('未取得当时已知的连续历史')
        expect(out).not_to_contain_text('收盘形态复核')
        assert not attempts
        bench.get_by_text('或粘贴完整证据',exact=True).click()
        bench.locator('textarea').fill(json.dumps(payload))
        expect(out).to_be_empty()
        with page.expect_response(base+paths[0]) as uploaded:scan.click()
        replay=uploaded.value.json()['result']['items'][0]
        assert replay['patterns']==item['patterns'] and replay['strategy']==item['strategy']
        expect(out).to_contain_text('形态筛选')
        expect(out).not_to_contain_text('收盘形态复核')
        with page.expect_response(base+paths[1]) as resp:ledger.click()
        error=resp.value.json()
        assert error['ok']==False and code in error['error'] and attempts==['POST'],error.get('error')
        expect(bench).to_contain_text(error['error'])
        expect(out).to_be_empty()
        report['pages'].append(dict(width=width,code=code,rawArchiveSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
            input=data['cacheEvidence'][0],funnel=result['screeningFunnel'],ledgerPostsWithoutHistory=0,
            metrics=proof,conditions={x['id']:x['status'] for x in checks},score=item['score'],passed=item['strategy']['pass'],
            verifiedLive=data['verifiedLive'],importMatches=True,strictRefusal=error['error'],cleared=True))
        page.close()
    assert not events.read_text()
    report['pushCalls']=0
    return report

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        shutil.copytree(sys.argv[1],root/'observations')
        with instance(root) as (base,password),sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            data=exercise(root,base,password,browser)
            browser.close()
            Path(sys.argv[2]).write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
