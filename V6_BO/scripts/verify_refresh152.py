"""Exercise the editor refresh and subsequent memory scan on an empty installation."""
import hashlib,json,os,shutil
from pathlib import Path
from verify_brief58 import main,local_pair,expect

def verify(browser,base,password,root):
    editor,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+'/api/research/history-refresh'
    scan=base+'/api/research/cache-scan'
    def post(data,auth=headers):
        return editor.request.post(url,headers=auth,data=data)
    scope=dict(codes=['600519'])
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        denied=post(scope,h)
        assert denied.json().get('locked') and 'accepted' not in denied.json()
    method=editor.request.get(url,headers=headers)
    assert method.status==405 and not method.json()['ok'],method.status
    for bad in ['null',{'codes':[600519]},{'codes':[['600519']]},{'codes':['600519']*2},
                {'codes':['600519'],'provider':'tx'},{'codes':['60051']}]:
        result=post(bad)
        assert result.status==400 and not result.json()['ok'],result.status
    receipts=[]
    folder=root/'.kline_cache'
    folder.mkdir(exist_ok=True)
    for width,code in [(1440,'600519'),(390,'000001')]:
        page=browser.new_page(viewport=dict(width=width,height=940),has_touch=width==390,is_mobile=width==390,service_workers='block')
        page.set_default_timeout(20000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+");localStorage.setItem('qd_role','edit')")
        page.goto(base+'/nova/index.html#/lab/backtest',wait_until='domcontentloaded')
        bench=page.locator('.fy-signal-research-bench').filter(has_text='服务端历史库').first
        bench.get_by_placeholder('600519,000001',exact=True).fill(code)
        file=folder/(code+'.json')
        shutil.copyfile(Path(os.environ['FAYO_REFRESH_ARCHIVE'])/file.name,file)
        raw=file.read_bytes()
        k=json.loads(raw)
        assert k['code']==code and k['src']=='tx' and k['adjust']=='qfq'
        query={'codes':[code]}
        cold=page.request.post(scan,headers=headers,data=query).json()
        assert not cold['ok'] and cold['skipped'][0]['code']==code
        refresh=bench.get_by_role('button',name='明确更新历史K线',exact=True)
        page.route(url,lambda route:route.abort(),times=1)
        with page.expect_event('requestfailed',predicate=lambda req:req.url==url):refresh.click()
        bench.locator('[data-research-state=error]').wait_for(timeout=6000)
        with page.expect_response(url,timeout=40000) as response:refresh.click()
        body=response.value.json()
        assert body['ok'] and body['success']==0 and body['reused']==1 and not body['rejected'],body.get('rejected')
        item,=body['accepted']
        assert item['memoryReady'] and item['promotedFromDisk'] and item['sourceReceivedAt']==k['receivedAt']
        expect(bench).to_contain_text('磁盘历史已载入内存')
        with page.expect_response(scan) as result:bench.get_by_role('button',name='内存形态扫描',exact=True).click()
        data=result.value.json()
        assert data['ok'] and data['accepted']==1 and not data['skipped']
        observed,=data['cacheEvidence']
        assert observed['observedAt']==k['receivedAt'] and observed['symbol']==code and observed['bars']==len(k['rows'])
        expect(bench.locator('.fy-signal-research-output').first).to_contain_text(code)
        again=post(query).json()['accepted'][0]
        assert not again['promotedFromDisk'] and again['sourceReceivedAt']==k['receivedAt'] and again['reusedCache']
        assert file.read_bytes()==raw
        receipts.append(dict(width=width,sha256=hashlib.sha256(raw).hexdigest(),refresh=item,
                             coldMissing=True,retry=True,secondFromMemory=True,scan=observed))
        page.close()
    new=post(dict(codes=['600000'])).json()
    assert new['ok'] and new['success']==1 and new['reused']==0 and not new['rejected'],new.get('rejected')
    source,=new['accepted']
    assert source['code']=='600000' and source['memoryReady'] and not source['promotedFromDisk']
    scanned=editor.request.post(scan,headers=headers,data=dict(codes=['600000'])).json()
    assert scanned['ok'] and scanned['accepted']==1
    evidence,=scanned['cacheEvidence']
    assert evidence['observedAt']==source['sourceReceivedAt'] and evidence['provider']==source['provider']
    assert not events.read_text()
    return dict(views=receipts,fresh=source,freshScan=evidence,invalid=6,denied=['anonymous','viewer'],method=method.status,notifications=0)
if __name__=='__main__':main(verify)
