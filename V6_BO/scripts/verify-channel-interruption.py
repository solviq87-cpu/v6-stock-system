"""UI12/STATE08. Drop only a local save reply after persistence. All outbound sockets disabled."""
from pathlib import Path
import json,secrets,shutil,sys,tempfile
from playwright.sync_api import expect,sync_playwright
from verify_external50 import ROOT,TRANSPORT,LOCK,HOOK_ID,server,request,inbox


def verify(browser,root,width,drop):
    for name in ('public','src','config','scripts','strategies','server'):
        shutil.copytree(ROOT/name,root/name)
    for file in (*ROOT.glob('*.js'),ROOT/'package.json'):
        shutil.copyfile(file,root/file.name)
    (root/'fixture.cjs').write_text(TRANSPORT)
    (root/'fixture-mode').write_text('accept')
    setup,password=secrets.token_hex(18),secrets.token_hex(18)
    url='/api/settings/feishu'
    with server(root,setup) as port:
        assert request(port,LOCK+'setup','POST',dict(password=password,role='edit',setupToken=setup))[1]['ok']
        token=request(port,LOCK+'unlock','POST',dict(password=password,role='edit',fp=secrets.token_hex(12)))[1]['deviceToken']
        base='http://127.0.0.1:'+str(port)
        initial=request(port,url,token=token)[1]
        assert not initial['public']['configured']
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=900),is_mobile=width==390,has_touch=width==390)
        page.set_default_timeout(10000)
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/settings/channels',wait_until='domcontentloaded')
        card=page.locator('[data-channel-config-kind=public]')
        expect(card).to_contain_text('未配置')
        posted=[]
        all_posts=[]
        def lose(route):
            if route.request.method!='POST':
                if drop=='readback' and posted:
                    route.abort('connectionclosed')
                else:
                    route.continue_()
                return
            posted.append(True)
            if drop=='readback':
                route.continue_()
                return
            if len(posted)==1:
                reply=route.fetch(max_redirects=0)
                assert reply.ok and reply.json()['ok']
            route.abort('connectionclosed')
        page.route(base+url,lose)
        page.on('request',lambda r:all_posts.append(True) if r.url==base+url and r.method=='POST' else None)
        card.locator('[name=webhook]').fill('https://open.feishu.cn/open-apis/bot/v2/hook/'+HOOK_ID)
        card.locator('[name=password]').fill(password)
        save=card.get_by_role('button',name='保存',exact=True)
        save.click()
        card.get_by_role('button',name='确认保存').click()
        expect(card.get_by_role('alertdialog')).to_be_hidden()
        current=request(port,url,token=token)[1]
        assert current['revision']==initial['revision']+1 and current['public']['configured']
        assert current['private']==initial['private'] and len(inbox(root))==1
        assert not card.evaluate("el=>Array.from(el.querySelectorAll('input')).some(x=>x.value)")
        expect(card).to_contain_text('保存结果未确认' if drop=='post' else '已收到写入回执，当前状态未确认')
        if drop=='readback':
            page.unroute(base+url,lose)
        if save.count():
            expect(save).to_be_disabled()
        card.get_by_role('button',name='放弃草稿并重新读取').click()
        expect(card).to_have_attribute('data-setting-revision',str(current['revision']))
        expect(card).to_contain_text('已配置')
        assert HOOK_ID not in page.locator('body').inner_text()
        assert len(all_posts)==len(posted)==len(inbox(root))==1
        page.close()
    with server(root,setup) as port:
        assert request(port,url,token=token)[1]==current
    return dict(width=width,drop=drop,posts=1,localInbox=1,revision=current['revision'],restored=True,cleared=True,privateUnchanged=True)


if __name__=='__main__':
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
        rows=[]
        for width in (1440,390):
            for drop in ('post','readback'):
                with tempfile.TemporaryDirectory() as directory:
                    rows.append(verify(browser,Path(directory),width,drop))
        browser.close()
    with open(sys.argv[1],'x') as out:
        json.dump(dict(views=rows,localFixture=True,externalDelivery=False),out,indent=2)
        out.write('\n')
