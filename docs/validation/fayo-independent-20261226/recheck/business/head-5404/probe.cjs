'use strict';
// For stress.py only. Send ephemeral raw paper detail over the local pipe, never to a report or service.
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
assert.equal(process.env.LOCAL_AUDIT_PIPE,'yes');assert.ok(!process.stdout.isTTY);
const root=path.resolve(process.argv[2]),old=path.resolve(process.argv[3]);
const modulePath='V6_BO/src/core/wb129-research-evidence.cjs',engine='V6_BO/src/core/total-taskbook-closure-runtime.cjs';
const input='docs/validation/fayo-wb122-real-market-input-20261225.json',review='V6_BO/src/core/daily-pick-review.js';
const W=require(path.join(root,modulePath)),prior=require(path.join(old,modulePath)),C=require(path.join(root,engine));
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const wb=JSON.parse(fs.readFileSync(path.join(root,input)));
const business=C.businessLoop(root);
assert.equal(business.preferredReview,'fixedHorizon');
const result={node:process.version,arms:{},missing:[],pairCases:[],rawChanges:[]};
const stress=(m,c,b)=>m.costStressAndDrawdown({candidate:c,baseline:b}).stressed;
const summary=({curve,...x})=>x;
function exportBook(c,b){
 assert.equal(c.executionMode,'paper-simulated');assert.equal(c.fillsAreRealTrades,false);
 assert.equal(c.auditOk,true);assert.equal(c.formalWeightsChanged,false);
 const fields=['initialCash','feeBps','sellTaxBps','holdDays','exitPolicy','openAtEnd','buyFills','sellFills','totalFills','closedTrades','openPositionsAtEnd','feeTotal','realizedPnl','finalEquity','maxDrawdownPct','closedTradeDetails','equityCurve','fillsDetail'];
 return {book:Object.fromEntries(fields.map(k=>[k,c[k]])),baseDigests:{fills:hash(c.fillsDetail),closed:hash(c.closedTradeDetails),daily:hash(c.equityCurve)},
  current:stress(W,c,b),previous:stress(prior,c,b).map(summary)};
}
for(const [tag,x] of [['legacy',business],['fixed',business.fixedHorizon]]){
 for(const name of ['candidate','baseline']){
  const c=x[name],b=x[name==='candidate'?'baseline':'candidate'];
  const mode=tag+'.'+name,record=exportBook(c,b);result.arms[mode]=record;
  const curve=c.equityCurve;
  let comparisons=0;
  for(let i=0;i<curve.length;i++){
   const altered=curve.slice();altered[i]={...curve[i],equity:null};
   const changed=stress(W,{...c,equityCurve:altered},b);
   for(const [k,r]of changed.entries()){
    const base=record.current[k];
    assert.equal(r.maxDrawdownPct,null);assert.equal(r.finalEquity,i===curve.length-1?null:base.finalEquity);
    for(const key of ['netPnl','feeDelta','realizedFeeDelta','feeSum'])assert.equal(r[key],base[key]);
    for(let j=0;j<curve.length;j++){
     assert.equal(r.curve[j].day,curve[j].day);
     assert.equal(r.curve[j].equity,j===i?null:base.curve[j].equity);
     comparisons++;
    }
   }
  }
  for(const v of [NaN,Infinity,undefined,'10']){
   const x=curve.slice();x[2]={...x[2],equity:v};
   for(const r of stress(W,{...c,equityCurve:x},b)){assert.equal(r.curve[2].equity,null);assert.equal(r.maxDrawdownPct,null)}
  }
  for(const r of stress(W,{...c,equityCurve:[]},b)){assert.equal(r.maxDrawdownPct,null);assert.equal(r.finalEquity,null)}
  result.missing.push({mode,nullCases:curve.length,allSeriesCells:comparisons,otherInvalidVariants:4,emptyCurve:true});
 }
}
const fixed=business.fixedHorizon,c=fixed.candidate,b=fixed.baseline;
const pairControls={
 missingDetail:x=>delete x.closedTradeDetails,incomplete:x=>x.closedTradeDetails.shift(),
 quantity:x=>x.closedTradeDetails[0].shares+=100,symbol:x=>x.closedTradeDetails[0].code='000001'===x.closedTradeDetails[0].code?'600519':'000001',
 duplicateSell:x=>x.closedTradeDetails[1].sellTradeId=x.closedTradeDetails[0].sellTradeId,
 reversedType:x=>x.closedTradeDetails[0].buyTradeId=x.closedTradeDetails[0].sellTradeId,
 doubledTradeId:x=>x.fillsDetail[0].tradeId=x.fillsDetail[1].tradeId,
 missingOrder:x=>x.fillsDetail.splice(x.fillsDetail.findIndex(f=>f.tradeId===x.closedTradeDetails[0].buyTradeId),1),
 lostRealized:x=>x.realizedPnl=null,
 onlyOpen:x=>{x.closedTradeDetails=[];x.closedTrades=x.sellFills=0;x.realizedPnl=0;x.fillsDetail=x.fillsDetail.filter(f=>f.side==='BUY')},
 empty:x=>{x.closedTradeDetails=[];x.closedTrades=x.sellFills=0;x.realizedPnl=0;x.fillsDetail=[]}
};
for(const [name,fn]of Object.entries(pairControls)){
 const test=structuredClone(c);fn(test);
 const runs=stress(W,test,b);assert.ok(runs.every(r=>r.netPnl===null));
 if(name!=='lostRealized')assert.ok(runs.every(r=>r.realizedFeeDelta===null));
 result.pairCases.push({name,realizedUnknown:runs.length,matchedDeltaUnknown:runs.filter(r=>r.realizedFeeDelta===null).length});
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'cost-recheck-'));
try{
 for(const f of [review,input])fs.mkdirSync(path.dirname(path.join(tmp,f)),{recursive:true});
 fs.copyFileSync(path.join(root,review),path.join(tmp,review));
 const first=c.closedTradeDetails[0],open=c.openAtEnd.find(v=>v.sessionsHeld>=1);
 assert.ok(open&&first);const final=c.equityCurve.at(-1).day;
 for(const [kind,code,day]of [['intermediate-halt',first.code,first.sellDay],['terminal-no-volume',open.code,final]]){
  const raw=structuredClone(wb),row=raw.stocks.find(s=>s.symbol===code).bars.find(q=>q.date===day);
  assert.ok(row&&row.volume>0&&!row.suspended);
  if(kind==='intermediate-halt')row.suspended=true;else row.volume=0;
  fs.writeFileSync(path.join(tmp,input),JSON.stringify(raw));
  const replay=C.businessLoop(tmp).fixedHorizon,book=replay.candidate;
  assert.ok(!book.fillsDetail.some(f=>f.code===code&&f.tradingDay===day));
  const changedIndex=book.equityCurve.findIndex(q=>q.day===day);assert.equal(book.equityCurve[changedIndex].equity,null);
  const oldMarks=stress(prior,book,replay.baseline).map(v=>v.curve[changedIndex].equity);
  const moved=kind==='intermediate-halt'?book.closedTradeDetails.find(t=>t.buyTradeId===first.buyTradeId)?.sellDay:null;
  if(moved)assert.ok(moved>day);
  result.rawChanges.push({kind,code,day,oldMarks,moved,...exportBook(book,replay.baseline)});
 }
}finally{fs.rmSync(tmp,{force:true,recursive:true})}
process.stdout.write(JSON.stringify(result));
