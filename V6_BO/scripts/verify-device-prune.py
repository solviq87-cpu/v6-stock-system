"""C15. Use temporary grants only. Never persist identities or auth data."""
import json
from verify_brief58 import main, local_pair, expect


def verify(browser,base,password,root):
    editor,_,token,visitor,origin,headers=local_pair(browser,base,password)
    log=root/'wash-events'
    setup=log.read_text()
    log.write_text('')
    endpoint=base+'/api/lock/devices'
    body=dict(action='prune',days=30)
    def grants(data):
        assert data['ok'] and len(data['items'])==2
        return {(x['role'],x['id']) for x in data['items']}
    def read():
        return grants(editor.request.get(endpoint,headers=headers).json())
    initial=read()
    assert {role for role,_ in initial}=={'edit','view'}
    for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        for method in ('GET','POST'):
            r=editor.request.fetch(endpoint,method=method,headers=auth,data=body if method=='POST' else None)
            d=r.json()
            assert not d.get('ok') and not {'items','removed','groups'}.intersection(d)
            assert read()==initial
    bad=editor.request.post(endpoint,headers=headers,data=dict(action='unknown')).json()
    assert not bad.get('ok') and 'removed' not in bad and read()==initial
    views=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=950),has_touch=width==390,is_mobile=width==390)
        page.set_default_timeout(6500)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/settings/devices',wait_until='domcontentloaded')
        def click(label):
            page.get_by_role('button',name=label,exact=True).click()
        calls=[]
        offline=True
        def intercept(route):
            if route.request.method=='POST':
                calls.append(route.request.post_data_json)
                response=route.fetch()
                assert response.json()['removed']==0 and response.json()['ok']
                if width==1440 and len(calls)==1:
                    changed=response.json()
                    del changed['removed']
                    return route.fulfill(response=response,json=changed)
                return route.fulfill(response=response)
            if width==390 and len(calls)==1 and offline:
                return route.abort()
            return route.continue_()
        page.route(endpoint,intercept)
        label='清理30天未活跃授权'
        click(label)
        click('取消')
        assert not calls
        click(label)
        click('确认执行')
        expect(page.get_by_text('清理结果待核对',exact=False).first).to_be_visible()
        assert calls==[body] and read()==initial
        offline=False
        click('刷新设备')
        expect(page.get_by_text('约 24 小时',exact=True).first).to_be_visible()
        click(label)
        click('确认执行')
        expect(page.get_by_text('本次清理 0 条设备授权',exact=False).first).to_be_visible()
        assert calls==[body,body] and read()==initial
        views.append(dict(width=width,fault='get-disconnected' if width==390 else 'missing-removed',
                          cancelPosts=0,uncertainShown=True,retryRemoved=0,retained=len(initial),automaticRetries=0))
        page.close()
    assert not log.read_text()
    return dict(views=views,denied=['anonymous','view','invalid-action'],unchanged=True,
                setupEvents=setup,notifications=0,physicalDevice=False)


if __name__=='__main__':main(verify)
