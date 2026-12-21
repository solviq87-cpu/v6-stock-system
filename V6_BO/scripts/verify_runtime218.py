"""RT075 / C32. Verify the no-data state without importing private research."""
import json
from playwright.sync_api import expect
from verify_brief58 import main, local_pair


def configure(root):
    private=root/'private-research'
    private.mkdir(mode=0o700)
    boundary=dict(schemaVersion=1,researchOnly=True,canTrade=False)
    keys='historyFile picksFile factorsFile marketFile captureDir trackingDir manifestFile neutralDir modelDir'
    cycle=dict(boundary,mode='v6-factor-daily-research-cycle',**{k:str(private/k) for k in keys.split()})
    config=dict(boundary,mode='v6-factor-research-agent',cycle=cycle,outputDir=str(private/'memory'))
    file=private/'agent.json'
    file.touch(mode=0o600)
    file.write_text(json.dumps(config))
    return str(file)


def prepare(launch):
    def start(root,*args,**kwargs):
        configure(root)
        return launch(root,*args,research_preflight=True,**kwargs)
    return start


def verify(browser,base,password,root):
    page,view,token,visitor,origin,_=local_pair(browser,base,password)
    url=base+'/api/research/learning-runtime'
    events=root/'wash-events'
    events.write_text('')
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        for response in [view.request.get(url,headers=h),view.request.post(url,headers=h,data={'probeModel':True})]:
            assert not response.json().get('ok') and 'result' not in response.json()
    page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
    page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
    page.goto(base+'/nova/index.html#/lab/learning',wait_until='domcontentloaded')
    page.get_by_role('button',name='已有学习进度',exact=True).click()
    receipts=[]
    for method,label in [('GET','检查当前运行条件'),('POST','核对本地模型摘要')]:
        button=page.get_by_role('button',name=label,exact=True)
        box=page.locator('.fy-signal-research-bench').filter(has=button)
        with page.expect_response(lambda r:r.url==url and r.request.method==method) as res:
            button.click()
        data=res.value.json()
        assert data['ok'] and str(root) not in json.dumps(data)
        report=data['result']
        assert report['overall']=='needs-data' and report['current']['captureDays']==0
        assert report['model']['status']=='disabled' and report['lastSuccessfulCheck'] is None
        assert report['current']['sourceDay'] is None and report['lastRun'] is None
        for value in ['来源交易日 · 未核实','冻结信号天数 · 0','本地模型 · 未启用','生产就绪 · 未验证','需要补充研究数据']:
            expect(box).to_contain_text(value)
        receipts.append(dict(method=method,current=report['current'],overall=report['overall'],model=report['model']['status']))
    assert [p.name for p in (root/'private-research').iterdir()]==['agent.json']
    assert not events.read_text()
    return dict(receipts=receipts,denied=['anonymous','view'],writes=0,pushCalls=0,live=False)


if __name__=='__main__':
    main(verify,prepare)
