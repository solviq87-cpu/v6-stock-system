"""EV11: isolated withdrawal, deadline and restoration checks. No trading receipts."""
import json
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    results=[]
    events=root/'wash-events'
    events.write_text('')
    for page,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        at=1797904800000
        errors=[]
        day='2026-12-22'
        page.on('pageerror',lambda e:errors.append(str(e)[:160]))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        page.clock.install(time=(at-1000)/1000)
        page.clock.pause_at(at/1000)
        active=True
        def guard(route):
            req=route.request
            if not req.url.startswith(base+'/') or req.method!='GET':
                errors.append(req.method)
                return route.abort()
            if urlsplit(req.url).path!='/api/state':return route.continue_()
            response=route.fetch()
            state=response.json()
            q=at-1000
            row=dict(code='600001',name='隔离异动样本',price=12.1,pct=2,quoteAt=q,quoteSource='test',
                     evidenceDay=day,days=3,threshold=20,nearThr=16,status='top',gain=21,
                     historyEvidence=dict(startDay='2026-12-17',endDay=day,startClose=10,endPrice=12.1,
                     endBasis='intraday-quote',endSource='test',endQuoteAt=q,expiresAt=q+15000,
                     source='test',receivedAt=q-1))
            n=int(active)
            state.update(trading=True,isSnapshot=False,marketFrozen=False,snapshotDay='20261222',
                marketClock=dict(day=day,trading=True),dashboard=dict(indices=[
                    dict(name='隔离测试指数',price=10,quoteSource='test',quoteAt=at)]),
                abMove=dict(asOf=at,stockSnapshotAt=at-500,stockSnapshotVersion='a'*64,barsVersion=1,
                    validThrough=q+15000,hasIntradayEndpoints=True,status='ok',totalScanned=1,
                    items=[row] if active else [],count=n,total=n,
                    scanCoverage=dict(receivedRows=1,eligible=1,excludedRows=0,evaluated=1,missingHistory=0,
                     unprocessed=0,reportedHits=n,fullMarketCertified=False,zeroHitsVerified=False)))
            route.fulfill(response=response,json=state)
        page.route('**/*',guard)
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=40000)
        page.locator('#pauseBtn').evaluate('b=>b.click()')
        page.locator('[data-go=opp]:visible').first.evaluate('b=>b.click()')
        page.locator('#poolTabs button').filter(has_text='异动轨迹').evaluate('b=>b.click()')
        cards=page.locator('#poolList .face-quote[data-stock]')
        def refresh():
            with page.expect_response(lambda res:urlsplit(res.url).path=='/api/state'):
                page.locator('#refreshNow').evaluate('b=>b.click()')
            expect(page.locator('#refreshNow')).to_be_enabled()
        def advance(delta):
            page.clock.fast_forward(at+delta-page.evaluate('Date.now()'))
        expect(cards).to_have_count(1)
        active=False
        refresh()
        expect(cards).to_have_count(0)
        active=True
        refresh()
        expect(cards).to_have_count(1)
        advance(14000)
        expect(cards).to_have_count(1)
        advance(14001)
        expect(cards).to_have_count(0)
        expect(page.locator('#poolList')).to_contain_text('过期')
        print(role,'home',flush=True)
        at+=30000
        advance(0)
        refresh()
        expect(cards).to_have_count(1)
        page.goto(base+'/nova/index.html#/opportunities/movement',wait_until='domcontentloaded')
        details=page.locator('[data-move-record] summary')
        expect(details).to_contain_text('异动扫描原记录',timeout=25000)
        actual=page.locator('.fy-stock-card[data-code="600001"]')
        expect(actual).to_have_count(1)
        advance(14001)
        expect(actual).to_have_count(0)
        expect(details).to_contain_text('历史异动记录')
        assert not errors and not events.read_text(),errors
        results.append(dict(width=page.viewport_size['width'],role=role,withdrawn=True,restored=True,
                            boundaryIncluded=True,expiredBoth=True,historyRetained=True))
        page.unroute_all(behavior="wait")
        page.close()
    return dict(syntheticOnly=True,views=results,notifications=0)


if __name__=='__main__':main(verify)
