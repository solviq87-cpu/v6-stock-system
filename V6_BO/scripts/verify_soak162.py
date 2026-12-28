"""SYS30. Observe a bounded historical workload on a disposable instance."""
import json,sys,time,psutil,hashlib,subprocess
from pathlib import Path
from verify_pages85 import prepare,main,local_pair,wait_for_scan,checked_receipt,is_close_response,MATCHES,expect
sha=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()
def launch(original):
    def start(*args,**kwargs):
        global service
        process,password=prepare(original)(*args,**kwargs)
        service=psutil.Process(process.pid)
        return process,password
    return start

def verify(browser,base,password,root):
    devices={}
    edit,view,session,visitor,*_=local_pair(browser,base,password,devices=devices)
    token=devices["edit"]
    assert token and token!=session
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(edit,base,token)
    meta=state['closeScan']
    day=meta['day']
    # End the archive workload before the server's actual withdrawal window.
    # A prior-day cursor must not be treated as available after the open.
    boundary=state['marketClock'].get('nextOpenAt')
    assert day=='2026-12-18'
    url=base+'/nova/index.html#/opportunities/matches'
    expected=None
    errors=[]
    pages=[edit,view]
    for p,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        p.on('pageerror',lambda error:errors.append(type(error).__name__))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
    started=time.monotonic()
    log=Path(sys.argv[1]+'.jsonl')
    rounds=int(sys.argv[2])
    assert 1<=rounds<=1440
    with log.open('x') as stream:
        for i in range(rounds+1):
            edit.wait_for_timeout(max(0,(started+30*i-time.monotonic())*1000))
            if boundary is not None and time.time()*1000+15000>=boundary:
                if not i: raise RuntimeError('No remaining closed-session measurement window')
                break
            p=pages[i%2]
            t=time.monotonic()
            with p.expect_response(lambda r:is_close_response(r,MATCHES,day) and 'cursor=' not in r.url,timeout=60000) as first:
                if i<2:p.goto(url,wait_until='domcontentloaded')
                else:p.reload(wait_until='domcontentloaded')
            data=checked_receipt(first.value,meta)
            panel=p.locator('[data-close-scan="matches"]').first
            expect(panel).to_contain_text('已读 50/',timeout=30000)
            with p.expect_response(lambda r:is_close_response(r,MATCHES,day) and 'cursor=' in r.url,timeout=30000) as nxt:
                panel.get_by_role('button',name='加载更多',exact=True).click()
            second=checked_receipt(nxt.value,meta)
            expect(panel).to_contain_text('已读 100/',timeout=30000)
            codes=panel.locator('[data-close-code]').evaluate_all('rows=>rows.map(r=>r.dataset.closeCode)')
            assert codes==[r['code'] for r in data['items']+second['items']] and len(set(codes))==100
            digest=hashlib.sha256(json.dumps(codes).encode()).hexdigest()
            if expected is None:expected=digest
            assert expected==digest and not events.read_text() and not errors
            cpu=service.cpu_times()
            io=service.io_counters()
            info=dict(sequence=i,elapsed=round(time.monotonic()-started,2),wall=time.time(),role='view' if p==view else 'edit',
                  pageMs=round(1000*(time.monotonic()-t)),rss=service.memory_info().rss,fd=service.num_fds(),
                  cpu=round(cpu.user+cpu.system,3),threads=service.num_threads(),writeBytes=io.write_bytes,readBytes=io.read_bytes,
                  pageBytes=len(first.value.body())+len(nxt.value.body()),snapshot=meta['snapshotId'],digest=digest,sha=sha)
            if i%10==0:info['diskBytes']=int(subprocess.check_output(['du','-sb',root],text=True).split()[0])
            print(json.dumps(info),file=stream,flush=True)
    return dict(sha=sha,mode='historical-only',day=day,elapsed=info['elapsed'],samples=info['sequence']+1,requested=rounds+1,notifications=0,errors=errors,
                snapshot=meta['snapshotId'],digest=expected,logHash=hashlib.sha256(log.read_bytes()).hexdigest())
if __name__=='__main__':main(verify,launch)
