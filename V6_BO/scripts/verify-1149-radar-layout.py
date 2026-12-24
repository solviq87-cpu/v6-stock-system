"""UI03/UI04: reuse the same C38 read and results when the layout changes."""
import json
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    views=[]
    for page,role,credential in [(edit,'edit',token),(view,'view',visitor)]:
        errors=[]
        calls=[]
        def guard(route):
            req=route.request
            if not req.url.startswith(base+'/') or req.method!='GET':
                errors.append(req.method)
                return route.abort()
            if urlsplit(req.url).path=='/api/fast-stock-moves':
                calls.append(req.method)
            route.continue_()
        page.route('**/*',guard)
        page.on('pageerror',lambda exc:errors.append(type(exc).__name__))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=45000)
        trigger=page.locator('[data-card-load="C38"]')
        panel=page.locator('#cardData-C38')
        expect(trigger).to_have_count(1)
        expect(trigger).to_be_visible(timeout=3500)
        expect(panel).to_have_count(1)
        calls.clear()
        with page.expect_response(lambda r:urlsplit(r.url).path=='/api/fast-stock-moves') as response:
            trigger.click()
        expect(trigger).to_be_enabled(timeout=30000)
        expect(panel).not_to_be_empty()
        original=panel.element_handle()
        text=panel.inner_text()
        stamp=page.locator('#stamp-C38').inner_text()
        assert text.strip() and stamp!='待读取'
        widths=[page.viewport_size['width']]
        for width in ([390,1440] if role=='edit' else [1440,390]):
            page.set_viewport_size(dict(width=width,height=930))
            container='#deskDash' if width>=1024 else '.quote-list'
            expect(page.locator(container+' #cardData-C38')).to_be_visible()
            expect(trigger).to_be_visible()
            assert panel.evaluate('(el,old)=>el===old',original)
            assert panel.inner_text()==text and page.locator('#stamp-C38').inner_text()==stamp
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
            widths.append(width)
        assert calls==['GET'] and not errors and not events.read_text(),(calls,errors)
        views.append(dict(role=role,widths=widths,reads=len(calls),status=response.value.status,
                          stamp=stamp,samePanel=True,errors=errors))
        page.close()
    return dict(views=views,notifications=0,scope='临时空目录验证入口和结果保留，不作为盘中雷达行情凭证。')


if __name__=='__main__':main(verify)
