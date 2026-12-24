"""Exercise the seven-pool C03 summary against original historical receipts."""
import argparse
import json
import os
from pathlib import Path
import runpy
import secrets
import shutil
import socket
import tempfile
import time
from urllib.parse import parse_qs, urlsplit
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent
PATHS = {
    'quant': '/api/quant-picks', 'auction': '/api/auction-resonance', 'intraday': '/api/intraday-strong',
    'matches': '/api/v6/matches', 'wash': '/api/wash-trend', 'preseal': '/api/preseal', 'shortline': '/api/shortline',
}


def verify(browser, base, password):
    pages = {'edit': browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900}),
             'view': browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                                      has_touch=True, is_mobile=True)}
    editor = pages['edit']
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        return editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()

    token = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_QA_AGG_EDITOR'})['token']
    auth = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    assert post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, auth)['ok']
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_QA_AGG_VIEWER'})
    assert post('pending-approve', {'req': pending['req'], 'allow': True}, auth)['ok']
    visitor = editor.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()['token']

    end = time.monotonic() + 185
    while time.monotonic() < end:
        state = editor.request.get(base + '/api/state', headers=auth).json()
        if state.get('closeScan'):
            break
        time.sleep(.75)
    else:
        raise TimeoutError('No reconciled close projection was published')
    meta = state['closeScan']
    day, snapshot = meta['day'], meta['snapshotId']
    total, evaluated = meta['counts']['matched'], meta['counts']['evaluated']
    assert total > 50
    receipts = {}
    for role, credential in [('edit', token), ('view', visitor)]:
        page = pages[role]
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        requests = []
        pages_by_pool = {key: {} for key in ('quant', 'matches')}

        def on_response(response):
            url = urlsplit(response.url)
            if response.ok and url.path in (PATHS['quant'], PATHS['matches']) and parse_qs(url.query).get('scope') == ['close']:
                result = response.json()
                if result.get('ok'):
                    key = 'quant' if url.path == PATHS['quant'] else 'matches'
                    pages_by_pool[key][result['offset']] = result

        page.on('request', lambda request: requests.append((request.method, urlsplit(request.url).path)))
        page.on('response', on_response)
        page.goto(base + '/nova/index.html#/opportunities/all')
        page.get_by_text('数据状态与覆盖范围', exact=True).click()
        expected_read = 50
        counts = {key: page.locator(f'[data-aggregate-pool="{key}"]') for key in PATHS}
        expect(page.locator('[data-aggregate-pool]')).to_have_count(7)
        historic = page.locator(f'[data-aggregate-close="{day}"]')
        expect(historic).to_contain_text('已读取去重 50 只', timeout=45000)
        for key in ('quant', 'matches'):
            expect(counts[key]).to_contain_text(f'原交易日 {day} · 批次 {snapshot} · 已评估 {evaluated} 只')
            expect(counts[key]).to_contain_text(f'已读取 {expected_read} / {total} 只已核实命中')
        absent = ['auction', 'intraday'] + (['wash', 'preseal', 'shortline'] if role == 'edit' else [])
        for key in absent:
            expect(counts[key]).to_contain_text('未取得盘中归档')
            assert '0 只' not in counts[key].inner_text()
        if role == 'view':
            for key in ('wash', 'preseal', 'shortline'):
                expect(counts[key]).to_contain_text('仅编辑身份可读')
        more = page.get_by_role('button', name='读取更多命中', exact=True)
        fail_pattern = f'**{PATHS["matches"]}?*cursor=*'
        page.route(fail_pattern, lambda route: route.abort())
        more.click()
        expect(more).to_be_enabled()
        expect(historic).to_contain_text('已读取去重 50 只')
        page.unroute(fail_pattern)
        while expected_read < total:
            more.click()
            expected_read = min(expected_read + 50, total)
            expect(historic).to_contain_text(f'已读取去重 {expected_read} 只', timeout=30000)
            for key in ('quant', 'matches'):
                expect(counts[key]).to_contain_text(f'已读取 {expected_read} / {total} 只已核实命中')
        expect(more).to_be_hidden()
        union = set()
        per_pool = {}
        for key, pages_read in pages_by_pool.items():
            assert sorted(pages_read) == list(range(0, total, 50))
            items = []
            for offset in sorted(pages_read):
                batch = pages_read[offset]
                assert batch['snapshotId'] == snapshot and batch['totalScanned'] == evaluated
                assert batch['historicalOnly'] is True and batch['fullMarketVerified'] is False
                items.extend(row['code'] for row in batch['items'])
            assert len(items) == len(set(items)) == total
            union.update(items)
            per_pool[key] = items
        assert per_pool['quant'] == per_pool['matches'] and len(union) == total
        final_code = per_pool['matches'][-1]
        page.get_by_role('searchbox', name='筛选全部候选').fill(final_code)
        expect(historic.locator(f'[data-aggregate-code="{final_code}"]')).to_have_count(1)
        expect(historic.get_by_text('量化发现', exact=True)).to_be_visible()
        expect(historic.get_by_text('全部命中', exact=True)).to_be_visible()
        expect(historic).not_to_contain_text('价格未知')
        expect(historic).to_contain_text('腾讯' if '腾讯' in historic.inner_text() else 'tencent')
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
        seen = {path for method, path in requests if path in PATHS.values() and method == 'GET'}
        # The original state response already carries most unavailable pool receipts.
        assert {PATHS['quant'], PATHS['matches']} <= seen <= {PATHS[key] for key in ('quant', 'matches', *absent)}
        assert not [path for method, path in requests if method != 'GET']
        receipts[role] = {'width': page.viewport_size['width'], 'pools': {key: loc.inner_text() for key, loc in counts.items()},
                          'unique': len(union), 'pagesPerPool': len(pages_by_pool['matches']),
                          'lastSample': final_code, 'networkFailureRetainedAndRetried': True,
                          'privateEndpointsRead': sorted(seen.intersection(PATHS[key] for key in ('wash', 'preseal', 'shortline')))}
        print(role, total, 'unique, seven status receipts', flush=True)
    return {'C03': {'day': day, 'snapshotId': snapshot, 'evaluated': evaluated, 'matched': total,
                    'roles': receipts, 'scope': '同批真实收盘复算；五个盘中池仍缺归档'}}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('quotes', 'observations', 'breadth', 'report'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    assert os.environ.get('V6_CLOSE_HISTORY_DIR') and not args.report.exists()
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as directory:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(directory), args.quotes.resolve(), args.observations.resolve(),
                                   args.breadth.resolve(), port)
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
                result = verify(browser, base, password)
                browser.close()
            with args.report.open('x') as output:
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
