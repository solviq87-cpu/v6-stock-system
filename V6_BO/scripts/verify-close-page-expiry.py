"""Original C03 archive. Delay only browser delivery and advance the browser clock to next open."""
import json
from verify_pages85 import prepare, wait_for_scan, local_pair, main, MATCHES, checked_receipt, is_close_response
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state=wait_for_scan(editor,base,token)
    meta=state['closeScan']
    until=state['marketClock']['nextOpenAt']
    assert until>meta['knownAt']
    views=[]
    for page,role,key in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        page.add_init_script("""{
          const send=window.fetch,now=Date.now;
          Date.now=()=>window.testBoundary??now();
          window.fetch=async function(...args){
            const response=await send.apply(this,args);
            if(window.pauseMatches&&response.url.includes('/api/v6/matches?scope=close')){
              window.pauseMatches=false;window.heldPage=await response.clone().json();
              await new Promise(resolve=>window.releaseMatches=resolve);
            }
            return response;
          };
        }""")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        page.locator('[data-go=opp]:visible').first.click()
        def tab(i):
            page.locator(f'#poolTabs [data-pool="{i}"]').click()
        def open_matches():
            with page.expect_response(lambda r:is_close_response(r,MATCHES,meta['day']),timeout=30000) as response:
                tab(10)
            return checked_receipt(response.value,meta)
        original=open_matches()
        codes=[x['code'] for x in original['items']]
        assert codes
        panel=page.locator('#poolClose [data-close-scan="matches"]')
        rows=panel.locator('[data-close-code]')
        expect(rows).to_have_count(len(codes))
        assert rows.evaluate_all('rs=>rs.map(r=>r.dataset.closeCode)')==codes
        tab(1)
        page.evaluate('window.pauseMatches=true')
        tab(10)
        page.wait_for_function('typeof window.releaseMatches==="function"')
        assert page.evaluate('window.heldPage.items')==original['items']
        page.evaluate('until=>{window.testBoundary=until; window.releaseMatches()}',until)
        page.evaluate('()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done(true))))')
        expect(panel).to_have_count(0,timeout=1800)
        # Independently check a panel already open at the boundary, without a new state poll.
        tab(1)
        page.evaluate('until=>{window.testBoundary=until-1500}',until)
        assert open_matches()['items']==original['items']
        expect(rows).to_have_count(len(codes))
        page.evaluate('until=>{window.testBoundary=until}',until)
        expect(panel).to_have_count(0,timeout=3500)
        views.append(dict(role=role,width=page.viewport_size['width'],codes=codes,lateRejected=True,visibleExpired=True))
    assert not events.read_text()
    return dict(day=meta['day'],snapshot=meta['snapshotId'],until=until,views=views,browserClockOnly=True,
                historicalOnly=True,liveCertified=False,pushCalls=0)
if __name__=='__main__':main(verify,prepare)
