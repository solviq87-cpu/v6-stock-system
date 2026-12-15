'use strict';
// Artificial adapter controls. No market sample, trading decision or strategy claim.
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {fixture}=require('./helpers/participation-plan-fixture');
const {createParticipationPlan}=require('../src/core/participation-plan');
const {replayParticipationPlan}=require('../src/core/participation-plan-replay');
const {dailyEligibilityProjection}=require('../src/core/dtl-original-pattern-eligibility-rerun');
const calendar=require('../config/research-calendar-2026.json');
const opened=calendar.sessions.filter(d=>d.open).map(d=>d.date);
const at=(d,t)=>Date.parse(d+'T'+t+':00+08:00');
function file(value){
 const text=JSON.stringify(value)+'\n';
 return {text,sha256:createHash('sha256').update(text).digest('hex')};
}
const formation='2026-12-07',decision='2026-12-08',buy='2026-12-09',sell='2026-12-10';
const now=at(decision,'10:00'),asOf=at(sell,'16:00'),code='600000';
function make(changeSignal,missing=[]){
 const x=fixture(),days=opened.filter(d=>d<=formation).slice(-30);
 x.history.rows.forEach((r,i)=>r.date=days[i]);
 const availableAt=at(formation,'16:00');
 x.history.availableAt=availableAt;
 const environmentBasis='pit-regime',source='eastmoney',datasetId='daily-opening';
 Object.assign(x.signal,{dataAt:now-1000,expiresAt:now+2*86400000,
  evidence:[{source,code,tradeDate:formation,dataAt:at(formation,'15:00'),availableAt,recordedAt:availableAt,
   pattern:{id:'research/web-box-break-close',version:'research-bar-patterns-v1',kind:'research',status:'pass',reason:null}}]});
 if(changeSignal)changeSignal(x.signal);
 Object.assign(x.market,{dataAt:now-2000,availableAt:now-1000,environmentBasis});
 Object.assign(x.quote,{quoteAt:now,receivedAt:now});
 Object.assign(x.confirmations,{dataAt:now,availableAt:now});
 const plan=createParticipationPlan({...x,now});
 assert.deepEqual(plan.missing,missing);
 const rules={source:'research-policy',code,planId:plan.planId,planVersion:plan.planVersion,
  signalId:plan.signalId,signalVersion:plan.signalVersion,termsHash:plan.termsHash,knownAt:now,recordedAt:now,
  assumptions:{executionModel:'next-open-after-confirmation',sameBarPolicy:'ambiguous',settlementDays:1,
   quantity:1000,maxParticipationRate:.01}};
 const bars=[buy,sell].map(date=>({code,date,source,datasetId,priceBasis:'raw',
  openAt:at(date,'09:30'),closeAt:at(date,'15:00'),availableAt:at(date,'15:15'),recordedAt:at(date,'15:16'),
  open:10.22,close:10.22,low:date===buy&&plan.risk?plan.risk.initialStop-.1:10.21,high:10.24,
  volume:2e6,volumeUnit:'shares',complete:true,limitUp:false,limitDown:false,tradable:true,isST:false,suspended:false}));
 const knownAt=asOf-1000,recordedAt=asOf;
 const market={code,source,datasetId,knownAt,recordedAt,environmentBasis,bars,
  confirmations:[{observedAt:now,quote:x.quote,confirmation:x.confirmations}]};
 return {plan,signal:structuredClone(plan.signal),rules,fees:structuredClone(plan.costAssumptions),market};
}
function pack(x){
 const inputs=Object.fromEntries(Object.entries(x).map(([k,v])=>[k,file(v)]));
 const {source,datasetId,knownAt,recordedAt,environmentBasis}=x.market;
 return [{inputs},{source,datasetId,knownAt,recordedAt,environmentBasis,
   coverageStart:formation,coverageEnd:sell,receiptHash:inputs.plan.sha256,denominator:1,observedCount:1},asOf];
}
test('one frozen pattern decision reaches the existing replay unaltered with its costs and missed exits',()=>{
 for(const [status,edit] of [
  ['hypothetical-closed',()=>{}],
  ['hypothetical-open',x=>x.market.bars[1].limitDown=true],
  ['not-filled',x=>x.market.bars[0].limitUp=true],
  ['not-filled',x=>x.market.confirmations[0].confirmation.values.reboundConfirmed=false],
  ['ambiguous',x=>x.market.bars[0].high=x.plan.targets[0].high+.1]]){
  const x=make();edit(x);
  const call=pack(x),saved=structuredClone(call),result=dailyEligibilityProjection(...call);
  assert.equal(result?.count,1,status);assert.deepEqual(call,saved);
  const original=replayParticipationPlan({plan:x.plan,bars:x.market.bars,confirmations:x.market.confirmations,
   assumptions:{...x.rules.assumptions,calendar:{isOpen:d=>opened.includes(d)}},asOf});
  assert.equal(original.status,status);
  assert.deepEqual(result.projection.replay,original);
  assert.equal(result.projection.actualExecutionClaim,false);assert.equal(result.projection.canTrade,false);
  assert.equal(result.projection.acceptanceClaimed,false);
  if(status==='hypothetical-closed')assert(original.netPnl<0&&original.totalCosts>0);
  else assert.equal(original.netPnl,null);
 }
});
test('an existing plan requires its original pattern, identity, policy, clocks, path and fee bytes',()=>{
 for(const edit of [e=>delete e.pattern,e=>e.pattern.status='fail',e=>e.pattern.version='other',
   e=>e.pattern.id='unrelated',e=>e.tradeDate=decision]){
  assert.equal(dailyEligibilityProjection(...pack(make(s=>edit(s.evidence[0])))),null,String(edit));
 }
 const late=make(s=>s.evidence[0].recordedAt=now+1,['insufficient-signal-evidence']);
 assert.equal(dailyEligibilityProjection(...pack(late)),null);
 for(const edit of [x=>delete x.rules,x=>delete x.signal,x=>delete x.fees,x=>x.plan.entry.low--,
  x=>x.rules.termsHash='0'.repeat(64),x=>x.rules.signalVersion++,x=>x.rules.recordedAt++,
  x=>x.rules.assumptions.settlementDays=0,x=>delete x.rules.assumptions.sameBarPolicy,
  x=>x.signal.signalId+='-different',x=>x.fees.feePolicy.minFee++,x=>x.market.confirmations=[],
  x=>x.market.confirmations[0].confirmation.signalVersion++,x=>x.market.confirmations[0].quote.receivedAt++,
  x=>x.market.confirmations[0].quote.code='600001',x=>delete x.market.confirmations[0].confirmation.values.reboundConfirmed,
  x=>delete x.market.confirmations[0].confirmation.values.marketAcceptable,x=>x.market.confirmations[0].confirmation.dataAt-=30000,
  x=>x.plan.sourceConflict=true,x=>x.plan.knownAt=asOf+1,x=>x.plan.recordedAt=asOf+1,
  x=>x.market.confirmations[0].quote.quoteSource='other',x=>x.market.bars.shift(),x=>x.market.bars.pop(),
  x=>x.market.bars[0].code='600001',x=>x.market.bars[0].source='other',x=>x.market.bars[0].datasetId='other',
  x=>x.market.bars[0].limitDown=null,x=>x.market.bars[1].suspended=null,x=>x.market.bars[0].volumeUnit='hands',
  x=>x.market.bars[0].priceBasis='qfq',x=>x.market.bars[1].retracted=true,x=>x.market.bars[1].knownAt=asOf+1,
  x=>x.market.bars[0].availableAt=asOf,x=>x.market.bars[0].recordedAt=asOf,x=>x.market.bars[1].openAt-=86400000]){
  const x=make();edit(x);assert.equal(dailyEligibilityProjection(...pack(x)),null,String(edit));
 }
 const [data,r]=pack(make());
 for(const patch of [{source:'other'},{receiptHash:'0'.repeat(64)},{denominator:2},{observedCount:2},
   {environmentBasis:'other'},{coverageEnd:buy},{coverageStart:decision},{recordedAt:asOf+1}]){
  assert.equal(dailyEligibilityProjection(data,{...r,...patch},asOf),null);
 }
 data.inputs.signal.text+=' ';assert.equal(dailyEligibilityProjection(data,r,asOf),null);
 assert.equal(dailyEligibilityProjection({},r,asOf),null);
});
test('daily eligibility dispatcher seals the original hypothetical path, withdraws and blocks lost or replaced originals',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const {prepareDtlRerun,settleDtlRerun,readState}=require('../src/core/dtl-rerun-schedule');
 const {executeDtlIncrementalRerun}=require('../src/core/dtl-data-receipt-readiness');
 const key='daily-eligibility-receipt',x=make(),[payload,receipt]=pack(x);
 const raw=file({schemaVersion:1,mode:'v6-dtl-original-research-rerun-input',originalKey:key,
  researchOnly:true,canTrade:false,originalReceipt:receipt,payload});
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pattern-eligibility-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const input=path.join(dir,'original.json'),evidenceFile=path.join(dir,'evidence.json');
 const schedule=evidence=>fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence}),{mode:0o600});
 schedule({[key]:{...receipt,originalEvidenceFile:input,originalFileSha256:raw.sha256}});
 for(const mode of ['missing','replaced','bound']){
  const section={evidenceFile,journalDir:path.join(dir,mode)};
  if(mode!=='missing')fs.writeFileSync(input,raw.text,{mode:0o600});
  const prepared=prepareDtlRerun(section,{now:asOf}),consumer=prepared.arg.consumers[key];
  assert.equal(typeof consumer?.consume,'function');assert.equal(typeof consumer?.withdraw,'function');
  let projection;
  prepared.arg.consumers={...prepared.arg.consumers,[key]:{...consumer,consume(args){
   const original=consumer.consume(args);projection=original.projection;return original;
  }}};
  const dispatch=await executeDtlIncrementalRerun(prepared.arg);
  if(mode==='missing'){
   assert.equal(dispatch.status,'completed-with-failures');assert.equal(dispatch.results[0].originalProjection,undefined);
  }else{
   assert.equal(dispatch.status,'completed');assert.equal(dispatch.results.length,1);
   assert.deepEqual(projection.replay,replayParticipationPlan({plan:x.plan,bars:x.market.bars,confirmations:x.market.confirmations,
    assumptions:{...x.rules.assumptions,calendar:{isOpen:d=>opened.includes(d)}},asOf}));
   assert.deepEqual(dispatch.results[0].originalProjection,{originalFileSha256:raw.sha256,
    projectionSha256:createHash('sha256').update(JSON.stringify(projection)).digest('hex'),observations:1});
   const seal=fs.readFileSync(path.join(section.journalDir,'dtl-rerun-result-'+dispatch.planFingerprint+'.json'),'utf8');
   assert.deepEqual(JSON.parse(seal).results,dispatch.results);assert(!seal.includes(x.plan.signalId));
   if(mode==='replaced')fs.appendFileSync(input,'\n');
  }
  assert.equal(settleDtlRerun(section,{now:asOf,prepared,dtlDispatch:dispatch}).dtlStateAdvanced,mode==='bound');
  if(mode!=='bound'){assert.equal(readState(section).status,'no-state');continue;}
  schedule({});
  const next=prepareDtlRerun(section,{now:asOf}),withdraw=await executeDtlIncrementalRerun(next.arg);
  assert.equal(withdraw.status,'completed');assert.equal(withdraw.results.length,1);
  assert.equal(withdraw.results[0].action,'withdraw');assert.equal(withdraw.results[0].consumerStatus,'original-readonly-projection-withdrawn');
  assert.equal(settleDtlRerun(section,{now:asOf,prepared:next,dtlDispatch:withdraw}).dtlStateAdvanced,true);
  assert.equal(fs.readFileSync(input,'utf8'),raw.text);
 }
});
