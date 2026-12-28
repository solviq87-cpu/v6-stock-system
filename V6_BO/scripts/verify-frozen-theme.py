"""C36 local preferences on both frozen routes, isolated authenticated profiles."""
from urllib.parse import urlsplit
import json
from verify_pages85 import main,prepare,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    expect.set_options(timeout=14000)
    views=[]
    for width,entry in [(1440,'/'),(390,'/m')]:
        for role,key in [('edit',token),('view',visitor)]:
            p=browser.new_page(service_workers='block',viewport=dict(width=width,height=930),has_touch=width==390)
            p.set_default_timeout(13000)
            p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            p.route('**/*',lambda r:r.fallback() if r.request.url.startswith(base+'/') else r.abort())
            p.goto(base+entry,wait_until='domcontentloaded')
            expect(p.locator('#identityName')).to_contain_text('当前会话')
            def click(node):
                node.tap() if width==390 else node.click()
            errors=[]
            p.on("pageerror",lambda err:errors.append(str(err)))
            def open_card():
                if width==390:click(p.locator('#menuBtn'))
                menu=p.locator('#sideDrawer' if width==390 else '.desk-groups')
                target=menu.locator('[data-anchor="themeCard"]')
                group=menu.locator(".dgroup").filter(has=p.locator("[data-anchor=themeCard]"))
                if "open" not in group.get_attribute("class"):click(group.locator(".dgroup-head"))
                click(target)
                expect(p.locator('#themeCard')).to_be_in_viewport()
            open_card()
            pref='fayo-ui-theme-v2'
            assert p.evaluate('k=>localStorage.getItem(k)',pref) is None
            writes=[]
            p.on('request',lambda r:writes.append(urlsplit(r.url).path) if r.method!='GET' else None)
            def check(mode,color):
                expect(p.locator('#themeTabs .active')).to_have_attribute('data-theme-set',mode)
                expect(p.locator('html')).to_have_attribute('data-theme',color)
                assert p.evaluate('document.documentElement.scrollWidth<=innerWidth')
            check('dark','dark')
            modes=[]
            for mode,color in [('light','light'),('auto','light'),('dark','dark')]:
                p.emulate_media(color_scheme='light')
                click(p.locator('[data-theme-set="'+mode+'"]'))
                check(mode,color)
                assert p.evaluate('k=>localStorage.getItem(k)',pref)==('system' if mode=='auto' else mode)
                p.reload(wait_until='domcontentloaded')
                expect(p.locator('#identityName')).to_contain_text('当前会话')
                open_card()
                check(mode,color)
                p.emulate_media(color_scheme='dark')
                check(mode,'dark' if mode=='auto' else color)
                modes.append(mode)
            assert not errors and set(writes)<={'/api/lock/pending-list'},(errors,writes)
            views.append(dict(width=width,entry=entry,role=role,reloaded=modes,systemChanged=True,pendingListReads=len(writes),businessWrites=0,errors=errors))
            p.close()
    assert not events.read_text()
    return dict(views=views,physicalDevice=False,pushCalls=0)

if __name__=='__main__':main(verify,prepare)
