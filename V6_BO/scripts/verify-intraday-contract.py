"""15.a and 18.a candidate entry controls. Engineering examples, never market samples."""
from verify_pages85 import main,local_pair,expect
import json,sys

def verify(browser,base,password,root):
    editor,viewer,token,visitor,*_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    start=1797559200000
    common=dict(source='manual-engineering-example',firstKnownAt=start+60000,decisionAt=start+60000)
    def points(a,b):
        return [dict(at=start,price=a),dict(at=start+60000,price=b)]
    series=[dict(scope=k,points=points(100,b)) for k,b in [('index',97),('sector',99.5),('stock',96)]]
    series[-1]['code']='600000'
    drop=dict(**common,pattern='intraday-plunge',now=start+60000,windowMs=60000,
              dropThresholdPct=2,series=series,claimedDownScopes=['index','stock'])
    limit=dict(**common,pattern='limit-reversal',code='600000',day='2026-12-18',
               limitUpPrice=11,limitDownPrice=9,claimedType='sky-to-floor',path=points(11,9))
    cases=[('15.A',drop,'范围为指数、个股'),('15.A',{**drop,'series':series+[series[0]]},'未判定'),
           ('18.A',dict(open=10,high=11,low=9,close=9,limitUp=11,limitDown=9),'未判定'),
           ('18.A',limit,'先触涨停后触跌停'),('18.A',{**limit,'path':points(9,11)},'未判定')]
    if '--thresholds' in sys.argv:
        boundary=[dict(scope=scope,points=points(5,4.9)) for scope in ('index','sector','stock')]
        boundary[-1]['code']='600000'
        near=boundary[:2]+[dict(boundary[-1],points=points(5,4.900001))]
        cases=[('15.A',dict(drop,series=boundary,claimedDownScopes=['index','sector','stock']),'范围为指数、板块、个股'),
               ('15.A',dict(drop,series=near,claimedDownScopes=['index','sector']),'范围为指数、板块'),
               ('15.A',dict(drop,series=near,claimedDownScopes=['index','sector','stock']),'未判定')]
    views=[]
    for page,key,width in [(editor,token,1440),(viewer,visitor,390)]:
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+")")
        entry='muse-live' if '--live' in sys.argv else 'muse-candidate'
        page.goto(base+'/nova/'+entry+'.html',wait_until='networkidle',timeout=45000)
        for task,body,expected in cases:
            page.locator('#in423Id').fill(task)
            page.locator('#in423Payload').fill(json.dumps(body))
            page.locator('#btn423').click()
            out=page.locator('#out423')
            expect(out).to_contain_text('not-formally-accepted')
            expect(out.locator('[data-intraday-study]')).to_contain_text(expected)
            if expected=='先触涨停后触跌停':expect(out).to_contain_text('信号状态变化未判定')
            text=out.locator('[data-intraday-study]').inner_text()
            if '--thresholds' in sys.argv and expected=='范围为指数、板块':
                assert '范围为指数、板块 ·' in text
            views.append(dict(width=width,task=task,text=text))
    assert not events.read_text()
    return dict(scope='manual-engineering-example',realMarket=False,pushCalls=0,views=views)
if __name__=='__main__':main(verify)
