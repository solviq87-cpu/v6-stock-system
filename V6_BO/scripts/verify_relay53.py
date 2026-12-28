"""Read the original relay pages against retained East Money pools and Tencent closing quotes."""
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
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

HERE = Path(__file__).resolve().parent


def verify(browser, base, password):
    editor = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
    viewer = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                              has_touch=True, is_mobile=True)
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        return editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()

    token = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_RELAY_EDITOR'})['token']
    headers = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    assert post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, headers)['ok']
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_RELAY_VIEWER'})
    assert pending['pending']
    assert post('pending-approve', {'req': pending['req'], 'allow': True}, headers)['ok']
    visitor = viewer.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()['token']
    report = json.loads(Path(os.environ['V6_REVIEW_POOL_FILE']).read_text())['result']
    day = report['day']
    original = {row['symbol']: row for row in report['sealed']['records']}
    url = base + '/api/close-review-evidence?view=relay&retained=1&date=' + day
    anonymous = browser.new_context(service_workers='block')
    denial = anonymous.request.get(url, headers=origin).json()
    assert denial.get('locked') and 'result' not in denial
    anonymous.close()
    roles = {}
    for role, credential, page in [('edit', token, editor), ('view', visitor, viewer)]:
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        auth = dict(origin, Authorization='Bearer ' + credential)
        assert page.request.post(url, headers=auth, data={}).status == 405
        assert page.request.get(url + '&date=' + day, headers=auth).status == 400
        assert page.request.get(url + '&view=paired', headers=auth).status == 400
        invalid_day = '2099-01-01'
        assert page.request.get(url.replace(day, invalid_day), headers=auth).json().get('ok') is False
        response = page.request.get(url, headers=auth)
        assert 'no-store' in response.headers['cache-control']
        data = response.json()['result']
        assert data['day'] == day and data['source'] == 'eastmoney+tencent'
        assert data['poolReceivedAt'] == report['poolPair']['originalPairReceivedAt']
        assert data['excludedBroken'] == report['broken']['totalCount']
        assert not any(data[k] for k in ('canTrade', 'canNotify', 'decisionUsable', 'intradayTimeVerified', 'fullMarketVerified'))
        assert len(original) == data['sealed'] == len(data['items']) > 0 and data['unknownLevel'] == 0
        for x in data['items']:
            row = original[x['code']]
            assert x['level'] == row['consecutiveLimits'] and x['price'] == row['price']
            assert x['breakCount'] == row['breakCount'] and x['industry'] == row['industry']
        widths = page.viewport_size['width']
        cases = {}
        page.set_default_timeout(15000)
        for number, key, title, level in [
            ('POOL05', 'relay-first', '首板收盘记录', 1),
            ('POOL06', 'relay-second', '二板收盘记录', 2),
            ('POOL07', 'relay-next', '连板收盘记录', None),
        ]:
            page.goto(base + '/nova/index.html#/opportunities/' + key)
            panel = page.get_by_role('region', name=title, exact=True)
            with page.expect_response(lambda r: r.url == url) as event:
                panel.get_by_role('button', name='核对' + title, exact=True).click()
            assert event.value.json()['result'] == data
            expect(panel).to_contain_text(day + ' · 东财封板 ' + str(data['sealed']))
            expected = [x for x in data['items'] if x['level'] == level] if level else [x for x in data['items'] if x['level'] >= 2]
            assert expected
            panel.locator('summary').click()
            rows = panel.locator('[data-relay-close-code]')
            expect(rows).to_have_count(len(expected))
            assert rows.evaluate_all("nodes => nodes.map(node => node.dataset.relayCloseCode)") == [x['code'] for x in expected]
            sample = next((x for x in expected if x['breakCount'] > 0), expected[0])
            sample_row = panel.locator('[data-relay-close-code="' + sample['code'] + '"]')
            expect(sample_row).to_contain_text(str(sample['level']) + ' 板')
            expect(sample_row).to_contain_text(str(sample['price']))
            if sample['breakCount']:
                expect(sample_row).to_contain_text('东财报开板 ' + str(sample['breakCount']) + ' 次')
            if role == 'view':
                expect(page.get_by_text('此卡片需要管理者身份' if level else '该观察池需要开发者权限', exact=True)).to_be_visible()
            page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
            cases[number] = {'rows': len(expected), 'sample': {k: sample[k] for k in
                ('code', 'level', 'price', 'breakCount', 'quoteAt', 'receivedAt')}}
        roles[role] = {'width': widths, 'pools': cases}
    return {'day': day, 'source': data['source'], 'poolReceivedAt': data['poolReceivedAt'],
            'sealedByLevel': data['counts'], 'excludedBroken': data['excludedBroken'], 'unknownLevel': data['unknownLevel'],
            'roles': roles, 'anonymousDenied': True, 'sideEffects': 'only disposable session setup',
            'scope': '原东财板位和腾讯收盘价的历史核对；实时策略冻结仍待验'}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('quotes', 'observations', 'breadth', 'report'):
        parser.add_argument(name, type=Path)
    args = parser.parse_args()
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(Path(temp), args.quotes.resolve(), args.observations.resolve(),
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
