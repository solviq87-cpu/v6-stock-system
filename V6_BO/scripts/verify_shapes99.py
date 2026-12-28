"""POOL13/15. Run the two original producers on the same historical inputs."""
import json,time,sys,shutil,threading
from pathlib import Path
from urllib.request import urlopen
from verify_trend98 import prepare,local_pair,main,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    model=Path(sys.argv[1]).with_suffix('.ztpre.json')

    checks=[('ztpre','形态前沿','ztPre','ztpre',20),('steady','稳态上行','steadyUp','steady-up',12)]
    for _,_,_,route,n in checks:
        r=viewer.request.post(base+'/api/'+route,headers=dict(headers,Authorization='Bearer '+visitor),data={'n':n})
        assert not r.json()['ok']
    stop=threading.Event()
    errors=[]
    times=[]
    def heartbeat():
        while not stop.wait(.5):
            start=time.monotonic()
            try:
                with urlopen(base+'/api/lock/status',timeout=10) as r:assert r.status==200
            except Exception as error:
                errors.append(error)
                return
            times.append(time.monotonic()-start)
    thread=threading.Thread(target=heartbeat,daemon=True)
    thread.start()
    try:
        run=editor.request.post(base+'/api/ztpre',headers=headers,data={'n':20},timeout=240000).json()
    finally:
        stop.set()
        thread.join()
    print(str(run)[:340],len(times),max(times,default=0),flush=True)
    assert not errors and run['ok'] and times and max(times)<5
    if model.exists():
        def semantic(path):
            db=json.loads(path.read_text())
            db.pop('updatedAt',None)
            return db
        assert semantic(model)==semantic(root/'ztpre.json')
    else:shutil.copy2(root/'ztpre.json',model)
    assert editor.request.post(base+'/api/steady-up',headers=headers,data={'n':12}).json()['pending']
    for _ in range(300):
        if editor.request.get(base+'/api/steady-up',headers=headers).json()['basis']:break
        time.sleep(.25)
    state=editor.request.get(base+'/api/state',headers=headers).json()
    results={}
    for key,label,slot,route,n in checks:
        data=editor.request.get(base+'/api/'+route,headers=headers).json()
        proof=data['basis']['publication']
        print(slot,proof,data['items'][:1],flush=True)
        assert data['items']==state[slot] and data['basis']==state[slot+'Basis']
        assert proof['scanned']==5577==sum(proof[k] for k in ('screened','unjudged','excluded'))
        assert len(data['items'])==n and proof['codes']==[r['code'] for r in data['items']]
        metric='run' if key=='steady' else 'lift'
        assert all(a[metric]>=b[metric] for a,b in zip(data['items'],data['items'][1:]))
        results[key]=dict(items=data['items'],basis=data['basis'])
    expect.set_options(timeout=12000)
    paths=[]
    for p,role,auth in [(viewer,'view',visitor),(editor,'edit',token)]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(auth)+");localStorage.setItem('qd_role','"+role+"')")
        for key,label,slot,route,n in checks:
            print(role,key,flush=True)
            p.goto('about:blank')
            p.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
            directory=p.locator('.fy-signal-directory').first
            if not directory.get_by_role('searchbox').is_visible():
                directory.locator('summary').first.click()
            directory.get_by_role('searchbox').fill(label)
            directory.get_by_role('button',name=label).click()
            p.wait_for_url('**#/opportunities/'+key)
            panel=p.locator('[data-trend-publication]')
            expect(panel).to_be_visible()
            summary=panel.inner_text()
            proof=results[key]['basis']['publication']
            for k in ('scanned','unjudged','excluded','screened','n'):assert str(proof[k]) in summary
            for reason in proof['reasons']:assert reason['label'] in summary
            entries=p.locator('[data-trend-evidence]')
            expect(entries).to_have_count(n)
            for row in results[key]['items']:
                detail=p.locator('[data-trend-evidence="'+row['code']+'"]').inner_text()
                fields=('run','cum','ma20','volTrend','capYi','amp20') if key=='steady' else ('base','lift','volR','sum5','dd20','amp')
                for field in fields+('ztP','why'):
                    assert str(row[field]) in detail,(field,detail)
                assert '2026-12-18' in detail and 'ths' in detail
            p.go_back()
            p.get_by_text('更多筛选与工具',exact=True).first.click()
            p.locator('select[aria-label="选择股票池"]').select_option(key)
            expect(panel).to_be_visible()
            expect(entries).to_have_count(n)
            paths.append(dict(role=role,key=key,directory=True,aggregate=True,width=p.viewport_size['width'],cards=n))
    assert not events.read_text()
    return dict(results=results,paths=paths,ingest=run['ingest'],heartbeat=dict(count=len(times),maxMs=round(max(times)*1000)),
                notifications=0,viewerWriteDenied=True,context='2026-12-18 after close. Shape labels through close. No performance or live claim.')

if __name__=='__main__':main(verify,prepare)
