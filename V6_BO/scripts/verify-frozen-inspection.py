"""FN032 and FD114–115. Isolated empty manual book, no receiver or account connection."""
import json,re
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,key,reader,origin,headers=local_pair(browser,base,password)
    url=base+'/api/holdings'
    events=root/'wash-events'
    events.write_text('')
    def book():
        data=editor.request.get(url+'?view=declared',headers=headers).json()
        assert data['items']==[] and data['brokerVerified'] is False and data['canTrade'] is False
        return data['cfg']
    cfg=book()
    assert editor.request.get(base+'/api/risk-workbench',headers=headers).json()['result']['runtime']['privateChannel']=='unconfigured'
    checks=[]
    for width,entry,missing in [(1440,'/','fired'),(390,'/m','time')]:
        p=editor if width==1440 else browser.new_page(viewport=dict(width=390,height=920),is_mobile=True,has_touch=True,service_workers='block')
        p.set_default_timeout(9000)
        posts=[]
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        def write(r):return r.method=='POST' and r.url==url
        p.on('request',lambda r:posts.append(r.post_data_json) if write(r) else None)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+entry,wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话',timeout=18000)
        def click(b):b.tap() if width==390 else b.click()
        def assets():
            click(p.locator('[data-go=assets]:visible').first)
            expect(p.locator('#riskCheck')).to_be_visible()
        assets()
        check=p.locator('#riskCheck')
        click(check)
        click(p.locator('#modalCancel'))
        assert not posts
        click(check)
        with p.expect_response(lambda r:write(r.request)) as reply:
            click(p.locator('#modalOk'))
        d=reply.value.json()
        assert d['ok'] and type(d['fired']) is int and d['fired']==0 and re.fullmatch(r'([01]?\d|2[0-3]):[0-5]\d:[0-5]\d',d['time'])
        for name in ('riskResult','riskReceipt08','riskReceipt07'):
            if name=='riskReceipt07':
                if width==390:
                    click(p.locator('#menuBtn'))
                    menu=p.locator('#sideDrawer .dgroup').filter(has=p.locator('[data-go=push]'))
                    click(menu.locator('.dgroup-head'))
                    click(menu.locator('[data-go=push]').first)
                else:
                    click(p.locator('[data-go=home]:visible').first)
                    click(p.get_by_role('button',name='推送记录与偏好',exact=True).first)
            line=p.locator('#'+name)
            expect(line).to_be_visible()
            expect(line).to_contain_text('服务端时间 '+d['time']+' · 触发 0 项')
            expect(line).to_contain_text('零触发不能证明行情完整或没有风险')
        assert posts==[{'action':'check'}]
        assets()
        def fault(route):
            if not write(route.request):return route.continue_()
            route.fulfill(json={k:v for k,v in d.items() if k!=missing})
        p.route(url,fault)
        click(check)
        click(p.locator('#modalOk'))
        for name in ('riskResult','riskReceipt08','riskReceipt07'):
            line=p.locator('#'+name)
            expect(line).to_contain_text('巡检结果未确认')
            expect(line).not_to_contain_text(d['time'])
        assert posts==[{'action':'check'}]*2 and not errors,errors
        checks.append(dict(width=width,entry=entry,time=d['time'],fired=d['fired'],serverWrites=1,
                           canceledWrites=0,cards=['C09','C08','C07'],interceptedMissing=missing,priorCleared=True))
    viewer.add_init_script("localStorage.setItem('qd_device',"+json.dumps(reader)+");localStorage.setItem('qd_role','view')")
    viewer.goto(base+'/m',wait_until='domcontentloaded')
    expect(viewer.locator('#identityName')).to_contain_text('只读',timeout=15000)
    denied=viewer.request.post(url,headers=dict(origin,Authorization='Bearer '+reader),data={'action':'check'}).json()
    assert not denied.get('ok') and 'fired' not in denied and 'time' not in denied
    assert book()==cfg and not events.read_text()
    return dict(checks=checks,privateChannel='unconfigured',viewerDenied=True,empty=True,configUnchanged=True,notifications=0)
if __name__=='__main__':main(verify)
