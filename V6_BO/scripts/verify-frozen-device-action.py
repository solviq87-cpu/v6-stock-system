"""C15 / UI13 / STATE07. Temporary isolated devices, no real approval or delivery."""
import json,secrets
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    devices={}
    editor,viewer,_,_,origin,headers=local_pair(browser,base,password,devices=devices)
    api=base+'/api/lock/'
    secret=secrets.token_hex(20)
    def post(path,data,h=headers):
        return editor.request.post(api+path,headers=h,data=data).json()
    assert post('change',dict(role='view',password=password,newPassword=secret))['ok']
    events=root/'wash-events'
    results=[]
    for width,allow in [(390,True),(1440,False)]:
        events.write_text('')
        name='Temporary '+str(width)
        pending=post('unlock',dict(role='view',password=secret,name=name,fp=secrets.token_hex(14)),origin)
        assert pending.get('pending'),(width,list(pending),pending.get('error'))
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,service_workers='block')
        page.set_default_timeout(9000)
        actions=[]
        offline=['pending-list']
        def guard(route):
            req=route.request
            if not req.url.startswith(base+'/'):
                return route.abort()
            if req.url==api+offline[0]:
                return route.abort()
            if req.method=='GET' or req.url==api+'pending-list':
                return route.continue_()
            if req.url in (api+'pending-approve',api+'revoke'):
                actions.append(req.url.split('/')[-1])
                return route.continue_()
            return route.abort()
        page.route('**/*',guard)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices['edit'])+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
        page.locator('#dangerBtns [data-danger=撤销设备]').first.evaluate('e=>e.click()')
        expect(page.locator('#view-account')).to_be_visible()
        expect(page.locator('#deviceList')).to_contain_text('待审批列表未确认')
        expect(page.locator('#deviceList [data-dev-revoke]').first).to_be_visible()
        assert not actions
        stamp=page.locator('#deviceCard .stamp')
        expect(stamp).to_have_text('待审批未确认')
        offline[0]=''
        page.locator('[data-go=account]').first.evaluate('e=>e.click()')
        row=page.locator('#deviceList .list-item').filter(has_text=name)
        decide=row.locator('[data-dev-ok]' if allow else '[data-dev-no]')
        expect(stamp).to_have_text('1 台待批准')
        offline[0]='devices'
        page.locator('[data-go=account]').first.evaluate('e=>e.click()')
        expect(page.locator('#deviceList')).to_contain_text('设备列表未确认')
        expect(stamp).to_have_text('待审批未确认')
        expect(page.locator('#deviceList button')).to_have_count(0)
        offline[0]=''
        page.locator('[data-go=account]').first.evaluate('e=>e.click()')
        expect(stamp).to_have_text('1 台待批准')
        decide.click()
        expect(page.locator('#modalBody')).to_contain_text(name)
        page.locator('#modalCancel').click()
        assert not actions
        decide.click()
        with page.expect_response(api+'pending-approve') as receipt:
            page.locator('#modalOk').click()
        data=receipt.value.request.post_data_json
        assert data.get('expectedName')==name and data.get('req')==pending['req'] and data.get('allow') is allow
        assert isinstance(data.get('expectedTs'),int)
        expect(page.locator('#toast')).to_contain_text('已回读列表')
        status=viewer.request.get(api+'pending-status?req='+pending['req'],headers=origin).json()
        if allow:
            auth=dict(origin,Authorization='Bearer '+status['token'])
            def role():
                return viewer.request.get(api+'status',headers=auth).json().get('role')
            assert role()=='view'
            row.locator('[data-dev-revoke]').click()
            expect(page.locator('#modalBody')).to_contain_text(name)
            expect(page.locator('#modalBody')).not_to_contain_text('模拟')
            with page.expect_response(api+'revoke') as receipt:
                page.locator('#modalOk').click()
            assert receipt.value.json().get('revoked')==1
            expect(page.locator('#toast')).to_contain_text('撤销设备授权已完成，已回读列表')
            assert role() is None
        else:
            assert status.get('state')=='denied',list(status)
        assert actions==(['pending-approve','revoke'] if allow else ['pending-approve'])
        expect(row).to_have_count(0)
        expect(stamp).to_have_text('无待批准')
        assert events.read_text()==('push;push;' if allow else 'push;')
        results.append(dict(width=width,allowed=allow,actions=actions,unknownOnPartial=True,staleActionsCleared=True,pendingRecovered=True,confirmedEmpty=True,cancelNoWrite=True,readBack=True,revoked=allow))
        page.close()
    return dict(views=results,isolated=True,externalDelivery=False)


if __name__=='__main__':
    main(verify)
