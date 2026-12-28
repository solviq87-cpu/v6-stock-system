"""Check missing/locked C03 data on the original post-close sample, without rescheduling a scan."""
import json,runpy
from pathlib import Path
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect
setup=runpy.run_path(str(Path(__file__).with_name('verify-exchange-turnover.py')))['setup']

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    routes={'量化发现':'/api/quant-picks','竞价引力':'/api/auction-resonance','盘中动量':'/api/intraday-strong','全部命中':'/api/v6/matches','洗盘观察':'/api/wash-trend'}
    for page,key,role in [(editor,token,'edit'),(viewer,visitor,'view')]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        network=[]
        page.on('response',lambda r:network.append(r) if urlsplit(r.url).path in routes.values() else None)
        page.on('pageerror',lambda e:print(str(e)[:180]))
        with page.expect_response(lambda r:urlsplit(r.url).path=='/api/state') as resp:
            page.goto(base+'/nova/muse-live.html',wait_until='domcontentloaded')
        state=resp.value.json()
        projection=page.evaluate('''async raw=>{
            const {payloadRejection}=await import('/nova/muse-wiring-state.mjs');
            const {projectStateRead}=await import('/nova/market-read-scope.mjs');
            const {state,excluded}=projectStateRead(raw);
            return [payloadRejection(state),excluded.find(i=>i.key==='exchangeListing')];
        }''',state)
        assert projection==[None,{'key':'exchangeListing','reason':'stale'}]
        assert state['sessionRole']==role
        assert state['exchangeListing']['identity']['verifiedMembership']
        expect(page.locator('#outPools button[data-pool]')).to_have_count(22,timeout=22000)
        pools=[]
        for name,path in routes.items():
            tab=page.locator('#outPools button[data-pool="'+name+'"]')
            text=tab.text_content()
            calls=[r for r in network if urlsplit(r.url).path==path]
            assert '行数 —' in text
            assert '真实空池' not in text and '行数 0' not in text
            if name=='洗盘观察' and role=='view':
                assert not calls and '权限不足' in text
                pools.append(dict(name=name,requested=False,text=text))
                continue
            assert len(calls)==1 and calls[0].request.method=='GET'
            body=calls[0].json()
            assert calls[0].status==200 and body.get('count') is None
            if name=='全部命中':
                assert body.get('status')=='not-ready' and '尚未发布' in text
            else:
                assert body.get('freezeUnavailable') and '尚无该日策略归档' in text
            pools.append(dict(name=name,requested=True,text=text,http=calls[0].status,
                              count=body.get('count'),status=body.get('status'),frozenMissing=body.get('freezeUnavailable')))
        results.append(dict(listed=state["exchangeListing"]["listed"],excluded=projection[1],poolCount=22,role=role,width=page.viewport_size['width'],pools=pools))
    assert 'push' not in events.read_text()
    return dict(views=results,pushCalls=0,sourceDay=state['exchangeListing']['day'],
                roster=state['exchangeListing']['sha256'],scope='BSE post-close sample',physicalDevice=False)

if __name__=='__main__':
    main(verify,setup)
