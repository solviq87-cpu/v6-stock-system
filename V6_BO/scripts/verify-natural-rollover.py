"""SYS01/02. Real wall clock, one isolated service, prior close data only."""
import datetime as dt
import hashlib,json,os,subprocess,sys,time
from pathlib import Path
from zoneinfo import ZoneInfo
from verify_boundary178 import main,prepare,local_pair,wait_for_scan,observe_open,checked_receipt,is_close_response,MATCHES,expect

ZONE=ZoneInfo('Asia/Shanghai')


def verify(browser,base,password,root):
    assert base.startswith('http://127.0.0.1:') and __debug__
    events=root/'wash-events'
    events.write_text('')
    devices={}
    edit,view,*_=local_pair(browser,base,password,devices=devices)
    # Pairing invokes the request/approval hooks without an outbound channel.
    # Keep both observations distinct from the subsequent read-only window.
    setup=events.read_text()
    assert setup=='push;push;'
    events.write_text('')
    pages=[(edit,'edit'),(view,'view')]
    for page,role in pages:
        page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices[role])+");localStorage.setItem('qd_role','"+role+"')")
    state=wait_for_scan(edit,base,devices['edit'])
    scan=state['closeScan']
    when=state['marketClock']['nextOpenAt']
    midnight=dt.datetime.fromtimestamp(when/1000,ZONE).replace(hour=0,minute=0,second=0,microsecond=0).timestamp()
    assert 90<midnight-time.time()<86400
    log=Path(sys.argv[1]+'.jsonl')
    def sha(path):return hashlib.sha256(path.read_bytes()).hexdigest()
    control=dict(pairingHooks=setup.count('push;'),source=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip(),
                 probe=sha(Path(__file__)),server=sha(root/'server.js'),day=scan['day'],
                 snapshot=scan['snapshotId'],opening=when,midnight=midnight)
    def observed(stage):
        results=[]
        for page,role in pages:
            now=dt.datetime.now(ZONE)
            with page.expect_response(lambda r:r.url==base+'/api/state') as resp:
                page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
            data=resp.value.json()
            clock=data['marketClock']
            assert clock['day']==now.date().isoformat() and not clock['trading'] and clock['nextOpenAt']==when
            assert data['closeSession']['day']==scan['day'] and data['closeScan']['snapshotId']==scan['snapshotId']
            expect(page.locator('#pillDay')).to_have_text('交易日：'+clock['day'],timeout=12000)
            expect(page.locator('#metaMarket')).to_contain_text('交易中=false')
            with page.expect_response(lambda r:is_close_response(r,MATCHES,scan['day'])) as resp:
                page.goto(base+'/nova/index.html#/opportunities/matches',wait_until='domcontentloaded')
            read=checked_receipt(resp.value,scan)
            matched=scan['counts']['matched']
            assert matched==read['totalStocks'] and matched>0
            expect(page.locator('[data-close-scan="matches"]').first).to_contain_text(
                f'已读 {min(50,matched)}/{matched}',timeout=20000)
            assert len(read['items'])==min(50,matched)
            if role=='edit':original=read['items']
            else:
                print('different fields',sorted({k for a,b in zip(original,read['items']) for k in a.keys()|b.keys() if a.get(k)!=b.get(k)}))
            fingerprint=hashlib.sha256(json.dumps(read['items'],sort_keys=True).encode()).hexdigest()
            results.append(dict(at=now.isoformat(),role=role,clock=clock,close=scan['day'],digest=fingerprint))
            page.goto('about:blank')
        assert not events.read_text(), events.read_text()
        assert results[0]['digest']==results[1]['digest']
        return dict(stage=stage,views=results)
    with log.open('x') as stream:
        def record(row):
            print(json.dumps(row,ensure_ascii=False),file=stream,flush=True)
            print(row,flush=True)
        record(control)
        first=observed('initial')
        record(first)
        for at,stage in [(midnight-60,'before-midnight'),(midnight+8,'after-midnight'),(when/1000-200,'before-open')]:
            time.sleep(max(0,at-time.time()))
            if time.time()-at>45:
                record(dict(missed=stage,at=time.time()))
                continue
            row=observed(stage)
            record(row)
            assert first['views'][0]['digest']==row['views'][0]['digest']
        if not 0<when/1000-time.time()<400:raise RuntimeError('missed open')
        record(observe_open(edit,view,devices['edit'],devices['view'],base,events))
    return dict(control,logSha256=sha(log),notifications=0,liveQuotes=False)


if __name__=='__main__':main(verify,prepare)
