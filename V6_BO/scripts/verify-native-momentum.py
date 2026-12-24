"""Replay retained GET responses through the native opportunity pool UI only."""
import json,hashlib
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    raw=(Path(__file__).resolve().parents[2]/'docs/validation/fayo-1149-momentum200.json').read_bytes()
    archive=json.loads(raw)
    views=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        width=page.viewport_size['width']
        path=next(p for p in archive['paths'] if p['role']==role and p['width']==width and p['method']=='GET')
        data=path['data']
        scope=data['momentumScope']
        scope['pendingInputs']=archive['pendingInputs']
        page.clock.set_fixed_time(data['asOf']/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        def serve(route):
            assert route.request.method=='GET' and 'board=all' in route.request.url
            route.fulfill(json=data)
        page.route('**/api/intraday-strong?*',serve)
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        tab=page.locator('#poolTabs [data-pool="3"]')
        def read():
            with page.expect_response(lambda r:'/api/intraday-strong?' in r.url,timeout=10000):
                tab.tap() if role=='view' else tab.click()
        read()
        label=page.locator('#poolStamp')
        panel=page.locator('#poolList')
        expect(label).to_have_text('未判定')
        expect(panel).to_contain_text('未判定 164 只，其中缺原生涨速 164 只')
        msg=panel.inner_text()
        assert '零命中' not in msg and '条件排除 4259 只' in msg
        page.clock.set_fixed_time((scope['validUntil']+1)/1000)
        page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(label).to_have_text('已过期')
        expect(panel).to_contain_text('本批动量初筛已过期')
        read()
        expect(label).to_have_text('读取失败')
        expect(panel).not_to_contain_text('未判定 164 只')
        page.clock.set_fixed_time(data['asOf']/1000)
        with page.expect_response(lambda r:"/api/intraday-strong?" in r.url,timeout=10000):
            page.goto(base+"/nova/index.html#/opportunities/intraday",wait_until="domcontentloaded")
        detail=page.locator('[data-momentum-scope]')
        expect(detail).to_have_attribute('data-momentum-scope',data['stockSnapshotVersion'])
        expect(detail).to_contain_text('未判定 164 只')
        detail.locator("summary").click()
        expect(detail.locator('[data-momentum-missing]')).to_have_count(164)
        if role=='view':
            expect(page.get_by_role('button',name='盘中重算本池',exact=True)).to_have_count(0)
        views.append(dict(width=width,role=role,summary=msg,expiredRejected=True,visibilityExpired=True,
                          detailRows=164,version=data['stockSnapshotVersion']))
    assert not events.read_text()
    return dict(replaySHA256=hashlib.sha256(raw).hexdigest(),views=views,live=False,physicalDevice=False,pushCalls=0)

if __name__=='__main__':
    from verify_momentum200 import replay_at
    main(verify,lambda launch:replay_at(launch,1797821418005,lambda f:f))
