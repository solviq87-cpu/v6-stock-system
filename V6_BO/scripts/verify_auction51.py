"""Check RT004 and its original auction-pool link using an isolated local server."""
import argparse
from hashlib import sha256
import json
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
PUBLIC_RECEIPT = HERE.parents[1] / 'docs/validation/fayo-product-closure-20261202/opening-prints.json'


def verify(browser, base, password, directory):
    historic = json.loads(PUBLIC_RECEIPT.read_text())
    opening = next(row['confirmedOpening'] for row in historic['results'] if row['confirmedOpening'])
    day, code = opening['day'], opening['code']
    editor = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
    viewer = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                              has_touch=True, is_mobile=True)
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        return editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()

    token = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_AUCTION_EDITOR'})['token']
    headers = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    assert post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, headers)['ok']
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_AUCTION_VIEWER'})
    assert pending['pending']
    assert post('pending-approve', {'req': pending['req'], 'allow': True}, headers)['ok']
    visitor = viewer.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()['token']
    url = base + '/api/auction-review?code=' + code + '&date=' + day
    archive = directory / 'auction_log.json'
    durable = directory / 'durable' / 'auction_log.json'
    cache = directory / '.kline_cache'
    protected = (archive, durable)

    def record(path):
        return sha256(path.read_bytes()).hexdigest() if path.exists() else None

    def cache_state():
        return sorted((str(path.relative_to(cache)), record(path)) for path in cache.rglob('*') if path.is_file())

    initial_cache = cache_state()
    initial = [record(path) for path in protected]
    assert initial == [None, None]
    anonymous_context = browser.new_context(service_workers='block')
    anonymous = anonymous_context.request.get(url, headers=origin)
    anonymous_status = anonymous.status
    lock = anonymous.json()
    assert anonymous_status in (200, 401) and lock.get('locked') is True and lock.get('needPassword') is True
    assert {'signal', 'outcome', 'sigDay'}.isdisjoint(lock)
    anonymous_context.close()
    cases = {}
    for role, credential, page in [('edit', token, editor), ('view', visitor, viewer)]:
        auth = dict(origin, Authorization='Bearer ' + credential)
        request = page.request
        assert request.post(url, headers=auth, data={}).status == 405
        wrong = ['&code=600000', '&date=' + day, '&_=' + '1' * 13 + '&_=' + '1' * 13,
                 '&_=no', '&token=other', '&unexpected=1']
        for suffix in wrong:
            failure = request.get(url + suffix, headers=auth)
            assert failure.status == 200, (suffix and suffix.split('=')[0], failure.status)
            assert failure.json().get('ok') is False
        for date in ['2026-02-30', '2026-12-05', '2099-01-01']:
            failure = request.get(url.replace(day, date), headers=auth)
            assert failure.ok and failure.json().get('ok') is False

        def missing(response):
            assert response.ok and 'no-store' in response.headers['cache-control']
            result = response.json()
            assert result.get('ok') is False and result.get('status') == 'archive-unavailable'
            assert result.get('code') == code and result.get('date') == day.replace('-', '')
            assert {'signal', 'outcome', 'sigDay'}.isdisjoint(result)
            return result['error']

        missing_message = missing(request.get(url + '&_=' + str(int(time.time() * 1000)), headers=auth))
        assert [record(path) for path in protected] == initial
        archive.write_text('{damaged', encoding='utf-8')
        corrupted_digest = record(archive)
        bad = request.get(url, headers=auth)
        assert bad.json().get('ok') is False and bad.json().get('status') != 'archive-unavailable'
        assert record(archive) == corrupted_digest and not durable.exists()
        durable.parent.mkdir(exist_ok=True)
        durable.write_text('[]', encoding='utf-8')
        partial = request.get(url, headers=auth).json()
        assert partial.get('status') == 'archive-incomplete'
        assert record(archive) == corrupted_digest and durable.read_text() == '[]'
        archive.unlink()
        durable.unlink()
        assert missing(request.get(url, headers=auth)) == missing_message

        page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(credential)
                             + ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
        page.goto(base + '/nova/index.html#/opportunities/auction')
        expect(page.get_by_role('heading', name='竞价引力', exact=True)).to_be_visible()
        page.get_by_role('button', name='查看竞价复盘', exact=True).click()
        page.get_by_label('股票代码').fill(code)
        page.get_by_label('交易日').fill(day)
        with page.expect_response(lambda response: '/api/auction-review?' in response.url) as queried:
            page.get_by_role('button', name='读取竞价复盘', exact=True).click()
        missing(queried.value)
        expect(page.get_by_text(missing_message, exact=True)).to_be_visible()
        page.get_by_role('button', name='读取最近竞价流水', exact=True).click()
        expect(page.get_by_text('尚未取得可核对的竞价信号留档。', exact=True)).to_be_visible()
        page.wait_for_function('document.documentElement.scrollWidth <= innerWidth')
        cases[role] = {'width': page.viewport_size['width'], 'nativePoolLink': True, 'invalidSelectors': 9,
                       'wrongMethod': 405, 'corruptionRejection': bad.status, 'retryRecovered': True,
                       'explicitMissingHistory': True, 'noArchiveWrites': True}
    assert [record(path) for path in protected] == initial and cache_state() == initial_cache
    return {'RT004': {'anonymous': {'status': anonymous_status, 'locked': True}, 'roles': cases},
            'POOL03': {'originalRoute': '/opportunities/auction', 'frozenNativeSignalAvailable': False,
                       'realHistoricalOpening': opening,
                       'scope': '腾讯 09:25 撮合开盘回执；原策略强势池冻结与次日表现待核'},
            'archiveAndCacheSideEffects': 0}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('report', type=Path)
    args = parser.parse_args()
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process, password = launch(directory, None, None, None, port)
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
                report = verify(browser, base, password, directory)
                browser.close()
            with args.report.open('x') as output:
                json.dump(report, output, ensure_ascii=False, indent=2)
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


if __name__ == '__main__':
    main()
