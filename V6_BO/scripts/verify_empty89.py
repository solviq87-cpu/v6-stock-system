"""EV08. Keep empty archived and state-backed pools separate from evaluated zero hits."""
import json
from playwright.sync_api import expect
from verify_brief58 import local_pair,main
from verify_pages85 import prepare

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    for page,role,credential in [(editor,'edit',token),(viewer,'view',visitor)]:
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(credential)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
        pools=['conditions','trend','scan','steady','smallyang','pre','buzhang']+(['wash'] if role=='edit' else [])
        for key in pools:
            page.goto(base+'/nova/index.html#/opportunities/'+key,wait_until='domcontentloaded')
            expect(page.get_by_label('选择股票池',exact=True)).to_have_value(key,timeout=20000)
            status=page.locator('main [data-pool-outcome]')
            expect(status).to_have_attribute('data-pool-outcome','unjudged',timeout=15000)
            text=status.inner_text()
            assert '未判定' in text and '零命中' not in text and '0 只' not in text
            assert page.locator('main .fy-stage-strip').count()==0
            results.append(dict(role=role,key=key,message=text))
            print(role,key,text,flush=True)
        if role=='edit':
            card=page.request.get(base+'/api/state',headers=headers).json()['closeSession']['cards']['wash']
            assert card['freezeUnavailable'] and card['items']==[] and card.get('count') is None
            assert '尚无该日策略归档' in text
    assert not events.read_text()
    return dict(rows=results,pushCalls=0,verifiedZeroObserved=False,explicitNotRunObserved=False)

if __name__=='__main__':
    main(verify,prepare)
