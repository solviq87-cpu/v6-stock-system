"""FN080 / RT085. Read both original queue views. Never start a monitor."""
import json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    page,_,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    path=base+'/api/research/stock-observation-status'
    url=path+'?view=workload'
    for h in (origin,dict(origin,Authorization='Bearer '+visitor)):
        r=page.request.get(url,headers=h)
        assert (r.status==403 or r.json().get('locked')) and 'followups' not in r.json()
    assert page.request.post(url,headers=headers,data={}).status==405
    invalid=['view=unknown','view=workload&view=workload','view=workload&limit=1','view=workload&token=other']
    for query in invalid:
        r=page.request.get(path+'?'+query,headers=headers)
        assert r.status==400 and not r.json()['ok'] and 'queue' not in r.json()
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
    panel=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='建立逐股证据包',exact=True))
    button=panel.get_by_role('button',name='核对队列计数',exact=True)
    output=panel.locator('.fy-signal-research-output')
    def read():
        with page.expect_response(url) as response:button.click()
        expect(button).to_be_enabled()
        assert 'no-store' in response.value.headers['cache-control']
        return response.value.json()
    first=read()
    assert first['ok'] and not first['monitorRunning']
    expect(output).to_contain_text('采集待办 '+str(first['queued'])+' · 已到期 '+str(first['due']))
    page.route(url,lambda route:route.abort(),times=1)
    with page.expect_event('requestfailed',predicate=lambda r:r.url==url):button.click()
    expect(panel.locator('[data-research-state=error]')).to_be_visible()
    expect(output).to_be_empty()
    def bad(route):
        r=route.fetch()
        data=r.json()
        data['due']=data['queued']+1
        route.fulfill(response=r,json=data)
    page.route(url,bad,times=1)
    read()
    expect(panel.locator('output')).to_contain_text('采集和复访计数未对齐')
    expect(output).to_be_empty()
    restored=read()
    assert restored==dict(first,asOf=restored['asOf']) and restored['asOf']>=first['asOf']
    expect(output).to_contain_text('复访待办 '+str(restored['followups']['pending']))
    raw=page.request.get(path,headers=headers).json()
    assert raw['ok'] and raw['queue']['counts']['total']==restored['total']
    assert raw['researchFollowups']['counts']['total']==restored['followups']['total']
    assert not events.read_text()
    return dict(scope='isolated instance, browser-only invalid due count',denied=['anonymous','viewer'],
                wrongMethod=405,invalid=len(invalid),disconnectCleared=True,invalidDueCleared=True,
                rawMatched=True,restored=restored,notifications=0)
if __name__=='__main__':main(verify)
