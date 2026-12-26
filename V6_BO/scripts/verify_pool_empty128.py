"""EV08. Verify the native pool tabs against the retained historical batch."""
import json
from playwright.sync_api import expect
from verify_brief58 import local_pair,main
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(editor,base,token)['closeScan']
    rows=[]
    for p,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(15000)
        p.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        p.locator('[data-go=opp]:visible').first.click()
        for index,pool in [(1,'quant'),(2,'auction'),(3,'intraday'),(8,'conditions'),(11,'trend'),(13,'scan'),
                           (14,'steady'),(15,'smallyang'),(16,'pre'),(17,'buzhang')]+([(19,'wash')] if role=='edit' else []):
            tab=p.locator(f'#poolTabs [data-pool="{index}"]')
            tab.tap() if role=='view' else tab.click()
            expect(p.locator('#poolSrc')).to_contain_text("opportunities('"+pool+"')")
            label=p.locator('#poolStamp').inner_text()
            msg=p.locator('#poolList').inner_text()
            print(role,pool,label,msg[:85],flush=True)
            assert label=='未判定' and '未判定' in msg and '零命中' not in msg and not errors
            rows.append(dict(role=role,pool=pool,message=msg))
    assert not events.read_text()
    return dict(day=scan['day'],snapshot=scan['snapshotId'],rows=rows,pushCalls=0,explicitNotRunObserved=False,verifiedZeroObserved=False)

if __name__=='__main__':
    main(verify,prepare)
