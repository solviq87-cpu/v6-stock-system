"""C07/C11. A local pairing changes the isolated audit log while the page is open."""
import json,secrets
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    # Startup compacts repeated undelivered logs at 15 s. Start the comparison after that pass.
    import time
    time.sleep(16)
    devices={}
    editor,_,_,_,origin,headers=local_pair(browser,base,password,devices=devices)
    secret=secrets.token_hex(20)
    def post(path,data,h=headers):
        return editor.request.post(base+'/api/lock/'+path,headers=h,data=data).json()
    assert post('change',dict(role='view',password=password,newPassword=secret))['ok']
    events=root/'wash-events'
    events.write_text('')
    endpoint=base+'/api/push-log?n=200'
    views=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
        calls=[]
        def guard(route):
            req=route.request
            if req.method!='GET' or not req.url.startswith(base+'/'):
                return route.abort()
            if req.url.startswith(endpoint):
                calls.append(req.url)
            route.continue_()
        page.route('**/*',guard)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices['edit'])+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('编辑身份',timeout=30000)
        page.locator('#deskDash button[data-go=push]').first.evaluate('e=>e.click()')
        summary=page.locator('#logReadCounts')
        table=page.locator('#logRows')
        cap=page.locator('#capUsage')
        total=table.locator('tr').count()
        expect(summary).to_contain_text(f'流水总数 {total} · 本次读取 {total}')
        assert post('unlock',dict(role='view',password=secret,name='Local audit '+str(width),fp=secrets.token_hex(14)),origin)['pending']
        assert events.read_text()=='push;'
        events.write_text('')
        with page.expect_response(endpoint+'&only=accepted') as filtered:
            page.locator('#logTabs [data-f=ok]').click()
        data=filtered.value.json()
        n=data['count']
        assert n>total and data['shown']==data['sentToday']==0
        expect(summary).to_contain_text(f'流水总数 {n} · 本次读取 0')
        all_tab=page.locator('#logTabs [data-f=all]')
        all_tab.click()
        expect(table.locator('tr')).to_have_count(n,timeout=5000)
        expect(summary).to_contain_text(f'流水总数 {n} · 本次读取 {n}')
        expect(cap).to_contain_text('今日外发 0')
        page.route(endpoint,lambda r:r.abort(),times=1)
        all_tab.click()
        expect(summary).to_have_text('流水计数未核实')
        expect(cap).to_contain_text('今日外发 未知')
        expect(table.locator('tr')).to_have_count(1)
        expect(table).not_to_contain_text('Local audit')
        with page.expect_response(endpoint) as recovered:
            all_tab.click()
        final=recovered.value.json()
        assert final['count']==final['shown']==n
        expect(table.locator('tr')).to_have_count(n)
        expect(cap).to_contain_text('今日外发 0')
        for i,row in enumerate(final['log']):
            expect(table.locator('tr').nth(i)).to_contain_text(row['title'])
        assert not events.read_text()
        assert calls==[endpoint,endpoint+'&only=accepted',endpoint,endpoint]
        views.append(dict(width=width,initial=total,filteredTotal=n,recovered=n,sentToday=0,cleared=True))
        page.close()
    return dict(views=views,isolated=True,externalDelivery=False)


if __name__=='__main__':
    main(verify)
