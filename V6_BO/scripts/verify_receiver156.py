"""Exercise Radar receiver isolation with independent role settings. No alert delivery."""
import json,os
from pathlib import Path
from playwright.sync_api import expect
from verify_brief58 import main,local_pair


def verify(browser,base,password,root):
    edit,view,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    bars=json.loads(Path(os.environ['FAYO_RECEIVER_BARS']).read_text())
    code=bars['code']
    day=bars['rows'][-1]['date']
    assert code=='002077' and day=='2026-12-18'
    endpoint=base+'/api/opportunity-radar/receiver'
    url=endpoint+'?day='+day
    vh={**origin,'Authorization':'Bearer '+visitor}
    def settings(h):
        return edit.request.get(url,headers=h).json()['result']['receiver']
    initial=settings(headers)
    assert initial['focus']==[] and settings(vh)['focus']==[]
    draft=dict(action='preferences',revision=initial['revision'],focus=[code],preferences={'minimumPriority':2})
    for extra in ['&day='+day,'&actor=edit','&token='+visitor,'&_=0']:
        assert edit.request.post(url+extra,headers=headers,data=draft).status==400
        assert settings(headers)==initial
    assert edit.request.get(url,headers=origin).json()['locked']
    assert edit.request.post(url,headers=headers,data=draft).json()['ok']
    assert edit.request.post(url,headers=headers,data=draft).status==409
    assert settings(headers)['focus']==[code] and settings(vh)['focus']==[]
    results=[]
    for actor,page,key,n,priority in [('edit',edit,token,1,2),('view',view,visitor,0,3)]:
        page.set_default_timeout(8000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+actor+"')")
        page.goto(base+'/nova/index.html#/opportunities/intraday',wait_until='domcontentloaded')
        panel=page.locator('[data-opportunity-radar]').first
        panel.get_by_label('雷达历史日期').fill(day)
        with page.expect_response(url) as response:
            panel.get_by_role('button',name='查询历史机会').click()
        r=response.value
        assert 'no-store' in r.headers['cache-control']
        result=r.json()['result']
        receiver=result['receiver']
        assert receiver['preferences']['minimumPriority']==priority and len(receiver['focus'])==n
        if not n:
            assert code not in json.dumps(result)
        info=panel.locator('[data-radar-settings]')
        expect(info).to_contain_text(f'雷达关注 {n} 只')
        expect(info).to_contain_text(f'最低优先级 {priority}')
        results.append(dict(actor=actor,width=page.viewport_size['width'],focus=n,priority=priority))
    assert not events.read_text()
    return dict(day=day,roles=results,ambiguousWritesDenied=4,stale=409,notifications=0,privateSignalVerified=False)


if __name__=='__main__':
    main(verify)
