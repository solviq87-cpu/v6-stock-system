"""Verify edit-role grant, redemption and one-device revocation on a disposable installation."""
import json,re
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    page,_,token,_,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    def active(key):
        status=page.request.get(base+'/api/lock/status',headers=dict(origin,Authorization='Bearer '+key)).json()
        assert not status.get('feishuReady')
        return status['role']
    def devices():
        return {row['id']:row['role'] for row in page.request.get(base+'/api/lock/devices',headers=headers).json()['items']}
    assert active(token)=='edit'
    before=devices()
    assert sorted(before.values())==['edit','view']
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/security')
    page.get_by_label('授权身份',exact=True).select_option('edit')
    button=lambda scope,name:scope.get_by_role('button',name=name,exact=True)
    button(page,'生成一次性授权码').click()
    dialog=page.get_by_role('alertdialog')
    with page.expect_response(base+'/api/auth/code') as issued:
        button(dialog,'确认执行').click()
    data=issued.value.json()
    assert data['ok'] is True and data['role']=='edit' and data['expMin']==5
    assert re.fullmatch('[1-9][0-9]{5}',data['code'])
    grant=page.locator('[data-device-grant]')
    expect(grant).to_have_attribute('data-device-grant','visible')
    assert grant.inner_text()=='编辑临时授权码 '+data['code']+' · 自签发起 5 分钟内有效'
    mobile=browser.new_page(viewport=dict(width=390,height=920),has_touch=True,is_mobile=True,service_workers='block')
    mobile.goto(base+'/nova/index.html#/settings/security')
    mobile.get_by_text('使用设备授权码',exact=True).tap()
    mobile.get_by_label('设备授权码',exact=True).fill(data['code'])
    with mobile.expect_response(base+'/api/auth/redeem') as redeemed:
        button(mobile,'兑换并登录').tap()
    device=redeemed.value.json()['deviceToken']
    assert active(device)=='edit'
    expect(button(mobile,'账户与授权')).to_be_visible()
    current=devices()
    assert len(current)==len(before)+1 and before.items()<=current.items()
    ident,=current.keys()-before.keys()
    assert current[ident]=='edit'
    page.goto(base+'/nova/index.html#/settings/devices')
    table=page.locator('table.fy-table').filter(has_text='设备标识')
    target=table.locator('tr').filter(has_text=ident)
    expect(target).to_have_count(1)
    button(target,'撤销').click()
    with page.expect_response(base+'/api/lock/revoke') as ack:
        button(dialog,'确认执行').click()
    receipt=ack.value.json()
    assert receipt['ok'] is True and receipt['revoked']==1
    expect(target).to_have_count(0)
    expect(page.get_by_text('已撤销 1 台并回读设备列表',exact=False).first).to_be_visible()
    assert devices()==before and active(device) is None and active(token)=='edit'
    assert not events.read_text()
    return dict(isolated=True,grantWidth=1440,redeemTouchWidth=390,role=data['role'],expMin=data['expMin'],
                displayedCodeMatched=True,redeemedRole=current[ident],revoked=receipt['revoked'],
                countVisible=True,originalDevicesPreserved=True,revokedSessionDenied=True,pushCalls=0)

if __name__=='__main__':
    main(verify)
