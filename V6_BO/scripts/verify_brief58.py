"""Check RT011 with original account projections on a clean local install."""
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


def check(browser, base, password, root):
    expect.set_options(timeout=25000)
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base + '/api/decision-center/account-summary'
    entry = base + '/nova/index.html#/pulse/overview'
    events = root/'wash-events'
    events.write_text('')
    account = '.fy-brief-accounts'
    retry = '重新读取账户摘要'
    for auth in (origin, dict(origin, Authorization='Bearer '+visitor)):
        denied = viewer.request.get(url, headers=auth).json()
        assert denied['locked'] and 'summary' not in denied
    for query, method, status in [('?accountId=pre', 'GET', 400), ('?role=edit&role=view', 'GET', 400),
                                  ('', 'POST', 405)]:
        response = editor.request.fetch(url+query, headers=headers, method=method)
        assert response.status == status and 'summary' not in response.json()
        assert 'no-store' in response.headers['cache-control']
    def open_page(page, role, key):
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.set_default_timeout(20000)
        page.route('**/*', lambda r: r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(entry, wait_until='domcontentloaded')
        return page.locator(account)

    viewer_calls = []
    viewer.on('request', lambda req: viewer_calls.append(req.url) if req.url.startswith(url) else None)
    restricted = open_page(viewer, 'view', visitor)
    expect(restricted).to_contain_text('仅编辑可见')
    expect(restricted.get_by_role('button', name=retry)).to_have_count(0)
    assert viewer_calls == []
    viewer.close()
    receipts = {}
    for width in (1440, 390):
        page = browser.new_page(service_workers='block', viewport=dict(width=width, height=930),
                                has_touch=width==390, is_mobile=width==390)
        calls = []
        page.on('request', lambda req: calls.append(req.method) if req.url.startswith(url) else None)
        page.route(url, lambda r: r.abort('connectionreset'), times=1)
        section = open_page(page, 'edit', token)
        expect(section).to_contain_text('原档案无法读取')
        expect(section).not_to_contain_text('现存 0 条')
        reload_button = section.get_by_role('button', name=retry)
        with page.expect_response(url) as original:
            reload_button.click()
        response = original.value
        assert response.status == 200 and 'no-store' in response.headers['cache-control']
        data = response.json()
        assert data['ok'] and data['summary']['schemaVersion'] == 1
        summary = data['summary']
        states = {k:summary[k]['state'] for k in ['positions', 'pool', 'pre', 'notice']}
        assert set(states.values()) == {'empty'}, states
        assert summary['positions']['open'] == summary['pool']['count'] == summary['pre']['count'] == summary['notice']['window'] == 0
        assert summary['notice']['deviceReceivedAt'] is None and summary['notice']['readAt'] is None
        for label in ['0 个持仓期', '现存 0 条', '最近 0 条助理状态']:
            expect(section).to_contain_text(label)
        expect(section).not_to_contain_text('原档案无法读取')
        expect(reload_button).to_be_hidden()
        assert calls == ['GET', 'GET'], calls
        receipts[width] = dict(states=states, calls=calls, asOf=summary['asOf'], privateNoStore=True,
                               emptyConfirmedAfterRetry=True, deviceReceiptUnknown=True)
        print(width,calls,states,flush=True)
        page.close()
    assert not events.read_text()
    return dict(scope='isolated clean installation, no external accounts', anonymousAndViewerDenied=True,
                viewerPrivateRequests=0, rejectedRequests=[400,400,405], widths=receipts, pushCalls=0)


def main(verify=check, prepare=None):
    HERE=Path(__file__).resolve().parent
    launch = runpy.run_path(str(HERE / 'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as temp:
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        if prepare:
            launch = prepare(launch)
        process, password = launch(Path(temp), None, None, None, port, measure_wash=True)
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
                result = verify(browser, base, password, Path(temp))
                browser.close()
            with Path(sys.argv[1]).open('x') as output:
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
