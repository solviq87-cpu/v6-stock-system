'use strict';
// Run with the same Playwright installation as V6 UI Browser. No production traffic.
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');

(async()=>{
 // Never let an operator's directory override escape the disposable test copy.
 assert.ok(!process.env.V6_ORDER_ACCOUNTS_DIR&&!process.env.V6_PAPER_ACCOUNTS_DIR);
 const fixture=await createFixture({count:3});
 let browser;
 try{
  const orderPath='/api/research/order-account';
  const seed=async payload=>(await fixture.request(orderPath,'POST',{accountId:'pool',...payload})).body;
  const initialized=await seed({action:'read'});
  assert.equal(initialized.ok,true,initialized.error);
  const configured=await seed({action:'configure',configuration:{
   expectedRevision:initialized.result.revision,riskPolicy:{version:'test-sector',maxSectorPct:50}}});
  assert.equal(configured.ok,true,configured.error);
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||process.env.V6_UI_BROWSER||undefined});
  for(const width of [360,1440]){
   const page=await browser.newPage({viewport:{width,height:850},timezoneId:'UTC',serviceWorkers:'block'});
   const errors=[],writes=[],calls=[],urls=[];
   page.on('pageerror',err=>errors.push(err.message));
   page.on('request',req=>{
    const url=new URL(req.url());
    if(!url.pathname.startsWith('/api/'))return;
    calls.push(url.pathname);urls.push(url);
    if(req.method()!=='GET')writes.push(url.pathname);
   });
   await page.addInitScript(token=>{localStorage.qd_device=token;localStorage.qd_role='edit'},fixture.token);
   let fail=false,snapshotDay='20261116';
   const day='2026-11-16',quoteAt=Date.parse(day+'T15:00:01+08:00');
   await page.route('**/api/state',async route=>{
    if(fail)return route.fulfill({status:503,json:{ok:false,error:'读取失败'}});
    const response=await route.fetch(),state=await response.json();
    const row={name:'隔离样本',code:'600000',price:11,pct:0,quoteAt,quoteSource:'tencent',focused:true};
    Object.assign(state,{trading:false,marketClock:{trading:false,day:'2026-11-17'},snapshotDay,sectorsDay:'20261116',
     closeSession:{day},lianbanList:[{...row,level:2},{...row,code:'600001',level:3}],
     marketRecovery:{coverage:[{day,kind:'market-distribution',source:'隔离样本',scope:'隔离范围',quoteAt,knownAt:quoteAt,
      adv:3,dec:1,flat:2,upLimit:0,downLimit:1,observed:6,total:6}]}});
    // Match the authoritative sector snapshot and its date, not only the fallback.
    state.sectors=[{name:'测试板块',pct:0,tradeDate:day,retrievedAt:quoteAt}];
    state.snapshotFieldDays={...state.snapshotFieldDays,sectors:day};
    Object.assign(state.dashboard,{rows:[row,{...row,code:'600001',name:'样本乙',focused:false}],sectors:[{name:'备用板块',pct:0}],
     indices:[{name:'上证',code:'1.000001',price:3210.55,pct:0,quoteAt,tradeDate:day,
      quoteSource:'tencent-index',receivedAt:quoteAt,mode:'index-observation',quoteStatus:'unknown',missingReason:'observation-only-source'}]});
    return route.fulfill({response,json:state});
   });
   await page.goto('http://127.0.0.1:'+fixture.port+(width===360?'/m':'/'));
   await page.waitForSelector('body:not(.booting)',{timeout:40000});
   const text=id=>page.locator(id).textContent();
   assert.match(await text('#pulseTime'),/2026-11-16 15:00:01 北京时间/);
   assert.match(await text('#pulseStamp'),/历史快照/);
   assert.match(await text('#sentCounts'),/上涨 3.*平盘 2.*涨停 0/);
   assert.equal(await text('#sentPct'),'50%');
   assert.match(await text('#homeSectorList'),/测试板块/);assert.doesNotMatch(await text('#homeSectorList'),/备用板块/);
   assert.match(await text('#homeStockList'),/隔离样本/);
   assert.doesNotMatch(await page.locator('#view-home').innerText(),/ready · 演示|1\.184|18\.4%/);
   assert.equal(calls.filter(x=>x==='/api/holdings').length,1);
   assert.equal(calls.filter(x=>x==='/api/state').length,1);
   assert.equal(await page.locator(width===360?'.index-cell':'#kpiRow .kpi').evaluateAll(rows=>
    rows.every(x=>x.scrollWidth<=x.clientWidth+1&&x.getBoundingClientRect().right<=innerWidth)),true);
   const sizes=await page.evaluate(async()=>{
    const result=[];
    for(const id of ['focused','relay-second','relay-next'])result.push((await TianShuAPI.opportunities(id)).data.pool.idx.length);
    return result;
   });
   assert.deepEqual(sizes,[1,1,2]);
   const refresh=()=>page.locator('#refreshNow').evaluate(button=>button.click());
   fail=true;await refresh();await page.waitForSelector('#degradeNote.show',{state:'attached'});
   assert.equal(await text('#pulsePeriod'),'15');
   fail=false;await refresh();await page.waitForSelector('#degradeNote.show',{state:'detached'});
   assert.equal(await text('#pulsePeriod'),'5');
   assert.match(await text('#pulseStamp'),/历史快照/);
   assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
   // Exercise the original endpoint first, then inject delayed and mismatched replies.
   await page.locator('#pauseBtn').evaluate(button=>button.click());
   const risk=[];
   for(const endpoint of ['analyze','kline-marks','stock-news-risk','kline']){
    await page.route('**/api/'+endpoint+'?*',route=>{
     const code=new URL(route.request().url()).searchParams.get('code');
     return route.fulfill({json:{ok:true,code,name:code==='600001'?'样本乙':'隔离样本',price:11,quoteAt}});
    });
   }
   let riskMode='server',release;
   await page.route('**'+orderPath,async route=>{
    const body=route.request().postDataJSON();
    risk.push(body);
    if(riskMode==='server')return route.continue();
    // Match both mandatory checks and bind the configured disposable
    // account so each negative varies just the intended identity field.
    const result={...body.query,paperOnly:true,verifiedLive:false,accountRevision:configured.result.revision,
     evidenceReady:true,checks:[{kind:'sector',required:true,ready:true},{kind:'previous-close',required:false,ready:true}]};
    if(riskMode==='wrong-stock')result.symbol='600000';
    if(riskMode==='wrong-day')result.tradeDate='2026-11-17';
    if(riskMode==='late')await new Promise(resolve=>{release=resolve});
    return route.fulfill({json:{ok:true,accountId:'pool',paperOnly:true,verifiedLive:false,brokerConnected:false,result}});
   });
   async function selectStock(index,code){
    await page.locator('#homeStockList .face-quote').nth(index).evaluate(el=>el.click());
    await page.waitForFunction(value=>document.getElementById('stockCode').textContent===value,code,{timeout:5000});
   }
   async function loadCard(id){
    const button=page.locator('[data-card-load='+id+']');
    await button.evaluate(el=>el.click());
    // The score panel owns a separate async account read and doesn't toggle
    // the generic load button. Wait for the appended, identity-bound note.
    if(id==='C22')return page.locator('#cardData-C22 > div.small.muted').last().waitFor({state:'attached'});
    await page.waitForFunction(el=>!el.disabled,await button.elementHandle(),{timeout:5000});
   }
   await selectStock(1,'600001');
   await loadCard('C28');
   assert.deepEqual(risk,[{accountId:'pool',action:'risk-evidence-status',query:{tradeDate:day,symbol:'600001'}}]);
   assert.match(await text('#stamp-C28'),/证据未齐/);
   assert.match(await text('#cardData-C28'),/MISSING_IMPORTED_SECTOR/);
   assert.equal((await seed({action:'read'})).result.revision,configured.result.revision);
   for(riskMode of ['wrong-stock','wrong-day']){
    await loadCard('C28');
    assert.match(await text('#cardData-C28'),/账户、证券、日期或风险检查回执不完整，已拒绝展示/);
    assert.doesNotMatch(await text('#stamp-C28'),/齐备|ready/);
   }
   riskMode='ok';await loadCard('C28');
   assert.match(await text('#stamp-C28'),/模拟风控证据齐备/);
   await selectStock(0,'600000');
   assert.equal(await text('#cardData-C28'),'');
   riskMode='late';
   const request=page.waitForRequest(req=>req.url().endsWith(orderPath));
   const pending=loadCard('C28');
   await request;
   await selectStock(1,'600001');
   release();await pending;
   assert.equal(await text('#cardData-C28'),'');
   assert.equal(risk.at(-1).query.symbol,'600000');
   assert.match(await text('[data-research-target=C28]'),/600001.*2026-11-16/);

   const last=path=>urls.findLast(u=>u.pathname===path)?.searchParams;
   const stub=(path,json)=>page.route('**/api/'+path,route=>route.fulfill({json}));
   await stub('strategy/dashboard',{ok:false,error:'策略未就绪'});
   await stub('reference-indexes',{ok:true,rows:[]});
   await stub('decision-sector-context?*',{ok:true,day,rows:[{name:'测试板块'}]});
   await loadCard('C17');
   assert.equal(last('/api/decision-sector-context').get('date'),day);
   assert.match(await text('#cardData-C17'),/未取得同日板块资金回执/);
   assert.match(await text('#cardData-C17'),/同日腾讯指数已核对 0 \/ 4/);
   assert.match(await text('#stamp-C17'),/数据不完整/);
   // An unaccepted market read cannot move the day of a later risk check.
   snapshotDay='20261117';
   await loadCard('C17');
   assert.match(await text('#cardData-C17'),/行情交易日或收盘批次已变化，请刷新后重查/);
   riskMode='ok';await loadCard('C28');
   assert.deepEqual(risk.at(-1).query,{symbol:'600001',tradeDate:day});
   snapshotDay='20261116';
   await stub('opportunity-radar?*',{ok:true,frame:null});
   await stub('opportunity-radar/receiver?*',{ok:true,result:{day,items:[]}});
   await stub('fast-stock-moves',{fastStockMoves:null});
   await loadCard('C38');
   for(const path of ['/api/opportunity-radar','/api/opportunity-radar/receiver'])
    assert.equal(last(path).get('day'),day);
   assert.match(await text('#cardData-C38'),/没有留存雷达快照/);

   await loadCard('C22');
   const account='/api/research/paper-account';
   assert.equal(last(account).get('accountId'),'research');
   assert.match(await text('#cardData-C22'),/尚无账本记录/);
   const changeAccount=value=>page.locator('#researchAccountId').evaluate((el,v)=>{
    el.value=v;el.dispatchEvent(new Event('input'));
   },value);
   await changeAccount('study_2');assert.equal(await text('#cardData-C22'),'');
   await loadCard('C22');
   assert.equal(last(account).get('accountId'),'study_2');
   const count=calls.filter(x=>x===account).length;
   await changeAccount('');await loadCard('C22');
   assert.equal(calls.filter(x=>x===account).length,count);
   assert.match(await text('#cardData-C22'),/账户 ID/);

   // No external data collection or writes. Assert parameters at the network boundary.
   await page.route('**/api/**',route=>{
    const path=new URL(route.request().url()).pathname;
    const readOnly={researchOnly:true,canTrade:false,canNotify:false,verifiedLive:false};
    const data=path.endsWith('/workspace')?{result:{...readOnly,schemaVersion:1,mode:'research-workspace',view:'archive',
      symbol:'600001',status:'empty',total:0,asOf:quoteAt,productionWeightsChanged:false,availability:'not-present'}}:
     path.endsWith('/evidence-workbench')?{result:{symbol:'600001',evidenceContext:{symbol:'600001',runId:null}}}:
     path.endsWith('/stock-memory')?{result:{...readOnly,mode:'stock-intelligence-memory',schemaVersion:1,asOf:quoteAt,
      symbol:'600001',totalRevisions:0,revisions:[]}}:
     path.endsWith('/stock-observations')?{result:require('../src/core/stock-observation-research')
       .readStockObservationResearch({symbol:'600001',provider:'eastmoney'},
        {observationRoot:require('node:path').join(fixture.tmp,'empty-observations'),now:()=>quoteAt})}:
     path.endsWith('/close-review-evidence')?{result:{day:'2026-11-17'}}:
     path.endsWith('/automatic-evidence')?{result:{symbol:'600001',tradeDate:day}}:
     path==='/api/signals/evidence'?{records:[{evidence:{code:'600000',triggerAt:quoteAt}}]}:{};
    return route.fulfill({json:{ok:true,...data}});
   });
   for(const id of ['C24','C26','C40']){
    const start=urls.length;
    await loadCard(id);
    const scoped=urls.slice(start).filter(u=>u.searchParams.has('symbol'));
    assert.equal(scoped.length,2);
    if(id==='C24')assert.deepEqual(scoped.map(url=>url.pathname).sort(),['/api/research/evidence-workbench','/api/research/workspace']);
    for(const u of scoped)assert.equal(u.searchParams.get('symbol'),'600001');
   }
   assert.equal(last('/api/research/stock-observations').get('provider'),'eastmoney');
   assert.equal(last('/api/signals/evidence').get('code'),'600001');
   assert.equal(last('/api/signals/evidence').get('date'),day);
   assert.equal(last('/api/close-review-evidence').get('date'),day);
   assert.equal(last('/api/close-review-evidence').get('retained'),'1');
   assert.match(await text('#cardData-C40'),/收盘档案交易日不符/);
   assert.doesNotMatch(await text('#cardData-C24'),/与所选股票不一致/);
   assert.match(await text('#cardData-C26'),/暂无东方财富观察档案/);
   assert.match(await text('#cardData-C40'),/冻结信号的股票或交易日不符/);
   assert.equal(risk.length,6);
   assert.deepEqual(writes,Array(risk.length).fill(orderPath));
   assert.ok(risk.every(b=>b.action==='risk-evidence-status'));
   assert.deepEqual(errors,[]);
   await page.close();
   console.log('TianShu live isolated HTTP and Chromium passed',width);
  }
 }finally{await browser?.close();await fixture.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
