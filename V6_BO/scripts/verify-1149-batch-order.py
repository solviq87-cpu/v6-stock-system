"""Replay retained publication IDs. Inject transport faults, not trading signals."""
import hashlib,json,runpy
from pathlib import Path
from verify_brief58 import main,local_pair,expect
shared=runpy.run_path(str(Path(__file__).with_name('verify-1149-state-observations.py')))
prior=shared['assets']/'opening140-1797921173304.json'
old=json.loads(prior.read_bytes())
sample=shared['sample']
clock=shared['clock']
assert old['at']<sample['at'] and old['snapshotVersion']!=sample['snapshotVersion']

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for page,role,key,path in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        page.clock.set_fixed_time((clock+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        page.goto(base+path,wait_until='domcontentloaded')
        page.locator('#refreshCapsule').click()
        box=page.locator('[data-state-card="C01"]:visible')
        btn=page.locator('#refreshNow')
        expect(box).to_contain_text(sample['snapshotVersion'])
        def intercept(route):
            if mode=='503':
                route.fulfill(status=503,body='unavailable')
                return
            reply=route.fetch()
            state=reply.json()
            dash=state['dashboard']
            assert dash['snapshotVersion']==sample['snapshotVersion'] and dash['observedAt']==sample['at']
            if mode in ('older','conflict'):dash['snapshotVersion']=old['snapshotVersion']
            if mode=='older':dash['observedAt']=old['at']
            if mode=='future':dash['observedAt']=clock+60000
            route.fulfill(response=reply,json=state)
        page.route('**/api/state*',intercept)
        stages=[]
        for mode,reason in [('older','更早的行情批次'),('503',None),('conflict','同一时点行情批次冲突'),
                            ('future','行情批次时点超前'),('resume',None)]:
            with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state'):
                btn.click()
            expect(btn).to_be_enabled()
            if reason:expect(page.locator('#degradeNote')).to_contain_text(reason)
            cards=page.locator('[data-state-card]')
            if mode=='resume':
                expect(box).to_contain_text(sample['snapshotVersion'])
                assert set(cards.evaluate_all('els=>els.map(x=>x.dataset.stateCard)'))=={'C01','C02','C38','C17'}
                for card in cards.all():expect(card).to_contain_text(sample['snapshotVersion'])
            else:expect(cards).to_have_count(0)
            stages.append(dict(injection=mode,receiptNodes=cards.count(),rejection=reason))
        assert not errors,errors
        views.append(dict(path=path,role=role,width=page.viewport_size['width'],stages=stages))
    assert not events.read_text()
    return dict(views=views,live=False,physicalDevice=False,notifications=0,
        sourceSha256=[hashlib.sha256(f.read_bytes()).hexdigest() for f in [prior,shared['source']]],
        note='Retained IDs, injected order/version/time/503 faults. Recovery of stock publication disclosures only, not live index ticks.')
if __name__=='__main__':main(verify,shared['prepare'])
