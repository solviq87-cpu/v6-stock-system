"""Exercise RT074 and FN117 using a retained close and the original C26 entry."""
import base64
import json
from pathlib import Path
import runpy
import shutil
import socket
import sys
import tempfile
import time
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright
from verify_wash55 import local_pair
from verify_workbook55 import API, FOCUS, build_workbook


def verify(browser, base, password, sample, source):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    url = base + API
    payload = dict(base64=base64.b64encode(sample.read_bytes()).decode('ascii'))
    checks = {}
    for role, auth in [('anonymous',origin), ('viewer',dict(origin,Authorization='Bearer '+visitor))]:
        denied = viewer.request.post(url,headers=auth,data=payload).json()
        assert denied.get('locked') and 'result' not in denied
        checks[role] = 'locked'
    for name, target, method, data, expected in [
            ('wrongMethod',url,'GET',None,405), ('wrongQuery',url+'?sheet=x','POST',payload,400),
            ('badJson',url,'POST','{',400), ('oversize',url,'POST',dict(base64='A'*710004),413),
            ('wrongFormat',url,'POST',dict(base64='AAAA'),422),
            ('extraKey',url,'POST',dict(payload,persist=True),422),
            ('unknownSheet',url,'POST',dict(payload,sheet='不存在'),422),
            ('emptySheet',url,'POST',dict(payload,sheet=' '),422)]:
        response = editor.request.fetch(target,method=method,headers=headers,data=data)
        reply = response.json()
        assert response.status == expected and reply['ok'] is False and 'result' not in reply, (name,response.status)
        assert 'no-store' in response.headers['cache-control']
        checks[name] = response.status
    results = []
    for width in (1440,390):
        for role, key in [('view',visitor),('edit',token)]:
            page = browser.new_page(service_workers='block',viewport=dict(width=width,height=960),
                                    is_mobile=width==390,has_touch=width==390)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+
                                 ");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            page.route('**/*', lambda r: r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            requests, errors = [], []
            page.on('request',lambda r: requests.append(r.method) if r.url==url else None)
            page.on('pageerror',lambda e:errors.append(str(e)))
            item = dict(width=width,role=role,requests=requests)
            results.append(item)
            upload = page.get_by_label('股票清单文件',exact=True)
            if role=='view':
                page.goto(base+FOCUS,wait_until='domcontentloaded')
                expect(page.locator('main')).to_be_visible()
                expect(upload).to_have_count(0)
                assert not requests and not errors
                page.close()
                continue
            page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
            expect(page.locator('#pillRole')).to_contain_text('身份：编辑')
            page.locator('#inCardId').fill('C26')
            page.locator('#btnCard').click()
            anchor = page.locator('#outCard a[data-original-card="C26"]')
            expect(anchor).to_have_attribute('href',FOCUS)
            anchor.click()
            page.wait_for_url(base+FOCUS)
            expect(upload).to_be_visible()
            section = page.locator('section').filter(has=upload).last
            submit = section.get_by_role('button',name='预览清单',exact=True)
            choice = section.get_by_role('button',name='选择研究',exact=True)
            sheet = section.get_by_label('工作表',exact=True)
            upload.set_input_files(str(sample))
            assert not requests

            def preview():
                with page.expect_response(url) as res:
                    submit.click()
                response = res.value
                assert response.status==200 and 'no-store' in response.headers['cache-control']
                data = response.json()
                assert data['ok'] and data['result']['canTrade'] is False and data['result']['persisted'] is False
                return data['result']

            catalogue = preview()
            assert catalogue['selected'] is None and catalogue['preview'] is None
            first, second = source['codes']
            sheet.select_option('收盘摘录 '+first)
            assert preview()['preview']['items'][0]['code']==first
            expect(choice).to_be_visible()
            sheet.select_option('收盘摘录 '+second)
            expect(choice).to_have_count(0)
            # Parse the actual second worksheet and lose the reply before the browser can use it.
            def lost(route):
                response = route.fetch()
                assert response.json()['result']['selected']=='收盘摘录 '+second
                route.abort('connectionreset')
            page.route(url,lost,times=1)
            submit.click()
            expect(submit).to_be_enabled()
            expect(choice).to_have_count(0)
            expect(sheet).to_have_value('收盘摘录 '+second)
            assert requests==['POST']*3
            selected = preview()
            rows = selected['preview']['items']
            assert len(rows)==1 and rows[0]['code']==second and rows[0]['identityVerified'] is False
            assert set(rows[0])=={'code','exchange','line','name','identityVerified'}
            expect(section).to_contain_text('导入名称，待核验')
            choice.click()
            drawer = page.get_by_role('dialog',name='股票研究面板',exact=True)
            expect(drawer.locator('.fy-drawer-title')).to_contain_text(second)
            assert requests==['POST']*4 and not errors
            item.update(c26=FOCUS,sheets=[first,second],lostReplyCleared=True,manualRetry=True,
                        projected=rows,opened=second,persisted=False,canTrade=False)
            page.close()
    return dict(source=source,boundaries=checks,pages=results,device='Chromium desktop and emulated touch')


def main():
    archive, out = map(Path,sys.argv[1:])
    launch = runpy.run_path(str(Path(__file__).with_name('check-close-workbench.py')))['launch']
    with tempfile.TemporaryDirectory() as temp:
        root = Path(temp)
        sample = root/'close.xlsx'
        source = build_workbook(archive/'fayo-history'/'2026-12-18.json',sample)
        with socket.socket() as sock:
            sock.bind(('127.0.0.1',0))
            port = sock.getsockname()[1]
        base = f'http://127.0.0.1:{port}'
        process,password = launch(root,archive/'fayo-quotes',archive/'ob36'/'observations',archive/'fayo-history',port)
        try:
            for _ in range(120):
                assert process.poll() is None
                try:
                    with urlopen(base+'/api/lock/status',timeout=1):
                        break
                except OSError:
                    time.sleep(.25)
            else:
                raise TimeoutError('temporary service did not start')
            with sync_playwright() as pl:
                browser = pl.chromium.launch(executable_path=shutil.which('chromium'))
                result = verify(browser,base,password,sample,source)
                browser.close()
            with out.open('x') as fp:
                json.dump(result,fp,ensure_ascii=False,indent=2)
        finally:
            process.terminate()
            process.wait(timeout=20)


if __name__=='__main__':
    main()
