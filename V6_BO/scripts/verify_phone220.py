"""C16. Only the disposable socket-disabled challenge transport is allowed."""
import json,re,shutil,sys,tempfile,time
from pathlib import Path
from playwright.sync_api import expect,sync_playwright
from verify_recovery141 import verify,LOCK,MASK,inbox


def check(page,base,password,directory,width,*,change=False):
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
    expect(page.locator('#identityName')).to_contain_text('当前会话 · 编辑身份')
    if page.locator('#menuBtn').is_visible():
        page.locator('#menuBtn').click()
    page.locator('.dgroup-head:visible').filter(has_text='账户与安全').first.click()
    page.locator('[data-anchor=phoneCard]:visible').first.click()
    card=page.locator('#phoneCard')
    expect(card.locator('dd').first).to_have_text(MASK)
    button=card.get_by_role('button').first
    def open_form():
        button.click()
        page.locator('#bindPhoneNum').fill('12025550124')
        page.locator('#bindPhonePwd').fill(password)
    if not change:
        open_form()
        page.locator('#modalCancel').click()
        expect(page.locator('#bindFields')).to_have_count(0)
    open_form()
    with page.expect_response(base+LOCK+'bind-phone') as response:
        page.locator('#modalOk').click()
    assert not response.value.json()['ok']
    assert response.value.json().get('code')=='OTP_REQUIRED'
    expect(page.locator('#bindStatus')).to_contain_text('请请求并验证')
    widget=page.locator('#bindFields [data-auth-purpose=bind-phone]')
    with page.expect_response(base+LOCK+'forgot') as sent:
        widget.get_by_role('button',name='请求验证码',exact=True).click()
    assert sent.value.json()['ok']
    for _ in range(60):
        if inbox(directory):break
        time.sleep(.1)
    value=re.search(r'本次验证码：([0-9]{6})',inbox(directory)[-1])[1]
    code=widget.locator('input[type=password]')
    if change:
        code.fill(value)
        with page.expect_response(base+LOCK+'verify-code') as answer:
            widget.get_by_role('button',name='验证身份',exact=True).click()
        grant=answer.value.json()
        assert grant['ok'] and 'resetToken' not in grant
        expect(widget).to_contain_text('身份已核验')
        with page.expect_response(base+LOCK+'phone') as read, page.expect_response(base+LOCK+'bind-phone') as saved:
            page.locator('#modalOk').click()
        response=saved.value.json()
        assert response['ok'] and response['ownershipVerified'] is False
        assert saved.value.request.post_data_json['otpToken']==grant['otpToken']
        assert response['masked']==read.value.json()['masked']=='120******24'
        expect(page.locator('#bindFields')).to_have_count(0)
        page.reload(wait_until='domcontentloaded')
        expect(card.locator('dd').first).to_have_text(response['masked'],timeout=15000)
        assert len(inbox(directory))==1
        page.close()
        return dict(width=width,changed=True,maskedReadback=True,reload=True,externalDelivery=False)
    code.fill(str((int(value)+1)%1000000).zfill(6))
    with page.expect_response(base+LOCK+'verify-code') as bad:
        widget.get_by_role('button',name='验证身份',exact=True).click()
    assert not bad.value.json()['ok']
    expect(code).to_have_value('')
    page.clock.fast_forward(301000)
    expect(widget).to_contain_text('本次核验已过期')
    expect(code).to_be_disabled()
    page.locator('#modalCancel').click()
    expect(card.locator('dd').first).to_have_text(MASK)
    assert len(inbox(directory))==1
    page.close()
    return dict(width=width,masked=True,cancelled=True,expired=True,wrongRejected=True,externalDelivery=False)


if __name__=='__main__':
    from functools import partial
    results=[]
    with sync_playwright() as p:
        browser=p.chromium.launch(executable_path=shutil.which('chromium'))
        for width in [1440,390]:
            with tempfile.TemporaryDirectory() as d:
                results.append(verify(browser,width,Path(d),True,card=partial(check,change='--change' in sys.argv)))
        browser.close()
    with open(sys.argv[1],'x') as f:
        json.dump(results,f,indent=2)
