"""UI11, ACT05. Delayed, mismatched and retried pages of one historical scan."""
from pathlib import Path
import json,os
from verify_brief58 import local_pair,main
from verify_flow55 import wait_for_scan,checked_receipt,is_close_response,MATCHES
from playwright.sync_api import expect

def prepare(launch):
    assets=Path(os.environ['FAYO_DATA_ROOT'])
    def start(directory,_q,_o,_b,port,**kwargs):
        return launch(directory,assets/'fayo-quotes',assets/'ob36/observations',assets/'fayo-history',port,**kwargs)
    return start

def verify(browser,base,password,root):
    page,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    meta=wait_for_scan(page,base,token)['closeScan']
    day=meta['day']
    expect.set_options(timeout=30000)
    results=[]
    for p,role,key in [(page,'edit',token),(viewer,'view',visitor)]:
        errors=[]
        p.on('pageerror',lambda e:errors.append(str(e)))
        p.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        p.add_init_script("""{
          const send=window.fetch;
          window.fetch=async function(...args){
            const r=await send.apply(this,args);
            if(window.holdScan && r.url.includes('/api/v6/matches?scope=close')&&r.url.includes('cursor=')){
              window.holdScan=false;
              await new Promise(done=>window.releaseScan=done);
            }
            return r;
          };
        }""")
        url=base+'/nova/index.html#/opportunities/matches'
        with p.expect_response(lambda r:is_close_response(r,MATCHES,day),timeout=60000) as first:
            p.goto(url,wait_until='domcontentloaded')
        data=checked_receipt(first.value,meta)
        panel=p.locator('[data-close-scan="matches"]').first
        more=panel.get_by_role('button',name='加载更多',exact=True)
        expect(panel).to_contain_text('已读 50/')
        selector='[data-close-code]'
        first_codes=[r['code'] for r in data['items']]
        def codes():
            return panel.locator(selector).evaluate_all('rows=>rows.map(r=>r.dataset.closeCode)')
        assert codes()==first_codes
        second=first.value.url+'&cursor='+data['nextCursor']
        seen=[]
        def damage(route):
            response=route.fetch()
            body=response.json()
            assert body['snapshotId']==meta['snapshotId'] and body['offset']==50
            body['snapshotId']='other-snapshot'
            seen.append(route.request.url)
            route.fulfill(response=response,json=body)
        p.route(second,damage,times=1)
        more.click()
        expect(panel).to_contain_text('已保留前 50 条')
        assert codes()==first_codes and seen==[second]
        with p.expect_response(second) as retry:
            panel.get_by_role('button',name='重试',exact=True).click()
        valid=checked_receipt(retry.value,meta)
        expect(panel).to_contain_text('已读 100/')
        assert codes()==first_codes+[r['code'] for r in valid['items']]
        panel.evaluate('node=>{window.oldScanPanel=node;window.holdScan=true;}')
        more.click()
        p.wait_for_function('typeof window.releaseScan==="function"')
        p.evaluate("location.hash='#/opportunities/quant'")
        quant=p.locator('[data-close-scan="quant"]').first
        expect(quant).to_contain_text('已读 50/')
        p.evaluate('window.releaseScan()')
        p.evaluate("() => new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(true))))")
        assert p.evaluate("!oldScanPanel.isConnected && oldScanPanel.querySelectorAll('[data-close-code]').length===100")
        expect(quant.locator(selector)).to_have_count(50)
        assert not errors,errors
        results.append(dict(role=role,width=p.viewport_size['width'],original=50,retry=100,staleIgnored=True,quant=50))
    assert not events.read_text()
    return dict(day=day,snapshot=meta['snapshotId'],counts=meta['counts'],historicalOnly=True,rows=results,pushCalls=0)

if __name__=='__main__':
    main(verify,prepare)
