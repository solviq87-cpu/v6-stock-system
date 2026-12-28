"""UI04/C14/FN059. Disposable accounts. No message, external request or real credential."""
import json,secrets
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    devices={}
    editor,viewer,key,visitor,origin,headers=local_pair(browser,base,password,devices=devices)
    key=devices['edit']
    events=root/'wash-events'
    events.write_text('')
    endpoint=base+'/api/lock/change'
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(visitor)+");localStorage.setItem('qd_role','view')")
    viewer.goto(base+'/m',wait_until='domcontentloaded')
    expect(viewer.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
    assert viewer.locator('#pwdCard button:disabled').count()==4
    assert viewer.locator('#pwdCard input:disabled').count()==4
    viewer.close()
    views=[]
    for width in (1440,390):
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,service_workers='block')
        page.set_default_timeout(13000)
        roles=[]
        unexpected=[]
        def guard(route):
            req=route.request
            if req.url==endpoint and req.method=='POST':
                role=req.post_data_json['role']
                roles.append(role)
                if role=='view':
                    route.continue_()
                else:
                    route.abort()
            elif req.url.startswith(base+'/') and (req.method=='GET' or req.url==base+'/api/lock/pending-list'):
                route.continue_()
            else:
                unexpected.append(req.method)
                route.abort()
        page.route('**/*',guard)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
        page.locator('[data-go=account]').first.evaluate('e=>e.click()')
        card=page.locator('#pwdCard')
        expect(card).to_be_visible()
        card.locator('#pwdNew').fill('unused draft')
        card.get_by_role('button',name='修改只读口令').click()
        expect(card.locator('#pwdNew')).to_have_value('')
        card.locator("#pwdCur").fill("unused draft")
        page.locator("[data-go=home]").first.evaluate("e=>e.click()")
        expect(card.locator("#pwdCur")).to_have_value("")
        page.locator("[data-go=account]").first.evaluate("e=>e.click()")
        new=secrets.token_hex(16)
        for field,value in [('pwdCur',password),('pwdNew',new),('pwdNew2',new)]:
            card.locator('#'+field).fill(value)
        assert '演示' not in card.locator('#pwdCode').get_attribute('placeholder')
        assert '演示' not in card.locator('#pwdNew').get_attribute('placeholder')
        expect(page.locator('#view-account')).not_to_contain_text('只做本地模拟')
        expect(card.locator('[for=pwdCur]')).to_have_text('当前编辑口令')
        card.locator('button[type=submit]').click()
        expect(page.locator('#modalTitle')).to_contain_text('只读')
        with page.expect_response(endpoint) as response:
            page.locator('#modalOk').click()
        assert roles==['view'],roles
        result=response.value.json()
        assert result.get('ok') is True and result['role']=='view' and result['purpose']=='change-password' and result['unchanged'] is False, list(result)
        expect(page.locator('#toast')).to_contain_text('只读观看口令已更新')
        def login(role,secret):
            return editor.request.post(base+'/api/lock/unlock',headers=origin,data=dict(role=role,password=secret,fp=secrets.token_hex(14))).json()
        assert not events.read_text()
        assert login('view',new).get('pending') is True
        # Only the isolated new device application invokes the unconfigured push hook.
        assert events.read_text()=='push;'
        events.write_text('')
        assert login('edit',password).get('token')
        expect(card.locator('#pwdCur')).to_have_value('')
        assert not unexpected
        page.close()
        views.append(dict(width=width,roles=roles,navigationCleared=True,viewPending=True,editorUnchanged=True))
    assert not events.read_text()
    return dict(views=views,viewerDisabled=True,isolated=True,externalDelivery=False)


if __name__=='__main__':
    main(verify)
