"""RT025. Isolated original historical signal replay and lost-reply recovery."""
import argparse
import hashlib
import json
from pathlib import Path
import runpy
import shutil
import socket
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_learning51 import SCRIPTS, STATUS, select_records
from verify_wash55 import local_pair


def verify(browser, base, password, directory, original, history):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    path = directory / 'stats.json'
    events = directory / 'wash-events'
    events.write_text('')
    url = base + STATUS
    entry = base + '/nova/index.html#/lab/learning'

    def digest():
        return hashlib.sha256(path.read_bytes()).hexdigest()

    def read():
        response = editor.request.get(url, headers=headers)
        assert 'no-store' in response.headers['cache-control'] and response.json()['ok']
        return response.json()['status']

    before = digest()
    first = read()
    assert first['counts']['total'] == first['counts']['backtest'] == 2
    assert first['counts']['matured'] == 0
    denied = []
    for role, auth in [('anonymous', origin), ('viewer', dict(origin, Authorization='Bearer ' + visitor))]:
        for method in ['GET', 'POST']:
            response = editor.request.fetch(url, method=method, headers=auth,
                                            data={'force': True} if method == 'POST' else None)
            body = response.json()
            assert body.get('ok') is not True and body.get('locked') and 'status' not in body, (role, response.status, list(body))
            denied.append([role, method])
    rejected = []
    for query, payload in [('?unknown=1', None), ('?force=1', None), ('?seed=1', {'force': True}),
                           ('', {'force': True, 'seed': True}), ('', {'limit': 2}),
                           ('', {'force': True, 'limit': 61}), ('', {'force': True, 'limit': 1.5})]:
        response = editor.request.fetch(url + query, method='POST' if payload else 'GET',
                                        headers=headers, data=payload)
        assert response.json()['ok'] is False and 'status' not in response.json()
        rejected.append(dict(query=query, body=payload, http=response.status))
    assert first['operation'] == read()['operation'] and before == digest()
    receipts = []
    for width in [1440, 390]:
        for role, key in [('view', visitor), ('edit', token)]:
            page = browser.new_page(service_workers='block', viewport={'width': width, 'height': 960},
                                    has_touch=width == 390, is_mobile=width == 390)
            page.set_default_timeout(30000)
            page.add_init_script("localStorage.setItem('qd_device'," + json.dumps(key) +
                                 ");localStorage.setItem('qd_role'," + json.dumps(role) + ")")
            page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base + '/') else r.abort())
            before = digest()
            posts = []
            page.on('request', lambda r: posts.append(r.method) if r.url == url and r.method == 'POST' else None)
            page.goto(entry, wait_until='domcontentloaded')
            progress = page.get_by_role('button', name='已有学习进度', exact=True)
            run = page.get_by_role('button', name='处理已到期证据', exact=True)
            get = page.get_by_role('button', name='读取学习进度', exact=True)
            if role == 'view':
                expect(page.locator('main')).to_be_visible()
                if progress.count():
                    progress.click()
                    expect(run).to_be_disabled()
                    expect(get).to_be_disabled()
                assert not posts and before == digest()
                receipts.append(dict(width=width, role=role, posts=0, privateActionAvailable=False))
                page.close()
                continue

            progress.click()
            panel = page.locator('.fy-signal-research-bench').filter(has=run)
            with page.expect_response(lambda r: r.url == url and r.request.method == 'GET') as read_reply:
                get.click()
            assert read_reply.value.json()['status']['counts'] == first['counts']
            expect(panel.get_by_text('总记录', exact=True)).to_be_visible()
            assert before == digest()
            accepted = []

            def interrupt(route):
                if route.request.method != 'POST':
                    route.continue_()
                    return
                reply = route.fetch()
                data = reply.json()
                assert data['ok'] and not data['status']['operation']['newOutcomes']
                accepted.append(data['ran'])
                route.abort('connectionreset')

            page.route(url, interrupt)
            page.once('dialog', lambda d: d.accept())
            with page.expect_response(lambda r: r.url == url and r.request.method == 'GET') as recovered:
                run.click()
            expect(panel.get_by_text('本次处理回执未确认，已重新读取后台进度，未自动重试。', exact=True)).to_be_visible()
            assert posts == ['POST'] and len(accepted) == 1
            assert recovered.value.json()['status']['operation']['state'] == 'success'
            expected = 2 if width == 1440 else 0
            assert accepted[0] == dict(pending=expected, attempted=0, fetched=0, resolved=expected)
            page.unroute(url, interrupt)
            committed = digest()
            assert (before != committed) == bool(expected)
            page.once('dialog', lambda d: d.accept())
            with page.expect_response(lambda r: r.url == url and r.request.method == 'POST') as retry:
                run.click()
            assert retry.value.json()['ran'] == dict(pending=0, attempted=0, fetched=0, resolved=0)
            expect(panel.get_by_text('当前没有到期证据，未新增成熟标签', exact=True)).to_be_visible()
            assert posts == ['POST', 'POST'] and digest() == committed
            receipts.append(dict(width=width, role=role, lostReply=accepted[0], autoReplay=0,
                                 recoveredByGet=True, explicitRetryUnchanged=True))
            page.close()

    stored = json.loads(path.read_text())['signals']
    bars = {row['date']: row for row in json.loads(history.read_text())['rows']}
    assert len(stored) == 2 and not events.read_text()
    proof = []
    for row, source in zip(stored, original):
        assert row['hist'] is True and row['date'] == source['date'] and row['code'] == '002077'
        target = row['nd']['integrity']['targetDate']
        day = source['nd'].get('integrity', {}).get('targetDate') or source['nd']['date']
        assert target.replace('-', '') == day.replace('-', '')
        start, close = bars[row['date']]['close'], bars[target]['close']
        assert row['nd']['closeGain'] == round((close - start) / start * 100, 2)
        proof.append(dict(code=row['code'], signal=row['date'], target=target, closeGain=row['nd']['closeGain']))
    return dict(route=STATUS, scope='disposable only, historical backtest copies, original target labels removed in temp',
                denied=denied, rejected=rejected, noRejectedMutation=True, browser=receipts,
                inputDigest=hashlib.sha256(history.read_bytes()).hexdigest(), outcomes=proof,
                pushCalls=0, liveMatured=read()['counts']['matured'])


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ['stats', 'history', 'output']:
        parser.add_argument('--' + name, required=True, type=Path)
    args = parser.parse_args()
    raw = select_records(args.stats)
    launch = runpy.run_path(str(SCRIPTS / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        directory = Path(temp)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        replay = [{k: x for k, x in row.items() if k != 'nd'} for row in raw]
        (directory / 'stats.json').write_text(json.dumps({'signals': replay, 'scoreThreshold': 75}))
        (directory / '.kline_cache').mkdir()
        shutil.copy(args.history, directory / '.kline_cache' / '002077.json')
        base = f'http://127.0.0.1:{port}'
        process, password = launch(directory, None, None, None, port, measure_wash=True)
        try:
            for _ in range(120):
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
                evidence = verify(browser, base, password, directory, raw, args.history)
                browser.close()
            with args.output.open('x') as out:
                json.dump(evidence, out, ensure_ascii=False, indent=2)
                out.write('\n')
        finally:
            process.terminate()
            process.wait(timeout=20)


if __name__ == '__main__':
    main()
