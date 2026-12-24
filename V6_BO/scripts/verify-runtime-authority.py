"""Compare the real research journal with the two learning preflight actions."""
import hashlib,json
from pathlib import Path
from verify_brief58 import main,local_pair,expect
from verify_agent59 import record_source

def prepare(launch):
    def start(root,*args,**kwargs):
        private=root/'private-research'
        private.mkdir(mode=0o700)
        cfg=private/'agent.json'
        cfg.touch(mode=0o600)
        cfg.write_text((Path(__file__).resolve().parents[1]/'config/factor-research-agent.example.json')
                       .read_text().replace('/srv/v6-research',str(root)))
        return launch(root,*args,research_preflight=True,**kwargs)
    return start

def verify(browser,base,password,root):
    editor,_,token,_,_,_=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    state,_=record_source(root,'')
    assert state['status']=='needs-data'
    def protected():
        files=[*root.glob('agent-memory/*'),*root.glob('config/**/*'),root/'private-research'/'agent.json',
               root/'config.json',root/'learnall.json',root/'ztpre.json']
        return {str(p.relative_to(root)):hashlib.sha256(p.read_bytes()).hexdigest() for p in files if p.is_file()}
    before=protected()
    assert any(name.startswith('agent-memory/event-') for name in before)
    url=base+'/api/research/learning-runtime'
    views=[]
    for width,method,label,flag in [(1440,'GET','检查当前运行条件','autoPromotion'),
                                     (390,'POST','核对本地模型摘要','productionStrategyChanged')]:
        page=browser.new_page(service_workers='block',viewport=dict(width=width,height=940),
                              is_mobile=width==390,has_touch=width==390)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
        page.get_by_role('button',name='已有学习进度',exact=True).click()
        button=page.get_by_role('button',name=label,exact=True)
        panel=page.locator('.fy-signal-research-bench').filter(has=button)
        output=panel.locator('.fy-signal-research-output')
        def read():
            with page.expect_response(lambda r:r.url==url and r.request.method==method) as receipt:
                button.tap() if width==390 else button.click()
            result=receipt.value.json()['result']
            assert result['lastRun']['eventFingerprint']==state['eventFingerprint']
            assert result['overall']=='needs-data' and result['productionReady'] is None
            return result
        def normal():
            result=read()
            assert result['shadowOnly'] and result['readOnly'] and result['researchOnly']
            assert all(result[k] is False for k in ('autoPromotion','canTrade','canNotify','productionWeightsChanged',
                                                     'productionStrategyChanged','eligibleForPromotion'))
            assert result['lastRun']==state and result['model']['status']=='disabled'
            expect(output).to_contain_text('生产就绪 · 未验证')
        normal()
        def conflict(route):
            upstream=route.fetch()
            packet=upstream.json()
            target=packet['result'] if method=='GET' else packet['result']['lastRun']
            target[flag]=True
            route.fulfill(response=upstream,json=packet)
        page.route(url,conflict,times=1)
        result=read()
        assert (result if method=='GET' else result['lastRun'])[flag] is True
        expect(button).to_be_enabled()
        expect(output).to_be_empty()
        expect(panel).to_contain_text('学习运行预检回执不完整')
        normal()
        assert protected()==before and not (root/'shadow-models').exists()
        views.append(dict(width=width,method=method,negative=flag,cleared=True,recovered=True))
        page.close()
    assert not events.read_text()
    return dict(scope='isolated actual preflight, needs-data journal, browser-only negative controls',
                views=views,fingerprint=state['eventFingerprint'],status=state['status'],
                protectedFiles=len(before),protectedSHA256=hashlib.sha256(json.dumps(before,sort_keys=True).encode()).hexdigest(),
                unchanged=True,notifications=0,modelEnabled=False)
if __name__=='__main__':main(verify,prepare)
