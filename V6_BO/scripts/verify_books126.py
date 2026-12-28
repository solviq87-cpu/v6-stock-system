"""C10 / maintenance. Disposable accounts only. Server refusal, no fills."""
from playwright.sync_api import expect
from verify_brief58 import main,local_pair
import json

def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    for p,key,role in [(viewer,visitor,'view'),(page,token,'edit')]:
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.set_default_timeout(13000)
    paper=base+'/api/paper'
    authority=base+'/api/research/order-account'
    day='2026-12-18'
    def books():
        return page.request.get(paper,headers=headers).json()['paper']
    original=books()
    order='c10-offline-invalid-lot'
    denied=page.request.post(authority,headers=headers,data=dict(accountId='pre',action='submit',
        order=dict(orderId=order,symbol='600519',tradeDate=day,quantity=1,side='buy',limitPrice=1)))
    assert denied.status==400 and denied.json()['ok'] is False
    private=[]
    viewer.on('request',lambda r:private.append(r.url) if r.url.startswith(paper) else None)
    viewer.goto(base+'/m',wait_until='domcontentloaded')
    expect(viewer.locator('#paperCheck')).to_have_text('未核验',timeout=20000)
    expect(viewer.locator('#paperChoice')).to_be_hidden()
    assert not private
    page.goto(base+'/',wait_until='domcontentloaded')
    page.locator('[data-go=assets]:visible').first.click()
    for name in ['A','B']:
        expect(page.locator('#sim'+name)).to_contain_text('双账一致')
    page.locator('#paperChoice').select_option('pre')
    page.locator('[data-sim^=暂停]').first.click()
    panel=page.locator('main [data-signal-account-scope=pre]')
    pool=page.locator('main [data-signal-account-scope=pool]')
    expect(panel).to_be_visible(timeout=20000)
    expect(pool).to_have_count(0)
    def evidence(p,host,which):
        host.locator('[data-paper-evidence-day]').fill(day)
        with p.expect_response(paper+'/execution-score?date='+day) as r:
            host.get_by_role('button',name='核对该日执行').click()
        data=r.value.json()
        assert data['ok'],data.get('error')
        evidence=data['evidence'][which]
        assert evidence['accountId']==which and evidence['day']==day
        expect(host.locator('[data-paper-receipt='+which+']')).to_have_attribute('data-day',day)
        return evidence
    pre=evidence(page,panel,'pre')
    expect(panel).to_contain_text(order)
    assert pre['rejected']['count']==1 and pre['rejected']['rows'][0]['orderId']==order
    switch=page.get_by_role('group',name='模拟盘账户切换')
    switch.locator('[data-book=pool]').click()
    expect(panel).to_have_count(0)
    a=evidence(page,pool,'pool')
    assert a['rejected']['count']==0
    expect(pool).not_to_contain_text(order)
    switch.locator('[data-book=pre]').click()
    def mismatched(route):
        response=route.fetch()
        data=response.json()
        data['evidence']['pre']=data['evidence']['pool']
        route.fulfill(response=response,json=data)
    url=paper+'/execution-score?date='+day
    page.route(url,mismatched)
    panel.locator('[data-paper-evidence-day]').fill(day)
    panel.get_by_role('button',name='核对该日执行').click()
    expect(panel).to_contain_text('明细未核平')
    expect(panel).not_to_contain_text(order)
    page.unroute(url,mismatched)
    assert evidence(page,panel,'pre')==pre
    panel.get_by_text('核对完整委托和拒单审计').click()
    expect(page.locator('main select[name=accountId]')).to_have_value('pre')
    expect(page.locator('main')).to_contain_text('委托状态')
    page.get_by_role('button',name='读取拒单审计').click()
    expect(page.locator('main')).to_contain_text(order)
    mobile=browser.new_page(service_workers='block',viewport=dict(width=390,height=915),has_touch=True,is_mobile=True)
    mobile.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    mobile.set_default_timeout(15000)
    mobile.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
    expect(mobile.locator('#pillRole')).to_contain_text('身份：编辑',timeout=20000)
    mobile.locator('#inCardId').fill('C10')
    mobile.locator('#btnCard').tap()
    mobile.locator('#outCard a[data-original-card=C10]').tap()
    mobile.locator('main [data-book=pre]').tap()
    controls=mobile.locator('main details[data-paper-maintenance=pre]')
    receipts=[]
    for label in ['核对并修复仓位','归档多余流水']:
        if not controls.evaluate('el=>el.open'):controls.locator('summary').first.tap()
        controls.get_by_role('button',name=label).tap()
        with mobile.expect_response(lambda r:r.url==paper and r.request.method=='POST') as r:
            mobile.get_by_role('alertdialog').get_by_role('button',name='确认执行').tap()
        ack=r.value.json()
        assert ack['ok'] and ack['accountId']=='pre' and ack['changed']==0
        expect(mobile.get_by_role('alertdialog')).to_have_count(0)
        expect(mobile.get_by_text('已回读核对',exact=False).first).to_be_visible()
        receipts.append([r.value.request.post_data_json['action'],ack['changed'],ack['revision']])
    after=books()
    for k in original:
        for f in ['trackingFingerprint','cash','realized','positions','tradesTotal','enabled']:
            assert after[k][f]==original[k][f],f
    assert not private and not events.read_text()
    return dict(scope='isolated paper only',controls=receipts,muse='C10',widths=[1440,390],
        day=day,pre=pre,pool=a,foreignBlocked=True,accountSwitch=True,authorityAudit=True,
        unchanged=True,viewerRequests=0,notifications=0)

if __name__=='__main__':
    main(verify)
