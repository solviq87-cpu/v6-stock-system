"""UI03: verify remaining catalog targets against the frozen IDs."""
from hashlib import sha256
import json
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
        visited=[]
        for id in ids:
            if id in cards:continue
            menu('[data-go="more"]')
            row=catalog.nth(int(id[1:])-1)
            button=row.locator('button')
            if id=='C37' and role=='view':
                expect(button).to_be_disabled(timeout=2000)
                expect(page.locator('#card-C37')).to_be_hidden()
                page.locator('#backBtn').click()
                continue
            button.click()
            selectors={'C01':'#refreshDrawer.open #refreshNow','C02':'#view-home.active h1, #view-home.active #deskDash',
                       'C05':'#searchFold[open] #searchInput','C06':'#stockMeta','C38':'[data-card-load="C38"]'}
            if id in selectors:
                target=page.locator(','.join(x.strip()+':visible' for x in selectors[id].split(','))).first
            else:
                target=page.locator('section.active .card-head').filter(has=page.locator('.card-id').filter(has_text=id)).first
            expect(target).to_be_in_viewport(timeout=3500)
            if id=='C01':page.locator('#drawerClose').click()
            visited.append(id)
            print(role,id,flush=True)
        assert not blocked and not errors and not events.read_text(),(blocked,errors)
        results.append(dict(role=role,width=page.viewport_size['width'],visited=visited,restricted=['C37'] if mobile else []))
        page.unroute_all(behavior='wait')
        page.close()
    return dict(results=results,scope='空目录只核导航与查看限制，不证明数据齐全。',notifications=0)


if __name__=='__main__':main(verify)
