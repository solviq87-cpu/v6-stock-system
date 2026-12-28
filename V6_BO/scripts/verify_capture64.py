"""Check real, unadjusted Tencent daily observations with disposable local credentials."""
from pathlib import Path
import sys,os,json,hashlib,shutil,tempfile
from playwright.sync_api import sync_playwright,expect
from verify_restore61 import instance, local_pair


def historical_transport(root,original):
    # Only replace the wire in the disposable worker. The public adapter still
    # parses the exact bytes and uses the original observation timestamp.
    endpoint={}
    for symbol in ('600519','600000'):
        file,=(original/symbol).glob('*/*.json')
        entry=json.loads(file.read_text())
        proof=entry['context']['sourceEvidence']
        raw=original/'source-responses'/(proof['rawHash']+'.json')
        assert hashlib.sha256(raw.read_bytes()).hexdigest()==proof['rawHash']==entry['context']['rawEvidence']['sha256']
        assert proof['retrievedAt']==entry['observedAt']
        endpoint[symbol]=dict(file=str(raw),at=entry['observedAt'],url=proof['requestUrl'])
    worker=root/'src/server/stock-observation-job.js'
    assert root in worker.resolve().parents and worker.stat().st_nlink==1
    source=worker.read_text()
    hook='observeStock(payload,{...options,assertCurrent,'
    assert source.count(hook)==1
    adapter="""
       fetchHistory:async input=>{
         const receipt=RECEIPTS[input.symbol];
         const fs=require('node:fs');
         return require('../core/public-stock-history').fetchPublicStockHistory(input,{
           now:()=>receipt.at,
           requestJson:async url=>{
             if(url!==receipt.url||fs.existsSync('offline'))throw Error('unavailable');
             return {raw:fs.readFileSync(receipt.file)};
           }});
       },
       fetchContext:async()=>null,fetchStatus:async()=>null,fetchSectors:async()=>null,
    """.replace('RECEIPTS',json.dumps(endpoint))
    worker.write_text(source.replace(hook,hook+adapter))

