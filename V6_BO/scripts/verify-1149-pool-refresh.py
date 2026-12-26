"""Same-day withdrawal on the product entry. Isolated state changes, no market proof."""
import json
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect

POOLS={'十四条件':'myrules','全市场扫描':'trendScan','稳态上行':'steadyUp','形态前沿':'ztPre',
       '小阳线':'smallyang','趋势轨道':'trendPool','涨停图谱':'ztPool'}
EDIT={'一进二':'yierList','二进三':'lianbanList','连板接力':'lianbanList'}


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    results=[]
    events=root/'wash-events'
    events.write_text('')
    for page,role,key in [(edit,'edit',token),(view,'view',visitor)]:
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)[:160]))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        active=True
        def guard(route):
            req=route.request
            if not req.url.startswith(base+'/') or req.method!='GET':
                errors.append(req.method)
                return route.abort()
            if urlsplit(req.url).path!='/api/state':return route.continue_()
            response=route.fetch()
            state=response.json()
            at=1797904800000
            rows=[dict(code='600001',name='隔离样本',price=12.1,pct=2,level=2,quoteAt=at,quoteSource='test')] if active else []
            day='2026-12-22'
            state.update(trading=False,isSnapshot=True,marketFrozen=True,snapshotDay='20261222',
                marketClock=dict(day=day,trading=False),dashboard=dict(indices=[
                    dict(name='隔离测试指数',price=10,quoteSource='test',quoteAt=at)]),ztDay=day)
            for field in POOLS.values():
                state[field]=dict(date=day,items=rows) if field=='myrules' else rows
            if role=='edit':
                state.update(yierList=[dict(r,level=1) for r in rows],lianbanList=rows,yierAsOf=day,lianbanAsOf=day)
            route.fulfill(response=response,json=state)
        page.route('**/*',guard)
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=40000)
        page.locator('#pauseBtn').evaluate('b=>b.click()')
        page.locator('[data-go=opp]:visible').first.evaluate('b=>b.click()')
        cards=page.locator('#poolList .face-quote[data-stock]')
        for label in [*POOLS,*(EDIT if role=='edit' else {})]:
            page.locator('#poolTabs button').filter(has_text=label).evaluate('b=>b.click()')
            expect(cards).to_have_count(1)
            for active in (False,True):
                with page.expect_response(lambda res:urlsplit(res.url).path=='/api/state'):
                    page.locator('#refreshNow').evaluate('b=>b.click()')
                expect(page.locator('#refreshNow')).to_be_enabled()
                expect(cards).to_have_count(int(active))
            print(role,label,flush=True)
            results.append(dict(width=page.viewport_size['width'],role=role,pool=label,withdrawn=True,restored=True))
        page.unroute_all(behavior='wait')
        assert not errors and not events.read_text(),errors
        page.close()
    return dict(syntheticOnly=True,views=results,notifications=0)


if __name__=='__main__':main(verify)
