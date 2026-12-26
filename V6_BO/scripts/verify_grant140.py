"""FD087. Compare ephemeral codes in memory only on a disposable installation."""
import json,re
from verify_brief58 import main,local_pair
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    issue=base+'/api/auth/code'
    events=root/'wash-events'
    events.write_text('')
    pages=[]
    for width in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.set_default_timeout(10000)
        page.clock.install()
        page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
        grant=page.locator('[data-device-grant]')
        role=page.get_by_label('授权身份',exact=True)
        dialog=page.get_by_role('alertdialog')
        def press(label):
            button=page.get_by_role('button',name=label,exact=True)
            if width==390:button.tap()
            else:button.click()
        def generate():
            press('生成一次性授权码')
            with page.expect_response(lambda r:r.url==issue) as received:
                dialog.get_by_role('button',name='确认执行').click()
            data=received.value.json()
            assert data['ok'] and data['role']=='view' and data['expMin']==5
            assert re.fullmatch('[1-9][0-9]{5}',data['code'])
            expect(grant).to_have_attribute('data-device-grant','visible')
            assert grant.inner_text()=='只读临时授权码 '+data['code']+' · 自签发起 5 分钟内有效'
            return data['code']
        expect(grant).to_be_empty()
        press('生成一次性授权码')
        role.select_option('edit')
        expect(dialog).to_have_count(0)
        role.select_option('view')
        code=generate()
        print(width,'matched',flush=True)
        other=browser.new_page(service_workers='block')
        other.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
        other.get_by_text('使用设备授权码',exact=True).click()
        other.get_by_label('设备授权码',exact=True).fill(code)
        with other.expect_response(lambda r:r.url==base+'/api/auth/redeem') as reply:
            other.get_by_role('button',name='兑换并登录',exact=True).click()
        redeemed=reply.value.json()
        assert redeemed['ok']
        access=other.request.get(base+'/api/lock/status',headers=dict(origin,Authorization='Bearer '+redeemed['deviceToken'])).json()
        assert access['role']=='view'
        other.close()
        role.select_option('edit')
        expect(grant).to_be_empty()
        role.select_option('view')
        generate()
        press('隐藏授权码')
        expect(grant).to_be_empty()
        generate()
        page.clock.fast_forward(300001)
        expect(grant).to_be_empty()
        print(width,'cleared',flush=True)
        pages.append(dict(width=width,role=access['role'],initialEmpty=True,matched=True,redeemed=True,
            changedRoleCleared=True,changedConfirmationCancelled=True,hidden=True,expiredWithBrowserClock=True))
        page.close()
    assert not events.read_text()
    return dict(pages=pages,notifications=0,temporaryInstallation=True)
if __name__=='__main__':main(verify)
