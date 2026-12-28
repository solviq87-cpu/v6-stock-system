"""C17/UI04: isolated invalid-day inputs, never a real market receipt."""
import json
from urllib.parse import urlsplit
from verify_brief58 import main,local_pair,expect


def verify(browser,base,password,root):
    edit,view,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,role,credential in [(edit,'edit',token),(view,'view',visitor)]:
        writes=[]
        def guard(route):
            req=route.request
            if not req.url.startswith(base+'/') or req.method!='GET':
                writes.append(req.method)
                return route.abort()
            if urlsplit(req.url).path=='/api/state':
                response=route.fetch()
                state=response.json()
                state.update(snapshotDay='20261222',sectorsDay='20261221',
                             sectors=[dict(name='跨日测试板块',pct=7.5,ztCount=6)])
                return route.fulfill(response=response,json=state)
            route.continue_()
        page.route('**/*',guard)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role','"+role+"')")
        page.goto(base+('/' if role=='edit' else '/m'),wait_until='domcontentloaded')
        expect(page.locator('#identityName')).to_contain_text('当前会话',timeout=45000)
        page.locator('.bottomnav [data-go=opp]:visible, .topnav [data-go=opp]:visible, .desk-side [data-go=opp]:visible').first.click(timeout=5000)
        expect(page.locator('#view-opp.active')).to_be_visible()
        panel=page.locator('#sectorList')
        expect(panel).to_be_visible()
        stale='跨日测试板块' in panel.inner_text()
        cases=page.evaluate("""()=>{
          const map=window.TianShuAPI._test.mapMarket;
          const d={snapshotDay:'20261222',sectorsDay:'20261222',mood:{upN:1}};
          const row={name:'测试',pct:1.2,ztCount:2};
          function read(patch={},r={}){
            return map({...d,sectors:[{...row,...r}],...patch},null,true)?.sectors||[];
          }
          return {wrong:read({sectorsDay:'20261221'}),missing:read({sectorsDay:null}),
            mismatch:read({snapshotFieldDays:{sectors:'20261221'}}),
            staleRow:read({},{tradeDate:'2026-12-21'}),mock:read({},{simulated:true}),
            mixed:read({sectors:[{...row,date:'20261221'},row]}),sameDay:read()};
        }""")
        print(role,stale,cases,flush=True)
        assert not stale and not writes and not events.read_text()
        assert all(cases[k]==[] for k in ('wrong','missing','mismatch','staleRow','mock'))
        assert cases['mixed']==cases['sameDay']==[['测试',1.2,None,2]]
        results.append(dict(role=role,width=page.viewport_size['width'],staleVisible=stale,cases=cases))
        page.close()
    return dict(views=results,syntheticOnly=True,notifications=0)


if __name__=='__main__':main(verify)
