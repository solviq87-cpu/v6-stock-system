"""Replay an actual breadth archive with an empty isolated daily cache. Never generate prices."""
import hashlib,json,os,sys,time
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare

def setup(launch):
    def start(directory,*args,**kwargs):
        empty=directory/'empty-daily'
        empty.mkdir()
        os.environ['V6_CLOSE_HISTORY_DIR']=str(empty)
        return prepare(launch)(directory,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    gap=None
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        for _ in range(20):
            state=page.request.get(base+'/api/state',headers={'Origin':base,'Authorization':'Bearer '+key}).json()
            assert not state.get('closeScan') and not state.get('reviewDashboard')
            if state.get('closeInputGap'):
                break
            time.sleep(.5)
        current=state['closeInputGap']
        assert not gap or gap==current
        gap=current
        counts=gap['counts']
        assert counts['evaluated']==0 and counts['missingHistory']>0 and counts['invalidHistory']==0
        assert 'matched' not in counts and 'scored' not in counts and not gap['canTrade'] and not gap['canNotify']
        assert counts['roster']==counts['observed']+counts['unobserved']
        assert counts['observed']==sum(counts[k] for k in ['outsideBoard','excludedByPolicy','missingCapital','missingHistory'])
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        paths=[]
        for route in ['/nova/index.html#/opportunities/matches','/nova/muse-live.html','/' if role=='edit' else '/m']:
            page.goto(base+route,wait_until='domcontentloaded')
            if route in ['/','/m']:
                page.locator('[data-go=opp]:visible').first.click()
                page.locator('#poolTabs [data-pool="10"]').click()
            panel=page.locator('[data-close-input-gap]').first
            expect(panel).to_have_count(1,timeout=14000)
            text=panel.text_content()
            assert '未判定' in text and f"缺日线 {counts['missingHistory']}" in text
            assert f"行情 {counts['observed']}/{counts['roster']}" in text
            assert not page.locator('[data-close-code]').count()
            paths.append(dict(route=route,text=text,visible=panel.is_visible()))
            print(role,route,paths[-1]['visible'],flush=True)
        views.append(dict(role=role,width=page.viewport_size['width'],paths=paths))
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(gap['day']+'.json')).read_bytes()
    snapshot=json.loads(raw)['snapshot']
    assert len({r['code'] for r in snapshot['stocks']})==counts['observed']
    assert snapshot['universeSize']==counts['roster']
    assert 'push' not in events.read_text()
    return dict(rawHash=hashlib.sha256(raw).hexdigest(),gap=gap,views=views,isolatedEmptyHistory=True,physicalDevice=False,pushCalls=0)

if __name__=='__main__':
    main(verify,setup)
