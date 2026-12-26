"""Check native snapshot metadata on both product layouts."""
import json,re
from datetime import datetime,timezone,timedelta
from pathlib import Path
from verify_pages85 import main,prepare,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    results=[]
    url=base+'/api/config'
    rev=editor.request.get(url,headers=headers).json()['revision']
    assert rev==0
    for page,key,role,width,route in [(editor,token,'edit',1440,'/'),(viewer,visitor,'view',390,'/m'),
                                      (editor,token,'edit',390,'/m'),(viewer,visitor,'view',1440,'/')]:
        if len(results)==2:
            assert editor.request.post(url,headers=headers,data=dict(expectedRevision=rev,digestSilent=True)).json()['ok']
            rev=editor.request.get(url,headers=headers).json()['revision']
            assert rev==1
        page.set_viewport_size(dict(width=width,height=900))
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')")
        errors=[]
        page.on('pageerror',lambda e: errors.append(str(e)))
        with page.expect_response(lambda r:r.url.split('?')[0]==base+'/api/state') as response:
            page.goto(base+route,wait_until='domcontentloaded')
        state=response.value.json()
        day=state['marketClock']['day']
        print(day,state.get('snapshotDay'),state.get('configRevisionHint'),flush=True)
        assert re.fullmatch(r'\d{4}-\d{2}-\d{2}',day) and state['sessionRole']==role
        assert state['snapshotSchemaVersion']==1 and type(state['marketClock']['trading']) is bool
        snap=state['snapshotDay']
        assert not snap or re.fullmatch(r'\d{8}',snap)
        fields={'snapshotSchemaVersion':'1','sessionRole':'编辑' if role=='edit' else '只读',
                'marketClock.day':day,'marketClock.trading':'是' if state['marketClock']['trading'] else '否',
                'snapshotDay':(snap+('（与服务端日期不同）' if snap!=day.replace('-','') else '')) if snap else '未提供'}
        observed=state['dashboard']['observedAt']
        fields['dashboard.observedAt']=datetime.fromtimestamp(observed/1000,timezone(timedelta(hours=8))).isoformat(' ',timespec='milliseconds')[:23]+' 北京时间' if observed else '未提供'
        if role=='edit':
            assert type(state['configRevisionHint']) is int and state['configRevisionHint']==rev
            fields['configRevisionHint']=str(state['configRevisionHint'])
        else:assert 'configRevisionHint' not in state
        cards={}
        for card in ('C01','C02','C38','C17'):
            if card=='C01':page.locator('#refreshCapsule').click()
            if card=='C17':page.locator('[data-go="opp"]:visible').first.click()
            box=page.locator('[data-state-card="'+card+'"]:visible')
            expect(box).to_be_visible(timeout=8000)
            box.locator('summary').click()
            values=box.locator('[data-state-field]').evaluate_all('els=>Object.fromEntries(els.map(e=>[e.dataset.stateField,e.innerText.split(" · ")[1]]))')
            if state.get("closeSession") is None:
                fields.update({"closeSession":"未提供","closeSession.cards":"未提供"})
            assert {k:values[k] for k in fields}==fields,(values,fields)
            assert box.evaluate('el=>el.scrollWidth<=el.clientWidth+1')
            cards[card]=values
            if card=='C01':
                drawer=page.locator('#refreshDrawer')
                expect(drawer.locator('#failSim')).to_be_hidden()
                hint=drawer.locator('.sem-list + p').inner_text()
                assert all(term in hint for term in ('页面读取','10 分钟','5 至 10 秒','15 秒'))
                assert '演示' not in drawer.inner_text()
                assert drawer.locator('#semCollect').evaluate('el=>el.previousElementSibling.innerText')=='页面上次成功收件'
                page.locator('#drawerClose').click()
        assert not errors,errors
        raw={k:state[k] for k in ['sessionRole','snapshotDay','snapshotSchemaVersion','configRevisionHint'] if k in state}
        raw['observedAt']=observed
        raw['marketClock']={k:state['marketClock'][k] for k in ['day','trading']}
        results.append(dict(route=route,width=width,raw=raw,cards=cards,hint=hint))
    assert not events.read_text()
    return dict(views=results,notifications=0,physicalDevice=False)

if __name__=='__main__':main(verify,prepare)
