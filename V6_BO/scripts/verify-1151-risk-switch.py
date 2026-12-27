"""C28/FN046. Restore one close batch and switch stocks without account writes."""

import subprocess
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import runpy
import time
from urllib.parse import urlsplit

from verify_wash55 import owner_pair
from verify_brief58 import expect, main
from verify_momentum200 import replay_at
from verify_pages85 import wait_for_scan

here = Path(__file__).resolve().parent
core = runpy.run_path(str(here / 'verify-1149-core-close.py'))
at = dt.datetime.fromisoformat(os.environ['FAYO_MATRIX_REPLAY_AT'])
assert at.utcoffset() == dt.timedelta(hours=8) and at.hour >= 15 and at.timestamp() < time.time()
assert not os.environ.get('FAYO_CHECK_PUBLIC_NEWS')
origin = time.time_ns() // 1_000_000


def verify(browser, base, password, root):
    assert urlsplit(base).hostname == '127.0.0.1'
    pair = owner_pair(browser, base, password)
    editor, phone, token, mobile_token, _, headers = pair
    clock = (root / 'replay.cjs').read_text().replace('global.Date', 'globalThis.Date')
    page = browser.new_page(service_workers='block', viewport=dict(width=1440, height=900))
    for p in (page, editor, phone):
        p.add_init_script('(()=>{' + clock + '})();')
    events = root / 'wash-events'
    events.write_text('')
    state = wait_for_scan(editor, base, token)
    scan = state['closeScan']
    day = scan['day']
    assert day == at.date().isoformat()
    raw = (Path(os.environ['FAYO_DATA_ROOT']) / 'fayo-history' / (day + '.json')).read_bytes()
    quotes = json.loads(raw)['snapshot']['stocks']
    source = {r['code']: r for r in quotes}

    snapshot=scan['snapshotId']
    replies=[]
    for p,entry,credential in [(editor,'/',token),(phone,'/m',mobile_token)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(e.name))
        p.set_default_timeout(25000)
        expect.set_options(timeout=22000)
        def guard(r):
            req = r.request
            path = urlsplit(req.url).path
            if req.url.startswith(base+'/'):
                if req.method=='GET' or path=='/api/lock/pending-list': return r.continue_()
                if path=='/api/research/order-account' and req.method=='POST' and req.post_data_json==dict(
                        accountId='pool',action='risk-evidence-status',query=dict(symbol=code,tradeDate=day)):
                    return r.continue_()
            errors.append('unexpected request '+path)
            return r.abort()
        p.route('**/*',guard)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        click=lambda el:el.tap() if entry=='/m' else el.click()
        def openread(cid):
            if entry=='/m':click(p.locator('#bottomMore'))
            nav=p.locator('#sideDrawer' if entry=='/m' else '.desk-groups')
            item=nav.locator('[data-anchor=card-'+cid+']').first
            group=item.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):click(group.locator('.dgroup-head').first)
            click(item)
            return p.locator('#cardData-'+cid),p.locator('[data-card-load='+cid+']')
        for code in ['600884','600797','688577']:
            q=source[code]
            click(p.locator('#searchBtn'))
            p.locator('#searchInput').fill(code)
            with p.expect_response(base+'/api/analyze?*') as a, p.expect_response(base+'/api/kline?*') as k:
                click(p.locator('#searchResults [data-stock]').filter(has_text=code).first)
            analysis,chart=a.value.json(),k.value.json()
            expect(p.locator('#stockMeta')).to_contain_text(snapshot)
            record=analysis['quoteRecordId']
            def compare(d):
                assert all(d[key]==q[key] for key in ('code','tradeDate','price','quoteAt','receivedAt'))
                assert d['quoteRecordId']==record
            for resp in [analysis,chart]:
                assert resp['closeSnapshotId']==snapshot and resp['historicalOnly']
                compare(resp['currentQuote'])

            box,btn=openread('C28')
            expect(box).to_be_empty()
            with p.expect_response(lambda r:r.url==base+'/api/research/order-account' and r.request.method=='POST') as risk:
                click(btn)
            wire=risk.value.json()
            assert wire['ok'] and wire['accountId']=='pool' and wire['paperOnly'] and not wire['verifiedLive'] and not wire['brokerConnected']
            result=wire['result']
            assert result['tradeDate']==day and result['symbol']==code
            assert {r['kind'] for r in result['checks']}=={'sector','previous-close'}
            assert len(result['checks'])==2 and all(not r['required'] for r in result['checks'])
            expect(box).to_contain_text('不代表执行风险已通过')
            text=box.inner_text()
            assert day in text and code in text and text.count('未要求 · 不适用')==2
            assert '账户版本 '+str(result['accountRevision']) in text and '策略跟踪模拟账本 pool' in text
            assert all(c==code or c not in text for c in ['600884','600797','688577'])
            replies.append(dict(code=code,entry=entry,role='edit',price=q['price'],record=record,
                checks=result['checks'],revision=result['accountRevision'],status=risk.value.status,
                rendered=text,rawHash=hashlib.sha256(risk.value.body()).hexdigest()))
            print(entry,code,record,risk.value.status,flush=True)
        assert not errors,errors
    assert not events.read_text()
    assert len(replies)==6 and all((a['record'],a['checks'])==(b['record'],b['checks']) for a,b in zip(replies[:3],replies[3:]))
    return dict(base=subprocess.check_output(['git','rev-parse','HEAD'],cwd=here,text=True).strip(),
        sources={p:hashlib.sha256((root/'public/nova'/p).read_bytes()).hexdigest() for p in ['tianshu.html','account-readout.mjs']},
        snapshot=snapshot,day=day,archiveHash=hashlib.sha256(raw).hexdigest(),entries=replies,
        historicalOnly=True,physicalDevice=False,notifications=0)
if __name__ == '__main__':
    main(verify, lambda launch: replay_at(launch, int(at.timestamp()*1000), core['setup'], origin_ms=origin))
