"""Engineering only. Inject a hit alongside retained gaps to exercise expiry, never market proof."""
import json
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_momentum200 import replay_at

def verify(browser,base,password,root):
    editor,_,token,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    folder=Path(__file__).resolve().parents[2]/'docs/validation'
    archive=json.loads((folder/'fayo-1149-momentum200.json').read_text())
    data=archive['paths'][0]['data']
    scope=data['momentumScope']
    scope['pendingInputs']=archive['pendingInputs']
    scope['qualified']=1
    scope['ruleExcluded']-=1
    scope['excludedBy']['pct']-=1
    until=scope['validUntil']
    assert all(r['code']!='999999' for r in scope['pendingInputs'])
    data.update(count=1,total=1,status='ready',note='隔离工程混合样本',items=[
        dict(code='999999',name='隔离工程样本',price=1,quoteAt=data['stockSnapshotAt'],
             quoteUse='base-research-only',canTrade=False,canNotify=False)])
    editor.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    editor.route('**/api/intraday-strong?*',lambda route:route.fulfill(json=data))
    for path in ['/','/nova/index.html#/opportunities/intraday']:
        editor.clock.set_fixed_time(data['asOf']/1000)
        editor.goto(base+path,wait_until='domcontentloaded')
        if path=='/':
            editor.locator('[data-go=opp]:visible').first.click()
            editor.locator('#poolTabs [data-pool="3"]').click()
            expect(editor.locator('#poolStamp')).to_have_text('部分未判定')
            body=editor.locator('#poolList')
        else:
            expect(editor.locator('[data-momentum-scope]')).to_contain_text('部分未判定')
            body=editor.locator('body')
        expect(body).to_contain_text('999999')
        editor.clock.set_fixed_time((until+1)/1000)
        editor.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        expect(body).to_contain_text('本批动量初筛已过期')
        expect(body).not_to_contain_text('999999')
        expect(editor.locator('[data-pool-receipt="intraday"]')).to_have_count(0)
    assert not events.read_text()
    return dict(engineeringOnly=True,live=False,removedMixedHit=True,pushCalls=0)

if __name__=='__main__':
    main(verify,lambda launch:replay_at(launch,1797821418005,lambda f:f))
