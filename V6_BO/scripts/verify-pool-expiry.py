"""Replay archived GETs at their recorded times on isolated native product pages."""
import json
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    folder=Path(__file__).resolve().parents[2]/'docs/validation'
    momentum=json.loads((folder/'fayo-1149-momentum200.json').read_text())
    wash=json.loads((folder/'fayo-1149-wash185.json').read_text())
    mobile=browser.new_page(service_workers='block',viewport={'width':390,'height':900},is_mobile=True,has_touch=True)
    views=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor),(mobile,'edit',token)]:
        width=page.viewport_size['width']
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        for pool,idx,endpoint in [('wash',19,'wash-trend'),('intraday',3,'intraday-strong')]:
            if pool=='wash' and role=='view':continue
            source=wash['rows'] if pool=='wash' else momentum['paths']
            archive=next(r for r in source if r['width']==width and r.get('role','edit')==role and r['method']=='GET')
            data=archive['data']
            if pool=='intraday':
                data['momentumScope']['pendingInputs']=momentum['pendingInputs']
                until=data['momentumScope']['validUntil']
            else:until=data['baseResearchUntil']
            page.clock.set_fixed_time(data['asOf']/1000)
            url=base+'/api/'+endpoint+'?'
            def serve(route,*,payload=data):
                assert route.request.method=='GET'
                route.fulfill(json=payload)
            page.route(url+'*',serve)
            page.goto(base+('/m' if width==390 else '/'),wait_until='domcontentloaded')
            page.locator('[data-go=opp]:visible').first.click()
            tab=page.locator(f'#poolTabs [data-pool="{idx}"]')
            def read():
                with page.expect_response(lambda r:r.url.startswith(url)):
                    tab.tap() if width==390 else tab.click()
            read()
            stamp=page.locator('#poolStamp')
            expect(stamp).to_have_text('未判定')
            panel=page.locator('#poolList')
            details=panel.locator('[data-pool-receipt="'+pool+'"]')
            details.locator(':scope > summary').click()
            lines=details.locator(':scope > summary,:scope > p').all_text_contents()
            assert lines==archive.get('receipt',archive.get('text')).split('\n\n'),lines
            codes=[]
            if pool=='intraday':
                details.locator('details summary').click()
                missing=details.locator('[data-momentum-missing]')
                expect(missing).to_have_count(164)
                codes=missing.evaluate_all('els=>els.map(el=>el.dataset.momentumMissing)')
                assert codes==[r['code'] for r in momentum['pendingInputs']]
            page.clock.set_fixed_time((until+1)/1000)
            page.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
            expect(stamp).to_have_text('已过期')
            expect(details).to_have_count(0)
            expect(page.locator('#poolSrc')).not_to_contain_text('已显示')
            read()
            expect(stamp).to_have_text('读取失败')
            expect(details).to_have_count(0)
            views.append(dict(pool=pool,width=width,role=role,lines=lines,expiredAt=until+1,reReadRejected=True,missing=len(codes)))
    assert not events.read_text()
    return dict(views=views,replay=True,live=False,physicalDevice=False,pushCalls=0)

if __name__=='__main__':
    main(verify,lambda launch:replay_at(launch,1797821418005,lambda f:f))
