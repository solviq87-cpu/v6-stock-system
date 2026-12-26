"""UI04 / STATE07. Exercise actual catalog actions, never a broker or an external dispatch.
Use the same retained inputs as verify-1151-configured-cards.py.
"""
import datetime as dt
from hashlib import sha256
import json
import os
from pathlib import Path
import runpy
import subprocess
import time
from urllib.parse import urlsplit

from verify_brief58 import expect, local_pair, main
from verify_momentum200 import replay_at
from verify_pages85 import wait_for_scan
from verify_phoenix_catalog import audit

here = Path(__file__).resolve().parent
core = runpy.run_path(str(here / 'verify-1149-core-close.py'))
at = dt.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT'])
assert at.utcoffset() == dt.timedelta(hours=8) and at.hour >= 15 and at.timestamp() < time.time()
assert not os.environ.get('FAYO_CHECK_PUBLIC_NEWS')
origin = time.time_ns() // 1_000_000
cards = {
    'C22': '全市场历史评分检验', 'C27': '策略跟踪模拟账本', 'C28': '当前模拟账户策略未要求这些证据',
    'C30': 'unconfigured', 'C31': '磁盘证券文件', 'C32': '运行预检',
    'C34': '源码权限', 'C35': '收件箱来源', 'C39': '发送条件与历史覆盖',
}
private = {'C27', 'C28', 'C30', 'C31', 'C32', 'C35', 'C39'}


def verify(browser, base, password, root):
    assert urlsplit(base).hostname == '127.0.0.1'
    editor, viewer, token, visitor, *_ = local_pair(browser, base, password)
    clock = (root / 'replay.cjs').read_text().replace('global.Date', 'globalThis.Date')
    events = root / 'wash-events'
    events.write_text('')
    scan = wait_for_scan(editor, base, token)['closeScan']
    snapshot, day = scan['snapshotId'], scan['day']
    assert day == at.date().isoformat()
    raw = (Path(os.environ['FAYO_DATA_ROOT']) / 'fayo-history' / (day + '.json')).read_bytes()
    code = '600884'
    stock, = [r for r in json.loads(raw)['snapshot']['stocks'] if r['code'] == code]
    os.environ['FAYO_PHOENIX_ONLY'] = ','.join(cards)
    results = []
    for page, entry, key, role in [(editor, '/', token, 'edit'), (viewer, '/m', visitor, 'view')]:
        errors, blocked, probes, responses = [], [], [], []
        page.on('pageerror', lambda e: errors.append(e.name))

        def guard(route):
            req = route.request
            path = urlsplit(req.url).path
            if req.url.startswith(base + '/'):
                if req.method == 'GET' or (path == '/api/lock/pending-list' and req.method == 'POST'):
                    return route.continue_()
                if (role == 'edit' and path == '/api/research/order-account' and req.method == 'POST'
                        and req.post_data_json == dict(accountId='pool', action='risk-evidence-status',
                                                       query=dict(tradeDate=day, symbol=code))):
                    probes.append('pool/risk-evidence-status')
                    return route.continue_()
            blocked.append(path)
            return route.abort()

        page.route('**/*', guard)
        page.add_init_script('(()=>{' + clock + '})();')
        page.add_init_script('localStorage.qd_device=' + json.dumps(key) + ';localStorage.qd_role=' + json.dumps(role))
        page.goto(base + entry, wait_until='domcontentloaded')
        identity = '只读身份' if role == 'view' else '当前会话'
        expect(page.locator('#identityName')).to_contain_text(identity)
        click = lambda el: el.tap() if entry == '/m' else el.click()
        click(page.locator('#searchBtn'))
        page.locator('#searchInput').fill(code)
        with page.expect_response(base + '/api/analyze?*') as a, page.expect_response(base + '/api/kline?*') as k:
            click(page.locator('#searchResults [data-stock]').filter(has_text=code).first)
        expect(page.locator('#stockMeta')).to_contain_text(snapshot)
        record = a.value.json()['quoteRecordId']
        for response in [a.value, k.value]:
            reply = response.json()
            assert reply['historicalOnly'] and reply['closeSnapshotId'] == snapshot
            quote = reply['currentQuote']
            assert quote['quoteRecordId'] == record
            assert all(quote[x] == stock[x] for x in ['code', 'price', 'quoteAt', 'tradeDate', 'receivedAt'])

        def inspect(cid, box, text, row):
            if role == 'view' and cid in private:
                assert '编辑' in text and '权限' in row['status'], (cid, row['status'])
                row['access'] = 'denied-locally'
            else:
                assert cards[cid] in text, (cid, text[:80])
                row['label'] = cards[cid]
            if cid == 'C22':
                button = box.get_by_role('button', name='启动历史评分检验')
                row['startDisabled'] = button.is_disabled()
                assert role == 'edit' or row['startDisabled']
            if cid == 'C32' and role == 'edit':
                assert '未配置' in text and '未验证' in text
            if cid == 'C34' and role == 'view':
                assert '只读身份受限' in text
            if cid == 'C28' and role == 'edit':
                assert '账户、证券、日期或风险检查回执不完整' not in text
                assert '策略跟踪模拟账本 pool' in text and '未连接券商' in text
                assert '不代表执行风险已通过' in text
                assert code in text and day in text and text.count('未要求 · 不适用') == 2
                row['riskStatus'] = text
            expect(page.locator('#identityName')).to_contain_text(identity)

        page.on('response', lambda r: responses.append(r) if r.url.startswith(base + '/api/') else None)
        seen = audit(page, base, click, role, extra_reads=cards, inspect=inspect)
        assert set(seen) == set(cards) and all(row['state'] == 'readout' for row in seen.values())
        receipts = []
        for r in responses:
            path = urlsplit(r.url).path
            if path == '/api/state':
                continue
            if role == 'view':
                assert path in ('/api/lock/status', '/api/backtest/result'), path
            assert r.status == 200, (r.status, path)
            receipts.append(dict(method=r.request.method, path=path, status=r.status, sha256=sha256(r.body()).hexdigest()))
        assert probes == (['pool/risk-evidence-status'] if role == 'edit' else [])
        assert not errors and not blocked and not events.read_text(), (errors, blocked)
        results.append(dict(role=role, entry=entry, width=page.viewport_size['width'], historicalQuote=record,
                            riskReads=probes, cards=seen, responses=receipts))
        page.close()
    return dict(source=subprocess.check_output(['git', 'rev-parse', 'HEAD'], cwd=here, text=True).strip(),
                html=sha256((root / 'public/nova/tianshu.html').read_bytes()).hexdigest(),
                day=day, snapshot=snapshot, code=code, sha256=sha256(raw).hexdigest(),
                historicalOnly=True, physicalDevice=False, notifications=0, entries=results)


if __name__ == '__main__':
    main(verify, lambda launch: replay_at(launch, int(at.timestamp() * 1000), core['setup'], origin_ms=origin))
