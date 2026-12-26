"""RT102. Reconcile real isolated instance receipts in both native cards."""
from collections import Counter
import json
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/system/readiness'
    for auth in (origin,dict(origin,Authorization='Bearer '+visitor)):
        denied=view.request.get(url,headers=auth).json()
        assert denied['locked'] and 'result' not in denied
    rows=[]
    labels={'normal':'正常','missing-data':'缺数据','unconfigured':'未配置','failed':'失败',
            'historical-snapshot':'历史快照','unverified':'未核实'}
    for w in (1440,390):
        p=browser.new_page(viewport=dict(width=w,height=900),is_mobile=w==390,has_touch=w==390,service_workers='block')
        p.set_default_timeout(12000)
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','edit')")
        p.goto(base+('/m' if w==390 else '/'),wait_until='domcontentloaded')
        expect(p.locator('#identityName')).to_contain_text('当前会话')
        def hit(el):el.tap() if w==390 else el.click()
        for card in ('C33','C12'):
            if w==390:hit(p.locator('#bottomMore'))
            drawer=p.locator('#sideDrawer' if w==390 else '.desk-groups')
            if card=='C33':
                target=drawer.locator('[data-anchor=card-C33]').first
            else:
                target=drawer.locator('button[data-go=detect]').first
            group=target.locator('xpath=../..')
            if 'open' not in group.get_attribute('class'):hit(group.locator('.dgroup-head').first)
            hit(target)
            button=p.locator('[data-card-load=C33]' if card=='C33' else '#runAllDetect')
            panel=p.locator('#cardData-C33' if card=='C33' else '#detectList')
            def read():
                with p.expect_response(url) as r:hit(button)
                data=r.value.json()['result']
                assert data['readOnly'] and not any(data[k] for k in ['canTrade','canNotify','writesAccount'])
                counts=Counter(c['status'] for c in data['components'])
                n=len(data['components'])
                assert n and set(counts)<=labels.keys()
                expected='组件回执 '+str(n)+' 项 · '+'、'.join(label+' '+str(counts[k]) for k,label in labels.items())
                expect(panel).to_contain_text(expected,timeout=18000)
                expect(button).to_be_enabled()
                return dict(at=data['asOf'],total=n,counts=dict(counts))
            initial=read()
            p.route(url,lambda r:r.abort(),times=1)
            hit(button)
            expect(panel).not_to_contain_text('组件回执 ',timeout=15000)
            expect(button).to_be_enabled(timeout=15000)
            again=read()
            assert again['at']>=initial['at']
            rows.append(dict(card=card,width=w,initial=initial,cleared=True,recovered=again))
        p.close()
    assert not events.read_text()
    return dict(rows=rows,denied=['anonymous','view'],notifications=0,physicalDevice=False,isolated=True)
if __name__=='__main__':main(verify)
