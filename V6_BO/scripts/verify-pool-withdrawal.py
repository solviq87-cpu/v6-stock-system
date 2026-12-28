"""Controlled dashboard mutation over real historical matches, never a live decision proof."""
import json,hashlib,subprocess
from pathlib import Path
from verify_pages85 import main,prepare,wait_for_scan,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(editor,base,token)['closeScan']
    day=meta['day']
    data=editor.request.get(base+'/api/v6/matches?scope=close&day='+day+'&limit=100',headers=headers).json()
    assert data['snapshotId']==meta['snapshotId'] and data['historicalOnly']
    sample=data['items'][:2]
    assert len(sample)==2
    # Only the membership and the withdrawal are controls. Keep the historical
    # prices and signals, and use the original server projection for both states.
    def dashboard(revoked):
        rows=[dict(r,focused=True,paths=[str(h['id']) for h in r['hit']],tradeDate=day) for r in sample]
        if revoked:rows[0]['revoked']=True
        raw=subprocess.check_output(['node','-e',"""
         const state=JSON.parse(require('fs').readFileSync(0,'utf8'));
         const {rows,counts}=require('./src/core/dashboard-view').dashboardView(state);
         process.stdout.write(JSON.stringify({rows,counts}));
        """],cwd=Path(__file__).resolve().parents[1],input=json.dumps(dict(stocksAt=meta['knownAt'],candidatePool=rows)).encode())
        projection=json.loads(raw)
        assert projection['counts']['focused']==(1 if revoked else 2),[(r['code'],r['missingReason']) for r in projection['rows']]
        return projection
    original,withdrawn=dashboard(False),dashboard(True)
    results=[]
    for p,role,key,entry in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        change={}
        def adjust(route):
            res=route.fetch()
            body=res.json()
            projection=withdrawn if change else original
            body['dashboard']['rows']=projection['rows']
            body['dashboard']['counts']['focused']=projection['counts']['focused']
            route.fulfill(response=res,json=body)
        p.route('**/api/state*',adjust)
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=24000)
        p.locator('#refreshCapsule').click()
        p.locator('#pauseBtn').click()
        expect(p.locator('#capState')).to_contain_text('已暂停')
        p.locator("#drawerClose").click()
        p.locator('[data-go=opp]:visible').first.click()
        box=p.locator('#poolList')
        def check(n):
            expect(box.locator('.face-quote[data-stock]')).to_have_count(n,timeout=10000)
            expect(box).to_contain_text(sample[1]['code'])
            if n==1:expect(box).not_to_contain_text(sample[0]['code'])
            else:expect(box).to_contain_text(sample[0]['code'])
        def refresh(delta):
            change.clear()
            change.update(delta)
            p.locator("#refreshCapsule").click()
            with p.expect_response(lambda res:res.url.split('?')[0]==base+'/api/state',timeout=12000):
                p.locator('#refreshNow').click()
            p.locator("#drawerClose").click()
        for idx in (0,9):
            if idx:p.locator('#poolTabs [data-pool="9"]').click()
            check(2)
            refresh(dict(revoked=True))
            check(1)
            refresh({})
            check(2)
            results.append(dict(role=role,width=p.viewport_size['width'],pool=idx+1,counts=[2,1,2]))
        assert not errors,errors
    assert not events.read_text()
    return dict(day=day,snapshot=meta['snapshotId'],sample=[r['code'] for r in sample],
                rawHash=hashlib.sha256(json.dumps(sample,sort_keys=True).encode()).hexdigest(),
                checks=results,serverFocused=[original['counts']['focused'],withdrawn['counts']['focused']],notifications=0,scope='Controlled membership and withdrawal on historical rows. No live selection proof.')
if __name__=='__main__':main(verify,prepare)
