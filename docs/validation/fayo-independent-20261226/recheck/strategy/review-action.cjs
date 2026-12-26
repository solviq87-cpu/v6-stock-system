'use strict';
// Tests the real per-fill review wrappers. Only status flags in explicitly named negative controls are artificial.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const read=f=>JSON.parse(fs.readFileSync(f)),sha=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex');
const prefix=path.resolve(process.argv[2]),logs=process.argv[3],O=process.argv[4];
const e=read(path.join(O,'action-source.json')),business=read(path.join(logs,'before.json')).business;
const file=path.join(prefix,'docs/validation/fayo-wb122-real-market-input-20261225.json');
assert.equal(sha(file),read(path.join(__dirname,'plan.json')).wb122);
const {tradeDates:dates,stocks,splitDay:split}=read(file),syms=stocks.map(s=>s.symbol);
const pathV='V6_BO/src/core/taskbook-real-verification-runtime.cjs',pathR='V6_BO/src/core/daily-pick-review.js';
const mapBars=()=>new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,{...b}]))]));
const bySym=mapBars();
const span=(sym,d,t)=>e.events.filter(x=>x.symbol===sym&&x.day>d&&x.day<=t);
const add=(o,k)=>o[k]=(o[k]||0)+1;
const H=[1,3,5,10,20];
const example=business.candidate.fillsDetail.find(w=>w.side==='BUY'&&w.code==='002594'&&w.tradingDay==='2026-07-28');assert.ok(example);
function inspect(dir){
 const V=require(path.resolve(dir,pathV)),v=V.nextSessionReview(prefix,business,dates,bySym,syms),outcome={},examples=[],overlaps=[];
 let prices=0,correct=0;
 for(const x of v.horizonDetail){
  const fill=business.candidate.fillsDetail.find(w=>w.id===x.fillId);assert.ok(fill);
  for(const h of H){
    const y=x.windows[h],end=dates[dates.indexOf(x.buyDay)+h];
    add(outcome,y.status);
    if(!end)continue;
    const value=bySym.get(x.code).get(end).close,expected=100*(value-fill.price)/fill.price;
    assert.equal(y.targetClose,value);assert.equal(y.targetDay,end);prices++;
    const actual=y.rawChangePct??y.changePct;assert.ok(Number.isFinite(actual));
    if(Math.abs(actual-expected)<.00000051)correct++;
    const hits=span(x.code,x.buyDay,end);
    if(hits.length){
      overlaps.push({symbol:x.code,fillId:x.fillId,buy:x.buyDay,target:end,h,exDates:hits.map(t=>t.day),basis:y.corporateActionEvidence,status:y.status});
      if(example.id===x.fillId)examples.push({h,day:end,status:y.status,basis:y.corporateActionEvidence,attributionPct:y.changePct,rawOnly:y.rawChangePct??null});
    }
  }
 }
 assert.equal(prices,614);assert.equal(correct,prices);assert.equal(overlaps.length,36);
 const chain=V.freezeDailyCohorts(dates,syms,bySym,split),engineChecks={},reviewHot=[];
 for(let i=split;i<dates.length;i++){
  const z=V.maturedLabelsForDay(i,dates,syms,bySym,chain).engineChecks;
  for(const w of z){
   add(engineChecks,w.status);
   const signal=dates[i-w.horizon];if(span(w.symbol,signal,dates[i]).length)reviewHot.push({symbol:w.symbol,signal,target:dates[i],h:w.horizon,status:w.status,basis:w.corporateActionEvidence});
  }
 }
 const controls=[];
 for(const [key,props] of Object.entries({missing:{},explicitFalse:{corporateAction:false,corporateActionKnownAt:Date.parse('2026-07-29T14:59:00+08:00')},falseWithoutClock:{corporateAction:false},afterClose:{corporateAction:false,corporateActionKnownAt:Date.parse('2026-07-29T15:01:00+08:00')},event:{corporateAction:true,corporateActionKnownAt:Date.parse('2026-07-29T14:59:00+08:00')}})){
   const b=mapBars();Object.assign(b.get(example.code).get('2026-07-29'),props);
   const single={candidate:{...business.candidate,fillsDetail:[example]}};
   if(key==='event'){
    assert.throws(()=>V.nextSessionReview(prefix,single,dates,b,syms),/公司行为缺少/);
    controls.push({artificialState:key,status:'incomplete-action-refused'});continue;
   }
   const x=V.nextSessionReview(prefix,single,dates,b,syms).horizonDetail[0].windows[1];
   controls.push({artificialState:key,status:x.status,action:x.corporateActionEvidence,changePct:x.changePct,rawChangePct:x.rawChangePct??null});
 }
 return {wrapper:sha(path.resolve(dir,pathV)),reviewer:sha(path.resolve(dir,pathR)),prices,correct,outcome,overlap:overlaps.length,overlapStatus:[...new Set(overlaps.map(r=>r.status))],overlapEvidence:[...new Set(overlaps.map(r=>r.basis))],examples,engineChecks,engineCheckOverlap:reviewHot.length,engineCheckOverlapsSample:reviewHot.slice(0,4),controls};
}
const before=inspect(prefix),after=inspect(process.argv[5]);
assert.equal(before.reviewer,after.reviewer);assert.equal(before.outcome.observed,614);assert.equal(after.outcome['corporate-action-unknown'],614);
assert.deepEqual(after.controls.map(r=>r.status),['corporate-action-unknown','observed','corporate-action-unknown','corporate-action-unknown','incomplete-action-refused']);
fs.writeFileSync(path.join(O,'review-action.json'),JSON.stringify({before,after},null,2)+'\n');console.log(before.outcome,before.engineChecks,before.engineCheckOverlap,before.examples,after.outcome,after.engineChecks);
