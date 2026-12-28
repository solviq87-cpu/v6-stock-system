"""FD066, FD071, FD072. Exercise recovery inside the existing socket-disabled fixture."""
import sys,json,re,shutil,tempfile,secrets,time
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from verify_external50 import server,request,inbox,ROOT,LOCK,PHONE,TRANSPORT,MASK

def verify(browser,width,directory,bind=False,*,card=None,installed=False):
    if not installed:
        for name in ('public','src','config','scripts','strategies','server'):
            shutil.copytree(ROOT/name,directory/name)
        for source in (*ROOT.glob('*.js'),ROOT/'package.json'):
            shutil.copyfile(source,directory/source.name)
    (directory/'fixture.cjs').write_text(TRANSPORT)
    (directory/'fixture-mode').write_text('accept')
    setup,password,new=(secrets.token_hex(18) for _ in range(3))
    with server(directory,setup) as port:
        def post(path,data,token=None):
            return request(port,LOCK+path,'POST',data,token)[1]
        assert post('setup',dict(role='edit',password=password,setupToken=setup))['ok']
        token=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),token)['masked']==MASK
    with server(directory,setup,private=True) as port:
        base='http://127.0.0.1:'+str(port)
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
        page.set_default_timeout(13000)
        if bind:
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
            page.clock.install()
        if card:
            return card(page,base,password,directory,width)
        page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
        if not bind:page.get_by_text('找回访问口令',exact=True).click()
        widget=page.locator('[data-auth-purpose=bind-phone]' if bind else '[data-auth-purpose=reset-password]')
        code=widget.locator('input[type=password]')
        phone=widget.locator('input[type=tel]')
        def submit(path,name):
            with page.expect_response(lambda r:r.url==base+LOCK+path) as received:
                button=(widget if bind else page).get_by_role('button',name=name,exact=True)
                if width==390:button.tap()
                else:button.click()
            r=received.value
            assert 'no-store' in r.headers.get('cache-control','')
            return r.request.post_data_json,r.json()
        if bind:
            form=page.locator('#recoveryPhoneForm')
            expect(form).to_be_visible()
            expect(widget).to_be_visible()
            form.locator('[name=phone]').fill('12025550124')
            form.get_by_role('button',name='取消修改').click()
            assert not form.locator('[name=phone]').input_value() and code.is_disabled()
            form.locator('[name=phone]').fill('12025550124')
            form.locator('[name=password]').fill(password)
        else:phone.fill(PHONE)
        _,issued=submit('forgot','请求验证码')
        assert issued['ok'] and re.fullmatch('[0-9a-f]{48}',issued['ticket'])
        for _ in range(60):
            if inbox(directory):break
            time.sleep(.1)
        value=re.search(r'本次验证码：([0-9]{6})',inbox(directory)[-1])[1]
        print(width,'issued')
        code.fill(str((int(value)+1)%1000000).zfill(6))
        bad,refusal=submit('verify-code','验证身份')
        assert not refusal['ok'] and not {'otpToken','resetToken'}.intersection(refusal)
        assert bad['ticket']==issued['ticket'] and code.input_value()==''
        code.fill(value)
        data,verified=submit('verify-code','验证身份')
        if bind:
            assert verified['ok'] and 'resetToken' not in verified and data['ticket']==issued['ticket']
            assert re.fullmatch('[0-9a-f]{48}',verified['otpToken'])
            expect(widget).to_contain_text('身份已核验')
            form.get_by_role('button',name='保存',exact=True).click()
            with page.expect_response(lambda r:r.url==base+LOCK+'bind-phone') as response:
                form.get_by_role('button',name='确认保存').click()
            body=response.value.request.post_data_json
            assert body['otpToken']==verified['otpToken'] and 'resetToken' not in body
            result=response.value.json()
            assert result['ok'] and result['masked']=='120******24' and result['ownershipVerified'] is False
            expect(page.locator('[data-recovery-phone-status]')).to_contain_text(result['masked'])
            assert not page.request.post(base+LOCK+'bind-phone',data=body,headers={'Origin':base,'Authorization':'Bearer '+token}).json()['ok']
            assert not form.locator('[name=password]').input_value()
            _,second=submit('forgot','请求验证码')
            assert second['ok']
            page.clock.fast_forward(301000)
            expect(widget).to_contain_text('本次核验已过期')
            assert code.is_disabled()
            page.close()
            return dict(width=width,changed=True,wrongRejected=True,ticketMatched=True,cancelled=True,masked=True,
                 otpMatched=True,noResetGrant=True,replayRejected=True,clientExpiry=True,ownershipVerified=False)
        assert verified['ok'] and verified['resetToken']==verified['otpToken']
        assert re.fullmatch('[0-9a-f]{48}',verified['otpToken']) and data['ticket']==issued['ticket']
        expect(widget).to_contain_text('身份已核验')
        print(width,'verified')
        form=widget.locator('..')
        form.get_by_label('新口令',exact=True).fill(new)
        form.get_by_label('再次输入新口令',exact=True).fill(new)
        data,saved=submit('reset-pwd','重设口令')
        assert saved['ok'] and data['resetToken']==verified['resetToken']
        expect(page.locator('#recoveryPhoneForm')).to_be_visible(timeout=18000)
        assert MASK in page.locator('[data-recovery-phone-status]').inner_text()
        state=page.evaluate("JSON.stringify([localStorage,sessionStorage,location.href,document.body.innerText])")
        assert all(v not in state for v in [issued['ticket'],verified['otpToken'],PHONE])
        assert not page.request.post(base+LOCK+'reset-pwd',data=data,headers={'Origin':base}).json()['ok']
        print(width,'redeemed')
        page.close()
        return dict(width=width,wrongRejected=True,ticketMatched=True,aliasesMatched=True,resetMatched=True,
                    replayRejected=True,masked=True,privateFieldsAbsent=True,localOnly=True)

if __name__=='__main__':
    result=[]
    with sync_playwright() as api:
        browser=api.chromium.launch(executable_path=shutil.which('chromium'))
        for width in (1440,390):
            with tempfile.TemporaryDirectory() as temp:
                result.append(verify(browser,width,Path(temp),sys.argv[2:]==['bind']))
        browser.close()
    with open(sys.argv[1],'x') as f:json.dump(dict(pages=result,outboundSockets=False),f,indent=2)
