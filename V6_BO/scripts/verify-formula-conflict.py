"""MD26. Perturb only a browser copy of an actual margin disclosure."""
import json
from verify_pages85 import prepare,wait_for_scan,main,local_pair,expect


def verify(browser,base,password,root):
    page,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(page,base,token)
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.goto(base+'/nova/index.html#/settings/diagnostics',wait_until='domcontentloaded')
    page.get_by_text('指标依赖与异常影响',exact=True).click()
    search=page.get_by_label('查找指标依赖')
    page.get_by_label('核验证券代码').fill('600519')
    box=search.locator('..')
    read=box.get_by_role('button',name='核对所选字段',exact=True)
    expect.set_options(timeout=20000)
    originals=set()
    def interrupt(route):
        response=route.fetch()
        data=response.json()
        m=data['external']['items']['margin']
        originals.add((m['date'],m['rzBalance'],m['rqBalance'],m['totalBalance']))
        m['totalBalance']+=100000000
        route.fulfill(response=response,json=data)
    views=[]
    for width in (1440,390):
        page.set_viewport_size({'width':width,'height':900})
        search.fill('FD145')
        read.click()
        expect(box).to_contain_text('C38 · 已读取 · 字段符合')
        page.route('**/api/state',interrupt)
        read.click()
        expect(read).to_be_enabled()
        blocked=box.locator('[aria-live=polite]').inner_text()
        print(width,blocked[:260],flush=True)
        assert blocked.count('跨字段冲突')==4 and '字段符合' not in blocked
        page.unroute('**/api/state',interrupt)
        read.click()
        expect(box).to_contain_text('C38 · 已读取 · 字段符合')
        recovered=box.locator('[aria-live=polite]').inner_text()
        assert recovered.count('字段符合')==4
        views.append(dict(width=width,blocked=blocked,recovered=recovered))
    assert not events.read_text() and len(originals)==1
    date,rz,rq,total=originals.pop()
    assert abs(total-rz-rq)<=1
    return dict(date=date,rz=rz,rq=rq,total=total,views=views,notifications=0,controlledDeltaCNY=100000000)

if __name__=='__main__':
    main(verify,prepare)
