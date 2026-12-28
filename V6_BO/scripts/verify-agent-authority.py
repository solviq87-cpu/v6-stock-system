"""Reject contradictory flags on the actual learning surfaces; never start a model."""
import json,subprocess
from unittest.mock import patch
from verify_brief58 import main,local_pair,expect
from verify_agent59 import record_source,STATUS

def prepare(launch):
    def start(root,*args,**kwargs):
        original=subprocess.Popen
        def private(*a,**kw):
            kw['env']['V6_FACTOR_AGENT_DIR']=str(root/'agent-memory')
            return original(*a,**kw)
        with patch.object(subprocess,'Popen',private):
            return launch(root,*args,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,_,token,_,_,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+STATUS
    state,_=record_source(root,'')
    event,=(root/'agent-memory').glob('event-*.json')
    original=event.read_bytes()
    views=[]
    for width,route,label,flag,value in [
        (1440,'strategies','读取代理状态','productionStrategyChanged',True),
        (390,'learning','读取研究代理状态','shadowOnly',False)]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=950),
                              is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/'+route,wait_until='domcontentloaded')
        if route=='learning':
            page.get_by_role('button',name='已有学习进度',exact=True).click()
        button=page.get_by_role('button',name=label,exact=True)
        panel=page.locator('.fy-signal-research-bench').filter(has=button)
        output=panel.locator('.fy-signal-research-output')
        def fetch():
            with page.expect_response(url,timeout=15000) as info:
                button.tap() if width==390 else button.click()
            return info.value.json()
        assert fetch()['agent']==state
        expect(output).to_contain_text(state['eventFingerprint'])
        def negative(intercept):
            response=intercept.fetch()
            reply=response.json()
            assert reply['agent']==state
            reply['agent'][flag]=value
            intercept.fulfill(response=response,json=reply)
        page.route(url,negative,times=1)
        assert fetch()['agent'][flag] is value
        expect(button).to_be_enabled()
        expect(output).to_be_empty()
        expect(panel).to_contain_text('研究代理权限声明冲突')
        assert fetch()['agent']==state
        expect(output).to_contain_text(state['eventFingerprint'])
        expect(output).to_contain_text('禁止')
        assert event.read_bytes()==original
        views.append(dict(width=width,route=route,negativeFlag=flag,cleared=True,recovered=True))
        page.close()
    assert not events.read_text() and not (root/'shadow-models').exists()
    return dict(scope='isolated agent, no training input; browser-only negative controls',views=views,
                fingerprint=state['eventFingerprint'],status=state['status'],journalUnchanged=True,notifications=0)

if __name__=='__main__':
    main(verify,prepare)
