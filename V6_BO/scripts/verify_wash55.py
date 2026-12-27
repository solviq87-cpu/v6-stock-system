"""Check wash pool reads, selector changes, retry and role boundaries in a disposable instance."""
import argparse
import hashlib
import os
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


class DisposableOwner(str):
    """Temporary password plus independent random device tokens, in memory only."""
    def __repr__(self):
        return '<disposable owner>'


def seed_owner(directory):
    # A new installation in a disposable directory only. Never alter a restored
    # registry. The retired token is a real negative migration test.
    secret = DisposableOwner(secrets.token_hex(24))
    secret.desktop, secret.mobile, secret.retired = [secrets.token_hex(32) for _ in range(3)]
    salt = secrets.token_hex(16)
    def digest(token):
        return hashlib.sha256(token.encode()).hexdigest()
    def password_hash(value):
        return hashlib.scrypt(value.encode(), salt=salt.encode(), n=16384, r=8, p=1, dklen=32).hex()
    now = int(time.time()*1000)
    devices = {digest(token):dict(role='edit', fp=fp, name=fp, ts=now) for token,fp in
               [(secret.desktop,'FAYO_WASH_EDITOR'),(secret.mobile,'FAYO_OWNER_PHONE')]}
    registry = dict(salt=salt, hash=password_hash(secret), devices=devices,
                    view=dict(salt=salt, hash=password_hash(secrets.token_hex(24)),
                              devices={digest(secret.retired):dict(role='view', ts=now)}))
    with (directory/'access.json').open('x') as file:
        os.fchmod(file.fileno(), 0o600)
        json.dump(registry, file)
    return secret


def local_pair(browser, base, password, *, devices=None):
    # Other probes continue to receive the prior token only as a denial probe.
    assert base.startswith('http://127.0.0.1:') and base.rsplit(':',1)[1].isdigit()
    editor = browser.new_page(service_workers='block', viewport={'width':1440,'height':900})
    phone = browser.new_page(service_workers='block', viewport={'width':390,'height':900},
                             has_touch=True, is_mobile=True)
    origin = {'Origin':base}
    def login(page, fp, token):
        response = page.request.post(base+'/api/lock/unlock', data=dict(password=password, role='edit', fp=fp),
                                     headers=dict(origin, Authorization='Bearer '+token), max_redirects=0)
        result = response.json()
        assert response.status == 200 and result.get('ok') and result.get('deviceToken') and result.get('token')
        return result
    authorized = login(editor, 'FAYO_WASH_EDITOR', password.desktop)
    mobile = login(phone, 'FAYO_OWNER_PHONE', password.mobile)
    assert authorized['deviceToken'] != mobile['deviceToken']
    if devices is not None:
        devices.update(edit=authorized['deviceToken'], mobile=mobile['deviceToken'])
    headers = dict(origin, Authorization='Bearer '+authorized['token'])
    return editor,phone,authorized['token'],password.retired,origin,headers


def owner_pair(browser, base, password):
    """Check the retired token separately before returning two owner devices."""
    devices = {}
    desktop,phone,session,retired,origin,headers = local_pair(browser,base,password,devices=devices)
    for path in ('state', 'config', 'lock/devices'):
        response = phone.request.get(base+'/api/'+path,
            headers=dict(origin, Authorization='Bearer '+retired), max_redirects=0)
        denied = response.json()
        assert response.status in (401,403) and denied.get('locked') is True
        assert not set(denied).intersection({'dashboard','items','cfgSet','sessionRole','token','deviceToken'})
    return desktop,phone,session,devices['mobile'],origin,headers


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
    expect(viewer.locator('input[type=password]').first).to_be_visible()
    assert not viewer.evaluate("localStorage.getItem('qd_device')")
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
                washTrendScanCalls=0,pushAllCalls=0,ownerWidth=1440,retiredDeniedWidth=390)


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
