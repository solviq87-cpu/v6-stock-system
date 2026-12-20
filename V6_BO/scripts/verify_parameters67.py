"""Compare two independent product scans and read their archived strategy parameters."""
import json,sys,hashlib,tempfile,shutil,subprocess
from pathlib import Path
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import instance,local_pair,HERE

def digest(data):
    return hashlib.sha256(json.dumps(data,ensure_ascii=False,separators=(',',':')).encode()).hexdigest()

def exercise(browser,base,password,observations,root):
    auth,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    startup=events.read_text()
    assert startup in ('push;push;','push;','')
    events.write_text('')
    pack=json.loads((HERE.parent/'strategies/a-share-strategy-pack.json').read_text())
    stocks=[]
    for code in ('600519','600000'):
        source,=(observations/code).glob('*/*.json')
        stock=json.loads(source.read_text())['stock']
        assert stock['provider']=='tencent' and stock['priceBasis']=='unadjusted'
        assert len(stock['bars'])==120
        stocks.append(dict(symbol=code,name=stock['name'],priceBasis=stock['priceBasis'],
            feed=dict(source='imported',timestamp=stock['observedAt']),bars=stock['bars']))
    upload=dict(stocks=stocks)
    report=dict(disposableAuthSetupHooks=startup.count('push;'),inputHash=digest(upload),source='tencent',packHash=digest(pack),version=pack['version'],pages=[])
    path=base+'/api/research/scan'
    for w in (1440,390):
        page=browser.new_page(service_workers='block',viewport=dict(width=w,height=960),is_mobile=w==390,has_touch=w==390)
        page.set_default_timeout(18000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        bench=page.locator('.fy-signal-research-bench').filter(has=page.get_by_role('heading',name='历史实验',exact=True))
        bench.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        bench.get_by_text('或粘贴完整证据',exact=True).click()
        bench.locator('textarea').fill(json.dumps(upload))
        with page.expect_response(path) as ans:
            bench.get_by_role('button',name='仅扫描形态与条件',exact=True).click()
        data=ans.value.json()
        assert data['ok'] and not data['verifiedLive'],data.get('error')
        result=data['result']
        binding=result['strategyBinding']
        assert binding['configHash']==digest(pack) and binding['version']==pack['version']
        assert binding['parameters']==pack['strategies']
        assert result['workspace']['status']=='saved',result['workspace']
        run=result['workspace']['runId']
        items=sorted(result['items'],key=lambda x:x['symbol'])
        assert [i['symbol'] for i in items]==['600000','600519']
        for i in items:
            assert i['strategy']['configHash']==digest(pack) and i['strategy']['version']==pack['version']
            assert i['quality']['usable'] and i['patternDate']=='2026-12-18'
        def parameters():
            title=page.get_by_text('本批策略参数',exact=True)
            title.click()
            panel=title.locator('..')
            expect(panel.get_by_text(digest(pack),exact=True)).to_be_visible()
            for s in pack['strategies']:
                part=panel.locator('summary').filter(has_text=s['name']+' · 门槛')
                part.click()
                for r in s['rules']:
                    expect(part.locator('..').get_by_text(r['field']+' '+r['op']+' '+str(r['value'])+' · 权重 '+str(r['weight']),exact=True)).to_be_visible()
        print(w,'server',run,flush=True)
        parameters()
        print(w,'scan parameters',flush=True)
        url=base+'/api/research/workspace?screenId='+run
        for h in (origin,dict(origin,Authorization='Bearer '+visitor)):
            denied=auth.request.get(url,headers=h)
            assert (denied.status in (401,403) or denied.json().get('locked') is True) and 'result' not in denied.json(),(denied.status,list(denied.json()))
        stored=auth.request.get(url,headers=headers).json()['result']['screening']
        assert stored['runId']==run and stored['strategyBinding']==binding and stored['inputTotal']==2
        assert all(r['researchContext']['strategyConfigHash']==digest(pack) for r in stored['rows'])
        print(w,'api readback',flush=True)
        page.goto(base+'/nova/index.html#/lab/records',wait_until='domcontentloaded')
        page.get_by_text('筛选去向',exact=True).click()
        parameters()
        print(w,'archive parameters',flush=True)
        report['pages'].append(dict(width=w,runId=run,items=[dict(symbol=i['symbol'],score=i['score'],passed=i['strategy']['pass'],
            strategyHash=digest(i['strategy']),patternHash=digest(i['patterns'])) for i in items],
            parameterHash=digest(binding['parameters']),strategies=len(pack['strategies']),rules=sum(len(s['rules']) for s in pack['strategies']),
            denied=['anonymous','viewer'],stored=True,bothPages=True))
        page.close()
    a,b=report['pages']
    assert a['runId']!=b['runId'] and a['items']==b['items'] and a['parameterHash']==b['parameterHash']
    return report

def check_restart(folder,report):
    # Reopen only the journal in a fresh process. A later configuration
    # must never be substituted for the one consumed by the original screen.
    code="""
const fs=require('node:fs'),read=fs.readFileSync;
fs.readFileSync=function(file,...args){
 if(String(file).endsWith('/a-share-strategy-pack.json'))return '{"version":"replacement","strategies":[]}';
 return read.call(this,file,...args);
};
const W=require('./src/core/research-workspace');
const archive=process.argv.slice(2).map(screenId=>{
 const view=W.workspaceView(process.argv[1],{screenId});
 const result=W.exportResearch(view);
 return result.screeningParameters;
});
process.stdout.write(JSON.stringify(archive));
"""
    restored=json.loads(subprocess.check_output(['node','-e',code,str(folder.resolve()),*[p['runId'] for p in report['pages']]],cwd=HERE.parent))
    pack=json.loads((HERE.parent/'strategies/a-share-strategy-pack.json').read_text())
    assert len(restored)==2
    for record,page in zip(restored,report['pages']):
        assert record['runId']==page['runId'] and record['strategyBinding']['version']==report['version']
        assert record['strategyBinding']['configHash']==report['packHash']
        assert record['strategyBinding']['parameters']==pack['strategies']
    report['originalAfterRestartAndConfigChange']=True

if __name__=='__main__':
    with tempfile.TemporaryDirectory() as tmp:
        root=Path(tmp)
        with instance(root) as (base,password),sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            report=exercise(browser,base,password,Path(sys.argv[1]),root)
            browser.close()
        assert not (root/'wash-events').read_text()
        check_restart(root/'data/research-workspace',report)
        report['pushCalls']=0
        Path(sys.argv[2]).write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
