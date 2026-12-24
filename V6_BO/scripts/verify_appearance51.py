"""Open original Muse card links in a new temporary instance. Never submit a business action."""
from pathlib import Path
import argparse
import secrets
import re
import json
import runpy
import shutil
import socket
import tempfile
import time
from playwright.sync_api import sync_playwright, expect


def verify(browser,base,token,role,width):
    page=browser.new_page(viewport=dict(width=width,height=910),has_touch=width<500,service_workers='block')
    page.set_default_timeout(25000)
    errors=[]
    page.on('pageerror',lambda e:errors.append(str(e)[:120]))
    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)})")
    page.goto(base+'/nova/muse-live.html')
    expect(page.locator('#pillRole')).to_have_class(re.compile(r'\bok\b'),timeout=40000)
    page.locator('#inCardId').fill('C36')
    page.locator('#btnCard').click()
    page.locator('#outCard a[data-original-card=C36]').click()
    select=page.get_by_role('combobox',name='外观主题')
    expect(select).to_be_visible()
    expect(select).to_be_focused()
    writes=[]
    page.on('request',lambda r:writes.append(r.method) if r.method!='GET' else None)
    modes=[]
    for theme in ('dark','light','system'):
        select.select_option(theme)
        page.reload()
        expect(select).to_have_value(theme)
        state=page.evaluate("""()=>[document.documentElement.dataset.fyTheme||'system',
             localStorage.getItem('fayo-ui-theme-v2'),document.documentElement.scrollWidth<=innerWidth]""")
        assert state==[theme,theme,True], state
        modes.append(theme)
    for name,mode in [('专业模式','professional'),('普通模式','plain')]:
        button=page.get_by_role('button',name=name,exact=True)
        button.click()
        expect(button).to_have_attribute('aria-pressed','true')
        expect(page.locator('.fy-product-shell')).to_have_attribute('data-reading-mode',mode)
        modes.append(mode)
    assert not errors and not writes,(errors,writes)
    page.close()
    return dict(width=width,role=role,modes=modes,writes=writes,errors=errors)


def offline(browser,base,token,role,width):
    context=browser.new_context(viewport=dict(width=width,height=910),has_touch=width<500)
    page=context.new_page()
    page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(token)});localStorage.setItem('qd_role',{json.dumps(role)})")
    page.set_default_timeout(35000)
    page.goto(base+'/nova/index.html#/pulse/market-overview')
    main=page.locator('main[data-fy-current-route="pulse/market-overview"]')
    expect(main).to_be_visible()
    page.wait_for_function('navigator.serviceWorker.controller!==null')
    urls=page.evaluate("""async()=> (await Promise.all((await caches.keys()).map(async k=>
        (await (await caches.open(k)).keys()).map(r=>new URL(r.url).pathname)))).flat()""")
    assert not any(u.startswith('/api/') for u in urls)
    for name in ['index.html','account-write.mjs','close-scan-panel.mjs','stock-close-binding.mjs']:
        assert '/nova/'+name in urls, name
    context.set_offline(True)
    expect(page.locator('[data-offline=true]').first).to_be_attached()
    for path in ['/api/state','/api/holdings','/api/lock/status']:
        record=page.evaluate("""async path=>{
            const r=await fetch(path);return [r.status,r.headers.get('cache-control'),await r.json()]
        }""",path)
        assert record[:2]==[503,'no-store'] and record[2]['offline'] and record[2]['ok'] is False
    page.reload()
    expect(page.locator('.fy-gate').first).to_be_visible()
    assert main.count()==0
    context.set_offline(False)
    expect(main).to_be_visible(timeout=40000)
    expect(page.locator('.fy-gate')).to_have_count(0)
    print(width,role,'recovered',flush=True)
    context.close()
    return dict(width=width,role=role,offlineRead=503,apiCached=False,offlineGate=True,reconnected=True,assets=len(urls))

