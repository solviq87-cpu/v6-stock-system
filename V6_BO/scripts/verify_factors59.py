"""Exercise original private factor route using real THS reports without inventing adjustment evidence."""
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair

ROOT=Path(__file__).resolve().parents[1]
PATH='/api/research/public-factors'
CODES=['002045','600519']


def original(directory,codes=CODES,as_of='2026-12-18'):
    dates=[x['date'] for x in json.loads((ROOT/'config/research-calendar-2026.json').read_text())['sessions']
           if x['open'] and x['date']<=as_of][-21:]
    stocks=[]
    for code in codes:
        raw=(directory/(code+'.json')).read_bytes()
        sample=json.loads(raw)
        rows=sample['rows'][-21:]
        assert sample['code']==code and sample['src']=='ths' and sample['adjust']=='qfq'
        assert sample['amountMethod']=='reported' and [x['date'] for x in rows]==dates
        assert all(x['amount']>0 and x['reportedVolumeShares']>0 for x in rows)
        # Retain the source-native units. QFQ is insufficient to attest split-adjusted volumes.
        stocks.append(dict(symbol=code,bars=rows,receivedAt=sample['receivedAt'],factorMetadata=dict(
            source=sample['src'],datasetVersion=hashlib.sha256(raw).hexdigest(),priceAdjustment=sample['adjust'],
            volumeUnit=sample['volumeUnit'],amountUnit=sample['amountUnit'],amountMethod=sample['amountMethod'])))
    return dict(schemaVersion=1,asOf=dates[-1],tradingDates=dates,stocks=stocks,
                observedAt=max(row['receivedAt'] for row in stocks))


def check(browser,base,password,payload):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    endpoint=base+PATH
    def submit(body,auth=headers,query=''):
        return editor.request.post(endpoint+query,headers=auth,data=body)
    for who in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert submit(payload,who).json().get('ok') is not True
    assert editor.request.get(endpoint,headers=headers).status==405
    assert submit(payload,query='?asOf=2026-01-01').status==400
    assert submit(dict(payload,stocks=[dict(payload['stocks'][0],code=CODES[1])])).status==422
    assert submit(dict(payload,stocks=payload['stocks']*2)).status==422
    raw=submit(payload)
    assert raw.ok and 'no-store' in raw.headers['cache-control']
    def verify(response):
        r=response['result']
        assert response['ok'] and not any(r[k] for k in ['canTrade','autoPromotion','productionWeightsChanged'])
        assert [x['symbol'] for x in r['observations']]==CODES
        assert all(x['asOf']==payload['asOf'] and x['observedAt']==payload['observedAt'] and x['status']=='unavailable'
                   and x['reasons']==['ADJUSTMENT_OR_VOLUME_UNIT_UNVERIFIED']
                   and len(x['values'])==4 and all(v is None for v in x['values'].values()) for x in r['observations'])
        return r['batchSha256']
    digest=verify(raw.json())
    report=dict(scope='historical THS QFQ, original volume in lots and reported RMB turnover, no split adjustment declaration',
                anonymousAndViewerDenied=True,invalidRequestsRejected=4,day=payload['asOf'],observedAt=payload['observedAt'],
                batchSha256=digest,sources=[dict(code=x['symbol'],sha256=x['factorMetadata']['datasetVersion'],
                    receivedAt=x['receivedAt'],lastAmount=x['bars'][-1]['amount']) for x in payload['stocks']],widths={})
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),
                              has_touch=width==390,is_mobile=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        submits=[]
        page.on('request',lambda req:submits.append(req.method) if req.url==endpoint else None)
        page.goto(base+'/nova/index.html#/lab/strategies',wait_until='domcontentloaded')
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='因子与研究代理',exact=True))
        action=bench.get_by_role('button',name='计算公开因子',exact=True)
        expect(action).to_be_enabled(timeout=20000)
        assert not submits
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_text('或粘贴完整证据',exact=True).click()
        upload=bench.locator('textarea')
        upload.fill(json.dumps(payload))
        output=bench.locator('.fy-signal-research-output')
        scope=bench.locator('.fy-signal-result-scope')
        page.route(endpoint,lambda route:route.abort('connectionreset'),times=1)
        action.click()
        expect(scope).to_have_attribute('data-research-state','error',timeout=15000)
        assert submits==['POST'] and not output.inner_text()
        # A real older response from the same symbols and date must not be mistaken for the current receipt.
        old=submit(dict(payload,observedAt=payload['observedAt']+1))
        assert old.json()['result']['batchSha256']!=digest
        page.route(endpoint,lambda route:route.fulfill(response=old),times=1)
        action.click()
        expect(bench.locator('output')).to_contain_text('因子回执与本次证券')
        assert not output.inner_text()
        with page.expect_response(lambda r:r.url==endpoint) as reply:
            action.click()
        assert verify(reply.value.json())==digest
        expect(scope).to_have_attribute('data-research-state','insufficient',timeout=12000)
        expect(output).to_contain_text('价格复权、成交量调整或单位未核实')
        for symbol in CODES:
            expect(output).to_contain_text(symbol)
        assert submits==['POST']*3
        report['widths'][width]=dict(posts=len(submits),noAutoRetry=True,previousReceiptRejected=True,
                                     restored=True,unknownFactors=8,verifiedLive=False)
        print(width,report['widths'][width],flush=True)
        page.close()
    return report


def main():
    payload=original(Path(sys.argv[1]))
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(temp), None, None, None, port)
        try:
            for _ in range(100):
                assert process.poll() is None
                try:
                    with urlopen(base + '/api/lock/status', timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('Temporary server did not start')
            with sync_playwright() as playwright:
                browser = playwright.chromium.launch(executable_path=shutil.which('chromium'))
                result = check(browser, base, password, payload)
                browser.close()
            with Path(sys.argv[2]).open('x') as output:
                json.dump(result, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
