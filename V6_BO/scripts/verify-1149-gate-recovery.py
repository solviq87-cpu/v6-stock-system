"""FN070, FN072. Recover from a lost setup response and a failed approval write."""
from datetime import datetime, timezone
from pathlib import Path
import json
import secrets
import shutil
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, server, request, inbox


def check(root, browser, width):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    setup,password,viewer=(secrets.token_hex(18) for _ in range(3))
    def post(name,body,key=None):
        return request(port,LOCK+name,'POST',body,key)[1]
    with server(root,setup) as port:
        base='http://127.0.0.1:'+str(port)
        def login_page(w):
            page=browser.new_page(viewport={'width':w,'height':880},has_touch=w==390,service_workers='block')
            page.set_default_timeout(14000)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.goto(base+'/nova/index.html#/settings/security',wait_until='domcontentloaded')
            return page
        def enter(page,pwd,role):
            page.get_by_label('访问口令',exact=True).fill(pwd)
            page.get_by_label('登录身份').select_option(role)
        owner=login_page(width)
        setup_calls=[]
        def lose_response(route):
            setup_calls.append(route.fetch(max_retries=0).json()['ok'])
            route.abort()
        owner.route(base+LOCK+'setup',lose_response)
        enter(owner,password,'edit')
        owner.get_by_label('初始化凭证（按部署要求填写）').fill(setup)
        owner.get_by_role('button',name='创建口令并进入绯曜').click()
        expect(owner.get_by_text('服务器已有访问口令，请重新登录以核验身份。')).to_be_visible()
        assert setup_calls==[True] and not owner.evaluate("localStorage.getItem('qd_device')")
        assert not owner.get_by_label('访问口令',exact=True).input_value()
        enter(owner,password,'edit')
        owner.get_by_role('button',name='进入绯曜',exact=True).click()
        expect(owner.get_by_role('button',name='账户与授权')).to_be_visible()
        editor=owner.evaluate("localStorage.getItem('qd_device')")
        assert request(port,LOCK+'status',token=editor)[1]['role']=='edit'
        assert post('change',dict(role='view',password=password,newPassword=viewer),editor)['ok']
        guest=login_page(390 if width==1440 else 1440)
        enter(guest,viewer,'view')
        with guest.expect_response(base+LOCK+'unlock') as pending:
            guest.get_by_role('button',name='进入绯曜',exact=True).click()
        req=pending.value.json()['req']
        assert post('pending-approve',dict(req=req,allow=True),editor)['ok']
        path=LOCK+'pending-status?req='+req
        fault=root/'fixture-access-write-failure'
        fault.touch()
        with guest.expect_response(base+path) as failed:
            pass
        res=failed.value.json()
        assert not res['ok'] and res['state']=='pending' and res['code']=='APPROVAL_SAVE_RETRY' and 'token' not in res
        assert not guest.evaluate("localStorage.getItem('qd_device')")
        fault.unlink()
        with guest.expect_response(base+path) as retry:
            pass
        assert retry.value.json()['state']=='allowed'
        expect(guest.get_by_role('button',name='账户与授权')).to_be_visible()
        reader=guest.evaluate("localStorage.getItem('qd_device')")
        assert reader and request(port,LOCK+'status',token=reader)[1]['role']=='view'
        assert request(port,path)[1]['state']=='gone' and not inbox(root)
        guest.close()
        owner.close()
    with server(root,setup) as port:
        assert request(port,path)[1]['state']=='gone'
        assert request(port,LOCK+'status',token=reader)[1]['role']=='view'
    return dict(setupWidth=width,setupWrites=len(setup_calls),relogin='edit',pendingWidth=390 if width==1440 else 1440,
                withheldOnFault=True,retryRole='view',consumedAfterRestart=True,notifications=0)
if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        views=[]
        for width in (1440,390):
            with tempfile.TemporaryDirectory() as folder:
                views.append(check(Path(folder),browser,width))
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(dict(at=datetime.now(timezone.utc).isoformat(),views=views,localOnly=True,realDelivery=False),out,indent=2,ensure_ascii=False)
        out.write('\n')
