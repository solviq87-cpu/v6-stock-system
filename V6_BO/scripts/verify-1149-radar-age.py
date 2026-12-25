"""C38 synthetic timing boundaries on an isolated frozen home page."""
import json
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    _,page,_,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    at=1797904800000  # 2026-12-22 10:00 CST
    phase=['ready']
    writes=[]
    def guard(route):
        req=route.request
        if not req.url.startswith(base+'/') or req.method!='GET':
            writes.append(req.method)
            return route.abort()
        if urlsplit(req.url).path!='/api/state':
            return route.continue_()
        if phase[0]=='offline':
            return route.abort('connectionreset')
        response=route.fetch()
        state=response.json()
        tick=at if phase[0]=='ready' else at+2000
        items=[dict(code=code,name='测试'+code,quoteSource='fixture',price=10,pct=2,
                    quoteAt=tick-age,receivedAt=tick,canTrade=False,canNotify=False)
               for code,age in [('600001',15000),('600002',1000),('600003',15001)]]
        state.update(snapshotDay='20261222',marketFrozen=False,isSnapshot=False,trading=True,
            marketClock=dict(day='2026-12-22',trading=True),
            dashboard=dict(indices=[dict(name='测试指数',quoteAt=tick,price=10,quoteSource='fixture')]),
            fastStockMoves=dict(phase='morning',tradeDate='2026-12-22',checkedAt=tick,items=items,
                                failed=phase[0]=='failed'))
        return route.fulfill(response=response,json=state)
    page.route('**/*',guard)
    page.clock.set_fixed_time(at/1000)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    page.goto(base+'/m',wait_until='domcontentloaded')
    expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=45000)
    panel=page.locator('#radarList')
    expect(panel).to_be_visible()
    steps=[]
    def check(step,active):
        for i in range(1,4):
            row=panel.locator('.list-item').filter(has_text='测试60000'+str(i))
            expect(row).to_have_count(1)
            expect(row.locator('.dot.ok')).to_have_count(int(i in active),timeout=2000)
            expect(row).to_contain_text('异动观察' if i in active else '历史观察')
        steps.append(dict(step=step,active=active))
    print(panel.locator('.dot.ok').count(),flush=True)
    check('boundary',[1,2])
    page.clock.set_fixed_time((at+1)/1000)
    check('expired',[2])
    page.clock.set_fixed_time((at+2000)/1000)
    for status,active in [('offline',[]),('failed',[]),('recover',[1,2])]:
        phase[0]=status
        with page.expect_request(lambda r:urlsplit(r.url).path=='/api/state'):
            page.locator('#refreshNow').evaluate('e=>e.click()')
        expect(page.locator('#refreshNow')).to_be_enabled()
        check(status,active)
    assert not writes and not events.read_text()
    return dict(steps=steps,syntheticOnly=True,notifications=0,writes=0,width=page.viewport_size['width'])


if __name__=='__main__':main(verify)
