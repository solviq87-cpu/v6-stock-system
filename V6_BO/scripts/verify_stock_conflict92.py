"""UI05 adverse control. Substitute another authentic stock's receipt ID in an isolated browser only."""
import json
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    page,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(page,base,token)['closeScan']
    day,snapshot=scan['day'],scan['snapshotId']
    pool=page.request.get(base+'/api/v6/matches',params=dict(scope='close',day=day,limit=50),headers=headers).json()
    first,other=pool['items'][:2]
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    def mismatch(route):
        original=route.fetch()
        data=original.json()
        assert data['currentQuote']['quoteRecordId']==first['quoteRecordId']
        data['currentQuote']['quoteRecordId']=other['quoteRecordId']
        route.fulfill(response=original,json=data)
    page.route('**/api/kline?*',mismatch,times=1)
    page.goto(base+'/nova/muse-live.html#code='+first['code']+'&scan='+snapshot,wait_until='domcontentloaded')
    expect(page.locator('#metaKline')).to_contain_text('同批报价无法核对',timeout=20000)
    expect(page.locator('#outBasis')).to_be_empty()
    with page.expect_response(lambda r:'/api/kline?' in r.url and snapshot in r.url) as fresh:
        page.locator('#selPeriod').select_option('week')
    assert fresh.value.json()['currentQuote']['quoteRecordId']==first['quoteRecordId']
    expect(page.locator('#metaKline')).to_contain_text('周期=week',timeout=15000)
    page.locator('#inCode').fill(other['code'])
    expect(page.locator('#metaKline')).to_contain_text('旧图表已清空')
    assert not events.read_text()
    return dict(snapshot=snapshot,codes=[first['code'],other['code']],controlOnly=True,blocked=True,
                reread=True,cleared=True,pushCalls=0)
if __name__=='__main__':
    main(verify,prepare)
