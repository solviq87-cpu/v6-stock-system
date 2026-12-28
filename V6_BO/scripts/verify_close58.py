"""Validate RT008 with an archived close report and two disposable sessions."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair

HERE = Path(__file__).resolve().parent


def verify(browser, base, password):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base + '/api/close-review-evidence'
    source = Path(os.environ['V6_REVIEW_POOL_FILE']).read_bytes()
    original = json.loads(source)['result']
    day = original['day']
    sealed, broken = [original[key]['records'] for key in ['sealed', 'broken']]
    rate = len(sealed) / (len(sealed) + len(broken))
    assert original['sealRate'] == rate and original['poolPair']['compatible']
    ratio = f'{rate*100:.1f}%'
    malformed = ['list=1&list=1', 'date=' + day + '&date=' + day, 'view=wrong', 'list=2',
                 'list=1&view=paired', 'list=1&date=' + day, 'retained=0', 'day=' + day,
                 'view=paired&date=' + day, 'retained=1&view=relay']
    anonymous = browser.new_context(service_workers='block')
    for query in ['?list=1', '?date=' + day]:
        denied = anonymous.request.get(url + query, headers=origin).json()
        assert denied.get('locked') and 'result' not in denied
    anonymous.close()
    roles = {}
    for role, credential, page in [('edit', token, editor), ('view', visitor, viewer)]:
        auth = dict(origin, Authorization='Bearer ' + credential)
        for query in malformed:
            r = page.request.get(url + '?' + query, headers=auth)
            assert r.status == 400 and 'result' not in r.json(), query
        assert page.request.post(url, data={}, headers=auth).status == 405
        for date in ['2099-01-01', '2026-02-30', '2000-01-01']:
            assert page.request.get(url + '?date=' + date, headers=auth).status == 404
        days = page.request.get(url + '?list=1', headers=auth)
        assert day in days.json()['archivedDays'] and 'no-store' in days.headers['cache-control']
        detail = page.request.get(url + '?date=' + day + '&retained=1', headers=auth)
        assert 'no-store' in detail.headers['cache-control']
        record = detail.json()['result']
        for key in ['sealed', 'broken']:
            assert record[key]['records'] == original[key]['records']
        assert record['day'] == day and record['sealRate'] == rate
        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        page.set_default_timeout(15000)
        lost = set()

        def block(route):
            addr = route.request.url
            if not addr.startswith(base + '/'):
                return route.abort()
            if addr.startswith(url + '?'):
                lost.add('calendar' if '?list=' in addr else 'detail')
                return route.abort('connectionreset')
            route.continue_()

        page.route('**/*', block)
        page.goto(base + '/nova/index.html#/pulse/review', wait_until='domcontentloaded')
        review = page.locator('[data-close-review]')
        status = review.locator('.fy-close-status')
        expect(status).to_contain_text('交易日列表连接中断', timeout=15000)
        assert 'calendar' in lost
        page.unroute('**/*', block)
        page.route('**/*', lambda route: route.continue_() if route.request.url.startswith(base + '/') else route.abort())
        with page.expect_response(url + '?list=1') as res:
            page.evaluate("window.dispatchEvent(new Event('online'))")
        assert res.value.json()['ok']
        expect(status).not_to_contain_text('交易日列表连接中断')
        if days.json()['latestDay'] != day:
            review.get_by_label('复盘交易日').select_option(day)
        expect(status).to_contain_text(day)
        kpi = review.locator('.fy-close-kpi').filter(has_text='封板率')
        expect(kpi).to_contain_text(ratio, timeout=15000)
        expect(kpi).to_contain_text('东方财富')
        path = url + '?date=' + day
        page.route(path, lambda route: route.abort('connectionreset'))
        refresh = review.get_by_role('button', name='刷新复盘', exact=True)
        refresh.click()
        expect(status).to_contain_text('沿用该日收盘回执', timeout=10000)
        expect(kpi).to_contain_text(ratio)
        page.unroute(path)
        start = time.monotonic()
        with page.expect_response(path) as reply:
            page.evaluate("window.dispatchEvent(new Event('online'))")
        elapsed = round((time.monotonic() - start)*1000)
        assert elapsed < 5000 and reply.value.status == 200
        after = reply.value.json()['result']
        assert after['day'] == day and after['sealRate'] == rate
        expect(status).not_to_contain_text('沿用该日收盘回执')
        expect(kpi).to_contain_text(ratio)
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
        roles[role] = dict(width=page.viewport_size['width'], listRecovered=True, receiptRetained=True,
                           detailRecoveredMs=elapsed, noStore=True, malformedRejected=len(malformed),
                           wrongMethod=405, invalidDatesRejected=3, rendered=kpi.inner_text())
        print(role, roles[role], flush=True)
        page.close()
    return dict(day=day, archiveSha256=hashlib.sha256(source).hexdigest(), anonymousLocked=True,
                receivedAt=original['receivedAt'], sealed=len(sealed), broken=len(broken),
                sealRate=rate, roles=roles, scope='历史收盘公开数据，未在只读端开放编辑工作台')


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
