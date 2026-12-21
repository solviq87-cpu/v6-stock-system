"""Exercise real archived state, then inject a hold on the same snapshot as a negative control."""
import json
from verify_pages85 import main,prepare,local_pair,wait_for_scan,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    scan=wait_for_scan(editor,base,token)['closeScan']
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        held=None
        errors=[]
        page.on('pageerror',lambda e:errors.append(str(e)))
        def intercept(route):
            response=route.fetch()
            body=response.json()
            if held:
                assert body['closeScan']['snapshotId']==scan['snapshotId']
                body['staleState'][held]['kind']='held'
            route.fulfill(response=response,json=body)
        page.route('**/api/state*',intercept)
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        expect.set_options(timeout=14000)
        for index,pool in [(16,'pre'),(17,'buzhang')]:
            tab=page.locator(f'#poolTabs [data-pool="{index}"]')
            tab.tap() if role=='view' else tab.click()
            expect(page.locator('#poolSrc')).to_contain_text("opportunities('"+pool+"')")
            label=page.locator('#poolStamp')
            output=page.locator('#poolList')
            expect(label).to_have_text('未判定')
            original=output.inner_text()
            assert '未判定' in original and '零命中' not in original
            for held in (pool,None):
                with page.expect_response(lambda r:'/api/state' in r.url and r.status==200):
                    page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
                if held:
                    expect(output).to_contain_text('暂不展示上轮候选')
                    assert '零命中' not in output.inner_text()
                else:
                    expect(output).to_have_text(original)
                expect(label).to_have_text('未判定')
            results.append(dict(role=role,width=page.viewport_size['width'],pool=pool,original=original,
                                heldWithoutRetap=True,recovered=True))
        assert not errors,errors
        page.close()
    assert not events.read_text()
    return dict(day=scan['day'],snapshot=scan['snapshotId'],views=results,notifications=0,
                scope='真实收盘空档，浏览器仅注入 held 状态。未验证正例或真实零命中。')

if __name__=='__main__':main(verify,prepare)
