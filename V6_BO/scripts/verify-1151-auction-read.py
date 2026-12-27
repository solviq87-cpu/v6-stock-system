"""Replay a retained auction publication from its own trading day, never a matrix substitute.

FAYO_DATA_ROOT=/workspace/live python verify-1151-auction-read.py <new-output.json>
"""
import hashlib
import json
import os
from pathlib import Path
import shutil
import time
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

from verify_wash55 import owner_pair
from verify_brief58 import main, expect
from verify_momentum200 import replay_at
import verify_wash185

ARCHIVE = Path(os.environ['FAYO_DATA_ROOT'])/'2026-12-25/am'
LOG = 'research/auction_log.json'
BATCH = 'stocks-1798168830900.json'
CODE = '300696'
DAY = '20261225'
AT = 1798168890000
FILES = {LOG:'auction_log.json',
         'auction-observations/2026-12-25.json':'data/auction-observations/2026-12-25.json',
         'auction-observations/2026-12-25.cutoff.json':'data/auction-observations/2026-12-25.cutoff.json'}


def digest(p):
    return hashlib.sha256(p.read_bytes()).hexdigest()


def setup(original):
    def launch(root, *args, **kwargs):
        journal = json.loads((ARCHIVE/'journal-index.json').read_bytes())
        assert not journal['failed']
        for name, target in FILES.items():
            path = ARCHIVE/name
            assert not path.is_symlink() and digest(path) == journal['files'][name]
            (root/target).parent.mkdir(parents=True, exist_ok=True)
            shutil.copyfile(path, root/target)
        batch = json.loads((ARCHIVE/BATCH).read_bytes())
        report = json.loads((ARCHIVE/'report.json').read_bytes())
        assert batch['at'] < AT and any(o.get('stockSnapshotAt')==batch['at'] and
            o.get('snapshotVersion')==batch['snapshotVersion'] for o in report['observations'])
        shutil.copyfile(ARCHIVE/BATCH, root/'stocks_snapshot.json')
        return replay_at(original, AT, lambda start:start, origin_ms=time.time_ns()//1000000)(root,*args,**kwargs)
    return launch


def offline(original):
    def launch(root, *args, **kwargs):
        # The normal transport also uses curl subprocesses. A local refusal
        # keeps them offline, alongside the existing socket guard.
        tools = root/'offline-bin'
        tools.mkdir()
        (tools/'curl').write_text('#!/bin/sh\nexit 7\n')
        (tools/'curl').chmod(0o700)
        with patch.dict(os.environ, {'PATH':str(tools)+os.pathsep+os.environ['PATH']}), patch.object(verify_wash185,'prepare',setup):
            return verify_wash185.isolate(original)(root,*args,**kwargs)
    return launch


def verify(browser, base, password, root):
    editor, phone, token, mobile_token, *_ = owner_pair(browser,base,password)
    rows = json.loads((ARCHIVE/LOG).read_bytes())
    signal, = [r for r in rows if r['date']==DAY and r['code']==CODE]
    evidence = signal['auctionSignalEvidence']
    assert evidence['phase']==3 and evidence['status']=='observed-unverified'
    assert not signal.get('ticks') and evidence['recordedAt'] < AT
    batch = json.loads((ARCHIVE/BATCH).read_bytes())
    quote, = [r for r in batch['rows'] if r['code']==CODE]
    assert evidence['recordedAt'] < quote['quoteAt'] <= batch['at']
    clock = (root/'replay.cjs').read_text().replace('global.Date','globalThis.Date')
    events = root/'wash-events'
    events.write_text('')
    views=[]
    for page,key,role,entry in ((editor,token,'edit','/'),(phone,mobile_token,'edit','/m')):
        page.set_default_timeout(30000)
        page.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.add_init_script('(()=>{'+clock+'})();')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+entry,wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=30000)
        click=lambda node:node.tap() if entry=='/m' else node.click()
        click(page.locator('[data-go="opp"]:visible').first)
        def request(path):
            return page.expect_response(lambda r:r.request.method=='GET' and urlsplit(r.url).path==path)
        with request('/api/auction-log') as response:
            click(page.locator('#auctionReload'))
        data=response.value.json()
        print(role,'list',response.value.status,data.get('count'),data.get('conflictCount'),flush=True)
        assert response.value.status==200 and data['ok'] and not data['conflictCount']
        assert data['count']==len(data['items'])==40
        target=page.locator(f'#auctionRows [data-auction-code="{CODE}"][data-auction-date="{DAY}"]')
        expect(target).to_have_count(1)
        label=target.inner_text()
        assert CODE in label and signal['name'] in label and DAY in label
        with request('/api/auction-review') as detail:
            click(target)
        result=detail.value.json()
        print(role,'detail',detail.value.status,result.get('reviewScope'),result.get('followup'),flush=True)
        query=parse_qs(urlsplit(detail.value.url).query)
        assert query['code']==[CODE] and query['date']==[DAY]
        assert detail.value.status==200 and result['ok'] and result['signal']==signal
        followup=result['followup']
        assert followup['snapshotVersion']==batch['snapshotVersion'] and followup['code']==CODE
        assert followup['price']==quote['price'] and followup['quoteAt']==quote['quoteAt']
        assert followup['open']==evidence['price'] and followup['source']==quote['quoteSource']
        assert followup['researchOnly'] and not followup['canTrade'] and not followup['canNotify']
        assert result['reviewScope']=='opening' and result['outcome']['pending']
        body=page.locator('#modalBody')
        expect(body).to_contain_text('次日表现待核验',timeout=30000)
        text=body.inner_text()
        print(text[:430],flush=True)
        assert '开盘观察价 %.2f'%evidence['price'] in text
        assert '未留存该股竞价分时' in text and '%.2f 元'%quote['price'] in text
        assert all(reason in text for reason in signal['why']+signal['risk'])
        assert not errors,errors
        views.append(dict(entry=entry,width=page.viewport_size['width'],role=role,label=label,
            code=CODE,day=DAY,logCount=data['count'],status=detail.value.status,text=text,
            reviewScope=result['reviewScope'],outcome=result['outcome'],followup=result['followup'],
            responseSha256=hashlib.sha256(detail.value.body()).hexdigest()))
        page.close()
    assert not events.read_text()
    assert digest(root/'auction_log.json')==digest(ARCHIVE/LOG)
    return dict(scope='Separate historical C04 observation, no full-market roster or next-day certification',
        tasks=['C04','FN017','REVIEW08','RT004'],live=False,physicalDevice=False,notifications=0,
        observedAt=AT,signal=signal,views=views,inputSha256={path:digest(ARCHIVE/path) for path in [*FILES,BATCH]})

if __name__=='__main__':
    main(verify,offline)
