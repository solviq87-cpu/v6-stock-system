"""Exercise the original momentum GET and the explicit editor recalculation."""
from verify_brief58 import local_pair,main,expect
from pathlib import Path
import sys,shutil,json,time

def prepare(original):
    def launch(root,*args,**kwargs):
        src=Path(sys.argv[2])
        shutil.copyfile(src/'stocks_snapshot.json',root/'stocks_snapshot.json')
        shutil.copytree(src/'data/exchange-roster',root/'data/exchange-roster')
        return original(root,*args,**kwargs)
    return launch

def verify(browser,base,password,root,*,replay_at=None,check_panel=None):
    edit,view,key,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    batch=json.loads((Path(sys.argv[2])/'stocks_snapshot.json').read_text())
    results=[]
    narrow=browser.new_page(service_workers='block',viewport={'width':390,'height':900},has_touch=True,is_mobile=True)
    for page,role,token in [(edit,'edit',key),(narrow,'edit',key),(view,'view',visitor)]:
        if replay_at is not None: page.clock.set_fixed_time(replay_at/1000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','"+role+"')")
        page.set_default_timeout(12000)
        page.goto(base+'/nova/index.html#/opportunities/all',wait_until='domcontentloaded')
        directory=page.locator('.fy-signal-directory').first
        if not directory.evaluate('el=>el.open'):directory.locator('summary').first.click()
        directory.get_by_role('searchbox').fill('盘中动量')
        post=page.get_by_role('button',name='盘中重算本池',exact=True)
        for method in (['GET','POST'] if role=='edit' else ['GET']):
            with page.expect_response(lambda r:'/api/intraday-strong?' in r.url and r.request.method==method) as response:
                if method=='GET':directory.get_by_role('button',name='盘中动量').click()
                else:post.click()
            r=response.value.json()
            print(role,method,{k:v for k,v in r.items() if k not in ['items','sentinel','sectorView']})
            assert r['stockSnapshotVersion']==batch['snapshotVersion'] and r['stockSnapshotAt']==batch['at']
            c=r['momentumScope']
            assert c['receivedRows']==len(batch['rows']) and r['count'] is None and not r['items']
            assert c['undetermined']==c['missingSpeed']>0 and c['qualified']==0 and not any(x.get('speed') is not None for x in batch['rows'])
            panel=page.locator('[data-momentum-scope]')
            expect(panel).to_be_visible()
            expect(panel).to_have_attribute('data-momentum-scope',batch['snapshotVersion'])
            receipt=page.locator('[data-pool-receipt="intraday"]')
            expect(receipt).to_contain_text('主动重算' if method=='POST' else '读取结果')
            if not receipt.evaluate('el=>el.open'):receipt.locator('summary').click()
            expect(receipt).to_contain_text(r['note'])
            expect(page.locator('[data-pool-outcome="unjudged"]').first).to_be_visible()
            if role=='view':expect(post).to_have_count(0)
            if method=='POST':
                assert page.evaluate('''async r=>{
                  const {momentumDiagnostic}=await import('/nova/market.js')
                  const c=r.momentumScope
                  return !!momentumDiagnostic(r,r.board)&&!momentumDiagnostic(r,r.board,r.stockSnapshotAt+600001)&&
                   [{simulated:true},{items:[{}]},{count:0},{marketFrozen:true},{canTrade:true},{status:'error'},
                    {momentumScope:{...c,ruleExcluded:c.ruleExcluded+1}}].every(x=>!momentumDiagnostic({...r,...x},r.board))
                }''',r)
            results.append(dict(role=role,width=page.viewport_size['width'],method=method,summary=panel.inner_text(),
                receipt=receipt.inner_text(),data={k:v for k,v in r.items() if k not in ['sentinel','sectorView']}))
            if check_panel: check_panel(page,panel,c,r)
    assert not events.read_text()
    return dict(paths=results,pushCalls=0)
if __name__=='__main__':main(verify,prepare)
