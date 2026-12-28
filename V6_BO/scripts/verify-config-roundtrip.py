"""C07/C25. Verify real isolated writes. Never send mail or store secrets."""
import json,secrets
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    edit,_,token,visitor,origin,headers=local_pair(browser,base,password)
    url=base+'/api/config'
    events=root/'wash-events'
    setup=events.read_text()
    events.write_text('')
    def read():
        return edit.request.get(url,headers=headers).json()
    before=read()
    assert before['writable'] is True
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        for method in ('GET','POST'):
            result=edit.request.fetch(url,method=method,headers=auth,data=None if method=='GET' else
                dict(expectedRevision=before['revision'],pushDailyMsgs=0)).json()
            assert not result.get('ok') and not {'cfgSet','cfgRange','revision'}.intersection(result)
    assert not edit.request.post(url,headers=headers,data=dict(expectedRevision=before['revision'],pushDailyMsgs=-1)).json()['ok']
    assert read()==before
    checks=[]
    for width in (390,1440):
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=960),has_touch=width==390,is_mobile=width==390)
        page.set_default_timeout(7000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
        for area,missing in [('preferences','cfgSet' if width==390 else 'cfgRange'),('channels','mailReady')]:
            prefs=area=='preferences'
            title='自动化偏好' if prefs else '邮件路由'
            form=page.locator('form').filter(has=page.get_by_role('heading',name=title,exact=True))
            def field(key):
                return form.locator('input[name="'+key+'"]')
            for fault in (missing,None):
                initial=read()
                page.goto(base+'/nova/index.html#/settings/'+area,wait_until='domcontentloaded')
                page.reload(wait_until='domcontentloaded')
                expect(form).to_be_visible()
                if prefs:
                    toggle=not initial['cfgSet']['digestSilent']['value']
                    limit=1 if initial['cfgRange']['pushDailyMsgs']['using']==0 else 0
                    field('digestSilent').set_checked(toggle)
                    field('pushDailyMsgs').fill(str(limit))
                else:
                    for k,v in dict(user='archive@example.invalid',authCode=secrets.token_hex(20),
                                    to='review@example.invalid',password=password).items():
                        field(k).fill(v)
                def intercept(route):
                    if route.request.method!='POST':return route.continue_()
                    response=route.fetch()
                    data=response.json()
                    assert data['ok'] and data['revision']==initial['revision']+1
                    del data[fault]
                    route.fulfill(response=response,json=data)
                if fault:page.route(url,intercept)
                form.get_by_role('button',name='保存',exact=True).click()
                with page.expect_response(lambda r:r.url==url and r.request.method=='POST') as reply:
                    form.get_by_role('button',name='确认保存',exact=True).click()
                response=reply.value.json()
                assert response.get('ok'),response.get('code')
                fresh=read()
                assert fresh['revision']==initial['revision']+1
                if fault:
                    expect(form).to_contain_text('保存回执待核对')
                    page.unroute(url,intercept)
                else:
                    expect(page.get_by_text(title+'已保存并读回。',exact=True)).to_be_visible()
                    for key in ('revision','writable','cfgSet','cfgRange','mailReady','investmentAssistant'):
                        assert response[key]==fresh[key]
                    stale=edit.request.post(url,headers=headers,data=dict(expectedRevision=initial['revision'],pushDailyMsgs=2))
                    assert stale.status==409 and read()==fresh
                    page.reload(wait_until='domcontentloaded')
                    if prefs:
                        assert field('digestSilent').is_checked()==toggle==fresh['cfgSet']['digestSilent']['value']
                        assert int(field('pushDailyMsgs').input_value())==limit==fresh['cfgRange']['pushDailyMsgs']['cur']
                        assert fresh['cfgRange']['pushDailyMsgs']['using']==limit
                    else:
                        assert fresh['mailReady'] is True
                        expect(form).to_contain_text('已配置邮件通道')
                        assert field('authCode').input_value()==''
                checks.append(dict(width=width,area=area,omitted=fault,revision=fresh['revision'],
                                   readback=not fault,staleDenied=not fault))
        page.close()
    assert not events.read_text()
    return dict(temporary=True,setupEvents=setup,checks=checks,denied=['anonymous','view','out-of-range'],
                unchanged=True,notifications=0,deliveryVerified=False)


if __name__=='__main__':main(verify)
