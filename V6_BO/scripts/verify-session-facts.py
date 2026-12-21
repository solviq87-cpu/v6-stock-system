"""Check GET fields through original card links in a disposable, offline installation."""
import json,sys,secrets,shutil,tempfile
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from verify_external50 import server,request,ROOT,LOCK,PHONE,TRANSPORT,MASK

def verify(browser,directory):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,directory/name)
    for source in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(source,directory/source.name)
    (directory/'fixture.cjs').write_text(TRANSPORT)
    setup,password,viewer=(secrets.token_hex(18) for _ in range(3))
    results=[]
    with server(directory,setup) as port:
        def post(path,data,token=None):
            return request(port,LOCK+path,'POST',data,token)[1]
        assert post('setup',dict(role='edit',password=password,setupToken=setup))['ok']
        token=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        base='http://127.0.0.1:'+str(port)
        def check(width,role,key,configured,bound):
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            page.set_default_timeout(15000)
            page.route('**/*',lambda route:route.continue_() if route.request.url.startswith(base+'/') else route.abort())
            reads=[]
            diagnostics=[]
            page.on('request',lambda r:diagnostics.append(r.method) if r.url==base+'/api/system/readiness' else None)
            page.on('response',lambda r:reads.append(r) if r.url==base+LOCK+'status' else None)
            page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            def choose(anchor):
                if width==390:page.locator('#bottomMore').click()
                target=page.locator(('#sideDrawer' if width==390 else '.desk-groups')+' [data-anchor='+anchor+']').first
                group=target.locator('xpath=../..')
                if 'open' not in group.get_attribute('class'):group.locator('.dgroup-head').first.click()
                target.click()
            choose('pwdCard')
            expect(page.locator('#sessionFacts')).to_be_visible(timeout=18000)
            for card in ('C13','C33'):
                if card=='C33':
                    choose('card-C33')
                    reads.clear()
                    diagnostics.clear()
                    with page.expect_response(base+LOCK+'status'):
                        page.locator('[data-card-load=C33]').click()
                panel=page.locator('#sessionFacts' if card=='C13' else '#cardData-C33')
                assert reads
                response=reads[-1]
                assert response.ok and 'no-store' in response.headers['cache-control']
                d=response.json()
                assert d['role']==role and d['hasPassword'] is True and d['hasViewPassword'] is configured
                assert d['hasBoundPhone'] is bound and d['boundPhone']==(MASK if bound and role=='edit' else None)
                assert isinstance(d['appVer'],str) and d['appVer']
                expected={'当前会话':'只读身份' if role=='view' else '编辑身份','编辑口令':'已设置',
                          '只读口令':'已设置' if configured else '未设置',
                          '找回手机':'已配置，归属未验证' if bound else '未配置','服务端版本':d['appVer']}
                for label,value in expected.items():
                    row=panel.locator('dt').filter(has_text=label).first.locator('xpath=following-sibling::dd[1]')
                    expect(row).to_have_text(value,timeout=12000)
                    row.scroll_into_view_if_needed()
                    expect(row).to_be_in_viewport()
                if card=='C33':
                    assert diagnostics==(['GET'] if role=='edit' else [])
                    if role=='view':expect(panel).to_contain_text('系统就绪诊断需要编辑权限')
                assert all(k not in panel.inner_text() for k in (MASK,PHONE,key,password,'本机受信'))
                if card=='C13':expect(page.locator('#sessionStamp')).to_have_text(expected['当前会话'])
                results.append(dict(card=card,width=width,role=role,hasPassword=d['hasPassword'],
                               hasViewPassword=configured,hasBoundPhone=bound,appVer=d['appVer'],rows=expected,diagnosticReads=len(diagnostics) if card=='C33' else None))
                print(width,role,card,configured,bound,flush=True)
            page.close()
        check(1440,'edit',token,False,False)
        assert post('change',dict(password=password,newPassword=viewer,role='view'),token)['ok']
        pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Temporary viewer'))
        assert post('pending-approve',dict(req=pending['req'],allow=True),token)['ok']
        visitor=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
        for width in (1440,390):
            check(width,'view',visitor,True,False)
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),token)['masked']==MASK
        for width in (1440,390):
            for role,key in [('edit',token),('view',visitor)]:check(width,role,key,True,True)
        assert not (directory/'fixture-inbox').exists()
    return dict(scope='isolated local setup, offline, test identifier only',ownershipVerified=False,
                physicalDevice=False,results=results)
if __name__=='__main__':
    with sync_playwright() as api,tempfile.TemporaryDirectory() as temp:
        browser=api.chromium.launch(executable_path=shutil.which('chromium'))
        evidence=verify(browser,Path(temp))
        browser.close()
    with open(sys.argv[1],'x') as f:json.dump(evidence,f,indent=2)
