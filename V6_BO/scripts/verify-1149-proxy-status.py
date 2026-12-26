"""Exercise RT036 over a loopback reverse proxy and a disposable installation."""
from http.client import HTTPConnection, IncompleteRead
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Thread
from datetime import datetime, timezone
import json
import re
import time
from verify_external50 import inbox
import secrets
import shutil
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from verify_external50 import server, request, ROOT, LOCK, PHONE, TRANSPORT, MASK


class Gateway(BaseHTTPRequestHandler):
    hop = {'connection','keep-alive','proxy-connection','transfer-encoding','upgrade','trailer','te'}

    def log_message(self,*args):
        pass

    def do_GET(self):
        port = self.server.target
        if not port:
            self.send_error(503)
            return
        upstream = HTTPConnection('127.0.0.1',port,timeout=15)
        headers = {k:v for k,v in self.headers.items() if k.lower() not in self.hop}
        headers['X-Forwarded-For'] = self.client_address[0]
        try:
            upstream.request(self.command,self.path,self.rfile.read(int(headers.get('Content-Length',0))),headers)
            res = upstream.getresponse()
            self.send_response_only(res.status)
            for key,value in res.getheaders():
                if key.lower() not in self.hop:
                    self.send_header(key,value)
            self.end_headers()
            self.wfile.write(res.read())
        except (BrokenPipeError,ConnectionResetError,IncompleteRead):
            pass
        finally:
            upstream.close()

    do_POST = do_GET


