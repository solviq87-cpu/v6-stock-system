"""Exercise only isolated config reads and writes, never the test-push route."""
from verify_brief58 import main,local_pair,expect
import json,hashlib

def verify(browser,base,password,root):
    e,_,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/config'
    def read():return e.request.get(url,headers=headers).json()
    def digest(d):return hashlib.sha256(json.dumps(d,sort_keys=True).encode()).hexdigest()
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
        if touch:
            pre=e.request.post(url,headers=headers,data=dict(expectedRevision=pre['revision'],digestSilent=True,pushDailyMsgs=0)).json()
            assert pre['ok']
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
        def check(d,fault):
            assert d['writable'] is True
            a=d['investmentAssistant']
            cap=a['maxOrdinaryPerDay']
            expect(p.locator('#prefCap')).to_have_value(str(cap))
            expect(p.locator('#capUsage')).to_contain_text('普通提醒 '+('上限 '+str(cap) if cap else '额度 0，已关闭'))
            for card in ['07','25']:
                node=p.locator('[data-policy="'+card+'"]')
                head=node.locator('summary')
                expect(head).to_have_text('设置明细 · 版本 '+str(d['revision'])+' · 可写')
                if node.get_attribute('open') is None:click(head)
                expect(node.locator('div')).to_be_visible()
                body=node.inner_text()
                assert a['minimumPriority']+' · 每日 '+str(cap)+' 条' in body
                assert '冷却 '+str(a['cooldownMinutes'])+' 分钟' in body
                assert a['quietHours']['start']+'–'+a['quietHours']['end'] in body
                for k,s in d['cfgSet'].items():
                    v=s['value']
                    assert s['label']+' '+(('开' if v else '关') if type(v)==bool else str(v)) in body
                for k,s in d['cfgRange'].items():
                    assert '生效 '+str(s['using'])+' ['+str(s['min'])+'–'+str(s['max'])+'] '+s['hint'] in body,k
            checks.append(dict(width=width,revision=d['revision'],writable=d['writable'],daily=cap,
                settings=len(d['cfgSet']),ranges=len(d['cfgRange']),digestSilent=d['cfgSet']['digestSilent']['value'],
                serverDaily=d['cfgRange']['pushDailyMsgs']['using'],cards=['C07','C25'],phase=fault,
                hash=digest([a,d['cfgSet'],d['cfgRange']])))
            print(width,fault,cap,flush=True)
        check(pre,'read')
        for fault in [None,'cfgRange' if touch else 'cfgSet','writable' if touch else 'revision','investmentAssistant']:
            def intercept(route):
                if route.request.method!='POST':return route.continue_()
                response=route.fetch()
                data=response.json()
                assert data['ok']
                del data[fault]
                route.fulfill(response=response,json=data)
            if fault:p.route(url,intercept)
            value=0 if pre['investmentAssistant']['maxOrdinaryPerDay'] else 7
            p.locator('#prefCap').fill(str(value))
            def confirm(d):
                assert '关闭助理普通提醒' in d.message and '每日消息总额将不限' in d.message
                d.accept()
            p.once('dialog',confirm)
            with p.expect_response(lambda r:r.url==url and r.request.method=='GET') as after:
                with p.expect_response(lambda r:r.url==url and r.request.method=='POST') as reply:
                    click(p.locator('#prefForm button[type=submit]'))
            if fault:p.unroute(url,intercept)
            expect(p.locator('#toast')).to_contain_text('保存回执不一致' if fault else '推送偏好已保存')
            fresh=after.value.json()
            assert fresh==read() and fresh['revision']==pre['revision']+1
            assert fresh['investmentAssistant']==dict(pre['investmentAssistant'],maxOrdinaryPerDay=value)
            if not fault:
                saved=reply.value.json()
                assert saved['ok'] and all(fresh[k]==saved[k] for k in ['revision','writable','investmentAssistant','cfgSet','cfgRange'])
            assert fresh['cfgRange']['pushDailyMsgs']['using']==value
            check(fresh,'omit-'+fault if fault else 'save')
            pre=fresh
        def partial(route):
            response=route.fetch()
            d=response.json()
            if touch:d['writable']=False
            else:del d['cfgRange']
            route.fulfill(response=response,json=d)
        p.route(url,partial)
        p.reload(wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=21000)
        expect(p.locator('#prefOn')).to_be_disabled()
        if touch:
            expect(p.locator('[data-policy] summary')).to_have_text(['设置明细 · 版本 '+str(pre['revision'])+' · 只读']*2)
        else:
            expect(p.locator('[data-policy]:not([hidden])')).to_have_count(0)
            expect(p.locator('#prefCap')).to_have_value('')
        checks[-1]['readControl']='readonly' if touch else 'missingRange'
        p.close()
    assert not errors and not events.read_text(),errors
    return dict(checks=checks,isolated=True,notifications=0,errors=errors)
if __name__=='__main__':main(verify)
