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
    links={}
    with server(directory,setup) as port:
        def post(path,data,token=None):
            return request(port,LOCK+path,'POST',data,token)[1]
        assert post('setup',dict(role='edit',password=password,setupToken=setup))['ok']
        token=post('unlock',dict(role='edit',password=password,fp=secrets.token_hex(12)))['deviceToken']
        assert post('change',dict(password=password,newPassword=viewer,role='view'),token)['ok']
        pending=post('trust',dict(password=viewer,role='view',fp=secrets.token_hex(12),name='Temporary viewer'))
        assert post('pending-approve',dict(req=pending['req'],allow=True),token)['ok']
        visitor=request(port,LOCK+'pending-status?req='+pending['req'])[1]['token']
        def check(width,role,key,bound):
            base='http://127.0.0.1:'+str(port)
            page=browser.new_page(service_workers='block',viewport=dict(width=width,height=920),has_touch=width==390)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            page.set_default_timeout(15000)
            reads=[]
            page.on('response',lambda r:reads.append(r) if r.url in [base+LOCK+k for k in ('status','phone')] else None)
            for card in ('C13','C16','C33'):
                page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
                expect(page.locator('#pillRole')).to_contain_text('编辑' if role=='edit' else '查看',timeout=25000)
                page.locator('#inCardId').fill(card)
                page.locator('#btnCard').click()
                link=page.locator('#outCard a[data-original-card='+card+']')
                reads.clear()
                if role=='edit':
                    expect(link).to_be_visible()
                    links[card]=link.get_attribute('href')
                    if width==390:link.tap()
                    else:link.click()
                else:
                    expect(link).to_have_count(0)
                    page.goto(base+links[card],wait_until='domcontentloaded')
                slot=page.locator('[data-recovery-phone-status]')
                if role=='edit':
                    expect(slot).to_contain_text(MASK if bound else '未绑定',timeout=22000)
                    if bound:expect(slot).to_contain_text('未验证号码归属')
                    if card=='C33':expect(page.locator('#recoveryPhoneForm')).to_have_count(0)
                else:
                    expect(page.locator('main')).to_be_visible(timeout=22000)
                    expect(slot).to_have_count(0)
                    assert MASK not in page.locator('body').inner_text()
                assert PHONE not in page.locator('body').inner_text()
                status=[r for r in reads if r.url.endswith('status')]
                phone=[r for r in reads if r.url.endswith('phone')]
                assert status and bool(phone)==(role=='edit')
                for r in status+phone:
                    assert r.ok and r.request.method=='GET' and 'no-store' in r.headers.get('cache-control','')
                    data=r.json()
                    assert PHONE not in json.dumps(data)
                    if r in status:
                        assert data['role']==role and data['hasBoundPhone']==bound
                        assert data['boundPhone']==(MASK if bound and role=='edit' else None)
                    else:
                        assert data==dict(ok=True,bound=bound,masked=MASK if bound else None,ownershipVerified=False)
                results.append([width,role,card,'hidden' if role=='view' else 'masked' if bound else 'empty'])
                print(results[-1])
            page.close()
        check(1440,'edit',token,False)
        assert post('bind-phone',dict(currentPassword=password,phone=PHONE),token)['masked']==MASK
        for width in (390,1440):
            check(width,'edit',token,True)
            check(width,'view',visitor,True)
    return dict(scope='temporary account, local test identifier only',ownershipVerified=False,results=results)
if __name__=='__main__':
    with sync_playwright() as api,tempfile.TemporaryDirectory() as temp:
        browser=api.chromium.launch(executable_path=shutil.which('chromium'))
        evidence=verify(browser,Path(temp))
        browser.close()
    with open(sys.argv[1],'x') as f:json.dump(evidence,f,indent=2)
