"""Controlled transport faults around original, read-only close snapshots; never a live quote."""
import datetime as dt
import json
from verify_momentum200 import replay_at
import os
from hashlib import sha256
from pathlib import Path
from urllib.parse import urlsplit
from verify_wash55 import owner_pair
from verify_pages85 import prepare, main, wait_for_scan, expect


def verify(browser, base, password, root):
    editor, phone, token, mobile_token, *_ = owner_pair(browser, base, password)
    clock = (root/'replay.cjs').read_text()
    for page in (editor, phone):
        page.add_init_script('(()=>{'+clock.replace('global.Date','globalThis.Date')+'})();')
    initial = wait_for_scan(editor, base, token)
    day = initial['closeScan']['day']
    history = Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')
    assert json.loads(history.read_bytes())['summary']['usable']
    events = root/'wash-events'
    events.write_text('')
    results = []
    for page, role, key, path in [(editor,'edit',token,'/'),(phone,'edit',mobile_token,'/m')]:
        errors, writes, reads = [], [], []
        page.on('pageerror', lambda e: errors.append(str(e)))
        phase = 'boot'

        def guard(route):
            request = route.request
            if not request.url.startswith(base+'/'):
                return route.abort()
            endpoint = urlsplit(request.url).path
            if request.method != 'GET' and endpoint != '/api/lock/pending-list':
                writes.append(endpoint)
                return route.abort()
            if endpoint != '/api/state':
                return route.continue_()
            mode = phase
            if mode == 'disconnect':
                reads.append(dict(mode=mode, injected=True))
                return route.abort('internetdisconnected')
            if mode == '503':
                reads.append(dict(mode=mode, injected=True))
                return route.fulfill(status=503, json={'ok':False})
            response = route.fetch()
            state = response.json()
            d = state['dashboard']
            assert state['sessionRole']==role and response.ok
            reads.append(dict(mode=mode, status=response.status, version=d.get('snapshotVersion'),
                observed=d.get('observedAt'), stocksAt=state.get('stocksAt'), sectorsAt=state.get('sectorsAt'),
                poll=(state.get('loop') or {}).get('lastTick'), snapshot=state['closeScan']['snapshotId'], day=state['marketClock']['day'], injected=False))
            return route.fulfill(response=response)

        page.route('**/*', guard)
        page.add_init_script("localStorage.qd_device="+json.dumps(key)+";localStorage.qd_role="+json.dumps(role))
        page.goto(base+path,wait_until='domcontentloaded')
        page.locator('body:not(.booting)').wait_for()
        page.locator('#refreshCapsule').click()
        page.locator('#pauseBtn').click()
        button = page.locator('#refreshNow')
        issues = []
        for phase in ['normal','disconnect','503','restore']:
            before = len(reads)
            button.click()
            for _ in range(100):
                if len(reads)>before:
                    break
                page.wait_for_timeout(100)
            assert len(reads)>before and reads[-1]['mode']==phase, (phase,reads)
            expect(button).to_be_enabled(timeout=15000)
            bad = phase in ('disconnect','503')
            note = page.locator('#degradeNote')
            message = note.inner_text()
            assert ('show' in note.get_attribute('class').split())==bad, (role, phase, message, reads)
            if bad:
                assert '保留值已过期' in message
                issues.append(message)
            else:
                assert reads[-1]['snapshot']==initial['closeScan']['snapshotId'] and reads[-1]['day']==day
                detail = page.locator('#keySub').inner_text()
                assert not any(x in detail for x in ('重点层上次成功','全市场上次成功','板块上次成功'))
                for source, label in [('stocksAt','全市场快照时点'),('sectorsAt','板块快照时点'),('poll','重点层上次轮询')]:
                    ts = reads[-1][source]
                    if ts:
                        clock = dt.datetime.fromtimestamp(ts/1000,at.tzinfo).strftime('%Y-%m-%d %H:%M:%S')+' 北京时间'
                        assert label+' '+clock in detail,(label,clock,detail)
                reads[-1]['snapshotClockLines']=[line for line in detail.splitlines() if '快照时点' in line or '重点层上次轮询' in line]
                box = page.locator('[data-state-card="C01"] [data-state-field="dashboard.snapshotVersion"]')
                assert (reads[-1]['version'] or '未提供') in box.text_content()
                assert day in page.locator('[data-state-card="C01"] [data-state-field="marketClock.day"]').text_content()
        assert not errors and not writes,(errors,writes)
        results.append(dict(role=role, width=page.viewport_size['width'], reads=reads, warnings=issues))
    assert not events.read_text()
    return dict(day=day, history=sha256(history.read_bytes()).hexdigest(),views=results,live=False,
        physicalDevice=False, injected=['disconnect','503'], notifications=0)


if __name__=='__main__':
    at = dt.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT'])
    assert at.utcoffset()==dt.timedelta(hours=8) and at.hour>=15 and at<dt.datetime.now(at.tzinfo)
    main(verify,lambda launch: replay_at(launch,int(at.timestamp()*1000),prepare,origin_ms=int(dt.datetime.now().timestamp()*1000)))
