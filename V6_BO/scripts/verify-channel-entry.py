"""C25 only. Open settings with no configured destination and no delivery."""
from verify_brief58 import main,local_pair,expect
import json

def verify(browser,base,password,root):
    e,v,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/settings/feishu'
    initial=e.request.get(url,headers=headers).json()
    assert initial['ok'] and all(initial[k]['status']=='unconfigured' for k in ['public','private'])
    denied=v.request.get(url,headers=dict(origin,Authorization='Bearer '+visitor))
    assert not denied.json().get('ok')
    errors=[]
    checks=[]
    writes=[]
    for width in [1440,390]:
        touch=width==390
        p=browser.new_page(viewport=dict(width=width,height=960),is_mobile=touch,has_touch=touch,service_workers='block')
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.on('request',lambda r:writes.append(r.method) if r.method!='GET' and r.url in [url,base+'/api/test-push'] else None)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        def click(node):node.tap() if touch else node.click()
        p.set_default_timeout(12000)
        p.goto(base+('/m' if touch else '/'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=21000)
        if touch:
            click(p.locator('#menuBtn'))
            menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
            click(menu.locator('.dgroup-head'))
            click(menu.locator('[data-go=push]').first)
        else:click(p.locator('#deskDash button[data-go=push]').first)
        card=p.locator('#channelCard')
        dds=card.locator('dl.kv dd')
        for i in [0,1]:expect(dds.nth(i)).to_contain_text('未配置')
        def fail(route):route.fulfill(status=503,json={'ok':False})
        p.route(url,fail)
        click(card.locator('#changeChannel'))
        for i in [0,1]:expect(dds.nth(i)).to_have_text('配置状态待核验')
        expect(p.locator('#modalBack')).not_to_have_class('open')
        p.unroute(url,fail)
        for proceed in [False,True]:
            with p.expect_response(url) as got:click(card.locator('#changeChannel'))
            assert got.value.json()==initial
            expect(p.locator('#modalTitle')).to_have_text('飞书通道 · 版本 '+str(initial['revision']))
            for kind in ['公共','私密']:expect(p.locator('#modalBody')).to_contain_text(kind+'通道：未配置')
            if not proceed:click(p.locator('#modalCancel'))
            else:
                with p.expect_response(url) as reread:click(p.locator('#modalOk'))
                assert reread.value.json()==initial
                expect(p).to_have_url(base+'/nova/index.html#/settings/channels')
                for kind in ['public','private']:
                    box=p.locator('[data-channel-config-kind="'+kind+'"]')
                    expect(box).to_have_attribute('data-setting-revision',str(initial['revision']))
                    expect(box.locator('input[name=webhook]')).to_have_value('')
        checks.append(dict(width=width,revision=initial['revision'],private=False,public=False,
                           http503Cleared=True,cancel=True,reread=True))
        print(width,'ok',flush=True)
        p.close()
    assert not errors and not events.read_text() and not writes,errors
    return dict(checks=checks,viewerDenied=denied.status,writes=writes,notifications=0,errors=errors)
if __name__=='__main__':main(verify)
