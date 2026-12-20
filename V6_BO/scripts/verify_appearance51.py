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

if __name__=='__main__':
    parser=argparse.ArgumentParser()
    parser.add_argument('output',type=Path)
    parser.add_argument('--offline',action='store_true')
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
                data=([offline(browser,base,t,r,w) for t,r,w in sessions] if args.offline else
                      [verify(browser,base,t,r,w) for w in (1440,390) for t,r,_ in sessions])
                browser.close()
                args.output.write_text(json.dumps(data,ensure_ascii=False,indent=2)+'\n')
        finally:
            server.terminate()
            server.wait(timeout=10)
