"""MD08 MD29. Off-session refusal on the real local route, then browser-only timing controls."""
from verify_brief58 import main,local_pair,expect
import json,time,datetime

def verify(browser,base,password,root):
    edit,view,key,visitor,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    edit.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
    edit.clock.install()
    edit.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
    code=edit.get_by_label('核对股票代码')
    code.fill('600519',timeout=20000)
    run=edit.get_by_role('button',name='核对报价',exact=True)
    api=base+'/api/quote-cross-check?code=600519'
    cn=datetime.datetime.now(datetime.timezone(datetime.timedelta(hours=8)))
    assert cn.hour<9 or cn.hour>=16
    with edit.expect_response(api) as resp:run.click()
    assert resp.value.json()['status']=='session-closed'
    expect(edit.get_by_text('非连续竞价时段，未联网核对',exact=False).first).to_be_visible()
    fixed=edit.evaluate('Date.now()')
    calls=[]
    def controlled(route):
        at=fixed
        def sample(ago):
            return dict(checkedAt=datetime.datetime.fromtimestamp(at/1000,datetime.timezone.utc).isoformat(),
                        status='sources-agree-unverified',sourceStatuses=[
                            dict(provider=k,quoteAt=at-offset,inConsensus=True,status='eligible-for-comparison')
                            for k,offset in [('tencent',ago),('sina',0)]])
        calls.append(route.request.method)
        if len(calls)==2:
            delayed.append(route)
            return
        route.fulfill(json=dict(ok=True,code='600519',ifindResearch=sample(10000),**sample(1000)))
    delayed=[]
    edit.route(api,controlled)
    run.click()
    marker=edit.locator('[data-comparison-until]')
    expect(marker).to_have_count(2)
    edit.clock.fast_forward(6000)
    expect(marker).to_have_count(1)
    expect(marker).to_contain_text('公开来源')
    edit.clock.fast_forward(9000)
    expect(marker).to_have_count(0)
    expect(edit.get_by_text('原报价已过期或时点无效',exact=False)).to_have_count(2)
    assert calls==['POST']
    code.fill('000001')
    expect(edit.get_by_text('原报价已过期或时点无效',exact=False)).to_have_count(0)
    code.fill('600519')
    run.click()
    for _ in range(80):
        if delayed:break
        edit.wait_for_timeout(30)
    assert delayed
    code.fill('000001')
    code.fill('600519')
    delayed[0].fulfill(json=dict(ok=True,code='600519',status='rate-limited'))
    expect(run).to_be_enabled()
    expect(edit.get_by_text('核对请求较密',exact=False)).to_have_count(0)
    assert not events.read_text()
    return dict(mode='actual session-closed, browser timing and race controls only',realConsensus=False,
                separateDeadlines=True,automaticRequests=0,lateReplyHidden=True,notifications=0)
if __name__=='__main__':main(verify)
