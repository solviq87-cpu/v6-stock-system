"""FN102. Compare native capacity readouts with retained Tencent cache files."""
from pathlib import Path
import json
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair
from verify_cache58 import CODES


def check(browser, base, password, root, history):
    editor, _, token, visitor, origin, headers = local_pair(browser, base, password)
    endpoint = base + '/api/research/capabilities'
    archive = root / 'data' / 'research-kline-cache'
    for who in [origin, dict(origin, Authorization='Bearer ' + visitor)]:
        assert editor.request.get(endpoint, headers=who).json().get('locked')
    assert editor.request.post(endpoint, headers=headers, data={}).status == 405
    assert not archive.exists()
    events = root / 'wash-events'
    events.write_text('')
    for code in CODES:
        raw = editor.request.get(base+'/api/kline', params={'code':code,'n':60}, headers=headers).json()
        assert raw['ok'] and raw['dataQuality']['receivedAt'] == history[code]['receivedAt']
    report = dict(scope='FN102 temporary server using retained Tencent histories', denied=['anonymous','viewer'],
                  wrongMethod=405, browser=[])
    for width in [1440,390]:
        for role, key in [('view', visitor), ('edit', token)]:
            print(width,role,flush=True)
            page = browser.new_page(service_workers='block', viewport=dict(width=width,height=960),
                                    has_touch=width==390, is_mobile=width==390)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+
                                 ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            reads = []
            page.on('request',lambda r:reads.append(r.method) if r.url==endpoint else None)
            page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
            expect(page.locator('main')).to_be_visible()
            cache = page.locator('[data-research-workspace="backtest"] .fy-signal-research-bench').filter(
                has=page.get_by_role('heading',name='服务端历史库',exact=True))
            output = cache.locator('.fy-signal-research-output')
            control = cache.get_by_role('button', name='读取数据能力', exact=True)
            if role=='view':
                if control.count():
                    expect(control).to_be_disabled()
                assert not reads
                report['browser'].append(dict(width=width,role=role,requests=reads))
                page.close()
                continue

            heading = output.get_by_role('heading',name='研究容量',exact=True)
            expect(heading).to_be_visible(timeout=20000)
            invalidations = []

            def read(count, retry=True):
                with page.expect_response(lambda r:r.url==endpoint) as response:
                    control.click()
                reply = response.value
                data = reply.json()
                assert reply.status==200 and data['ok'] and 'no-store' in reply.headers['cache-control']
                assert data['diskKlineCountAtMost100']==count and data['memoryKlineCount']==len(CODES), data
                assert bool(data['diskError'])==(count is None) and str(root) not in reply.text()
                assert data['verifiedLive'] is False
                expect(control).to_be_enabled()
                if retry and '证据变化' in cache.locator('.fy-signal-result-scope').inner_text():
                    invalidations.append(count)
                    return read(count, False)
                expect(heading).to_be_visible()
                expect(output.locator('dd')).to_have_text(['2',str(count) if count is not None else '未知']+
                    ['是']*5+['否']*2)
                expect(output).to_contain_text(data['note'])
                return data

            if not archive.exists():
                report['initial'] = read(0)
                assert not archive.exists()
                result = editor.request.post(base+'/api/research/disk-save',headers=headers,data=dict(codes=CODES)).json()
                assert result['ok'] and not result['skipped']
                report['source'] = result['saved']
            packets = {f.name:f.read_bytes() for f in archive.glob('*.json')}
            assert len(packets)==2
            for code in CODES:
                assert json.loads(packets[code+'.json'])['payload']['rows']==history[code]['rows']
            full = read(2)
            page.route(endpoint,lambda r:r.abort('connectionreset'),times=1)
            control.click()
            expect(control).to_be_enabled()
            expect(cache.locator('.fy-signal-result-scope')).to_contain_text('仅保留此前结果')
            held = archive.rename(root/'held')
            try:
                archive.write_text('directory unavailable')
                failed = read(None)
                expect(cache.locator('output')).to_contain_text('目录不可读')
                assert archive.read_text()=='directory unavailable'
            finally:
                archive.unlink()
                held.rename(archive)
            assert read(2)==full
            assert packets=={f.name:f.read_bytes() for f in archive.glob('*.json')}
            assert all(method=='GET' for method in reads)
            report['browser'].append(dict(width=width,role=role,requests=reads,full=full,
                                          diskUnavailable=failed,connectionLossMarked=True,recovered=True,invalidatedReads=invalidations))
            page.close()
    assert not events.read_text()
    report['pushCalls']=0
    return report


def main():
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as temp:
        root=Path(temp)
        (root/'.kline_cache').mkdir()
        history={}
        for code in CODES:
            file=Path(sys.argv[1])/(code+'.json')
            shutil.copy(file,root/'.kline_cache')
            history[code]=json.loads(file.read_text())
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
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
                result = check(browser, base, password, root, history)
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
