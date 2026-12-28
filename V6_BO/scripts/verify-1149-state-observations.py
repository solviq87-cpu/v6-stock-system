"""Four frozen receipts. Replay real market and journal clocks without implying live results."""
import hashlib,json,os,shutil,sys
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at

assets=Path(os.environ['FAYO_DATA_ROOT'])
source=assets/'opening140-1797921626966.json'
sample=json.loads(source.read_bytes())
clock=1797921820000
empty='--empty-store' in sys.argv

def prepare(original):
    def start(root,*a,**kw):
        if not empty:shutil.copytree(assets/'saved140/public-evidence/signal-evidence',root/'data/signal-evidence')
        shutil.copyfile(source,root/'stocks_snapshot.json')
        return replay_at(original,clock,lambda s:s)(root,*a,**kw)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,role,key,route in [(editor,'edit',token,'/'),(viewer,'view',visitor,'/m')]:
        page.clock.set_fixed_time((clock+30000)/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            page.goto(base+route,wait_until='domcontentloaded')
        s=response.value.json()
        d=s['dashboard']
        assert d['snapshotVersion']==sample['snapshotVersion'] and d['observedAt']==sample['at']
        radar=s['opportunityRadar']
        codes=[r['code'] for r in radar['items']]
        assert radar['day']=='2026-12-22' and radar['total']==len(codes)==len(set(codes))
        if empty:
            assert radar['status']=='not-yet-observed' and not codes,radar['status']
        else:
            assert radar['status']=='observed' and codes
        for row in radar['items']:
            path=root/'data/signal-evidence'/radar['day']/row['code']/(row['stateEvidenceId']+'.json')
            saved=json.loads(path.read_bytes())['evidence']
            assert saved['code']==row['code'] and saved['signalId']==row['stateEvidenceId']
            assert saved['inputs']['metrics']['opportunityRadar']['revision']==row['revision']
        assert not d['indices'] and not d['rows'] and d['mood']['upRatio'] is None
        fields={'dashboard.snapshotVersion':d['snapshotVersion'],'dashboard.indices':'未提供',
            'dashboard.rows':'未提供','dashboard.mood.upRatio':'未提供',
            'opportunityRadar.items':'未提供' if empty else radar['day']+' · '+str(len(codes))+' 条：'+'、'.join(codes)}
        cards=[]
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
            box=page.locator('[data-state-card="'+card+'"]:visible')
            expect(box).to_be_visible(timeout=8000)
            box.locator('summary').click()
            for field,value in fields.items():
                line=box.locator('[data-state-field="'+field+'"]')
                expect(line).to_be_visible()
                assert line.inner_text().split(' · ',1)[1]==value,(field,line.inner_text(),value)
            assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            cards.append(card)
            if card=='C01':page.locator('#drawerClose').click()
        assert not errors,errors
        results.append(dict(role=role,radarStatus=radar['status'],cards=cards,width=page.viewport_size['width'],fields=fields))
    assert not events.read_text()
    return dict(views=results,sourceSha256=hashlib.sha256(source.read_bytes()).hexdigest(),
                replayAt=clock,sourceAt=sample['at'],live=False,physicalDevice=False,notifications=0)
if __name__=='__main__':main(verify,prepare)