POST='/api/research/observe-stock'
GET='/api/research/stock-observations'
def exercise(browser,base,password,root,output):
    client,viewer,token,visitor,origin,headers=local_pair(browser,base,password)
    events=root/'wash-events'
    events.write_text('')
    url=base+POST
    body=dict(symbol='600519',provider='tencent',historyDays=120,includeContext=True)
    for h in [origin,dict(origin,Authorization='Bearer '+visitor)]:
        assert client.request.post(url,headers=h,data=body).json()['locked']
    assert client.request.get(url,headers=headers).status==405
    for suffix,extra,status in [('?code=600000',{},400),('',{'code':'600000'},400),('',{'bars':[]},400),
                                ('',{'provider':None},422),('',{'historyDays':501},422),('',{'includeContext':1},422)]:
        r=client.request.post(url+suffix,headers=headers,data=dict(body,**extra))
        assert r.status==status,(extra,r.status)
    assert not list((root/'observations').glob('*/*/*.json'))
    result=dict(transport='archived raw Tencent responses, original receipt clock, context unavailable, disposable worker',denied=['anonymous','viewer'],wrongMethod=405,rejected=6,pages=[])
    def save():
        output.write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
    for width,symbol in [(1440,'600519'),(390,'600000')]:
        for role,key in [('view',visitor),('edit',token)]:
            page=browser.new_page(service_workers='block',viewport={'width':width,'height':960},has_touch=width==390,is_mobile=width==390)
            page.set_default_timeout(25000)
            page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(key)+");localStorage.setItem('qd_role',"+json.dumps(role)+")")
            page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(base+'/') else r.abort())
            requests=[]
            page.on('request',lambda r:requests.append(r.method) if r.url==url or r.url.startswith(base+GET+'?') else None)
            page.goto(base+'/nova/index.html#/lab/sources',wait_until='domcontentloaded')
            run=page.get_by_role('button',name='采集并研究',exact=True)
            if role=='view':
                expect(page.locator('main')).to_be_visible()
                assert not run.count() or not run.is_enabled()
                assert not requests
                page.close()
                continue
            bench=page.locator('.fy-signal-research-bench').filter(has=run)
            code=bench.locator('input[type=text]').first
            code.fill(symbol)
            bench.locator('select').first.select_option('tencent')
            read=bench.get_by_role('button',name='核对原始历史',exact=True)
            read.click()
            expect(bench).to_contain_text('尚无已存档案')
            requests.clear()
            payloads=[]
            if width==390:
                def lose(route):
                    resp=route.fetch(timeout=65000)
                    payloads.append(resp.json())
                    route.abort()
                page.route(url,lose,times=1)
                run.click()
                expect(bench).to_contain_text('未确认采集结果',timeout=75000)
                assert requests==['POST']
            else:
                with page.expect_response(lambda r:r.url==url,timeout=70000) as reply:run.click()
                payloads.append(reply.value.json())
            data=payloads[0]
            r=data.get('result',{})
            print(width,data.get('ok'),data.get('error'),r.get('status'),r.get('workspace',{}).get('status'),r.get('history',{}).get('errors'),flush=True)
            assert r['status']=='captured' and r['workspace']['status']=='saved'
            h=r['history']
            rawHash=h['rawHash']
            raw=(root/'observations'/'source-responses'/(rawHash+'.json')).read_bytes()
            assert hashlib.sha256(raw).hexdigest()==rawHash
            archive=list((root/'observations'/symbol).glob('*/*.json'))
            assert len(archive)==1
            rec=json.loads(archive[0].read_text())
            key=rec['observationHash']
            assert rec['context']['rawEvidence']['sha256']==rawHash and r['observation']['observationHash']==key
            assert rec['stock']==r['stock'] and r['stock']['priceBasis']=='unadjusted'
            assert h['provider']==r['stock']['provider']=='tencent' and r['stock']['symbol']==symbol
            bars=r['stock']['bars']
            market=json.loads(raw)['data']['sh'+symbol]['day']
            original={row[0]:row for row in market}
            for bar in bars:
                row=original[bar['date']]
                assert [bar[k] for k in ('open','close','high','low')]==list(map(float,row[1:5]))
                assert bar['volume']==round(float(row[5])*100) and bar['knownAt']==h['retrievedAt']
            if width==1440:
                expect(bench).to_contain_text('采集后已核对原档')
                expect(bench).to_contain_text(rawHash)
                assert requests==['POST','GET'],requests
            with page.expect_response(lambda res:res.url.startswith(base+GET+'?')) as saved:read.click()
            stored=saved.value.json()['result']
            assert stored['observation']['observationHash']==key and stored['stock']==rec['stock']
            assert stored['history']['archiveReadOnly'] and not r['verifiedLive'] and not r['canTrade'] and not r['canNotify']
            expect(bench).to_contain_text('只读观察档案')
            expect(bench).to_contain_text(key)
            expect(bench).to_contain_text(str(bars[-1]['close']))
            initial=requests.copy()
            before=archive[0].read_bytes()
            (root/'offline').touch()
            run.click()
            expect(bench).to_contain_text('本次采集未取得行情',timeout=30000)
            expect(bench).to_contain_text(key)
            assert before==archive[0].read_bytes() and len(list((root/'observations'/symbol).glob('*/*.json')))==1
            (root/'offline').unlink()
            assert requests[len(initial):]==['POST','GET']
            code.fill('000001')
            expect(bench).not_to_contain_text(key)
            assert initial.count('POST')==1
            result['pages'].append(dict(width=width,symbol=symbol,provider='tencent',requested=120,checked=len(bars),
                receivedAt=h['retrievedAt'],day=bars[-1]['date'],close=bars[-1]['close'],observationHash=key,
                rawHash=rawHash,workspace=r['workspace']['status'],lostReply=width==390,requests=initial,explicitOfflineReadOnly=True,
                viewerRequests=0,changedSymbolCleared=True,unadjusted=True,verifiedLive=False))
            save()
            page.close()
    assert not events.read_text()
    result.update(pushCalls=0)
    save()


if __name__=='__main__':
    os.environ.update(NODE_USE_ENV_PROXY='1',NODE_USE_SYSTEM_CA='1')
    with tempfile.TemporaryDirectory() as folder:
        root=Path(folder)
        with instance(root) as (base,password),sync_playwright() as pw:
            historical_transport(root,Path(sys.argv[2]).resolve())
            browser=pw.chromium.launch(executable_path=shutil.which('chromium'))
            exercise(browser,base,password,root,Path(sys.argv[1]))
            browser.close()
