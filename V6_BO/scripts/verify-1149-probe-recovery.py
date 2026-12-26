"""RT103: real local handler, no network transport or delivery certification."""
from datetime import datetime, timezone
from pathlib import Path
import json
import secrets
import shutil
import sys
import tempfile
from playwright.sync_api import expect, sync_playwright
from verify_external50 import ROOT, TRANSPORT, LOCK, HOOK_ID, server, request, inbox


def check(root, browser, width):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for path in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(path,root/path.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    mode=root/'fixture-mode'
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    path='/api/test-push'
    with server(root,setup) as port:
        assert request(port,LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
        key=request(port,LOCK+'unlock','POST',dict(password=password,role='edit',fp=secrets.token_hex(12)))[1]['deviceToken']
    with server(root,setup,private=True) as port:
        def history():
            return request(port,'/api/push-log?n=200',token=key)[1]['log']
        assert not request(port,path,'POST',{})[1].get('ok')
        assert not request(port,path+'?repeat=1','POST',{},key)[1].get('ok')
        assert not inbox(root)
        page=browser.new_page(viewport={'width':width,'height':860},has_touch=width==390,service_workers='block')
        base='http://127.0.0.1:'+str(port)
        page.set_default_timeout(10000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/settings/channels',wait_until='domcontentloaded')
        trigger=page.get_by_role('button',name='发送通道自检',exact=True)
        dialog=page.locator('[data-operation-review]')
        trigger.click()
        dialog.get_by_role('button',name='取消').click()
        assert not inbox(root)
        rows=[]
        for test,status,label in [('reject','rejected','网关已拒绝'),('accept','accepted','设备接收待确认'),('disconnect','unknown','勿重复发送')]:
            mode.write_text(test)
            trigger.click()
            with page.expect_response(lambda r:r.url==base+path and r.request.method=='POST') as resp:
                dialog.get_by_role('button',name='确认执行').click()
            reply=resp.value.json()
            assert reply['gatewayStatus']==status and reply['ok']==(status=='accepted'),reply.get('gatewayStatus')
            assert 'no-store' in resp.value.headers['cache-control']
            assert HOOK_ID not in json.dumps(reply)
            receipt=page.locator('[data-private-probe]')
            expect(receipt).to_contain_text(label)
            expect(receipt).to_contain_text(reply['mask'])
            expect(dialog).to_have_count(0)
            log=history()
            assert len(inbox(root))==len(rows)+1
            assert log[0]['detail']==status, list(log[0])
            rows.append(dict(status=status,time=reply['time'],shown=label,logged=log[0]['detail']))
        page.reload(wait_until='domcontentloaded')
        expect(trigger).to_be_visible()
        assert len(inbox(root))==3 and history()==log
        page.close()
    with server(root,setup,private=True) as port:
        assert history()==log and len(inbox(root))==3
    return dict(width=width,results=rows,cancelledBeforeTransport=True,localAttempts=3,restartPreserved=True)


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