def verify(root, browser, proxy):
    port = proxy.server_port
    base = 'http://127.0.0.1:'+str(port)
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    setup,password,viewer=(secrets.token_hex(18) for _ in range(3))
    report=dict(disposable=True, externalDelivery=False, observations=[], screens=[])
    def post(name,body,token=None):
        return request(port,LOCK+name,'POST',body,token)[1]
    for phase in ('initial','restart'):
        with server(root,setup) as target:
            proxy.target=target
            if phase=='initial':
                assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
                edit=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
                assert post('change',dict(password=password,newPassword=viewer,role='view'),edit)['ok']
                pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Test viewer'))
                assert post('pending-approve',dict(req=pending['req'],allow=True),edit)['ok']
                view=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
                assert post('bind-phone',dict(currentPassword=password,phone=PHONE),edit)['masked']==MASK
            def roster():
                return sorted((d['role'],d['id']) for d in request(port,LOCK+'devices',token=edit)[1]['items'])
            before=roster()
            def check(stage,expected):
                for who,key,role in [('anonymous',None,None),('reader',view,expected),('owner',edit,'edit')]:
                    code,bad,_=request(port,LOCK+'status','POST',{},key)
                    assert code==405 and not bad.get('role')
                    status,data,h=request(port,LOCK+'status',token=key)
                    assert status==200 and data['role']==role and 'no-store' in h['Cache-Control']
                    assert data['boundPhone']==(MASK if role=='edit' else None) and PHONE not in json.dumps(data)
                    report['observations'].append(dict(stage=stage,who=who,role=role,post=code,retry=status,
                                                       masked=bool(data['boundPhone']),noStore=True))
            check(phase,'view' if phase=='initial' else None)
            assert roster()==before
            if phase=='initial':
                pages=[]
                for width,key,role in [(1440,edit,'编辑'),(390,view,'只读')]:
                    page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
                    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
                    page.goto(base+LOCK+'status')
                    page.evaluate("key=>localStorage.setItem('qd_device',key)",key)
                    page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
                    expect(page.locator('#identityName')).to_contain_text('当前会话 · '+role+'身份')
                    pages.append(page)
                    report['screens'].append(dict(width=width,identity=role))
                target_id=next(i for role,i in before if role=='view')
                assert not post('revoke',dict(id=target_id),view)['ok'] and roster()==before
                assert post('revoke',dict(id=target_id),edit)['revoked']==1
                check('revoked',None)
                after=roster()
                assert after==[r for r in before if r[0]=='edit']
                pages[1].reload(wait_until='domcontentloaded')
                expect(pages[1].get_by_text("访问口令",exact=True).first).to_be_visible()
                assert pages[1].locator("#identityName").count()==0
                report["readerReturnedToLogin"]=True
                proxy.target=None
                assert request(port,LOCK+'status',token=edit)[0]==503
                report['interruption']=503
            else:
                assert after==before
                pages[0].reload(wait_until='domcontentloaded')
                expect(pages[0].locator('#identityName')).to_contain_text('当前会话 · 编辑身份')
                for page in pages:
                    page.close()
                report.update(ownerRestored=True,rosterStable=True)
    assert not (root/'fixture-inbox').exists()
    new_password=secrets.token_hex(18)
    change=dict(role='view',password=password,newPassword=new_password)
    with server(root,setup) as proxy.target:
        fp=secrets.token_hex(12)
        req=post('trust',dict(password=viewer,role='view',fp=fp,name='Second reader'))['req']
        assert post('pending-approve',dict(req=req,allow=True),edit)['ok']
        reader=request(port,LOCK+'pending-status?req='+req)[1]['token']
        original=roster()
        for key in (None,reader,view):
            assert not post('change',change,key)['ok']
        flag=root/'fixture-access-write-failure'
        flag.touch()
        try:
            failure=post('change',change,edit)
            assert not failure['ok'] and '回滚' in failure['error']
        finally:
            flag.unlink()
        assert original==roster() and request(port,LOCK+'status',token=reader)[1]['role']=='view'
    (root/'fixture-mode').write_text('accept')
    with server(root,setup,private=True) as proxy.target:
        assert original==roster() and request(port,LOCK+'status',token=reader)[1]['role']=='view'
        assert post('change',change,edit)['code']=='OTP_REQUIRED'
        page=browser.new_page(service_workers='block',viewport=dict(width=1440,height=920))
        page.set_default_timeout(9000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(edit)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
        form=page.locator('[data-setting-form]').filter(has_text='更换只读口令')
        for name,value in [('password',password),('newPassword',new_password),('repeat',new_password)]:
            form.locator('[name='+name+']').fill(value)
        widget=form.locator('[data-auth-purpose=change-password]')
        widget.get_by_role('button',name='请求验证码').click()
        code=widget.locator('input[type=password]')
        expect(code).to_be_enabled()
        for _ in range(60):
            if inbox(root):break
            time.sleep(.1)
        code.fill(re.search(r'本次验证码：([0-9]{6})',inbox(root)[-1])[1])
        widget.get_by_role('button',name='验证身份').click()
        expect(widget).to_contain_text('身份已核验')
        form.get_by_role('button',name='保存',exact=True).click()
        with page.expect_response(lambda r:r.url==base+LOCK+'change') as saved:
            form.get_by_role('button',name='确认保存').click()
        result=saved.value.json()
        assert result['ok'] and result['role']=='view' and not result['unchanged']
        expect(form).to_contain_text('只读口令已更新')
        assert post('change',saved.value.request.post_data_json,edit)['code']=='OTP_REQUIRED'
        assert request(port,LOCK+'status',token=reader)[1]['role'] is None
        page.close()
    with server(root,setup,private=True) as proxy.target:
        assert roster()==after
        assert request(port,LOCK+'status',token=reader)[1]['role'] is None
        assert not post('unlock',dict(role='view',password=viewer,fp=fp))['ok']
        login=dict(role='view',password=new_password,fp=fp)
        assert post('unlock',login)['code']=='OTP_REQUIRED'
        n=len(inbox(root))
        purpose='new-device'
        _,issued,headers=request(port,LOCK+'forgot','POST',dict(login,purpose=purpose))
        assert issued['ok']
        cookie=headers['Set-Cookie'].split(';')[0]
        for _ in range(60):
            if len(inbox(root))>n:break
            time.sleep(.1)
        digits=re.search(r'本次验证码：([0-9]{6})',inbox(root)[n])[1]
        verify_body=dict(purpose=purpose,fp=fp,code=digits,ticket=issued['ticket'])
        grant=request(port,LOCK+'verify-code','POST',verify_body,cookie=cookie)[1]
        assert grant['ok']
        login.update(otpToken=grant['otpToken'])
        assert post('unlock',login)['code']=='OTP_REQUIRED'
        def enter(body):
            return request(port,LOCK+'unlock','POST',body,cookie=cookie)[1]
        assert enter(dict(login,fp=secrets.token_hex(12)))['code']=='OTP_REQUIRED'
        pending=enter(login)
        assert enter(login)['code']=='OTP_REQUIRED'
        assert pending['pending'] and post('pending-approve',dict(req=pending['req'],allow=True),edit)['ok']
        fresh=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
        assert request(port,LOCK+'status',token=fresh)[1]['role']=='view'
        report['change']=dict(refused=['anonymous','reader','revoked','noGrant','usedGrant'],
            persistenceRollback=True,deviceSurvivedRestart=True,privateTransport='local-only',
            settingsUI='只读口令已更新',oldReaderInvalidated=True,oldPasswordDenied=True,newApproval='view')
    return report


if __name__=='__main__':
    with ThreadingHTTPServer(('127.0.0.1',0),Gateway) as gateway, tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        Thread(target=gateway.serve_forever,daemon=True).start()
        try:
            evidence=verify(Path(folder),browser,gateway)
            evidence['at']=datetime.now(timezone.utc).isoformat()
        finally:
            gateway.shutdown()
            browser.close()
    with open(sys.argv[1],'x') as output:
        json.dump(evidence,output,indent=2,ensure_ascii=False)
        output.write('\n')
