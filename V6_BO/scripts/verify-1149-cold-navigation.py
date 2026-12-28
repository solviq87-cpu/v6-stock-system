"""UI03/UI04: real navigation in a temporary empty installation, no business writes."""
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
        # Playwright visibility alone can include off-screen and collapsed controls.
        def hidden_focus():
            return page.evaluate("""()=>Array.from(document.querySelectorAll(
              '#sideDrawer[aria-hidden=true] button,.dgroup:not(.open) .dgroup-body button'
            )).filter(b=>{if(!b.getClientRects().length)return false;
              b.focus({preventScroll:true});return document.activeElement===b}).length""")
        focusable=hidden_focus()
        print(role,'focusable in hidden menus',focusable,flush=True)
        assert focusable==0
        visited=[]; unavailable=[]
        for name in page.locator('section.view').evaluate_all("els=>els.map(e=>e.id.slice(5))"):
            selector='[data-go="'+name+'"]'
            button=page.locator('.bottomnav '+selector+':visible, .topnav '+selector+':visible').first
            if name!='home':
                if not button.count():
                    if mobile:page.locator('#bottomMore').click()
                    button=nav.locator(selector).first
                    if not button.count():
                        if mobile:page.locator('#sideClose').click()
                        unavailable.append(name)
                        continue
                    group=button.locator('xpath=ancestor::*[contains(concat(" ",normalize-space(@class)," ")," dgroup ")][1]')
                    if group.count() and 'open' not in group.get_attribute('class'):
                        group.locator('.dgroup-head').first.click()
                    if not button.is_visible():
                        if mobile:page.locator('#sideClose').click()
                        unavailable.append(name)
                        continue
                button.click()
            panel=page.locator('#view-'+name+'.active')
            expect(panel).to_be_visible()
            page.evaluate("()=>Promise.allSettled(document.querySelector('section.view.active').getAnimations().filter(a=>a.effect.getTiming().iterations===1).map(a=>a.finished))")
            dims=panel.evaluate("""el=>{
              const box=e=>e.getBoundingClientRect(),visible=e=>box(e).width>0&&box(e).height>0;
              const right=e=>box(e).right>innerWidth+1||box(e).left< -1;
              const outside=[...el.querySelectorAll('button,input,select,textarea,a[href]')].filter(e=>{
                if(!visible(e)||!right(e))return false;
                for(let x=e.parentElement;x&&x!==el;x=x.parentElement)
                  if(['auto','scroll'].includes(getComputedStyle(x).overflowX)&&!right(x))return false;
                return true;
              }).map(e=>e.id||e.tagName+':'+e.className);
              return {overflow:document.documentElement.scrollWidth-innerWidth,outside,
                cards:[...el.querySelectorAll('article.card')].filter(visible).map(e=>e.id),
                back:visible(document.querySelector('#backBtn'))}
            }""")
            assert dims['overflow']<=1 and not dims['outside'],(role,name,dims)
            if name=='home':
                expect(panel.locator('[data-card-load="C38"]')).to_be_visible()
            text=panel.inner_text().strip()
            assert text and not re.search('演示快照|净值 1[.]184|半导体、机器人领跑|2026-12-11 入选|上次巡检 10:21|ready · 演示',text),name
            visited.append(dict(view=name,layout=dims,length=len(text),digest=sha256(text.encode()).hexdigest()))
            if dims['back']:
                page.locator('#backBtn').click()
                expect(page.locator('#view-home.active')).to_be_visible()
                expect(page.locator('#backBtn')).not_to_be_visible()
        assert len(visited)==12 and not unavailable and hidden_focus()==0,(role,unavailable)
        assert not blocked and not errors and not events.read_text(),(blocked,errors)
        results.append(dict(role=role,width=page.viewport_size['width'],visited=visited,unavailable=unavailable,
                            hiddenFocusable=focusable,blocked=blocked,errors=errors))
        page.close()
    return dict(results=results,scope='空目录首次打开与可见菜单。检查指定原型标记，非逐字段实值验证。',notifications=0)


if __name__=='__main__':main(verify)
