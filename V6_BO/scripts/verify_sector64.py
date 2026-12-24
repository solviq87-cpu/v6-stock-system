"""FN081 and RT081 GET. Isolated archive reads only, no directory collection."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_restore61 import launch, local_pair


def validate(browser, root, base, password):
    editor, _, token, visitor, origin, headers = local_pair(browser, base, password)
    events = root / 'wash-events'
    events.write_text('')
    url = base+'/api/research/public-sectors'
    store = root/'data/public-sector-research'
    assert not store.exists()
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        for query in ['', '?scope=close&day=2026-12-18']:
            assert editor.request.get(url+query,headers=auth).json().get('locked')
    bad = ['?scope=unexpected','?day=2026-12-18','?scope=close','?scope=close&day=bad',
           '?scope=close&day=2026-12-18&day=2026-12-18','?scope=close&scope=close&day=2026-12-18',
           '?scope=close&day=2026-12-18&extra=1']
    for query in bad:
        response=editor.request.get(url+query,headers=headers)
        assert response.status==400 and response.json()['ok'] is False,(query,response.status)
    assert editor.request.put(url,headers=headers).status==405
    deadline=time.monotonic()+180
    while time.monotonic()<deadline:
        state=editor.request.get(base+'/api/state',headers=headers).json()
        if state.get('closeScan',{}).get('sectorLeaders'):break
        time.sleep(1)
    scan=state['closeScan']
    assert scan['sectorLeaders'] and scan['day']=='2026-12-18'
    missing=editor.request.get(url+'?scope=close&day=2026-12-17',headers=headers).json()
    assert not missing['ok'] and 'result' not in missing
    report=dict(scope='GET only; no original Eastmoney catalogue archive',snapshotId=scan['snapshotId'],
                badQuery400=bad,wrongMethod=405,denied=['anonymous','viewer'],wrongDayRejected=True,pages=[])
    for width in [1440,390]:
        for role,key in [('view',visitor),('edit',token)]:
            print(width,role,flush=True)
            page=browser.new_page(service_workers='block',viewport={'width':width,'height':960},
                                  is_mobile=width==390,has_touch=width==390)
            page.set_default_timeout(32000)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+
                                 ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            reads=[]
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.on('request',lambda r:reads.append(r.method) if r.url.startswith(url) else None)
            page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
            button=page.get_by_role('button',name='读取服务端已存板块',exact=True)
            if role=='view':
                expect(page.locator('main')).to_be_visible()
                if button.count():expect(button).to_be_disabled()
                assert not reads
                report['pages'].append(dict(width=width,role=role,requests=[]))
                page.close()
                continue
            panel=page.locator('.fy-signal-research-bench').filter(has=button)
            status=panel.locator('[data-research-state]')
            output=panel.locator('.fy-signal-research-output')
            expect(status).to_have_attribute('data-research-state','empty',timeout=30000)
            expect(output).to_contain_text('本机尚未保存东方财富')
            def read():
                with page.expect_response(lambda r:r.url==url) as rx:button.click()
                assert 'no-store' in rx.value.headers['cache-control']
                return rx.value
            archive=read().json()['result']
            assert archive['archiveUsage']['observations']==0 and archive['current'] is None and archive['status']=='not-observed'
            expect(status).to_have_attribute('data-research-state','empty')
            assert not store.exists()
            store.write_text('blocked directory')
            try:
                rx=read()
                assert rx.status==422 and rx.json()['ok'] is False
                expect(status).to_have_attribute('data-research-state','error')
                expect(output).to_be_empty()
                assert store.read_text()=='blocked directory'
            finally:store.unlink()
            def abort(route):
                actual=route.fetch()
                assert actual.status==200 and actual.json()['result']['status']=='not-observed'
                route.abort()
            page.route(url,abort,times=1)
            with page.expect_event('requestfailed',predicate=lambda r:r.url==url):button.click()
            expect(status).to_have_attribute('data-research-state','error')
            expect(output).to_be_empty()
            recovered=read().json()['result']
            for field in ['provider','selection','current','archiveUsage','catalogue','status','historyCoverage','rawRefs']:
                assert recovered[field]==archive[field],field
            expect(status).to_have_attribute('data-research-state','empty')
            expect(output).to_contain_text('本机尚未保存东方财富')
            with page.expect_response(lambda r:r.url==url+'?scope=close&day=2026-12-18') as rx:
                page.get_by_role('button',name='读取收盘行业摘录',exact=True).click()
            body=rx.value.json()
            close=body['result']
            assert body['snapshotId']==scan['snapshotId'] and close['historicalOnly'] and not close['fullMarketVerified']
            assert close['source']=='eastmoney+tencent' and len(close['members'])==len({m['code'] for m in close['members']})==67
            expect(page.get_by_role('heading',name='2026-12-18 · 收盘行业摘录',exact=True)).to_be_visible()
            expect(status).to_have_attribute('data-research-state','empty')
            assert not store.exists() and set(reads)=={'GET'}
            report['pages'].append(dict(width=width,role=role,requests=reads,directory='not-observed',unreadable=422,
                lostReplyCleared=True,retryRestored=True,archiveCreated=False,closeSource=close['source'],
                closeMembers=len(close['members']),knownAt=close['knownAt'],separate=True))
            page.close()
    assert not events.read_text()
    return dict(report,pushCalls=0)


def run(data,root):
    os.environ['V6_CLOSE_HISTORY_DIR']=os.pathsep.join(str(data/d) for d in ('ths1149','scan1149'))
    source=data/'candidate/data/close-review-reports/2026-12-18.json'
    archive=root/'data/close-review-reports'/source.name
    archive.parent.mkdir(parents=True,mode=0o700)
    shutil.copy(source,archive)
    original=archive.read_bytes()
    with socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
    base=f'http://127.0.0.1:{port}'
    child,password=launch(root,data/'fayo-quotes',data/'ob36/observations',data/'fayo-history',port,measure_wash=True)
    try:
        for _ in range(120):
            assert child.poll() is None
            try:
                with urlopen(base+'/api/lock/status',timeout=1):break
            except OSError:time.sleep(.25)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            proof=validate(browser,root,base,password)
            browser.close()
        assert archive.read_bytes()==original
        return dict(proof,closeHash=hashlib.sha256(original).hexdigest())
    finally:
        child.terminate()
        child.wait(timeout=20)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as path:
        receipt=run(Path(sys.argv[1]).resolve(),Path(path))
        Path(sys.argv[2]).write_text(json.dumps(receipt,ensure_ascii=False,indent=2)+'\n')
