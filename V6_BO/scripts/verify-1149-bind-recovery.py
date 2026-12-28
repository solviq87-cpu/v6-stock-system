"""Original recovery form, temporary editor devices and disconnected transport only."""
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
        owner,other,third=[post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12),
                            name=name))['deviceToken'] for name in ['first','second','third']]
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),owner)['masked']==MASK
    with server(root,setup,private=True) as port:
        base='http://127.0.0.1:'+str(port)
        devices=get('devices',owner)['items']
        assert len(devices)==3
        revoke_id=next(x['id'] for x in devices if 'third' in x['name'])
        def window(key):
            page=browser.new_page(service_workers='block')
            page.set_default_timeout(6500)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
            page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
            form=page.locator('#recoveryPhoneForm')
            form.locator('[name=phone]').fill('12025550124')
            form.locator('[name=password]').fill(password)
            return page,form,form.locator('[data-auth-purpose=bind-phone]')
        def submit(ctx,route,name):
            page,form,widget=ctx
            with page.expect_response(lambda r:r.url==base+LOCK+route) as captured:
                form.get_by_role('button',name=name,exact=True).click()
            assert 'no-store' in captured.value.headers['cache-control']
            return captured.value.json()
        def issue(ctx,key,mode,expected,label):
            (root/'fixture-mode').write_text(mode)
            n=len(inbox(root))
            r=submit(ctx,'forgot','请求验证码')
            assert r['ok'],r.get('code')
            query=dict(ticket=r['ticket'],purpose='bind-phone')
            assert not post('otp-delivery',query,owner if key!=owner else other)['ok']
            for _ in range(50):
                read=post('otp-delivery',query,key)
                if read.get('deliveryStatus')!='pending':break
                time.sleep(.1)
            result=submit(ctx,'otp-delivery','查询发送状态')
            assert result['deliveryStatus']==expected,(mode,result.get('deliveryStatus'))
            assert set(result)=={'ok','deliveryStatus','expiresIn'}
            expect(ctx[2]).to_contain_text(label)
            report['deliveries'].append(dict(mode=mode,status=expected,label=label,crossSessionDenied=True,
                                            expires=result['expiresIn']))
            return r,re.search(r'本次验证码：([0-9]{6})',inbox(root)[n])[1]
        def confirm(ctx,value):
            ctx[2].locator('input[type=password]').fill(value)
            return submit(ctx,'verify-code','验证身份')
        first=window(owner)
        failed,old=issue(first,owner,'reject','failed','发送失败')
        earliest=time.monotonic()+failed['resendAfter']+1
        assert not confirm(first,old)['ok']
        second=window(other)
        issue(second,other,'disconnect','unknown','受理状态未知')
        last=window(third)
        accepted='网关已受理，终端收件待确认'
        _,code=issue(last,third,'accept','accepted',accepted)
        grant=confirm(last,code)
        assert grant['ok']
        bind=dict(currentPassword=password,phone='12025550124',otpToken=grant['otpToken'])
        assert post('bind-phone',bind,other)['code']=='OTP_REQUIRED'
        assert post('revoke',dict(id=revoke_id),owner)['revoked']==1
        denied=post('bind-phone',bind,third)
        assert (denied.get('locked') or denied.get('ok') is False) and get('status',third)['role'] is None
        assert get('phone',owner)['masked']==MASK
        time.sleep(max(0,earliest-time.monotonic()))
        retry,new=issue(first,owner,'accept','accepted',accepted)
        assert retry['ticket']==failed['ticket'] and retry['expiresIn']<failed['expiresIn']
        assert new!=old and not confirm(first,old)['ok']
        verified=confirm(first,new)
        assert verified['ok']
        expect(first[2]).to_contain_text('身份已核验')
        first[1].get_by_role('button',name='保存',exact=True).click()
        saved=submit(first,'bind-phone','确认保存')
        assert saved['ok'] and saved['masked']=='120******24' and not saved['ownershipVerified']
        expect(first[0].locator('[data-recovery-phone-status]')).to_contain_text(saved['masked'])
        assert not post('bind-phone',dict(bind,otpToken=verified['otpToken']),owner)['ok']
        assert get('phone',other)['masked']==saved['masked']
        report.update(revokedDenied=True,wrongSessionDenied=True,originalPreserved=True,
                      failedCodeDenied=True,rotatedCodeDenied=True,retrySeconds=failed['resendAfter'],
                      sameTicket=True,confirmedOnce=True,ownershipVerified=False)
        for ctx in (first,second,last):
            ctx[0].close()
    with server(root,setup,private=True) as port:
        assert get('status',third)['role'] is None
        assert get('phone',owner)['masked']=='120******24'
        report.update(restarted=True,at=datetime.now(timezone.utc).isoformat())
    return report


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        result=verify(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(result,out,indent=2,ensure_ascii=False)
        out.write('\n')
