"""Frozen C23 to learning and C37 on an isolated, empty installation."""
import json
from verify_brief58 import main, local_pair, expect


def verify(browser, base, password, root):
    editor, viewer, token, visitor, origin, headers = local_pair(browser, base, password)
    mobile = browser.new_page(service_workers='block', viewport=dict(width=390,height=900),
                              is_mobile=True, has_touch=True)
    review = base+'/api/decision-center/pick-review'
    learn = base+'/api/learn-status'
    all_status = base+'/api/learnall-status'
    denied = {}
    for url in [review,all_status]:
        for auth in [origin,dict(origin,Authorization='Bearer '+visitor)]:
            reply = viewer.request.get(url,headers=auth).json()
            assert reply.get('locked') and not {'result','status','report'}.intersection(reply)
        denied[url[len(base):]] = ['anonymous','view']
    runs = []
    for p,key,role,width in [(editor,token,'edit',1440),(mobile,token,'edit',390),(viewer,visitor,'view',390)]:
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        posts,errors = [],[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.on('request',lambda r:posts.append(r.post_data_json) if r.method=='POST' and r.url==learn else None)
        p.goto(base+('/' if width==1440 else '/m'),wait_until='domcontentloaded')
        scope=p.locator('.desk-side' if width==1440 else '#sideDrawer')
        if width==390:p.locator('#menuBtn').click()
        menu=scope.locator('.dgroup').filter(has=p.locator('[data-anchor="card-C23"]'))
        if menu.locator(".dgroup-head").get_attribute("aria-expanded")!="true":menu.locator('.dgroup-head').click()
        menu.locator('[data-anchor="card-C23"]').click()
        card=p.locator('#card-C23')
        link=card.locator('a[href$="learning?focus=progress"]')
        if role=='view':
            expect(link).to_have_count(0)
            assert not posts
            p.close()
            continue
        load=card.locator('[data-card-load="C23"]')
        box=p.locator('#cardData-C23')
        for endpoint in [review,all_status]:
            p.route(endpoint,lambda route:route.abort('internetdisconnected'),times=1)
            load.click()
            expect(load).to_be_enabled()
            expect(box.locator('.state-box')).to_be_visible()
        with p.expect_response(review) as response,p.expect_response(all_status) as recovered:
            load.click()
        result=response.value.json()['result']
        assert recovered.value.json()['ok']
        def identity(data,area):
            assert data['status']=='no-freeze' and data['counts'] is None and data['asOf']>0
            for field in ['day','status','asOf']:
                expect(area).to_contain_text(str(data[field]))
            return {k:data[k] for k in ['day','status','asOf']}
        first=identity(result,box)
        expect(box).to_contain_text('入选数量未知')
        expect(box).to_contain_text('暂无已登记学习记录')
        expect(box.locator('.state-box')).to_have_count(0)
        for label in ['总记录','待回验','已成熟记录','无效证据','历史回测','事后样本']:
            expect(box.locator('dt').filter(has_text=label).first.locator('xpath=following-sibling::dd[1]')).to_have_text('0')
        with p.expect_response(lambda r:r.url.split('?')[0]==review) as other:
            card.locator('[data-go="review"]').click()
        second=identity(other.value.json()['result'],p.locator('#reviewControls'))
        assert first['day']==second['day']
        if width==390:p.locator('#menuBtn').click()
        if menu.locator(".dgroup-head").get_attribute("aria-expanded")!="true":menu.locator('.dgroup-head').click()
        menu.locator('[data-anchor="card-C23"]').click()
        link.click()
        button=p.get_by_role('button',name='处理已到期证据')
        expect(button).to_be_visible()
        assert not posts
        p.once('dialog',lambda d:d.dismiss())
        button.click()
        assert not posts
        p.once('dialog',lambda d:d.accept())
        with p.expect_response(lambda r:r.url==learn and r.request.method=='POST') as run:
            button.click()
        receipt=run.value.json()
        counts={k:receipt['ran'][k] for k in ('pending','attempted','fetched','resolved')}
        assert not any(counts.values()) and receipt['status']['operation']['newOutcomes']==0
        expect(p.locator('[data-learning-reading]')).to_contain_text('当前没有到期证据')
        assert posts==[dict(force=True,limit=30)] and not errors, (posts,errors)
        runs.append(dict(width=width,C23=first,C37=second,recovered=['pick-review','learnall-status'],
                         cancelledPosts=0,confirmedPosts=len(posts),receipt=counts,newOutcomes=0))
        p.close()
    return dict(denied=denied,viewerAction=False,runs=runs,scope='隔离空库，未验证真实跨日标签或实体手机')


if __name__=='__main__':
    main(verify)
