"""Disposable device approval and rate recovery over the original ten-minute window."""
from datetime import datetime, timezone
from pathlib import Path
import json
import re
import secrets
import shutil
import sys
import tempfile
import time
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, PHONE, MASK, server, request, inbox


def verify(root, browser):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    report=dict(localOnly=True, deliveries=[])
    def post(name,body,key=None):
        return request(port,LOCK+name,'POST',body,key)[1]
    def get(name,key):
        return request(port,LOCK+name,token=key)[1]
    with server(root,setup) as port:
        assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
        owner=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),owner)['masked']==MASK
    (root/'fixture-mode').write_text('accept')
    with server(root,setup,private=True) as port:
        base='http://127.0.0.1:'+str(port)
        def roster():
            return {d['id'] for d in get('devices',owner)['items']}
        initial=roster()
        def window():
            page=browser.new_page(service_workers='block')
            page.set_default_timeout(10000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
            page.locator('input[name=password]').fill(password)
            return page
        def click(page,path,label):
            with page.expect_response(lambda r:r.url==base+LOCK+path) as res:
                page.get_by_role('button',name=label,exact=True).click()
            return res.value.json()
        def grant(page,action,button):
            assert click(page,action,button)['code']=='OTP_REQUIRED'
            widget=page.locator('[data-auth-purpose=new-device]')
            expect(widget).to_be_visible()
            count=len(inbox(root))
            issued=click(page,'forgot','请求验证码')
            assert issued['ok']
            for _ in range(100):
                if len(inbox(root))>count:break
                time.sleep(.05)
            value=re.search(r'本次验证码：([0-9]{6})',inbox(root)[count])[1]
            widget.locator('input[type=password]').fill(value)
            assert click(page,'verify-code','验证身份')['ok']
            expect(widget).to_contain_text('身份已核验')
            return issued
        trust='信任本设备并登录'
        enter='进入绯曜'
        old=window()
        begun=time.monotonic()
        first=grant(old,'trust',trust)
        assert 0<first['expiresIn']<=300
        # Repeat one known invalid fixture value to exercise the local lockout policy.
        for _ in range(10):
            assert not post('unlock',dict(password='invalid-fixture',role='edit'))['ok']
        login=window()
        assert '临时锁定' in click(login,'unlock',enter)['error']
        for _ in range(4):
            assert not post('forgot',dict(purpose='reset-password',phone='invalid'))['ok']
        assert '频繁' in post('forgot',dict(purpose='reset-password',phone=PHONE))['error']
        assert len(inbox(root))==1 and roster()==initial
        report.update(start=datetime.now(timezone.utc).isoformat(),limited=['forgot','unlock'],unchanged=True)
        print('Rate window started',report['start'])
        time.sleep(first['expiresIn']+2)
        assert click(old,'trust',trust)['code']=='OTP_REQUIRED'
        assert roster()==initial and len(inbox(root))==1
        report['expiredAfter']=int(time.monotonic()-begun)
        print('Expired device denied',report['expiredAfter'])
        time.sleep(max(0,603-report['expiredAfter']))
        report['retryAfter']=int(time.monotonic()-begun)
        for page,action,label in [(old,'trust',trust),(login,'unlock',enter)]:
            grant(page,action,label)
            result=click(page,action,label)
            assert result['ok'] and result['role']=='edit'
            expect(page.locator('#recoveryPhoneForm')).to_be_visible()
            device=result['deviceToken']
            assert get('status',device)['role']=='edit'
            added,=roster()-initial
            assert post('revoke',dict(id=added),owner)['revoked']==1
            assert get('status',device)['role'] is None and roster()==initial
            page.reload(wait_until='domcontentloaded')
            expect(page.locator('input[name=password]')).to_be_visible()
            report['deliveries'].append(dict(action=action,role='edit',settings=True,revoked=True,loginVisible=True))
            page.close()
        assert len(inbox(root))==3
        report.update(end=datetime.now(timezone.utc).isoformat(),messages=3)
    return report
if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=verify(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(result,out,indent=2,ensure_ascii=False)
        out.write('\n')
