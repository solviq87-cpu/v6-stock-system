#!/usr/bin/env node
'use strict';

// Consume the isolated directory produced by prepare-local-market.js.
// Retain the independent unadjusted source under a new, private directory.
const fs=require('node:fs'),path=require('node:path');
const {observeStock}=require('../src/core/stock-observation-research');
const {createRepairObservationReader}=require('../src/server/repair-pattern-observation-reader');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const {quoteObservationView}=require('../src/core/quote-observation-view');
const {chartSeries,stockMeasurements}=require('../src/core/stock-measurements');
const {delayedCloseMeasures,closeReview}=require('../src/core/live-fourteen-evidence');
const {evaluateClose}=require('../src/strategy/research36-close');

async function verify([root,out]){
 if(!root||!out||fs.existsSync(out))throw Error('需要已准备的行情目录和一个新研究目录');
 const quotes=JSON.parse(fs.readFileSync(path.join(root,'quotes.json'),'utf8'));
 if(!Array.isArray(quotes)||!quotes.length||quotes.length>20||quotes.some(x=>!/^((60|68|00|30)\d{4})$/.test(x?.code))||
    new Set(quotes.map(q=>q.code)).size!==quotes.length)throw Error('需要一至二十只不同的沪深股票');
 const {fourteenView,strategy36View}=await import('../public/nova/muse-wiring-batch10.mjs');
 const {recheckFourteen}=await import('../public/nova/muse-fourteen-recheck.mjs');
 fs.mkdirSync(out,{mode:0o700});
 const observationRoot=path.resolve(out,'observations'),memoryRoot=path.resolve(out,'memory');
 const reader=createRepairObservationReader({root:observationRoot});
 const report=[];
 for(const q of quotes){
  const {code,tradeDate:date}=q;
  const history=JSON.parse(fs.readFileSync(path.join(root,'.kline_cache',code+'.json'),'utf8'));
  const observation=await observeStock({symbol:code,provider:'tencent',historyDays:120},{observationRoot,memoryRoot});
  const now=Date.now(),calendar=readResearchCalendar({symbol:code,asOf:now});
  if(calendar.status!=='available')throw Error(code+' 缺交易日历');
  const sessions=new Set(calendar.tradeDates),session=d=>sessions.has(d);
  // The bundled annual calendar may begin after the head of the raw
  // receipt. Never label an unchecked session as open.
  history.rows=history.rows.filter(r=>r.date>=calendar.tradeDates[0]);
  const focusBar=chartSeries(history,{code,session,now}).rows.at(-1);
  const closeMeasures=delayedCloseMeasures(code,history,focusBar,quotes,now,session);
  if(!closeMeasures)throw Error(code+' 不符合延迟取得的复盘条件');
  const result=evaluateClose({code,date},{focusBar,closeMeasures},now,reader);
  const currentQuote={code,...quoteObservationView(q,now),priceBasis:q.priceBasis,...stockMeasurements(q,history,{session,now})};
  const fourteenReview=closeReview(code,q.name,history,currentQuote,now,{quotes},session);
  const payload={ok:true,...currentQuote,currentQuote,fourteenReview};
  const view=fourteenView(payload,{code,date}),recheck=recheckFourteen(payload,{code,date});
  const rules=strategy36View({ok:true,result},{code,date});
  if(!['ready','partial'].includes(view.state)||view.judged!==fourteenReview.known||recheck.judged!==view.judged||
     recheck.hit!==fourteenReview.hits||rules.state!=='ready'||rules.counts.total!==36||
     rules.evaluations.some((r,i)=>r.checks.some((c,j)=>c.pass!==result.evaluations[i].checks[j].pass)))
    throw Error(code+' 读取或前后台复算不一致');
  report.push({code,date,price:q.price,quoteAt:q.quoteAt,receivedAt:q.receivedAt,
   observation:observation.status,history:result.originalHistory??result.excludedHistory??null,
   checkedAt:now,quoteRecordId:result.quoteRecordId,turnoverPct:result.evidence.turnoverPct,
   fourteen:{hit:recheck.hit,miss:recheck.miss,unknown:recheck.unknown},rules:rules.counts,
   canTrade:false,canNotify:false,canTrain:false});
 }
 fs.writeFileSync(path.join(out,'review.json'),JSON.stringify(report,null,2),{flag:'wx',mode:0o600});
 return report;
}
module.exports={verify};
if(require.main===module)verify(process.argv.slice(2)).then(x=>console.log(JSON.stringify(x,null,2))).catch(e=>{
 console.error(e.message);process.exitCode=1;
});
