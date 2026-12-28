"""RT034/036: exercise actual read permissions in a socket-disabled temporary installation."""
import json
import secrets
import shutil
import sys
import tempfile
from pathlib import Path
from playwright.sync_api import expect, sync_playwright
from verify_external50 import server, request, ROOT, LOCK, PHONE, TRANSPORT, MASK


def verify(root, browser):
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
        with server(root,setup) as port:
            if phase=='initial':
                assert post('setup',dict(password=password,role='edit',setupToken=setup))['ok']
                edit=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
                assert post('change',dict(password=password,newPassword=viewer,role='view'),edit)['ok']
                pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Test viewer'))
                assert post('pending-approve',dict(req=pending['req'],allow=True),edit)['ok']
                view=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
                assert post('bind-phone',dict(currentPassword=password,phone=PHONE),edit)['masked']==MASK
            for role,key in [(None,None),('view',view),('edit',edit)]:
                for path in ('phone','status'):
                    url=LOCK+path
                    status,bad,_=request(port,url,'POST',{},key)
                    assert status==405 and not bad.get('masked') and not bad.get('role'),(path,status)
                    if path=='phone':
                        assert request(port,url+'?_=1&_=2',token=key)[1].get('ok') is False
                    http,data,headers=request(port,url,token=key)
                    assert http==200 and 'no-store' in headers.get('Cache-Control',''),(path,http,headers.get('Cache-Control'))
                    if path=='phone':
                        assert data==dict(ok=True,bound=True,masked=MASK if role=='edit' else None,ownershipVerified=False),list(data)
                    else:
                        assert data['role']==role
                    assert PHONE not in json.dumps(data)
                    report['observations'].append(dict(phase=phase,role=role,path=path,post=status,retry=http,
                        noStore=True,masked=bool(data.get('masked')),bound=data.get('bound'),ownershipVerified=data.get('ownershipVerified')))
            width=1440 if phase=='initial' else 390
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
            base='http://127.0.0.1:'+str(port)
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(edit)+");localStorage.setItem('qd_role','edit')")
            page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            expect(page.locator('#identityName')).to_contain_text('当前会话 · 编辑身份')
            if page.locator('#menuBtn').is_visible():
                page.locator('#menuBtn').click()
            page.locator('.dgroup-head:visible').filter(has_text='账户与安全').first.click()
            page.locator('[data-anchor=phoneCard]:visible').first.click()
            expect(page.locator('#phoneCard dd').first).to_have_text(MASK)
            assert PHONE not in page.locator('#phoneCard').inner_text()
            report['screens'].append(dict(width=width,phase=phase,editor=True,masked=True))
            page.close()
        try:
            request(port,LOCK+'phone',token=edit)
        except ConnectionRefusedError:
            report['disconnected']=True
        else:
            raise AssertionError('temporary service still available')
    assert not (root/'fixture-inbox').exists()
    return report


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        evidence=verify(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as output:
        json.dump(evidence,output,indent=2)
