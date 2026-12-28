"""SYS09 / SYS02. Collect current authenticated scan and check transport cancellation with real receipts."""
import json,os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(page,base,token)['closeScan']
    day,snapshot=scan['day'],scan['snapshotId']
    evidence=page.request.get(base+'/api/research/public-sectors',headers=headers,params=dict(scope='close',day=day)).json()
    assert evidence['snapshotId']==snapshot and evidence['result']['day']==day
    Path(os.environ['FAYO_SECTOR_FILE']).write_text(json.dumps(evidence['result'],ensure_ascii=False))
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/opportunities/conditions',wait_until='domcontentloaded')
    panel=page.locator('[data-close-fourteen="'+snapshot+'"]')
    expect(panel).to_be_visible(timeout=25000)
    url='/api/myrules?scope=close&day='+day+'&snapshot='+snapshot+'&offset=0'
    assert viewer.request.get(base+url,headers=dict(origin,Authorization='Bearer '+visitor)).json()['locked']
    records=page.evaluate("""async url=>{
       const headers={Authorization:'Bearer '+localStorage.getItem('qd_device')};
       const stop=new AbortController();
       const one=fetch(url,{headers,signal:stop.signal}).then(r=>r.json()).catch(e=>e.name);
       const two=fetch(url,{headers}).then(r=>r.json());
       setTimeout(()=>stop.abort(),20);
       const [a,b]=await Promise.all([one,two]);
       return [a==='AbortError',b.items?.length,b.snapshotId];
    }""",url)
    print('subscribers',records,flush=True)
    assert records==[True,25,snapshot]
    panel.get_by_role('button',name='核对十四条件',exact=True).click()
    expect(panel.locator('[data-fourteen-code]')).to_have_count(25,timeout=24000)
    stats=page.request.get(base+'/api/reference-strategy-stats',headers=headers).json()['closeReview']
    assert stats['reviewed']==25 and stats['snapshotId']==snapshot
    assert not events.read_text()
    return dict(day=day,snapshot=snapshot,counts=scan['counts'],priorDay=scan['priorDay'],members=len(evidence['result']['members']),
                viewerDenied=True,oneCancelled=records[0],readback=stats['reviewed'],pushCalls=0)
if __name__=='__main__':
    main(verify,prepare)
