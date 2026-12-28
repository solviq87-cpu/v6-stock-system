"""Controlled browser timing only. Never use as a market or candidate receipt."""
import json,datetime as dt
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,*_=local_pair(browser,base,password)
    day=wait_for_scan(editor,base,token)['closeScan']['day']
    at=int(dt.datetime.fromisoformat(day+'T10:15:00+08:00').timestamp()*1000)
    flags=dict(canNotify=False,canTrade=False)
    sample=dict(**flags,generatedAt=at,liveCertified=False,completeForScope=False,
        snapshotDay=day.replace('-',''),screening=dict(source='candidatePool',bound=True,
        submitted=1,qualified=1,excluded=0,unjudged=0,truncated=0,stockSnapshotAt=at-500,
        snapshotVersion='d'*64),candidates=[dict(**flags,code='600519',name='时钟测试样本',
        price=12.34,pct=2.12,quoteAt=at-598000,receivedAt=at-597000,evidenceAt=at-200,
        tradeDate=day,quoteSource='fixture')])
    results=[]
    for width,path in [(1440,'/'),(390,'/m')]:
        page=browser.new_page(viewport=dict(width=width,height=930),has_touch=width==390,service_workers='block')
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+path,wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click(timeout=12000)
        tab=page.locator('#poolTabs [data-pool="21"]')
        page.route('**/api/shortline?*',lambda r:r.fulfill(json=sample,headers={'Cache-Control':'private, no-store'}))
        tab.wait_for()
        page.evaluate('at=>{const t=performance.now(); Date.now=()=>at+Math.floor(performance.now()-t)}',at)
        tab.tap() if width==390 else tab.click()
        panel=page.locator('#poolList')
        expect(panel).to_contain_text('入选时行情',timeout=1500)
        expect(panel.locator('.face-quote .pr')).to_have_text('12.34')
        expect(panel.locator('.face-quote .cd')).to_have_text('600519')
        expect(panel).to_contain_text('短线初筛已过期',timeout=4000)
        expect(panel.locator('.face-quote')).to_have_count(0)
        results.append(width)
        page.close()
    return dict(controlled=True,live=False,widths=results)

if __name__=='__main__':main(verify,prepare)
