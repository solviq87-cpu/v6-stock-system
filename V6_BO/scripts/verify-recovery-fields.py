"""Only browser-side denials. No challenge or password request leaves the browser."""
import json,secrets,shutil,sys,tempfile
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from verify_recovery141 import verify,LOCK,PHONE,inbox

def check(page,base,password,directory,width):
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    calls=[]
    response={}
    def intercept(route):
        calls.append(route.request.url.split('/')[-1])
        route.fulfill(json=response,headers={'Cache-Control':'no-store'})
    for name in ['forgot','verify-code','reset-pwd']:
        page.route(base+LOCK+name,intercept)
    page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
    toggle=page.get_by_text('找回访问口令',exact=True)
    widget=page.locator('[data-auth-purpose=reset-password]')
    code=widget.locator('input[type=password]')
    def click(item):
        item.tap() if width==390 else item.click()
    def submit(name):
        click(page.get_by_role('button',name=name,exact=True))
    rejected=[]
    for key in ['ticket','otpToken','resetToken']:
        for case in ['missing','zero','malformed']+(['mismatch'] if key=='resetToken' else []):
            click(toggle)
            widget.locator('input[type=tel]').fill(PHONE)
            ticket,grant=secrets.token_hex(24),secrets.token_hex(24)
            response=dict(ok=True,expiresIn=180,ticket=ticket)
            def corrupt():
                if case=='missing':response.pop(key)
                else:response[key]={'zero':0,'malformed':'bad','mismatch':secrets.token_hex(24)}[case]
            if key=='ticket':corrupt()
            prior=len(calls)
            submit('请求验证码')
            if key=='ticket':
                expect(widget).to_contain_text('没有返回有效验证请求')
            else:
                expect(code).to_be_enabled()
                code.fill('123456')
                response=dict(ok=True,expiresIn=180,otpToken=grant,resetToken=grant)
                corrupt()
                submit('验证身份')
                expect(widget).to_contain_text('核验凭证与本次用途不符')
            expect(code).to_be_disabled()
            page.get_by_label('新口令',exact=True).fill(password)
            page.get_by_label('再次输入新口令',exact=True).fill(password)
            submit('重设口令')
            expect(page.get_by_text('请先完成找回身份验证',exact=False)).to_be_visible()
            assert calls[prior:]==(['forgot'] if key=='ticket' else ['forgot','verify-code'])
            state=page.evaluate('JSON.stringify([localStorage,sessionStorage,location.href,document.body.innerText])')
            assert ticket not in state and grant not in state
            rejected.append(key+'/'+case)
            click(toggle)
            expect(widget).to_be_hidden()
    assert not inbox(directory)
    page.close()
    return dict(width=width,rejected=rejected,resetRequests=calls.count('reset-pwd'),privateFieldsAbsent=True)

if __name__=='__main__':
    views=[]
    with sync_playwright() as api:
        browser=api.chromium.launch(executable_path=shutil.which('chromium'))
        for width in (1440,390):
            with tempfile.TemporaryDirectory() as tmp:
                views.append(verify(browser,width,Path(tmp),card=check))
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(dict(views=views,scope='browser interception for denial only',outboundSockets=False),out,indent=2)
        out.write('\n')
