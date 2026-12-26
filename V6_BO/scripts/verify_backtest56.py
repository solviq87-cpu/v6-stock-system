"""Exercise query cancellation and ownership with two retained historical histories."""
import argparse
import json
from pathlib import Path
import runpy
import shutil
import socket
import subprocess
import tempfile
import time

from playwright.sync_api import expect, sync_playwright

SCRIPTS = Path(__file__).resolve().parent
CODES = ('002045', '600519')
RESULT = '/api/backtest/result'


def prepare(directory, cache_dir):
    market_cache = directory / '.kline_cache'
    market_cache.mkdir()
    histories = {}
    for code in CODES:
        original = cache_dir / (code + '.json')
        shutil.copy(original, market_cache / original.name)
        record = json.loads(original.read_text())
        assert record['code'] == code and record['src'] == 'tx' and record['adjust'] == 'qfq'
        assert record['rows'][-1]['date'] == '2026-12-18'
        histories[code] = record
    node = '''
const fs=require('fs'),path=require('path'),crypto=require('crypto'),assert=require('node:assert/strict');
const output=process.argv[1],input=JSON.parse(fs.readFileSync(0,'utf8'));
const disk=require('./src/server/research-disk-operations');
const {createSettledDailyResearchFilter}=require('./src/core/kline-source-continuity');
const stocks=new Map(Object.entries(input)),codes=[...stocks.keys()],now=Date.now();
const directory=path.join(output,'data','research-kline-cache');
const saved=disk.runDiskOperation({operation:'save',root:directory,codes,
 entries:disk.snapshotInputs(codes,stocks,new Map(codes.map(code=>[code,stocks.get(code).receivedAt])))},{beforeCommit:()=>true});
assert.equal(saved.saved.length,2);
const settled=createSettledDailyResearchFilter(now);
const universe=[...stocks].map(([code,entry])=>({code,name:entry.name,rows:settled(entry),
 source:entry.src,adjust:entry.adjust,observedAt:entry.receivedAt}));
assert.ok(universe.every(entry=>entry.rows.length>=45));
const excludedBars=universe.reduce((sum,entry)=>sum+stocks.get(entry.code).rows.length-entry.rows.length,0);
require('./analysis').backtestAsync(universe,40).then(result=>{
 const scoreVersion=crypto.createHash('sha256').update(fs.readFileSync('./bazi.js')).update(fs.readFileSync('./analysis.js')).digest('hex');
 result.inputQuality={asOf:now,scoreVersion,eligibleStocks:universe.length,excludedBars,
 scope:'settled-original-observations-only',providerFinalityCertified:false};
 const runId=crypto.randomUUID();
 require('./src/server/score-backtest-receipt').save(path.join(output,'data','score-backtest'),
  {runId,recordedAt:Date.now(),result});
 process.stdout.write(JSON.stringify({runId,samples:result.总样本,excludedBars}));
}).catch(error=>{console.error(error);process.exitCode=1;});
'''
    seed = json.loads(subprocess.check_output(['node', '-e', node, str(directory)],
                                            input=json.dumps(histories), text=True, cwd=SCRIPTS.parent))
    return histories, seed


