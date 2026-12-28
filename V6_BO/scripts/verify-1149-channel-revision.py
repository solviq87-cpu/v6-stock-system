"""RT094. Temporary settings, two authorized editors, no network delivery."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
import json
import secrets
import shutil
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, HOOK_ID, server, request, inbox


def verify(root,browser):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    # The only permitted transport ends at the local test inbox.
    (root/'fixture.cjs').write_text(TRANSPORT.replace("'access.json'","'config.json'"))
    fail=root/'fixture-access-write-failure'
    mode=root/'fixture-mode'
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    url='/api/settings/feishu'
    hook='https://open.feishu.cn/open-apis/bot/v2/hook/'+HOOK_ID
    def read(key):
        status,data,headers=request(port,url,token=key)
        assert status==200 and data['ok'] and 'no-store' in headers['Cache-Control']
        assert HOOK_ID not in json.dumps(data)
        return data
    def post(key,body):
        status,data,_=request(port,url,'POST',body,key)
        assert HOOK_ID not in json.dumps(data)
        return status,data
    with server(root,setup) as port:
        assert request(port,LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
        keys=[request(port,LOCK+'unlock','POST',dict(password=password,role='edit',fp=secrets.token_hex(12)))[1]['deviceToken'] for _ in range(2)]
        owner,peer=keys
        original=read(owner)
        assert not original['private']['configured'] and not original['public']['configured']
        rev=original['revision']
        body=dict(channel='public',action='save',webhook=hook,oldPassword=password,expectedRevision=rev)
        assert post(owner,dict(body,oldPassword='fixture-wrong'))[0]==403 and not inbox(root)
        mode.write_text('reject')
        status,rejected=post(owner,body)
        print('Rejected',status,rejected.get('code'),rejected.get('gatewayStatus'))
        assert status==422 and not rejected['ok'] and read(owner)==original
        mode.write_text('accept')
        fail.touch()
        try:
            status,failure=post(owner,body)
            print('Persistence',status,failure.get('code'))
            assert status==503 and not failure['ok'] and read(peer)==original
        finally:
            fail.unlink()
        base='http://127.0.0.1:'+str(port)
        page=browser.new_page(service_workers='block')
        page.set_default_timeout(9000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(owner)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/settings/channels',wait_until='domcontentloaded')
        card=page.locator('[data-channel-config-kind=public]')
        expect(card).to_contain_text('未配置')
        card.locator('[name=webhook]').fill(hook)
        card.locator('[name=password]').fill(password)
        card.get_by_role('button',name='保存',exact=True).click()
        with page.expect_response(lambda r:r.url==base+url and r.request.method=='POST') as response:
            card.get_by_role('button',name='确认保存').click()
        print('Settings',response.value.status,response.value.json().get('code'))
        assert response.value.json()['ok']
        expect(card).to_have_attribute('data-setting-revision',str(rev+1))
        expect(card).to_contain_text('已配置')
        assert not card.locator('[name=webhook]').input_value() and not card.locator('[name=password]').input_value()
        assert HOOK_ID not in page.locator('body').inner_text()
        current=read(peer)
        assert current['revision']==rev+1 and current['public']['configured'] and current['private']==original['private']
        n=len(inbox(root))
        assert post(peer,body)[0]==409 and len(inbox(root))==n
        page.close()
    with server(root,setup) as port:
        assert read(owner)==current
        disable=dict(channel='public',action='disable',expectedRevision=rev+1,oldPassword=password)
        with ThreadPoolExecutor(max_workers=2) as pool:
            codes=sorted(pool.map(lambda key:post(key,disable)[0],keys))
        print('Race',codes)
        assert codes==[200,409] and len(inbox(root))==n
        final=read(peer)
        assert final['revision']==rev+2 and not final['public']['configured'] and final['private']==original['private']
    with server(root,setup) as port:
        assert read(owner)==final
    return dict(at=datetime.now(timezone.utc).isoformat(),localOnly=True,anonymousProof='external-conditions',
                identityRejected=403,probeRejected=422,failedPersistence=503,unchangedOnFailure=True,
                formCleared=True,redacted=True,saveReadback=True,staleWrite=409,noExtraProbes=True,
                concurrentDisable=codes,versions=[rev,rev+1,rev+2],restarts=2,privateUnchanged=True)


if __name__=='__main__':
    with tempfile.TemporaryDirectory() as folder,sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        report=verify(Path(folder),browser)
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(report,out,indent=2)
        out.write('\n')
