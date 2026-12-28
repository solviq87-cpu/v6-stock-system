"""C15. Exercise temporary device grants with unconfigured delivery on a fresh isolated service."""
import json,secrets
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    devices={}
    editor,viewer,*_=local_pair(browser,base,password,devices=devices)
    api=base+'/api/auth/'
    results=[]
    for width,role in [(390,'view'),(1440,'edit')]:
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,service_workers='block')
        page.set_default_timeout(9000)
        requests=[]
        def guard(route):
            req=route.request
            if req.url==api+'code':
                requests.append(req.post_data_json.get('role'))
                return route.continue_() if requests==[role] else route.abort()
            if req.url.startswith(base+'/') and (req.method=='GET' or req.url==base+'/api/lock/pending-list'):
                return route.continue_()
            return route.abort()
        page.route('**/*',guard)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(devices['edit'])+");localStorage.setItem('qd_role','edit')")
        page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=20000)
        page.locator('[data-go=account]').first.evaluate('e=>e.click()')
        assert page.evaluate("""async()=>{
            const auth=window.TianShuAPI.auth;
            const invalid=await Promise.all([auth.genAuthCode('只读观看'),auth.changePassword('unknown')]);
            return invalid.every(v=>v.status==='error'&&v.error.code==='INVALID_ROLE');
        }""")
        selector=page.locator('#authRole')
        expect(selector).to_have_value('view')
        if role=='edit':
            selector.select_option('edit')
        btn=page.locator('#genAuthCode')
        btn.click()
        expect(page.locator('#modalTitle')).to_contain_text('只读观看' if role=='view' else '编辑')
        page.locator('#modalCancel').click()
        assert not requests
        btn.click()
        with page.expect_response(api+'code') as response:
            page.locator('#modalOk').click()
        assert requests==[role]
        receipt=response.value.json()
        assert receipt.get('role')==role and receipt.get('expMin')==5
        expect(page.locator('#authCodeBox')).to_be_visible()
        code=page.locator('#authCodeVal').text_content()
        assert code==receipt['code']
        if role=='view':
            selector.select_option('edit')
        else:
            page.locator('[data-go=home]').first.evaluate('e=>e.click()')
        assert not page.locator('#authCodeVal').text_content()
        def redeem():
            return viewer.request.post(api+'redeem',headers={'Origin':base},data=dict(code=code,fp=secrets.token_hex(10))).json()
        granted=redeem()
        assert granted.get('ok') and granted.get('role')==role
        status=viewer.request.get(base+'/api/lock/status',headers={'Authorization':'Bearer '+granted['token']}).json()
        assert status.get('role')==role
        assert redeem().get('ok') is False
        results.append(dict(width=width,requested=requests,redeemed=role,sessionRole=status['role'],
                            cancelNoWrite=True,cleared=True,secondRejected=True))
        page.close()
    return dict(views=results,invalidRolesRejected=True,isolated=True,externalDelivery=False)


if __name__=='__main__':
    main(verify)
