import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const root=path.resolve(process.argv[2],'V6_BO'),local=path.resolve(process.argv[3]);
const patched=process.argv[4]==='proposed';
const {limitFill}=await import(root+'/public/nova/takeover-04.mjs');
const {recalcReconHealth9}=await import(root+'/public/nova/muse-p1b-recon-health-recalc.mjs');
const {buyLimitBlock}=await import(root+'/src/core/paper-execution-preflight.js');
const {atLockedLimit}=await import(root+'/src/strategy/historical-session.js');
const sha=b=>createHash('sha256').update(b).digest('hex');
const proof=fs.readFileSync(local+'/one-prices.json');
const obs=JSON.parse(proof);
const pools=JSON.parse(fs.readFileSync(local+'/public-context.json')).limitPools;
const ref=pools.sealed.records.find(x=>x.symbol==='002101');
assert.equal(ref.firstSealTime,'092500');
assert.equal(ref.breakCount,0);
let output={patched,inputSha256:sha(proof),sourceSha:{},days:[],examples:[],
  scope:'A structural closing-limit screen applied at file receipt. hit=true means this retrospective screen only. Reported exchange daily volume is not executable queue volume.'};
for(const fn of ['public/nova/takeover-04.mjs','public/nova/muse-p1b-recon-health-recalc.mjs',
 'src/core/paper-execution-preflight.js','src/strategy/historical-session.js'])output.sourceSha[fn]=sha(fs.readFileSync(root+'/'+fn));
for(const cohort of obs){
 const {date,file,receivedAt,items}=cohort;
 const side=date==='2025-04-07'?'sell':'buy';
 let onePrice=0,markedFillable=0,onePriceMarkedFillable=0,unknown=0;
 const checks=[];
 for(const x of items){
  const {code,price,open,volume,limitUp,limitDown}=x;
  const review=limitFill(side,price,limitUp,limitDown,volume);
  markedFillable+=Number(review.fillable);
  if(review.fillable===null)unknown++;
  if(x.onePrice){
   onePrice++;
   onePriceMarkedFillable+=Number(review.fillable);
   const backend=atLockedLimit({code,open,limitUpPrice:limitUp,limitDownPrice:limitDown},null,{code,market:code.startsWith('30')?'chinext':'main'},side);
   assert(backend.blocked);
   const paper=side==='buy'?buyLimitBlock({limitUpPrice:limitUp,limitDownPrice:limitDown},price):null;
   if(side==='buy')assert.match(paper,/无法确认排队买入/);
   if(code==='000158'||code==='002101'||(side==='sell'&&onePrice===1)){
    output.examples.push({date,file,...x,side,review,backend,paper,
       ...(code==='002101'?{vendorPool:{date:pools.tradeDate,first:ref.firstSealTime,last:ref.lastSealTime,breakCount:ref.breakCount}}:{})});
   }
  }
  if(side==='buy'){
   checks.push({sampleId:date+':'+code,tradeDate:date,code,firstKnownAt:receivedAt,decisionAt:receivedAt,
       source:'szse-retrospective-close-upper-filter',hit:true,atLimitUp:true,price,volume,limitUp,limitDown});
  }
 }
 const day={date,file,side,rows:items.length,onePrice,markedFillable,onePriceMarkedFillable,unknown};
 if(checks.length){
  const p=recalcReconHealth9('13.a',{rows:checks,ctx:{tradeDate:date}});
  assert.equal(p.status,'recalculated-unclaimed',JSON.stringify(p.violations.slice(0,2)));
  assert.equal(p.computed.metrics.fillableHitCount,markedFillable);
  day.recalc13a={status:p.status,limitUpCount:p.computed.metrics.limitUpCount,isThousandLimitUp:p.computed.metrics.isThousandLimitUp,
   unfillable:p.computed.numerator,denominator:p.computed.denominator,fillable:p.computed.metrics.fillableHitCount,unknown:p.computed.metrics.unknownFillHitCount??null,rate:p.computed.ratePct};
  const repeated=recalcReconHealth9('13.a',{rows:checks.concat(checks[0]),ctx:{tradeDate:date}});
  assert.equal(repeated.duplicatesExcluded,1);assert.equal(repeated.computed.denominator,checks.length-unknown);
  day.duplicateRemoved=repeated.duplicatesExcluded;
  const future=recalcReconHealth9('13.a',{rows:[{...checks[0],decisionAt:Date.parse(date+'T15:00:00+08:00')}],ctx:{tradeDate:date}});
  assert.equal(future.status,'rejected');day.retrofillAtOriginalTime=future.status;
 }
 assert.equal(onePriceMarkedFillable,patched?0:onePrice);
 assert.equal(unknown,patched?items.length:0);
 output.days.push(day);
}
assert.equal(limitFill('buy',10,11,9,1000).fillable,true);
assert.equal(limitFill('sell',10,11,9,1000).fillable,true);
assert.equal(limitFill('buy',11,11,9,0).fillable,false);
output.bounds=[];
for(const side of ['buy','sell'])for(const price of [8.99,11.01]){
 const result=limitFill(side,price,11,9,1000);
 output.bounds.push({side,price,lower:9,upper:11,...result});
 if(patched)assert.equal(result.fillable,false);
}
console.log(JSON.stringify(output,null,2));
