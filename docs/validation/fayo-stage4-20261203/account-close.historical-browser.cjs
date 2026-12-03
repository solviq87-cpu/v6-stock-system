'use strict';

// Exercise the original, freshly built Web research bundle in real Chromium.
// This is an isolated execution-price check, not page/UI or live-market proof.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {chromium}=require('playwright');
const root=path.resolve(__dirname,'../../..');
const sha=value=>crypto.createHash('sha256').update(value).digest('hex');

(async()=>{
 const bundle=fs.readFileSync(path.join(root,'V6_WEB/dist/assets/analysis.bundle.js'));
 const dates=require(path.join(root,'V6_BO/config/research-calendar-2026.json')).sessions
  .filter(row=>row.open&&row.date<='2026-12-03').slice(-32).map(row=>row.date);
 assert.equal(dates.length,32);
 const input={source:'imported',asOf:dates.at(-1)+'T15:00:00+08:00',stocks:[{symbol:'600000',market:'main',limitPct:10,
  bars:dates.map((date,index)=>{const close=index<20?.02:index<24?.03:.02;
   return {date,open:close,close,high:close,low:close,volume:1000000,amount:close*1000000};})}]};
 const options={strategyId:'donchian20_atr',initialCash:10,maxPositionPct:100,riskPct:1,
  feeBps:0,slippageBps:0,sellTaxBps:0};
 const browser=await chromium.launch({headless:true,executablePath:process.env.V6_UI_BROWSER||'/usr/bin/chromium',args:['--no-sandbox']});
 try{
  const page=await browser.newPage(),errors=[],requests=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>requests.push(request.url()));
  await page.route('**/*',route=>route.abort());
  await page.setContent('<!doctype html><meta charset="utf-8"><title>隔离执行价验证</title>');
  await page.addScriptTag({content:bundle.toString('utf8')});
  const result=await page.evaluate(({input,options})=>{
   const original=JSON.stringify(input),report=globalThis.V6Research.runStrategyResearch(input,options);
   return {report,inputUnchanged:JSON.stringify(input)===original};
  },{input,options});
  assert.equal(result.inputUnchanged,true);assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  const {report}=result,buy=report.orders.find(order=>order.side==='buy'&&order.status==='filled');
  assert.ok(buy,'the actual browser bundle must not label a flat three-cent opening locked-up');
  assert.equal(buy.date,dates[21]);assert.equal(buy.signalDate,dates[20]);
  assert.equal(buy.price,.03);assert.equal(buy.quantity,100);assert.equal(buy.fees,0);
  assert.equal(report.trades.length,1);assert.equal(report.trades[0].sellDate,dates[25]);
  assert.equal(report.trades[0].exit,.02);assert.equal(report.trades[0].netPnl,-1);
  assert.equal(report.metrics.finalEquity,9);assert.equal(report.metrics.fees,0);
  assert.equal(report.autoTrade,false);assert.equal(report.liveVerified,false);
  const legacyInput=structuredClone(input);
  legacyInput.stocks[0].bars=dates.map((date,index)=>{
   const close=(index<20||index>=24?10:10.5)+.000123;
   return {date,open:close,close,high:close,low:close,volume:1000000,amount:10000000};
  });
  const legacy=await page.evaluate(({input,options})=>{
   const run=value=>globalThis.V6Research.runStrategyResearch(value,{...options,initialCash:10000});
   return {report:run(input),denied:['unadjusted','qfq','hfq','unknown',null].map(priceBasis=>{
    const report=run({...input,priceBasis});return {priceBasis,closedTrades:report.metrics.closedTrades,
     fills:report.orders.filter(order=>order.status==='filled').length,approximation:report.limitEvidenceStatus??null};
   })};
  },{input:legacyInput,options});
  assert.ok(legacy.report.metrics.closedTrades>0);
  assert.equal(legacy.report.limitEvidenceStatus,'legacy-undeclared-approximation');
  assert.equal(legacy.report.executionCertified,false);assert.equal(legacy.report.metrics.executionCertified,false);
  assert.ok(legacy.report.orders.filter(order=>order.status==='filled').every(order=>order.limitEvidenceStatus==='legacy-undeclared-approximation'&&order.executionCertified===false));
  assert.ok(legacy.report.trades.every(trade=>trade.limitEvidenceStatus==='legacy-undeclared-approximation'&&trade.executionCertified===false));
  for(const denied of legacy.denied){assert.equal(denied.closedTrades,0);assert.equal(denied.fills,0);assert.equal(denied.approximation,null);}
  assert.deepEqual(errors,[]);assert.deepEqual(requests,[]);
  console.log(JSON.stringify({fixtureOnly:true,node:process.version,chromium:browser.version(),
   bundleBytes:bundle.length,bundleSha256:sha(bundle),inputSha256:sha(JSON.stringify(input)),
   buy,trade:report.trades[0],metrics:report.metrics,requests:requests.length,pageErrors:errors.length,
   inputUnchanged:result.inputUnchanged,liveVerified:false,autoTrade:false,
   legacy:{limitEvidenceStatus:legacy.report.limitEvidenceStatus,executionCertified:legacy.report.executionCertified,
    metrics:legacy.report.metrics,orders:legacy.report.orders,trades:legacy.report.trades,denied:legacy.denied}},null,2));
 }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