def verify(browser, base, password, histories, seed, output):
    auth = browser.new_page()
    for _ in range(120):
        try:
            if auth.request.get(base + '/api/lock/status', timeout=700).ok:
                break
        except Exception:
            time.sleep(.25)
    token = auth.request.post(base+'/api/lock/unlock', data={
        'password':password,'role':'edit','fp':'FAYO_QA_BACKTEST56'
    }).json()['token']
    headers = {'Origin':base,'Authorization':'Bearer '+token}
    for code in CODES:
        raw = auth.request.get(base+'/api/kline', headers=headers, params={'code':code,'n':60}).json()
        assert raw['ok'] and raw['code']==code and raw['rows'][-1]['date']=='2026-12-18'
        assert raw['dataQuality']['receivedAt']==histories[code]['receivedAt']
    report = {'scope':'disposable browser, two retained Tencent histories, no full-market job',
              'sources':{code:{'provider':v['src'],'basis':v['adjust'],'receivedAt':v['receivedAt'],
                               'lastDay':v['rows'][-1]['date'],'bars':len(v['rows'])} for code,v in histories.items()},
              'savedScore':{'temporaryArchive':True,**seed},'widths':{}}

    for width in (1440,390):
        page = browser.new_page(service_workers='block',viewport={'width':width,'height':960},
                                has_touch=width==390,is_mobile=width==390)
        page.set_default_timeout(45000)
        page.add_init_script("localStorage.setItem('qd_device',"+json.dumps(token)+
                             ");localStorage.setItem('qd_role','edit')")
        page.add_init_script("""
          (() => {
            const original = window.fetch.bind(window);
            window.delayedResearchRead = {path:null, completed:null};
            window.fetch = async (...args) => {
              const [address, options] = args;
              const path = new URL(address instanceof Request ? address.url : address,location.href).pathname;
              const state = window.delayedResearchRead;
              if(path!==state.path)return original(...args);
              state.path=null;
              const response=await original(...args);
              const payload=await response.clone().json();
              return new Promise(resolve=>{
                state.completed={payload,signal:options.signal,resume:()=>resolve(response)};
              });
            };
          })();
        """)
        errors, backend_cancels = [], []
        page.on('pageerror', lambda error: errors.append(str(error)))
        page.on('request', lambda req: backend_cancels.append(req.url)
                if 'job=cancel' in req.url or req.url.endswith('/api/backtest') else None)
        page.goto(base+'/nova/index.html#/lab/backtest', wait_until='domcontentloaded')
        main = page.locator('[data-research-workspace="backtest"]')
        history = main.locator('.fy-signal-research-bench').filter(
            has=page.get_by_role('heading',name='历史实验',exact=True))
        cache = main.locator('.fy-signal-research-bench').filter(
            has=page.get_by_role('heading',name='服务端历史库',exact=True))
        legacy = main.locator('section').filter(has=page.get_by_role('heading',
                                              name='全市场历史评分检验',exact=True)).last
        evidence = report['widths'][str(width)] = {}

        def record():
            output.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')

        def actual(scope,label,endpoint):
            path = base+endpoint
            with page.expect_response(lambda r:r.url==path) as reply:
                scope.get_by_role('button',name=label,exact=True).click()
            return reply.value.json()

        def stop_real_read(scope,label,endpoint,cancel):
            page.evaluate("path=>{window.delayedResearchRead.path=path;window.delayedResearchRead.completed=null;}",endpoint)
            scope.get_by_role('button',name=label,exact=True).click()
            page.wait_for_function("window.delayedResearchRead.completed!==null",timeout=12000)
            scope.get_by_role('button',name=cancel,exact=True).click(timeout=6000)
            return page.evaluate("""() => {
              const held=window.delayedResearchRead.completed;
              if(held.signal?.aborted!==true)throw Error('browser fetch signal was not aborted');
              held.resume();return held.payload;
            }""")

        expect(legacy.get_by_role('button',name='读取已保存结果',exact=True)).to_be_enabled()
        expect(legacy.get_by_text(seed['runId'],exact=True)).to_be_visible()
        saved=stop_real_read(legacy,'读取已保存结果',RESULT,'停止等待结果')
        assert saved['runId']==seed['runId']
        expect(legacy.get_by_text('已停止本页等待。后台任务状态需另行查询。',exact=True)).to_be_visible()
        expect(legacy.get_by_role('heading',name='服务端已保存的评分研究',exact=True)).to_have_count(0)
        recovered=actual(legacy,'读取已保存结果',RESULT)
        assert recovered['runId']==saved['runId'] and recovered['总样本']==seed['samples']
        expect(legacy.get_by_text(seed['runId'],exact=True)).to_be_visible()
        evidence['C22']={'queryAborted':True,'cachedRun':saved['runId'],'samples':seed['samples']}
        record()

        def inspect(scope,label,endpoint,symbol,provenance):
            stopped=stop_real_read(scope,label,endpoint,'停止等待本次查询')
            assert stopped['ok'] and stopped['provenance']==provenance, stopped.get('error')
            assert [x['symbol'] for x in stopped['cacheEvidence']]==[symbol]
            expect(scope.get_by_text('已停止等待查询。后台计算状态未确认。',exact=True)).to_be_visible()
            expect(scope.locator('.fy-signal-research-output')).to_be_empty()
            return stopped

        def verify_scan(data,symbol,provenance):
            assert data['ok'] and data['provenance']==provenance and data['verifiedLive'] is False
            assert [x['symbol'] for x in data['cacheEvidence']]==[symbol]
            assert [x['symbol'] for x in data['result']['items']]==[symbol]
            assert data['result']['screeningFunnel']['total']==1
            assert data['cacheEvidence'][0]['observedAt']==histories[symbol]['receivedAt']

        history.get_by_text('补充自己的历史资料（可选）',exact=True).click()
        history.get_by_text('或粘贴完整证据',exact=True).click()
        upload = history.locator('textarea')
        def payload(code):
            h=histories[code]
            return {'stocks':[dict(symbol=code,priceBasis='qfq',bars=h['rows'],
                                   feed={'source':'imported','timestamp':h['receivedAt']})]}
        upload.fill(json.dumps(payload(CODES[0])))
        scan='/api/research/scan'
        import_label='仅扫描形态与条件'
        old=inspect(history,import_label,scan,CODES[0],'user-uploaded-unverified')
        upload.fill(json.dumps(payload(CODES[1])))

        def mismatched(route):
            real=route.fetch()
            verify_scan(real.json(),CODES[1],'user-uploaded-unverified')
            route.fulfill(response=real,json=old)

        page.route(base+scan,mismatched,times=1)
        actual(history,import_label,scan)
        expect(history.get_by_text('扫描回执与本次来源或股票范围不符，请重新核对。',exact=True)).to_be_visible()
        expect(history.locator('.fy-signal-research-output')).to_be_empty()
        retry=actual(history,import_label,scan)
        verify_scan(retry,CODES[1],'user-uploaded-unverified')
        expect(history.locator('.fy-signal-research-output')).to_contain_text(CODES[1])
        evidence['FN103']={'queryAborted':True,'wrongReceiptDenied':True,'retriedSymbol':CODES[1]}
        record()

        code_field=cache.get_by_placeholder('600519,000001',exact=True)
        for item,path,label,provenance in [('FN105','cache-scan','内存形态扫描','server-memory-cache-unverified'),
                                           ('FN108','disk-scan','磁盘形态扫描','persisted-unverified-cache')]:
            code_field.fill(CODES[0])
            route='/api/research/'+path
            inspect(cache,label,route,CODES[0],provenance)
            code_field.fill(CODES[1])
            retry=actual(cache,label,route)
            verify_scan(retry,CODES[1],provenance)
            expect(cache.locator('.fy-signal-research-output')).to_contain_text(CODES[1])
            expect(cache.locator('.fy-signal-research-output')).not_to_contain_text(CODES[0])
            evidence[item]={'queryAborted':True,'retriedSymbol':CODES[1],
                            'basis':retry['cacheEvidence'][0]['priceBasis']}
            record()
        assert not errors and not backend_cancels,(errors,backend_cancels)
        evidence['serverCancelOrStartRequests']=0
        record()
        page.close()
    assert report['widths']['1440']==report['widths']['390']


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--cache-dir',type=Path,required=True)
    parser.add_argument('--output',type=Path,required=True)
    args=parser.parse_args()
    launch=runpy.run_path(str(SCRIPTS/'check-close-workbench.py'))['launch']
    with tempfile.TemporaryDirectory() as tmp,socket.socket() as sock:
        directory=Path(tmp)
        histories,seed=prepare(directory,args.cache_dir)
        sock.bind(('127.0.0.1',0))
        port=sock.getsockname()[1]
        sock.close()
        child,password=launch(directory,None,None,None,port)
        try:
            with sync_playwright() as pl:
                verify(pl.chromium.launch(executable_path=shutil.which('chromium')),f'http://127.0.0.1:{port}',
                       password,histories,seed,args.output)
        finally:
            child.terminate()
            child.wait(timeout=20)


if __name__=='__main__':
    main()
