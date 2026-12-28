"""Real Muse stock and chart before, during and after isolated transport failures."""
import hashlib,json,os
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_pages85 import prepare,wait_for_scan

def verify(browser,base,password,root):
    edit,view,token,visitor,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    scan=wait_for_scan(edit,base,token)['closeScan']
    day,snapshot=scan['day'],scan['snapshotId']
    pool=edit.request.get(base+'/api/v6/matches',params=dict(scope='close',day=day,limit=50),headers=headers).json()
    stock=next(s for s in pool['items'] if s['code']=='600797')
    rows=[]
    for page,key,role in [(edit,token,'edit'),(view,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        refresh=page.locator('#btnRefresh')
        chart=page.locator('#metaKline')
        panel=page.locator('#outStock')
        def read(action):
            with page.expect_response(lambda r:'/api/kline?' in r.url and snapshot in r.url) as fresh:
                action()
            data=fresh.value.json()
            assert data['currentQuote']['quoteRecordId']==stock['quoteRecordId']
            assert data['code']==stock['code'] and data['rows'][-1]['close']==data['currentQuote']['price']
            expect(chart).to_contain_text('周期=day',timeout=20000)
            expect(panel).not_to_be_empty()
            expect(refresh).to_be_enabled(timeout=30000)
            return dict(close=data['currentQuote']['price'],bars=len(data['rows']),id=data['currentQuote']['quoteRecordId'])
        before=read(lambda:page.goto(base+'/nova/muse-live.html#code='+stock['code']+'&scan='+snapshot,wait_until='domcontentloaded'))
        url=base+'/api/state'
        failures=[]
        for mode in ['offline','503','denied']:
            if mode=='offline':
                page.context.set_offline(True)
            elif mode=='503':
                page.route(url,lambda route:route.fulfill(status=503,body='unavailable'),times=1)
            else:
                page.route(url,lambda route:route.continue_(headers={k:v for k,v in route.request.headers.items() if k not in ('authorization','x-qd-token')}),times=1)
            refresh.click()
            expect(page.locator('#metaMarket')).to_contain_text('授权失效' if mode=='denied' else '市场查询失败',timeout=12000)
            expect(panel).to_be_empty(timeout=1500)
            expect(page.locator('#outBasis')).to_be_empty()
            expect(page.locator('#outPoolRows')).to_be_empty()
            expect(chart).not_to_contain_text('周期=day')
            failures.append(dict(mode=mode,cleared=True,chart=chart.text_content()))
            if mode=='denied':
                assert stock['code'] not in page.url
                break
            page.context.set_offline(False)
            assert read(refresh.click)==before
        rows.append(dict(role=role,width=page.viewport_size['width'],original=before,failures=failures,recoveredSameQuoteTwice=True))
    raw=(Path(os.environ['FAYO_DATA_ROOT'])/'fayo-history'/(day+'.json')).read_bytes()
    assert 'push' not in events.read_text()
    return dict(scope='Muse live, historical close, browser offline, injected 503, stripped authorization',
                rawHash=hashlib.sha256(raw).hexdigest(),day=day,snapshot=snapshot,code=stock['code'],views=rows,physicalDevice=False,pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)
