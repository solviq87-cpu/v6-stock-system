"""UI07. Disposable local paper accounts only. No fills or broker calls."""
import json
from verify_brief58 import main,local_pair
from playwright.sync_api import expect

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/order-account'
    def read(key='pre',view='read',offset=None):
        params=dict(accountId=key,view=view)
        if offset is not None:
            params.update(afterSequence=offset)
        response=page.request.get(url,headers=headers,params=params).json()
        assert response['ok'] and response['paperOnly'] and not response['brokerConnected'],response
        return response['result']
    def reject(n):
        order=dict(orderId=f'ui07-{n:03}',symbol='600000',side='buy',quantity=1,limitPrice=1,tradeDate='2026-12-18')
        r=page.request.post(url,headers=headers,data=dict(accountId='pre',action='submit',order=order))
        assert r.status==400 and r.json()['ok'] is False,(n,r.status,r.text()[:100])
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)))
    page.goto(base+'/nova/index.html#/assets/ledger',wait_until='domcontentloaded')
    for key in ['pre','pool']:
        expect(page.locator(f'main [data-signal-account-kind=ledger][data-signal-account-scope={key}]')).to_be_visible(timeout=30000)
    before=[read(k)['fingerprint'] for k in ('pre','pool')]
    page.goto(base+'/nova/index.html#/assets/authority?focus=settlement-pre')
    body=page.locator('main')
    def click(name):
        body.get_by_role('button',name=name,exact=True).click(timeout=12000)
    click('读取拒单审计')
    expect(body).to_contain_text('审计记录 0 条')
    for i in range(1,102):
        reject(i)
    click('读取拒单审计')
    expect(body).to_contain_text('审计记录 101 条 · 本页 100 条')
    reject(102)
    click('下一页审计')
    expect(body).to_contain_text('拒单记录已变化')
    expect(body).not_to_contain_text('ui07-101')
    click('从首页重读审计')
    first,last=read(view='audit',offset=0),read(view='audit',offset=100)
    rows=first['events']+last['events']
    assert first['head']==last['head']==rows[-1]['fingerprint']
    assert len(rows)==102 and all(r['request']['orderId']==f'ui07-{i:03}' and r['reasonCodes'] for i,r in enumerate(rows,1))
    for width in (1440,390):
        page.set_viewport_size(dict(width=width,height=900))
        expect(body).to_contain_text('审计记录 102 条 · 本页 100 条')
        expect(body).to_contain_text(rows[99]['fingerprint'])
        click('下一页审计')
        expect(body).to_contain_text('审计记录 102 条 · 本页 2 条')
        for r in rows[100:]:
            for value in [r['request']['orderId'],r['fingerprint'],*r['reasonCodes']]:
                expect(body).to_contain_text(value)
        expect(body).not_to_contain_text('ui07-100')
        click('上一页审计')
        expect(body).to_contain_text('ui07-001')
    def corrupt(route):
        response=route.fetch()
        data=response.json()
        data['result']['events'][0]['previousHash']='0'*64
        route.fulfill(response=response,json=data)
    page.route(url,corrupt,times=1)
    click('下一页审计')
    expect(body).to_contain_text('审计记录未核实')
    expect(body).not_to_contain_text('ui07-101')
    click('从首页重读审计')
    expect(body).to_contain_text('ui07-100')
    body.locator('select[name=accountId]').select_option('pool')
    click('读取拒单审计')
    expect(body).to_contain_text('审计记录 0 条')
    expect(body).not_to_contain_text('ui07-')
    denial=viewer.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor),params=dict(accountId='pre',view='audit'))
    assert denial.status==403 and denial.json()==dict(ok=False,locked=True,readOnly=True,error='需要当前编辑会话'),denial.status
    assert before==[read(k)['fingerprint'] for k in ('pre','pool')]
    assert not events.read_text() and not errors,errors
    return dict(widths=[1440,390],pages=[100,2],driftBlocked=[101,102],brokenBoundaryBlocked=True,
                last=rows[-1],viewerStatus=denial.status,unchangedAccounts=before,poolAudit=0,pushCalls=0,brokerConnected=False)

if __name__=='__main__':
    main(verify)
