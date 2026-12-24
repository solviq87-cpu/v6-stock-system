"""UI03: verify direct research and advanced card navigation against the frozen IDs."""
from hashlib import sha256
import json
import re
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,role,credential in [(edit,'edit',token),(view,'view',visitor)]:
        mobile=role=='view'
        page.set_default_timeout(18000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role','"+role+"')")
        blocked=[]; errors=[]
        def guard(route):
            req=route.request
            path=urlsplit(req.url).path
            if req.url.startswith(base+'/') and (req.method=='GET' or
                    (req.method=='POST' and path=='/api/lock/pending-list')):
                route.continue_()
            else:
                blocked.append(req.method)
                route.abort()
        page.route('**/*',guard)
        page.on('pageerror',lambda err:errors.append(type(err).__name__))
        page.goto(base+('/m' if mobile else '/'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=45000)
        expect(page.locator('body')).to_have_attribute('data-mode','live')
        expect(page.locator('#apiModeStamp')).to_have_text('live · 真实接口')
        nav=page.locator('#sideDrawer' if mobile else '.desk-side')
        page.emulate_media(reduced_motion='reduce')
        page.locator('#pauseBtn').evaluate('b=>b.click()')
        catalog=page.locator('#cardIndex tr')
        ids=catalog.evaluate_all("rows=>rows.map(r=>r.cells[0].innerText.trim().slice(-3))")
        assert ids==[f'C{i:02}' for i in range(1,41)],ids
        cards=['C20','C21','C22','C23','C24','C26','C39','C40']+[f'C{i}' for i in range(27,36)]
        def menu(selector):
            if mobile:page.locator('#bottomMore').click()
            button=nav.locator(selector).first
            group=button.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," dgroup ")][1]')
            if group.count() and 'open' not in group.get_attribute('class'):
                group.locator('.dgroup-head').first.click()
            button.click(timeout=4500)
        def landed(id):
            card=page.locator('section.active #card-'+id)
            expect(card).to_be_visible()
            expect(card.locator('.card-title').first).to_be_in_viewport(timeout=3000)
            assert page.evaluate('document.documentElement.scrollWidth<=innerWidth+1')
        links=nav.locator('[data-anchor^="card-C"]').evaluate_all("bs=>bs.map(b=>b.dataset.anchor.slice(5))")
        assert sorted(links)==sorted(cards),(role,links)
        menu('[data-anchor="card-C26"]')
        landed('C26')
        visited=[]
        for id in cards:
            menu('[data-go="more"]')
            row=catalog.nth(int(id[1:])-1)
            row.locator('button').click()
            landed(id)
            visited.append(id)
            print(role,id,flush=True)
        assert not blocked and not errors and not events.read_text(),(blocked,errors)
        results.append(dict(role=role,width=page.viewport_size['width'],index=ids,direct=links,visited=visited))
        page.unroute_all(behavior='wait')
        page.close()
    return dict(results=results,scope='隔离空目录核目录、菜单及标题落点，不计逐卡数据签收。',notifications=0)


if __name__=='__main__':main(verify)
