"""STATE07/08. Temporary grants only, no fixtures or external requests."""
from urllib.parse import urlsplit
from verify_brief58 import local_pair,main,expect


def verify(browser,base,password,root):
    devices={}
    editor,viewer,*_=local_pair(browser,base,password,devices=devices)
    events=root/'wash-events'
    events.write_text('')
    observations=[]
    for page,path in ((editor,'/'),(viewer,'/m')):
        page.context.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
        page.goto(base+'/api/lock/status')
        with page.expect_popup() as popup:
            page.evaluate("void window.open('about:blank')")
        peer=popup.value
        peer.goto(base+'/api/lock/status')
        writes=[]
        page.on('request',lambda r:writes.append(urlsplit(r.url).path) if r.method!='GET' else None)

        def switch(role):
            peer.evaluate("""([key,role])=>{
              localStorage.setItem('qd_device',key);
              localStorage.setItem('qd_role',role);
            }""",[devices[role],role])

        def check(role):
            expect(page.locator('#identityName')).to_contain_text('编辑身份' if role=='edit' else '只读身份')
            assert page.evaluate("localStorage.getItem('qd_device')")==devices[role]

        switch('view')
        page.goto(base+path)
        check('view')
        switch('edit')
        retry=page.get_by_role('button',name='重新读取',exact=True)
        expect(retry).to_be_visible()
        assert page.locator('body').inner_text()=='当前权限已变化，请重新读取。重新读取'
        with page.expect_navigation():
            retry.click()
        check('edit')
        peer.evaluate("()=>localStorage.clear()")
        page.wait_for_url(base+'/nova/index.html?fayoReturn=tianshu*',timeout=8000)
        assert not page.locator('#identityName').count()
        assert not page.evaluate("localStorage.getItem('qd_device')||localStorage.getItem('qd_token')")
        switch('view')
        page.goto(base+path)
        check('view')
        assert not writes,writes
        observations.append(dict(entry=path,width=page.viewport_size['width'],roles=['view','edit','anonymous','view'],
                                 privateDomRemoved=True,writes=len(writes)))
        peer.close()
        page.goto('about:blank')
    assert not events.read_text()
    return dict(temporary=True,physicalDevice=False,pushCalls=0,observations=observations)


if __name__=='__main__':
    main(verify)
