"""Check wash pool reads, selector changes, retry and role boundaries in a disposable instance."""
import argparse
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


def local_pair(browser, base, password, *, devices=None):
    editor = browser.new_page(service_workers='block', viewport={'width': 1440, 'height': 900})
    viewer = browser.new_page(service_workers='block', viewport={'width': 390, 'height': 900},
                              has_touch=True, is_mobile=True)
    origin = {'Origin': base}

    def post(path, data, headers=origin):
        return editor.request.post(base + '/api/lock/' + path, data=data, headers=headers).json()

    authorized = post('unlock', {'role': 'edit', 'password': password, 'fp': 'FAYO_WASH_EDITOR'})
    token = authorized['token']
    headers = dict(origin, Authorization='Bearer ' + token)
    view_password = secrets.token_hex(24)
    assert post('setup', {'role': 'view', 'password': view_password, 'currentPassword': password}, headers)['ok']
    pending = post('unlock', {'role': 'view', 'password': view_password, 'fp': 'FAYO_WASH_VIEWER'})
    assert pending['pending']
    assert post('pending-approve', {'req': pending['req'], 'allow': True}, headers)['ok']
    granted = viewer.request.get(base + '/api/lock/pending-status?req=' + pending['req'], headers=origin).json()
    visitor = granted['token']
    if devices is not None:
        devices.update(edit=authorized['deviceToken'],view=visitor)
    return editor,viewer,token,visitor,origin,headers


def verify(browser, base, password, events):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/wash-trend'
    entry=base+'/nova/index.html#/opportunities/wash'
    view_headers=dict(origin,Authorization='Bearer '+visitor)
    events.write_text('')
    for page,role,cred in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(cred)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.set_default_timeout(14000)
        page.route('**/*',lambda r: r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    for method in ('GET','POST'):
        response=viewer.request.fetch(url,method=method,headers=view_headers)
        denied=response.json()
        assert denied.get('locked') and 'items' not in denied
    viewer.goto(entry)
    expect(viewer.get_by_text('该观察池需要开发者权限',exact=True)).to_be_visible()
    receipts=[]
    def is_read(response):
        return response.url.startswith(url+'?') and 'publishedOnly=1' in response.url
    def read(action):
        with editor.expect_response(is_read) as response:
            action()
        result=response.value
        data=result.json()
        assert result.request.method=='GET' and 'no-store' in result.headers['cache-control']
        assert data['marketFrozen'] and data['freezeUnavailable'] and data['snapshotDay'] is None
        assert data['items']==[] and data.get('count') is None and data['canNotify'] is False
        receipts.append(data['board'])
    # The initial all-board close card is supplied by /api/state.
    editor.goto(entry)
    expect(editor.locator('main')).to_contain_text('尚无该日策略归档',timeout=25000)
    state=editor.request.get(base+'/api/state',headers=headers).json()
    card=state['closeSession']['cards']['wash']
    assert card['freezeUnavailable'] and not card['items'] and card.get('count') is None
    receipts.append('all')
    expect(editor.get_by_text('洗盘观察',exact=True).first).to_be_attached()
    board=editor.get_by_label('市场范围',exact=True)
    for target in ('main','gem'):
        read(lambda: board.select_option(target))
    read(lambda: editor.get_by_role('button',name='读取最新结果',exact=True).click())
    assert receipts==['all','main','gem','gem'],receipts
    expect(editor.locator('main')).to_contain_text('尚无该日策略归档')
    detail=editor.locator('[data-pool-receipt=wash]')
    detail.locator('summary').click()
    for text in ['接口报告数量 待核验','归档缺失 是','保留快照 否','收盘冻结 是','范围回退 否','本池尚无盘中归档']:
        expect(detail).to_contain_text(text)
    expect(editor.get_by_role('button',name='盘中重算本池')).to_be_disabled()
    expect(viewer.get_by_role('button',name='盘中重算本池')).to_have_count(0)
    for query in ['?max=0','?board=x','?board=all&board=gem','?max=1&max=2']:
        assert editor.request.get(url+query,headers=headers).status==400
    assert editor.request.post(url+'/published',headers=headers).status==405
    assert editor.request.post(url+'?archiveOnly=1',headers=headers).status==400
    for suffix in ['', '?force=1','?archiveOnly=1','/published']:
        result=editor.request.get(url+suffix,headers=headers)
        assert result.json()['freezeUnavailable'] and 'no-store' in result.headers['cache-control']
    closed={}
    for endpoint in ['quant-picks','auction-resonance','intraday-strong','wash-trend']:
        uri=base+'/api/'+endpoint+'?board=all&max=30'
        assert viewer.request.post(uri,headers=view_headers,data={}).json().get('locked')
        reply=editor.request.post(uri,headers=headers,data={}).json()
        assert reply['marketFrozen'] and reply['freezeUnavailable'] and reply.get('count') is None
        assert not reply['snapshotRetained'] and not reply.get('snapshotDay') and reply['items']==[]
        closed[endpoint]={k:reply[k] for k in ('board','marketFrozen','freezeUnavailable','snapshotRetained','snapshotDay','note','boardFallback')}
    assert not events.read_text(),events.read_text()
    return dict(scope='closed session, no retained wash archive, isolated loopback, counters after login',
                boards=receipts,closedPost=closed,editorRecomputeDisabled=True,viewDenied=['GET','POST'],badSelectors=4,archivePostRejected=True,
                publishedPostRejected=True,readsAfterRejection=4,unknownCount=True,
                washTrendScanCalls=0,pushAllCalls=0,roles={'edit':1440,'view':390})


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
                                   args.breadth.resolve(), port, measure_wash=True)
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
                result = verify(browser, base, password, Path(temp)/"wash-events")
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
