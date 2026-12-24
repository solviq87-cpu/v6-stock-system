"""SYS02. Outside market hours only, isolated replica and actual sealed batch."""
import json
from datetime import datetime,timezone,timedelta
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan
from playwright.sync_api import expect

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    before=wait_for_scan(page,base,token)['closeScan']
    snapshot=before['snapshotId']
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/pulse/market-overview',wait_until='domcontentloaded')
    card=page.locator('[data-close-market-batch="'+snapshot+'"]')
    expect(card).to_be_visible(timeout=25000)
    now=datetime.now(timezone(timedelta(hours=8)))
    assert now.weekday()>4 or now.hour<9 or now.hour>=16
    result=page.request.post(base+'/api/refresh',headers=headers,data={'module':'pool'}).json()
    assert result['ok'] and result['marketFrozen'] and '休市' in result['note'],result.get('note')
    card.get_by_role('link',name='查看同批扫描回执').click()
    with page.expect_response(lambda r:'/api/v6/matches?' in r.url and 'scope=close' in r.url) as batch:
        page.get_by_role('button',name='查看本批六条件与命中').click()
    pool=batch.value.json()
    assert pool['snapshotId']==snapshot and pool['items'] and not events.read_text()
    code=pool['items'][0]['code']
    expect(page.locator('[data-close-scan=matches] [data-close-code="'+code+'"]')).to_be_visible()
    return dict(at=now.isoformat(),day=before['day'],snapshot=snapshot,marketFrozen=result['marketFrozen'],note=result['note'],readback=pool['snapshotId'],first=code,pushCalls=0)
if __name__=='__main__':
    main(verify,prepare)
