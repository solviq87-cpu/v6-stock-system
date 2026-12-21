"""Use retained unadjusted Sina bars in the editor. Alter only negative control responses."""
import hashlib, json, shutil, sys, tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
from verify_cache58 import open_research_card
from verify_restore61 import instance, local_pair


def exercise(browser, base, password, raw, events):
    stock = json.loads(raw)['stock']
    assert stock['provider'] == 'sina' and stock['priceBasis'] == 'unadjusted'
    bars, at, code = stock['bars'], stock['observedAt'], stock['symbol']
    assert all(b['knownAt'] <= at and b.get('firstObservedAt') is None for b in bars)
    payload = dict(stocks=[dict(symbol=code, priceBasis=stock['priceBasis'], bars=bars,
                                feed=dict(source='imported', timestamp=at))])
    editor, _, token, visitor, origin, _ = local_pair(browser, base, password)
    setup = events.read_text()
    events.write_text("")  # exclude isolated device pairing from scan call counts
    url = base+'/api/research/scan'
    for headers in [origin, dict(origin, Authorization='Bearer '+visitor)]:
        assert editor.request.post(url, headers=headers, data=payload).json()['locked']
    views = []
    for width in [390, 1440]:
        page = browser.new_page(service_workers='block', viewport=dict(width=width, height=950),
                                has_touch=width==390, is_mobile=width==390)
        page.set_default_timeout(7000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        open_research_card(page,base,width,'C30','原策略同条件回放')
        bench = page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading', name='历史实验', exact=True))
        bench.get_by_text('补充自己的历史资料（可选）', exact=True).click()
        bench.get_by_text('或粘贴完整证据', exact=True).click()
        bench.locator('textarea').fill(json.dumps(payload))
        scan = bench.get_by_role('button', name='仅扫描形态与条件', exact=True)
        out = bench.locator('.fy-signal-research-output')

        def run():
            with page.expect_response(url) as reply:
                scan.click()
            assert reply.value.request.post_data_json == payload
            data = reply.value.json()
            assert data['verifiedLive'] is False
            row, = data['result']['items']
            proof = row['patterns']['inputs']
            assert row['quality']['timestamp'] == at and proof['end'] == bars[-1]['date']
            assert proof['close'] == bars[-1]['close']
            assert abs(proof['ma20'] - sum(b['close'] for b in bars[-20:])/20) < 1e-8
            expect(out).to_contain_text('形态筛选')
            out.get_by_text(code+' · '+proof['end']+' · 形态与策略依据', exact=True).click()
            expect(out.get_by_text(str(proof['close']), exact=True).first).to_be_visible()
            return data

        original = run()
        denied = []
        for field in (['barDate','close'] if width==390 else ['timestamp','priceBasis']):
            def change(route):
                copy = json.loads(json.dumps(original))
                row = copy['result']['items'][0]
                if field == 'barDate':
                    row['quality']['barDate'] = bars[-2]['date']
                elif field == 'close':
                    row['patterns']['inputs']['close'] = bars[-2]['close']
                elif field == 'timestamp':
                    row['quality']['timestamp'] -= 1
                else:
                    copy['cacheEvidence'][0]['priceBasis'] = 'qfq'
                route.fulfill(json=copy)
            page.route(url, change, times=1)
            scan.click()
            expect(bench).to_contain_text('导入扫描回执与原始日线不符')
            expect(out).not_to_contain_text('形态筛选')
            denied.append(field)
        assert run()['cacheEvidence'] == original['cacheEvidence']
        with page.expect_response(base+'/api/research/ledger') as reply:
            bench.get_by_role('button', name='仅重建研究账本', exact=True).click()
        req = reply.value.request.post_data_json
        assert req == dict(payload, strictLedgerEvidence=True, strictHistoricalStatus=True)
        error = reply.value.json()
        assert not error['ok'] and not error.get('result') and code in error['error']
        expect(bench).to_contain_text(error['error'])
        expect(out).to_be_empty()
        views.append(dict(width=width, entry='C30', ledgerDenied=error['error'],
                          rejected=denied, recovered=True, input=original['cacheEvidence'][0],
                          measures=original['result']['items'][0]['patterns']['inputs']))
        page.close()
    return dict(source='sina', sha256=hashlib.sha256(raw).hexdigest(), views=views,
                pairingEvents=setup, denied=['anonymous','view'], verifiedLive=False, notifications=0)


if __name__ == '__main__':
    with tempfile.TemporaryDirectory() as folder, instance(Path(folder)) as (base,password), sync_playwright() as pw:
        browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
        result = exercise(browser, base, password, Path(sys.argv[1]).read_bytes(), Path(folder)/'wash-events')
        browser.close()
    Path(sys.argv[2]).write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