def settings(browser,base,edit,viewer,tmp):
    inbox=Path(tmp)/'release_box_sync.json'
    assert not inbox.exists()
    receipts=[]
    checks=browser.new_page(service_workers='block')
    endpoints=['/api/devices','/api/lock/phone','/api/release/requests']
    for url in endpoints:
        auth={'Origin':base,'Authorization':'Bearer '+edit}
        denied=checks.request.get(base+url,headers={'Authorization':'Bearer '+viewer}).json()
        if url=='/api/lock/phone':
            assert denied['masked'] is None
        else:
            assert denied['ok'] is False and not {'items','requests'}.intersection(denied)
        assert checks.request.post(base+url,data={},headers=auth).status==405
        assert not checks.request.get(base+url+'?_=1&_=2',headers=auth).json()['ok']
    for width in (1440,390):
        page=browser.new_page(viewport=dict(width=width,height=900),has_touch=width<500,service_workers='block')
        page.set_default_timeout(40000)
        page.add_init_script(f"localStorage.setItem('qd_device',{json.dumps(edit)});localStorage.setItem('qd_role','edit')")
        writes=[]
        page.on('request',lambda r:writes.append(r.method) if r.method!='GET' and '/api/release/' in r.url else None)
        def open_read(section,route):
            with page.expect_response(lambda r: r.url.split('?')[0]==base+route) as response:
                page.goto(base+'/nova/index.html#/settings/'+section)
            assert 'no-store' in response.value.headers['cache-control']
            return response.value.json()
        devices=open_read('devices',endpoints[0])
        assert devices['edit']>0 and devices['items'],'missing active browser'
        assert devices['ok'] and devices['edit']+devices['view']==len(devices['items'])
        main=page.locator('main')
        expect(main).to_contain_text('正在访问')
        for row in devices['items']:
            assert row['id']
            expect(main).to_contain_text(row['id'])
        phone=open_read('security',endpoints[1])
        assert phone['ok'] and not phone['bound'] and phone['masked'] is None and not phone['ownershipVerified']
        expect(main.locator('[data-recovery-phone-status]')).to_contain_text('未绑定')
        receipt=open_read('release',endpoints[2])
        assert receipt['source']=='unconfigured' and receipt['syncedAt'] is None
        expect(main).to_contain_text('尚无收件箱同步记录')
        inbox.write_text('{')
        main.get_by_role('button',name='重新读取',exact=True).click()
        expect(main).to_contain_text('暂时无法读取')
        assert inbox.read_text()=='{'
        empty=json.dumps(dict(requests=[],at=int(time.time()*1000)))
        inbox.write_text(empty)
        main.get_by_role('button',name='重新读取',exact=True).click()
        expect(main).to_contain_text('本次已读取，暂无发布请求')
        assert not writes and inbox.read_text()==empty
        inbox.unlink()
        page.goto(base+'/nova/index.html#/settings/diagnostics')
        expect(main).to_contain_text('部署提交 未知',timeout=40000)
        expect(main).to_contain_text('页面版本')
        expect(main).to_contain_text('后端版本')
        page.close()
        receipts.append(dict(width=width,installedSource='unknown',online=len(devices['items']),phone='unbound',release=['unconfigured','corrupt','empty'],
                             releaseWrites=writes,viewerPrivate=False,invalidQueryDenied=3,invalidMethodDenied=3))
        print(receipts[-1],flush=True)
    checks.close()
    return receipts

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--offline',action='store_true')
    parser.add_argument('--settings',action='store_true')
    args=parser.parse_args()
    assert not args.output.exists()
    launch=runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        server,password=launch(Path(tmp),None,None,None,port)
        try:
            with sync_playwright() as pl:
                browser=pl.chromium.launch(executable_path=shutil.which('chromium'))
                base='http://127.0.0.1:'+str(port)
                admin = browser.new_page(service_workers='block')
                for _ in range(90):
                    try:
                        if admin.request.get(base + '/api/lock/status', timeout=1000).ok:
                            break
                    except Exception:
                        time.sleep(.4)
                edit = admin.request.post(base+'/api/lock/unlock', data=dict(password=password,role='edit',fp='FAYO_THEME_QA_EDIT')).json()['token']
                auth = {'Authorization':'Bearer '+edit,'Origin':base}
                viewer_password = secrets.token_hex(16)
                assert admin.request.post(base+'/api/lock/setup', headers=auth,
                    data=dict(role='view',password=viewer_password,currentPassword=password)).json()['ok']
                approval = admin.request.post(base+'/api/lock/unlock', data=dict(
                    role='view',password=viewer_password,fp='FAYO_THEME_QA_VIEW')).json()['req']
                assert admin.request.post(base+'/api/lock/pending-approve',headers=auth,data=dict(req=approval,allow=True)).json()['ok']
                viewer = admin.request.get(base+'/api/lock/pending-status?req='+approval).json()['token']
                sessions=[(edit,'edit',1440),(viewer,'view',390)]
                data=(settings(browser,base,edit,viewer,tmp) if args.settings else
                      [offline(browser,base,t,r,w) for t,r,w in sessions] if args.offline else
                      [verify(browser,base,t,r,w) for w in (1440,390) for t,r,_ in sessions])
                browser.close()
                args.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        finally:
            server.terminate()
            server.wait(timeout=10)
