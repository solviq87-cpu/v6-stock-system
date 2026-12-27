'use strict';
// Historical simulated session, original native app/HTTP/scanner. No network
// provider, forward observation, production deployment or trade is certified.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {chromium}=require('playwright');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const {checkPaperMaintenance}=require('../tests/helpers/paper-maintenance-browser-check.cjs');
const {verifyNativeDividends}=require('../tests/helpers/dividend-native-browser.cjs');
const report={completed:false,scope:'synthetic past trading session; original native product and HTTP; not a real-data or return validation',cases:[],pageErrors:[],externalRequests:[]};
async function revealEvidence(target){
 await target.waitFor({state:'attached'});
 for(let n=0;n<8&&!await target.isVisible();n++){
  const closed=target.locator('xpath=ancestor::details[not(@open)]').last();
  if(!await closed.count())break;
  await closed.locator(':scope > summary').click();
 }
 await target.waitFor();
}
(async()=>{
 const at=Date.parse('2026-12-01T10:30:00+08:00'),clockOffsetMs=at-Date.now();
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';assert.equal(source.split(anchor).length,2);
 // This historical session has no flow observations from either supplier.
 const seed=`
 em.fetchBatchFlowEM=async()=>[];
 em.fetchThsActive=async()=>null;
 const indexFields=Array(40).fill('0');indexFields[3]='100';indexFields[4]='99';indexFields[30]='20261201103000';
 em.requestQuoteBytes=async()=>Buffer.from(['sh000001','sz399001','sz399006','sh000688'].map(code=>{indexFields[2]=code.slice(2);return 'v_'+code+'="'+indexFields.join('~')+'";'}).join(''));
 // The generic studio fixture has no volume units or adjustment. Bind
 // this synthetic session's quote to its last bar before sealing the batch.
 // Do not change what the production scanner requires for complete coverage.
 for (const q of S.stocks) {
  const k=S.klines.get(q.code);
  Object.assign(q,{preClose:10,priceBasis:'unadjusted',volume:100000,volumeUnit:'lots'});
  klineSet(q.code,{...k,adjust:'qfq',frequency:'1d',volumeUnit:'lots',sharesPerLot:100});
 }
 S.stocksAt=Date.now();
 S.stocksVersion=require('node:crypto').createHash('sha256').update(JSON.stringify(S.stocks)).digest('hex');
 // Explicit same-day synthetic sector input for rule 5; this is still
 // received-row coverage, never an exchange-wide coverage claim.
 S.ztDay='20261201';S.ztDayProbed=true;
 S.mainline={sourceDay:S.ztDay,items:[{sector:'合成行业'}]};
 S.secStocks=new Map([['合成行业',{list:S.stocks.map(({code})=>({code}))}]]);

 S.candidatePool=[{code:'600000',name:'隔离测试0',strategy:'十四条选股',price:10.4},{code:'600000',name:'隔离测试0',strategy:'rule14',price:10.4},{code:'600001',name:'隔离测试1',strategy:'GPT五策略',price:10.4}];
 Object.assign(S,{marketBreadthScore:60,indexTrendScore:65,marketVolumeScore:62,sentimentScore:61,volatilityScore:41,marketRiskScore:30});
 `;
 let f,browser;
 try{
  // The governor loads its cooldown file when the temporary server imports em.
  const isolateState="process.env.V6_MARKET_REQUEST_STATE_DIR = require('node:path').join(__dirname, 'market-request-state');\n";
  f=await createFixture({enrolled:['dividend-native-1366','dividend-native-390'],count:250,withQuoteClock:true,barEndAtLatestSession:true,clockOffsetMs,serverSource:isolateState+source.replace(anchor,anchor+seed)});
  require('node:child_process').execFileSync(process.execPath,['--require',path.join(f.tmp,'deny-external.cjs'),path.join(__dirname,'../tests/helpers/dividend-archive-fixture.cjs'),path.resolve(__dirname,'../..'),f.tmp],{encoding:'utf8',timeout:15000});
  fs.writeFileSync(path.join(f.tmp,'auction_log.json'),JSON.stringify([{code:'600000',date:'20261130',name:'synthetic-auction',score:88}]));
  const scanned=(await f.scan()).body;assert.equal(scanned.items.length,50);assert.equal(scanned.count,250);
  const matches=(await f.request('/api/v6/matches?limit=37')).body;assert.equal(matches.scanCoverage.evaluated,250);assert.equal(matches.scanCoverage.missingVolumeHistory,0);
  assert.equal(matches.completeForScope,true);assert.equal(matches.coverage.fullMarketCertified,false);
  browser=await chromium.launch({executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox','--disable-dev-shm-usage']});
  const origin='http://127.0.0.1:'+f.port;
  for(const width of [1366,390]){
   const context=await browser.newContext({viewport:{width,height:900},serviceWorkers:'block'});
   await context.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():(report.externalRequests.push(new URL(r.request().url()).origin),r.abort()));
   await context.addInitScript(({token,clockOffsetMs})=>{localStorage.setItem('qd_device',token);localStorage.setItem('qd_role','edit');Object.defineProperty(Navigator.prototype,'onLine',{get:()=>true});const OriginalDate=Date;globalThis.Date=class extends OriginalDate{constructor(...args){super(...(args.length?args:[OriginalDate.now()+clockOffsetMs]));}static now(){return OriginalDate.now()+clockOffsetMs;}};},{token:f.token,clockOffsetMs});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>report.pageErrors.push(e.message));const cdp=await context.newCDPSession(page);await cdp.send('Network.enable');await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
   const pool=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/quant-picks');await page.goto(origin+'/nova/index.html'+'#/opportunities/quant');const value=await(await pool).json();
   assert.equal(value.items.length,50);assert.equal(value.count,250);await page.locator('.fy-pool-board .fy-stock-card').first().waitFor();
   const first=value.items[0],card=page.locator('.fy-stock-card[data-code="'+first.code+'"]');await card.waitFor();assert.match(await card.innerText(),new RegExp(first.code));assert.match(await card.innerText(),/10\.40|10\.4/);
   report.cases.push({id:'quant',width,displayedRows:await page.locator('.fy-pool-board .fy-stock-card').count(),serverRows:value.items.length,scopeTotal:value.count,symbol:first.code,price:first.price,canTradeCertified:false});
   const kline=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/kline');await card.click();const candle=await(await kline).json();assert.ok(candle.rows.length>0);assert.ok(candle.rows.every(r=>r.date<='2026-12-01'));
   const drawer=page.getByRole('dialog',{name:'股票研究面板',exact:true});await drawer.waitFor();assert.match(await drawer.innerText(),new RegExp(first.code));
   report.cases.push({id:'kline',width,symbol:first.code,originalRows:candle.rows.length,noFutureBar:true,nativeDrawerVisible:true});
   await drawer.getByRole('button',{name:'诊断',exact:true}).click();
   const isAnalysisRequest=request=>{
    const url=new URL(request.url());
    return request.method()==='GET'&&url.origin===origin&&url.pathname==='/api/analyze'&&url.searchParams.get('view')!=='issuer'&&url.searchParams.get('code')===first.code;
   };
   let analysisRequests=0;
   const countAnalysis=request=>{if(isAnalysisRequest(request))analysisRequests++;};
   page.on('request',countAnalysis);
   const analysis=page.waitForResponse(response=>isAnalysisRequest(response.request()));
   await drawer.getByRole('button',{name:'读取分析',exact:true}).click();
   const response=await analysis,analyzed=await response.json();
   assert.equal(response.status(),200);assert.equal(analyzed.flow,null);assert.ok(analyzed.flowWhy);
   assert.equal(analyzed.code,first.code);assert.equal(analyzed.price,10.4);assert.ok(Math.abs(analyzed.ma.ma5-10.08)<1e-9);
   await drawer.locator('dt').getByText('ma',{exact:true}).locator('..').locator('summary').first().click();await drawer.getByText('ma5',{exact:true}).locator('..').getByText('10.08',{exact:true}).waitFor();
   page.off('request',countAnalysis);assert.equal(analysisRequests,1);
   report.cases.push({id:'analyze',width,symbol:analyzed.code,price:analyzed.price,ma5:analyzed.ma.ma5,nativeMaVisible:true,analysisRequests,httpStatus:response.status(),flowUnavailable:true});
   await drawer.getByRole('button',{name:'当日标记',exact:true}).click();await drawer.getByLabel('标记交易日',{exact:true}).fill('2026-11-30');
   const marked=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/kline-marks');await drawer.getByRole('button',{name:'读取原始标记',exact:true}).click();const marks=await(await marked).json();assert.equal(marks.asOf,'2026-11-30');assert.ok(marks.focus);
   await drawer.getByText('asOf',{exact:true}).locator('..').getByText('2026-11-30',{exact:true}).waitFor();report.cases.push({id:'marks',width,cutoff:marks.asOf,nativeCutoffVisible:true});
   await drawer.getByRole('button',{name:/关闭/}).first().click();
   await page.getByRole('button',{name:'搜索股票与功能',exact:true}).click();const search=page.getByRole('dialog',{name:'全局搜索',exact:true});
   const lookup=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/search');await search.getByRole('searchbox',{name:'搜索股票与工作空间',exact:true}).fill('600001');const found=await(await lookup).json();assert.equal(found.items.length,1);assert.equal(found.items[0].code,'600001');
   await search.getByText('找到 1 只股票',{exact:true}).waitFor();const choice=search.locator('button.fy-search-row').filter({has:page.getByText('600001',{exact:true})});
   await choice.getByText('隔离测试1',{exact:true}).waitFor();
   assert.equal(await choice.locator('.fy-search-code').innerText(),'600001');
   const absent=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/search');await search.getByRole('searchbox').fill('absent-fixture');assert.deepEqual((await(await absent).json()).items,[]);await search.getByText('找到 0 只股票',{exact:true}).waitFor();assert.equal(await choice.count(),0);assert.equal(await search.locator('button.fy-search-row').count(),0);
   report.cases.push({id:'search',width,matchedSymbol:'600001',matched:1,validEmpty:0,previousResultRemoved:true});await search.getByRole('button',{name:'关闭搜索',exact:true}).click();
   const firstPage=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v6/matches');await page.evaluate(()=>location.hash='#/opportunities/matches');const pageOne=await(await firstPage).json();assert.equal(pageOne.completeForScope,true);assert.equal(pageOne.coverage.fullMarketCertified,false);
   await page.waitForFunction(count=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===count,pageOne.items.length);
   assert.equal(pageOne.hasMore,true);assert.ok(pageOne.nextCursor);
   const more=page.getByRole('button',{name:'加载下一页',exact:true});
   await more.scrollIntoViewIfNeeded();
   // Match the pool controller's real request deadline after rendering a
   // full page. Verify that it submits the exact cursor from the first page.
   const [secondPage]=await Promise.all([
    page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v6/matches'&&
     new URL(r.url()).searchParams.get('cursor')===pageOne.nextCursor,{timeout:60000}),
    more.click()
   ]);
   assert.equal(secondPage.status(),200);
   const pageTwo=await secondPage.json();assert.equal(pageTwo.snapshotId,pageOne.snapshotId);
   const displayed=pageOne.items.length+pageTwo.items.length;await page.waitForFunction(count=>document.querySelectorAll('.fy-pool-board .fy-stock-card').length===count,displayed);
   const codes=await page.locator('.fy-pool-board .fy-stock-card').evaluateAll(nodes=>nodes.map(n=>n.dataset.code));assert.equal(new Set(codes).size,displayed);
   report.cases.push({id:'matches',width,firstPage:pageOne.items.length,secondPage:pageTwo.items.length,displayedUnique:displayed,sameSnapshot:true,fullMarketCertified:false});
   const strategyStats=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/reference-strategy-stats'),strategyDashboard=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/strategy/dashboard');await page.evaluate(()=>location.hash='#/lab/strategies');
   const stats=await(await strategyStats).json(),dashboard=await(await strategyDashboard).json();assert.equal(stats.items.rule14.count,1);assert.equal(stats.items.rule14.attributedRows,2);assert.equal(stats.items.gpt.count,1);assert.equal(dashboard.evidence.candidateRows,3);
   const statsPane=page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:'四套策略的独立归属',exact:true})}).first();await statsPane.getByText('十四条',{exact:true}).locator('..').getByText('1',{exact:true}).waitFor();
   report.cases.push({id:'strategyStats',width,independentRule14:1,rawAttributedRows:2,gpt:1,nativeCountVisible:true});
   const dashboardPane=page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:'策略引擎分解',exact:true})}).first(),scored=dashboard.items.find(x=>x.code==='600000');assert.ok(Number.isFinite(scored.finalScore));
   const scoredRows=dashboardPane.getByRole('button',{name:scored.name+' '+scored.code,exact:true});await scoredRows.first().waitFor();assert.equal(await scoredRows.count(),dashboard.items.filter(x=>x.code===scored.code).length);await dashboardPane.getByRole('cell',{name:scored.finalScore.toFixed(2),exact:true}).first().waitFor();
   report.cases.push({id:'strategyDashboard',width,inputRows:3,uniqueSymbols:2,symbol:scored.code,score:scored.finalScore,nativeScoreVisible:true,duplicateAttributionRowsPreserved:true});
   await page.evaluate(()=>location.hash='#/assets/paper');
   const paperRead=async()=>(await f.request('/api/paper')).body.paper.pool;
   let account=await paperRead();const paperName=account.name;
   const paperPane=()=>page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:paperName,exact:true})}).first();
   await paperPane().getByRole('button',{name:'刷新账户',exact:true}).waitFor();assert.equal(account.cash,account.initial);assert.deepEqual(account.positions,[]);
   report.cases.push({id:'paper.read',width,cash:account.cash,initial:account.initial,positions:0,nativeAccountVisible:true});
   const openedMaintenance=paperPane().locator('details').filter({has:page.locator('summary').getByText('维护与校验',{exact:true})}).first();await openedMaintenance.locator(':scope > summary').click();const beforeReload=await openedMaintenance.elementHandle();const refreshedAccount=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/paper'&&r.request().method()==='GET');await paperPane().getByRole('button',{name:'刷新账户',exact:true}).click();await(await refreshedAccount).finished();await page.waitForFunction(old=>!old.isConnected,beforeReload);assert.equal(await openedMaintenance.evaluate(n=>n.open),true,'an authoritative account read must preserve the open maintenance section');report.cases.at(-1).maintenanceOpenSurvivedAuthoritativeRead=true;await openedMaintenance.locator(':scope > summary').click();const closedBeforeReload=await openedMaintenance.elementHandle();const refreshedClosed=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/paper'&&r.request().method()==='GET');await paperPane().getByRole('button',{name:'刷新账户',exact:true}).click();await(await refreshedClosed).finished();await page.waitForFunction(old=>!old.isConnected,closedBeforeReload);assert.equal(await openedMaintenance.evaluate(n=>n.open),false,'an explicit close must not be reopened by the next authoritative account read');report.cases.at(-1).maintenanceCloseSurvivedAuthoritativeRead=true;
   const paperAction=async(control,action)=>{
    await control.click();const review=page.getByRole('alertdialog');
    const [accepted]=await Promise.all([page.waitForResponse(r=>new URL(r.url()).pathname==='/api/paper'&&r.request().method()==='POST'&&r.request().postDataJSON().action===action),review.getByRole('button',{name:'确认执行',exact:true}).click()]);
    const body=await accepted.json();assert.equal(body.ok,true,JSON.stringify(body));await review.waitFor({state:'detached'});
    const fresh=await paperRead(),persisted=(await f.request('/api/research/order-account','POST',{accountId:'pool',action:'read'})).body;
    assert.equal(persisted.ok,true);assert.equal(persisted.result.account.cash,fresh.cash);assert.ok(fs.existsSync(path.join(f.tmp,'data/order-accounts/pool.json')));return{fresh,body,revision:persisted.result.revision};
   };
   let changed=await paperAction(paperPane().getByRole('button',{name:account.enabled?'暂停策略跟踪':'恢复策略跟踪',exact:true}),'toggle');assert.equal(changed.fresh.enabled,!account.enabled);await paperPane().getByRole('button',{name:changed.fresh.enabled?'暂停策略跟踪':'恢复策略跟踪',exact:true}).waitFor();
   report.cases.push({id:'paper.toggle',width,enabled:changed.fresh.enabled,authorityRevision:changed.revision,nativeReadback:true});
   const maintenance=async()=>{const details=paperPane().locator('details').filter({has:page.locator('summary').getByText('维护与校验',{exact:true})}).first();if(!await details.evaluate(n=>n.open))await details.locator('summary').first().click();return details;};
   let controls=await maintenance();await controls.getByLabel('新本金（元）',{exact:true}).fill(String(220000+width));
   changed=await paperAction(controls.getByRole('button',{name:'预览本金调整',exact:true}),'setInitialKeep');assert.equal(changed.fresh.initial,220000+width);assert.equal(changed.fresh.cash,account.cash);
   report.cases.push({id:'paper.setInitialKeep',width,initial:changed.fresh.initial,cashPreserved:true,authorityRevision:changed.revision,nativeReview:true});
   controls=await maintenance();await controls.getByLabel('新本金（元）',{exact:true}).fill(String(230000+width));changed=await paperAction(controls.getByRole('button',{name:'改本金并清空记录',exact:true}),'setInitial');assert.equal(changed.fresh.initial,230000+width);assert.equal(changed.fresh.cash,230000+width);assert.deepEqual(changed.fresh.positions,[]);
   report.cases.push({id:'paper.setInitial',width,initial:changed.fresh.initial,cash:changed.fresh.cash,authorityRevision:changed.revision,nativeReview:true});
   for(const [id,label,action]of [['paper.repairPositions','核对并修复仓位','repairPositions'],['paper.archivePhantomTrades','归档多余流水','archivePhantomTrades'],['paper.reset','重新开始账户','reset']]){
    controls=await maintenance();changed=await paperAction(controls.getByRole('button',{name:label,exact:true}),action);assert.deepEqual(changed.fresh.positions,[]);assert.equal(changed.fresh.cash,changed.fresh.initial);if(action!=='reset')assert.equal(changed.body.changed,0);
    report.cases.push({id,width,cash:changed.fresh.cash,authorityRevision:changed.revision,emptyBookOnly:true,nativeReview:true});
   }
   await page.evaluate(()=>location.hash='#/pulse/auction-review');await page.getByRole('button',{name:'读取最近竞价流水',exact:true}).waitFor();
   const auctionRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auction-log');await page.getByRole('button',{name:'读取最近竞价流水',exact:true}).click();const auction=await(await auctionRead).json();assert.equal(auction.count,1);assert.equal(auction.items[0].score,88);
   await revealEvidence(page.getByText('synthetic-auction',{exact:true}).first());report.cases.push({id:'auctionLog',width,archivedRows:1,score:88,nativeArchiveVisible:true});
   await page.getByLabel('股票代码',{exact:true}).fill('600000');await page.getByLabel('交易日',{exact:true}).fill('2026-11-30');
   const reviewed=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/auction-review');await page.getByRole('button',{name:'读取竞价复盘',exact:true}).click();const review=await(await reviewed).json();assert.equal(review.ok,true);assert.equal(review.signal.score,88);assert.equal(review.sigDay.date,'20261130');assert.equal(review.sigDay.close,10);
   await revealEvidence(page.getByText('sigDay',{exact:true}));report.cases.push({id:'auctionReview',width,day:review.sigDay.date,close:review.sigDay.close,nativeEvidenceVisible:true});
   await page.evaluate(()=>location.hash='#/pulse/market-overview');const indexDetails=page.locator('details').filter({has:page.locator('summary').filter({hasText:/^查看四大指数原始回执$/})}).last();const indexRead=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/reference-indexes');await indexDetails.locator('summary').click();
   const indexResponse=await indexRead,indexes=await indexResponse.json();assert.equal(indexes.ok,true);assert.equal(indexes.items.sh.price,100);assert.equal(indexes.items.sh.changePct,1.01);assert.equal(indexes.items.sh.quoteAt,at);assert.equal(indexes.crossValidated,false);
   await indexDetails.locator('.fy-index-receipt-row').first().waitFor();assert.equal(await indexDetails.locator('.fy-index-receipt-row').count(),4);assert.match(await indexDetails.innerText(),/100/);
   report.cases.push({id:'indices',width,quotes:4,price:100,changePct:1.01,quoteAt:indexes.items.sh.quoteAt,transportFixtureOnly:true,crossValidated:false});
   await page.evaluate(()=>location.hash='#/lab/backtest');const backtestPane=page.locator('.fy-main section').filter({has:page.getByRole('heading',{name:'全市场历史评分检验',exact:true})}).first();await backtestPane.getByRole('button',{name:'启动历史评分检验',exact:true}).waitFor();
   const started=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/backtest');await backtestPane.getByRole('button',{name:'启动历史评分检验',exact:true}).click();const job=await(await started).json();assert.equal(job.pending,true);assert.ok(job.runId);
   await backtestPane.getByRole('heading',{name:job.reused?'接续任务的评分结果':'本次任务的评分结果',exact:true}).waitFor({timeout:95000});
   const scoredResult=(await f.request('/api/backtest/result')).body;assert.equal(scoredResult.runId,job.runId);assert.equal(scoredResult.pending,false);assert.ok(scoredResult.总样本>0);assert.equal(scoredResult.inputQuality.eligibleStocks,250);assert.equal(scoredResult.inputQuality.excludedBars,250);assert.equal(scoredResult.executionSimulated,false);await backtestPane.getByText('排除的未合格日线观察',{exact:true}).locator('..').getByText('250',{exact:true}).waitFor();
   report.cases.push({id:'backtestStart',width,stocks:250,samples:scoredResult.总样本,excludedUnfinishedBars:250,nativeCompleted:true,executionSimulated:false});
   const saved=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/backtest/result');await backtestPane.getByRole('button',{name:'读取已保存结果',exact:true}).click();const savedResult=await(await saved).json();assert.equal(savedResult.recordedAt,scoredResult.recordedAt);await backtestPane.getByRole('heading',{name:'服务端已保存的评分研究',exact:true}).waitFor();
   report.cases.push({id:'backtestRead',width,samples:savedResult.总样本,sameRecordedAt:true,nativeReadback:true,persistenceCertified:false});
   await context.close();
  }
  report.paperMaintenance=await checkPaperMaintenance({browser});
  report.dividends=await verifyNativeDividends({fixture:f,browser,clockOffsetMs,output:process.env.FAYO_CAPABILITY_MARKET_OUTPUT?path.join(path.dirname(process.env.FAYO_CAPABILITY_MARKET_OUTPUT),'dividends'):null});
  assert.deepEqual(report.pageErrors,[]);assert.deepEqual(report.externalRequests,[]);report.completed=true;
 }finally{await browser?.close();await f?.close();if(process.env.FAYO_CAPABILITY_MARKET_OUTPUT)fs.writeFileSync(process.env.FAYO_CAPABILITY_MARKET_OUTPUT,JSON.stringify(report,null,2)+'\n');}
 console.log(JSON.stringify(report,null,2));
})().catch(e=>{console.error(e);process.exitCode=1;});
