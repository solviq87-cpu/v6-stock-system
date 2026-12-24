import time, json,shutil,os,hashlib
from pathlib import Path
from verify_brief58 import local_pair, main
from playwright.sync_api import expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    files=sorted(Path(os.environ['FAYO_DAILY_DIR']).glob('??????.json'))[:6]
    cache=root/'.kline_cache'
    cache.mkdir(exist_ok=True)
    for f in files:
        shutil.copy2(f,cache)
    url=base+'/api/steady-up'
    def state():
        return editor.request.get(base+'/api/state',headers=headers).json()
    assert len(files)==6
    sources=[]
    for f in files:
        d=json.loads(f.read_text())
        assert d['code']==f.stem and d['src']=='tx' and d['adjust']=='qfq'
        sources.append(dict(code=f.stem,receivedAt=d['receivedAt'],day=d['rows'][-1]['date'],
                            bars=len(d['rows']),sha256=hashlib.sha256(f.read_bytes()).hexdigest()))
    checks=[]
    def check(run,label):
        for page,route,role,key in [(editor,'/','edit',token),(viewer,'/m','view',visitor)]:
            errors=[]
            page.on('pageerror',lambda e:errors.append(str(e)))
            page.add_init_script("if(location.protocol==='http:'){localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role','"+role+"')}")
            page.set_default_timeout(18000)
            page.goto('about:blank')
            page.goto(base+route,wait_until='domcontentloaded')
            page.locator('[data-go=opp]:visible').first.click()
            tab=page.locator('#poolTabs [data-pool="14"]')
            tab.tap() if role=='view' else tab.click()
            expect(page.locator('#poolSrc')).to_contain_text("opportunities('steady')")
            stamp=page.locator('#poolStamp').inner_text()
            msg=page.locator('#poolList').inner_text()
            print(role,run,stamp,msg[:90],flush=True)
            assert stamp==label and label in msg and not errors
            assert ('零命中' in msg)==(run=='empty')
            if run=='empty':
                expect(page.locator('#poolSrc')).to_contain_text('扫描 6')
            checks.append(dict(route=route,role=role,run=run,stamp=stamp,message=msg))
    def scan(expected):
        assert editor.request.post(url,headers=headers,data={'n':12}).json()['pending']
        for _ in range(100):
            s=state()
            if s['dailyPoolRuns']['steadyUp']==expected:
                return s
            time.sleep(.25)
        raise AssertionError((s['dailyPoolRuns'],s.get('steadyUpBasis'),s['taskState']['steadyUp']))
    s=state()
    print(s.get('dailyPoolRuns'),flush=True)
    assert s['dailyPoolRuns']['steadyUp']=='not-run'
    check('not-run','未运行')
    basis=scan('empty')['steadyUpBasis']
    p=basis['publication']
    assert p['excluded']==p['scanned']==basis['freshN']==len(files) and p['unjudged']==p['screened']==0
    assert all(r['day']==basis['day'] for r in sources)
    check('empty','零命中')
    # Remove only the temporary copies. The failed retry must invalidate zero
    # even though the original publication is retained for inspection.
    for f in files:
        (cache/f.name).unlink()
    failed=scan('unconfirmed')
    assert failed['steadyUpBasis']==basis and failed['taskState']['steadyUp']['ok'] is False
    check('unconfirmed','未判定')
    assert not events.read_text()
    return dict(pool='steadyUp',source='tx qfq 1d',scope='first six local files by code',sources=sources,
                basis=basis,retry=failed['taskState']['steadyUp'],checks=checks,pushCalls=0,physicalPhone=False)
if __name__=='__main__':
    main(verify)
