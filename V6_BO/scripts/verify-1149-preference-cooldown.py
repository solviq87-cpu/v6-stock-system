"""Exercise only isolated config reads and writes, never the test-push route."""
from verify_brief58 import main,local_pair,expect
import json

def verify(browser,base,password,root):
    e,_,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/config'
    def read():return e.request.get(url,headers=headers).json()

    checks=[]
    errors=[]
    for width in [1440,390]:
        touch=width==390
        p=browser.new_page(viewport=dict(width=width,height=960),is_mobile=touch,has_touch=touch,service_workers='block')
        p.on('pageerror',lambda err:errors.append(str(err)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        def click(node):node.tap() if touch else node.click()
        p.set_default_timeout(12000)
        pre=read()
        with p.expect_response(url) as boot:p.goto(base+('/m' if touch else '/'),wait_until='domcontentloaded')
        assert boot.value.json()==pre
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=21000)
        if touch:
            click(p.locator('#menuBtn'))
            menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
            click(menu.locator('.dgroup-head'))
            click(menu.locator('[data-go=push]').first)
        else:click(p.locator('#deskDash button[data-go=push]').first)
        select=p.locator('#prefDigest')
        def check_policy(config):
            n=config['investmentAssistant']['cooldownMinutes']
            assert config['cfgRange']['pushCooldownMin']['using']==n
            expect(select).to_have_value(f'冷却 {n} 分钟')
            for card in ('07','25'):
                expect(p.locator(f'[data-policy="{card}"] div')).to_contain_text(f'冷却 {n} 分钟')
        check_policy(pre)
        writes=[]
        p.on('request',lambda r:writes.append(r.post_data_json) if r.url==url and r.method=='POST' else None)
        submit=p.locator('#prefForm button[type=submit]')
        select.select_option(label='冷却 60 分钟')
        p.once('dialog',lambda d:d.dismiss())
        click(submit)
        assert not writes and pre==read()
        for minutes in (60,0,5):
            select.select_option(label=f'冷却 {minutes} 分钟')
            p.once('dialog',lambda d:d.accept())
            with p.expect_response(lambda r:r.url==url and r.request.method=='GET') as after:
                with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as reply:
                    click(submit)
            assert reply.value.ok
            assert writes[-1]==dict(expectedRevision=pre['revision'],investmentAssistant=dict(cooldownMinutes=minutes))
            fresh=after.value.json()
            assert fresh==read() and fresh['revision']==pre['revision']+1
            assert fresh['investmentAssistant']==dict(pre['investmentAssistant'],cooldownMinutes=minutes)
            check_policy(fresh)
            checks.append(dict(width=width,minutes=minutes,revision=fresh['revision']))
            pre=fresh
        assert len(writes)==3
        p.close()
    assert not errors and not events.read_text()
    return dict(views=checks,isolated=True,unchangedOtherPreferences=True,cancelledWithoutWrite=True,notifications=0)
if __name__=='__main__':main(verify)
