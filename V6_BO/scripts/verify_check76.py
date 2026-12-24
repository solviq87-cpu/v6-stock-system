"""FD114/115. Original empty declaration check, with no configured receiver."""
import json,re
from playwright.sync_api import expect
from verify_brief58 import local_pair,main

def check(browser,base,password,root):
    expect.set_options(timeout=15000)
    page,viewer,token,reader,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/holdings'
    assert page.request.get(url+'?view=declared',headers=headers).json()['items']==[]
    assert page.request.get(base+'/api/risk-workbench',headers=headers).json()['result']['runtime']['privateChannel']=='unconfigured'
    entry=base+'/nova/index.html#/assets/risk'
    for p,key,role in ((page,token,'edit'),(viewer,reader,'view')):
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
    writes=[]
    intercepted=[]
    is_check=lambda r:r.url==url and r.method=='POST' and r.post_data_json.get('action')=='check'
    page.on('request',lambda r:writes.append('check') if is_check(r) else None)
    rows=[]
    def manual():
        box=page.locator('#fy-manual-risk-original')
        expect(box).to_have_count(1)
        # Wait for the original book before expanding the asynchronously mounted workbench.
        button=box.get_by_role('button',name='立即巡检',exact=True,include_hidden=True)
        expect(button).to_be_attached()
        if box.get_attribute('open') is None:box.locator('summary').first.click()
        expect(button).to_be_visible(timeout=5000)
        return box
    def initiate(box):
        box.get_by_role('button',name='立即巡检',exact=True).click()
        box.get_by_role('alertdialog',name='立即巡检持仓').get_by_role('button',name='确认执行',exact=True).click()
    for width,missing in [(390,'fired'),(1440,'time')]:
        page.set_viewport_size(dict(width=width,height=900))
        page.goto(entry,wait_until='domcontentloaded')
        box=manual()
        line=box.locator('[data-holding-check]')
        expect(line).to_be_hidden()
        with page.expect_response(lambda r:is_check(r.request)) as reply:
            initiate(box)
        data=reply.value.json()
        assert data['ok'] is True and type(data['fired']) is int and data['fired']==0
        assert re.fullmatch(r'([01]?\d|2[0-3]):[0-5]\d:[0-5]\d',data['time'])
        expect(line).to_contain_text('送达情况请查看投递追踪。')
        text=line.inner_text()
        assert data['time'] in text and '触发 0 项' in text and '零触发不能证明' in text
        for path,selector in [('assets/holdings','.fy-signal-declared-book'),('settings/preferences','[data-declared-notices]')]:
            page.evaluate('path=>location.hash="#/"+path',path)
            anchor=page.locator(selector).first
            expect(anchor).to_be_attached()
            if path.startswith('settings'):anchor.locator('summary').first.click()
            target=page.locator('[data-holding-check]').first
            expect(target).to_be_visible()
            expect(target).to_have_text(text)
        assert len(writes)==2*len(rows)+1
        page.evaluate('location.hash="#/assets/risk"')
        box=manual()
        expect(line).to_have_text(text)
        # Browser-only missing-field control; no second check reaches the server.
        def intercept(route):
            if is_check(route.request):
                intercepted.append(missing)
                route.fulfill(json={k:v for k,v in data.items() if k!=missing})
            else:route.continue_()
        page.route(url,intercept)
        initiate(box)
        expect(line).to_contain_text('巡检结果未确认')
        page.unroute(url,intercept)
        assert intercepted[-1]==missing and len(writes)==2*(len(rows)+1)
        page.evaluate('location.hash="#/assets/holdings"')
        expect(page.locator('.fy-signal-declared-book').first).to_be_attached()
        expect(page.locator('[data-holding-check]').first).to_be_hidden()
        rows.append(dict(width=width,fired=data['fired'],time=data['time'],display=text,
            cards=['C09','C08','C07'],missingRejected=missing,priorCleared=True))
    viewer.goto(entry,wait_until='domcontentloaded')
    expect(viewer.locator('[data-holding-check]')).to_have_count(0)
    expect(viewer.locator('body')).not_to_contain_text('本次会话最近一次手工巡检')
    assert not events.read_text() and intercepted==['fired','time'] and len(writes)==4
    return dict(empty=True,privateChannel='unconfigured',posts=len(writes)-len(intercepted),browserOnly=intercepted,rows=rows,delivered=False)

if __name__=='__main__':main(check)
