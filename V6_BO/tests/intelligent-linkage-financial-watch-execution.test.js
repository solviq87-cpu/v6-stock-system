'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createDecisionFinancialCache}=require('../src/server/decision-financial-cache');
const {parseFinancials}=require('../src/core/public-stock-financials');
const {fundamentalEvidence,riskEvidence}=require('../src/core/decision-evidence');
const {registerResearchWatch,processResearchWatchlist}=require('../src/core/stock-research-watchlist');
const {executionEvidence}=require('../src/core/pick-execution-evidence');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00'),code='600000',h='a'.repeat(64);
const data=()=>({symbol:code,source:'eastmoney-financials',datasets:{period:{receivedAt:now-1}}});
async function cacheResult(result){
 const c=createDecisionFinancialCache({clock:()=>now,readAsync:async()=>result});
 try{return await c.readReady([code],{now});}finally{await c.close();}
}
test('contradictory worker envelopes and checkedAt cannot become financial evidence',async()=>{
 for(const patch of [{missingByCode:{[code]:'missing'}},{checkedAt:now-1}]){
  const r=await cacheResult({byCode:{[code]:data()},missingByCode:{},...patch});
  assert.equal(r.byCode[code],undefined);assert.equal(r.validationByCode[code].status,'error');
 }
});
test('cache preserves valid original cutoff but rejects wrong security dataset and invalid dataset kinds',async()=>{
 const d=data();d.datasets.period.symbol='000001';
 for(const candidate of [d,{...data(),datasets:{bad:{receivedAt:now-1}}}]){
  const r=await cacheResult({byCode:{[code]:candidate},missingByCode:{}});assert.equal(r.byCode[code],undefined);
 }
 assert.equal((await cacheResult({byCode:{[code]:data()},missingByCode:{},checkedAt:now})).byCode[code].symbol,code);
});
function financial(){
 const receivedAt=Date.parse('2026-11-20T10:00:00+08:00');
 const r=(date,roe)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
  NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10});
 const rows=[r('2025-09-30',10),r('2026-09-30',12)];
 const period=parseFinancials(Buffer.from(JSON.stringify({success:true,result:{data:rows}})),{symbol:code,kind:'period',receivedAt});
 const quarter=parseFinancials(Buffer.from(JSON.stringify({success:true,result:{data:[rows[1]]}})),{symbol:code,kind:'quarter',receivedAt:receivedAt+1000,period});
 return {symbol:code,source:'eastmoney-financials',datasets:{period,quarter}};
}
test('financial research rejects malformed negative flags and wrong cutoff without inventing score',()=>{
 const f=financial();assert.equal(fundamentalEvidence(f,{code,day,now}).value,100);
 for(const patch of [{mock:'false'},{revokedAt:now-10}]){
  assert.equal(fundamentalEvidence({...f,...patch},{code,day,now}).value,null);
 }
 assert.equal(fundamentalEvidence(f,{code,day:'2026-11-24',now}).value,null);
});
test('wrong-security stop evidence cannot feed original account risk research score',()=>{
 const q={code,price:10,quoteSource:'tencent',quoteAt:now-1000,receivedAt:now-500,quoteMode:'public-live-unverified',levels:{stop:9.5},
  levelsEvidence:{source:'tencent-qfq',sourceAt:now-60000,quoteAt:now-1000}};
 const input={day,now,account:{equity:100000,cash:100000,executionPolicy:{allocationPct:19.6}},
  accountEvidence:{kind:'server-account-snapshot',source:'server',sourceAt:now}};
 assert.equal(riskEvidence(q,input).value,75.5);
 for(const key of ['symbol','code'])assert.equal(riskEvidence({...q,levelsEvidence:{...q.levelsEvidence,[key]:'000001'}},input).value,null);
});
const due=Date.parse(day+'T16:10:00+08:00'),known=Date.parse(day+'T15:11:00+08:00');
function captured(){return {status:'captured',history:{provider:'eastmoney',source:'eastmoney',rawHash:h,retrievedAt:due},
 stock:{symbol:code,provider:'eastmoney',source:'eastmoney',priceBasis:'unadjusted',observedAt:due,bars:[{date:day,open:10,high:11,low:9,close:10,volume:100,knownAt:known}]},
 observation:{observationHash:h,revision:1},priceEventResearch:{status:'research-observation-recorded',revision:1}};}
test('original daily watch refuses unfinished, synthetic, conflicting or wrong-security capture',async t=>{
 const calendar=()=>({status:'available',tradeDates:['2026-11-24',day,'2026-11-26','2026-11-27'],metadata:{sha256:h}});
 const changes=[r=>r.stock.bars[0].complete=false,r=>r.stock.bars[0].final=false,r=>r.stock.bars[0].closed='true',r=>r.stock.code='000001',r=>r.stock.mock=true,r=>r.history.sourceConflict=true];
 for(const mutate of [...changes,()=>{}]){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-watch-link-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  assert.equal(registerResearchWatch(root,{symbol:code,provider:'eastmoney',registeredAt:now}).registered,true);
  const r=captured();mutate(r);
  const out=await processResearchWatchlist(root,{now:due,readCalendar:calendar,capture:async()=>r});
  assert.equal(out.results[0].status,mutate===changes.at(-1)?'pending':changes.includes(mutate)?'pending':'completed');
 }
});
const pick={code,decisionId:h,at:now,price:10,quoteAt:now-100,receivedAt:now,source:'tencent',freezeHash:h};
const paper=()=>({reportHash:h,checklist:{items:[{code,decisionId:h,intendedDate:day,state:'executed',planId:'p',
 entry:{source:'original-paper-ledger',eventId:'e',tradeDate:day,executionAt:now+1000,price:10,quantity:100}}]}});
test('legacy paper entry summary cannot claim malformed receipt, value or timestamp',()=>{
 const ok=executionEvidence(pick,day,{paper:paper()},now+2000);assert.equal(ok.paper.price,10);assert.equal(ok.paperReturn.netReturnPct,null);
 for(const patch of [{price:0},{quantity:-100},{executionAt:String(now+1000)}]){
  const p=paper();Object.assign(p.checklist.items[0].entry,patch);
  assert.equal(executionEvidence(pick,day,{paper:p},now+2000).paper,null);
 }
 const p=paper();p.reportHash='bad';assert.equal(executionEvidence(pick,day,{paper:p},now+2000).paper,null);
});
test('ambiguous manual plans never populate compatibility fill projection',()=>{
 const plan={id:h,symbol:code,participationPlan:{signalId:h},frozenAt:now,
 fills:[{id:h,side:'buy',quantity:100,priceUnits:100000,feeCents:0,executedAt:now+1000}]};
 const result=executionEvidence(pick,day,{confirmed:{plans:[plan,{...plan}]}},now+2000);
 assert.deepEqual(result.confirmed,[]);assert.equal(result.settledReturn.netReturnPct,null);
});
