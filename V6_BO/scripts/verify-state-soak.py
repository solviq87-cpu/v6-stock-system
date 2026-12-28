"""SYS30. Real clock, alternating layouts on a disposable server. No upstream reads."""
import hashlib,json,psutil,subprocess,sys,time
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,expect

revision=subprocess.check_output(['git','rev-parse','HEAD'],text=True).strip()


def launch(original):
    def start(*args,**kwargs):
        global service
        process,password=prepare(original)(*args,**kwargs)
        service=psutil.Process(process.pid)
        return process,password
    return start


def metrics(root):
    cpu=service.cpu_times()
    io=service.io_counters()
    return dict(rss=service.memory_info().rss,fd=service.num_fds(),threads=service.num_threads(),
                cpu=round(cpu.user+cpu.system,3),readBytes=io.read_bytes,writeBytes=io.write_bytes,
                diskBytes=int(subprocess.check_output(['du','-sb',root],text=True).split()[0]))


def verify(browser,base,password,root):
    devices={}
    edit,view,*_=local_pair(browser,base,password,devices=devices)
    events=root/'wash-events'
    events.write_text('')
    errors=[]
    pages=[(edit,'edit','/'),(view,'view','/m')]
    for page,role,route in pages:
        page.on('pageerror',lambda e:errors.append(type(e).__name__))
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices[role])+");localStorage.setItem('qd_role','"+role+"')")
    log=Path(sys.argv[1]+'.jsonl')
    rounds=int(sys.argv[2])
    assert 1<=rounds<=1440
    started=time.monotonic()
    with log.open('x') as stream:
        for i in range(rounds+1):
            page,role,route=pages[i%2]
            page.wait_for_timeout(max(0,1000*(started+30*i-time.monotonic())))
            start=time.monotonic()
            with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
                if i<2:page.goto(base+route,wait_until='domcontentloaded')
                else:page.reload(wait_until='domcontentloaded')
            state=response.value.json()
            assert state['sessionRole']==role and state['authenticated'] and state['snapshotSchemaVersion']==1
            page.locator('#refreshCapsule').click(timeout=15000)
            panel=page.locator('[data-state-card="C01"]')
            panel.locator('summary').click(timeout=10000)
            expect(panel.locator('[data-state-field="sessionRole"]')).to_contain_text('编辑' if role=='edit' else '只读')
            expect(panel.locator('[data-state-field="marketClock.day"]')).to_contain_text(state['marketClock']['day'])
            assert not errors and not events.read_text()
            reading=dict(sequence=i,elapsed=round(time.monotonic()-started,3),wall=time.time(),role=role,
                trading=state['marketClock']['trading'],pageMs=round(1000*(time.monotonic()-start)),sha=revision,**metrics(root))
            print(json.dumps(reading),file=stream,flush=True)
    for page,_,_ in pages:page.close()
    time.sleep(10)
    assert not errors and not events.read_text()
    return dict(commit=revision,scope='local state drawer, server process, no external collection',
                samples=rounds+1,elapsed=reading['elapsed'],postClose=metrics(root),notifications=0,errors=errors,
                logSHA256=hashlib.sha256(log.read_bytes()).hexdigest())


if __name__=='__main__':
    output=Path(sys.argv[1])
    assert not output.exists()
    main(verify,launch)
    assert not service.is_running()
    receipt=json.loads(output.read_bytes())
    receipt['serviceStopped']=True
    with output.with_suffix('.pending').open('x') as stream:
        json.dump(receipt,stream,indent=2)
    output.with_suffix('.pending').replace(output)
    print('isolated service stopped')
