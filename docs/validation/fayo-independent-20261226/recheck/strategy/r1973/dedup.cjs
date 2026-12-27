'use strict';
// Pure historical counterfactual. No configuration writes, enrollment, orders or external services.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const O=__dirname,raw=p=>fs.readFileSync(p),hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=p=>hash(raw(p)),get=p=>JSON.parse(raw(p));
const input='../docs/validation/fayo-wb122-real-market-input-20261225.json',src='src/core/taskbook-real-verification-runtime.cjs',gate='src/core/factor-learning-reliability.js';
const before=process.cwd(),after=path.resolve(process.argv[2]),prev=process.argv[3]?path.resolve(process.argv[3]):null,plan=get(path.join(O,'../plan.json'));
const mean=x=>x.length?x.reduce((a,b)=>a+b,0)/x.length:null;
const trigger='recent-factor-decay-or-sign-reversal';
// Independent raw-prefix tests. This original path supplies no market regime.
function audit(x) {
 const n=x.length,m=mean(x),dir=Math.sign(m||0),early=mean(x.slice(0,n>>1)),late=mean(x.slice(n>>1));
 const reasons=[];
 if(n<15)reasons.push('insufficient-independent-days');
 else{
  const block=[];for(let j=5;j<=n;j+=5)block.push(mean(x.slice(j-5,j)));
  const agreement=y=>y.filter(v=>v*dir>0).length/y.length;
  if(Math.abs(m)<.03)reasons.push('weak-average-information');
  if(agreement(x)<.6)reasons.push('unstable-daily-sign');
  if(early*late<=0||dir*late<.05)reasons.push(trigger);
  if(agreement(block)<.75)reasons.push('unstable-five-session-block-direction');
  if(dir*block.at(-1)<=0)reasons.push('latest-five-session-block-reversal');
  if(dir*mean(x.slice(-5))<=0)reasons.push('latest-five-observation-rolling-reversal');
  const omit=f=>{const a=x.map(f),i=a.indexOf(Math.max(...a));return dir*mean(x.filter((_,j)=>j!==i));};
  if(Math.min(omit(Math.abs),omit(v=>v*dir))<.02)reasons.push('single-day-influence-dominates');
 }
 const alert=reasons.includes(trigger),state=n<15?'待评价':alert?'冷却/暂停':reasons.length?'研究':'观察';
 return {reasons,alert,state,early,late,m,n};
}
function run(dir,which){
 process.chdir(dir);const req=require('node:module').createRequire(path.resolve('server.js')),V=req('./'+src);
 const {tradeDates:ds,stocks,splitDay:split}=get(input),syms=stocks.map(s=>s.symbol),by=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(r=>[r.date,r]))]));
 assert.equal(sha(input),plan.wb122);
 const L=V.dailyLearning('..',ds,syms,by,split,V.factorDefinitions('..').defs.map(d=>d.id)),ids=L.factorIds;
 const prior=prev?get(path.join(prev,which+'.json')).days:null;
 const ic=Object.fromEntries(ids.map(k=>[k,[]])),episodes=Object.fromEntries(ids.map(k=>[k,[]])),history=[],monitor={},charged=[],masked=[];
 assert.equal(L.dailyReport.length,109);assert.equal(L.trialLedger.entries.length,114);
 assert.ok(!L.approvedPromotions&&!L.productionWeightsChanged&&L.versionChainIntact&&L.rollbackAvailable);
 assert.ok(L.recoveryDrill.dataPreserved&&L.recoveryDrill.chainPreserved&&L.recoveryDrill.budgetPreserved);
 for(const [i,r]of L.dailyReport.entries()){
  const day=r.day;
  if(prior){
   assert.equal(day,prior[i].day);
   assert.deepEqual(r.factorEffect.map(e=>[e.id,e.pairedSamples,e.ic,e.status]),prior[i].ic);
   assert.deepEqual(r.candidateStates,prior[i].states);
  }
  const states=r.factorEffect.map((e,j)=>{
   assert.equal(e.id,ids[j]);assert.ok(!e.canTrade&&!e.productionWeightsChanged);
   if(e.ic!==null)ic[e.id].push(e.ic);
   const a=audit(ic[e.id]);assert.deepEqual(e.reasons,a.reasons);assert.equal(e.reliable,!a.reasons.length);
   assert.equal(r.candidateStates[j].state,a.state);assert.deepEqual(r.health[j].reasons,a.reasons);
   assert.equal(e.status,a.n<15?'insufficient-data':a.reasons.length?'watch':'within-thresholds');
   const intervals=episodes[e.id],live=intervals.length&&intervals.at(-1).exit===null;
   if(!live&&a.alert)intervals.push({trigger:day,end:day,days:0,exit:null,onset:{early:a.early,recent:a.late,mean:a.m}});
   if(a.alert){intervals.at(-1).days++;intervals.at(-1).end=day;}
   if(live&&!a.alert){const z=intervals.at(-1);z.exit=day;z.onExit={state:a.state,early:a.early,recent:a.late,mean:a.m};}
   return {id:e.id,state:a.state,status:e.status,ic:e.ic,alert:a.alert,warning:a.reasons.join('|')};
  });
  const logs=L.trialLedger.entries.filter(z=>z.lastObservationDay===day);
  const stage=states.some(x=>x.alert)?'paused-shadow-decay':states.every(x=>x.state==='观察')?'shadow-recovered':'paused-shadow-cooldown';
  assert.equal(logs.length,r.shadowTrial.inspectedTrial?2:1);
  for(const z of logs){const {fingerprint,...details}=z;assert.equal(fingerprint,hash(JSON.stringify(details)));assert.ok(!z.autoPromotion&&!z.productionWeightsChanged&&!z.canTrade&&!z.productionStrategyChanged);}
  assert.equal(logs[0].status,stage);assert.equal(logs.at(-1).status,r.shadowTrial.status);assert.equal(r.shadowTrial.promoted,0);
  monitor[stage]=(monitor[stage]||0)+1;
  if(logs.length===2){assert.equal(logs[1].status,'shadow-retained');charged.push(day);if(stage==='paused-shadow-decay')masked.push(day);}
  history.push({day,states,stage,display:r.shadowTrial.status,used:r.budget.usedTrials,remaining:r.budget.remainingTrials});
 }
 return {ids,history,details:{fileSha:sha(src),consumerSha:sha(gate),ledger:hash(JSON.stringify(L.trialLedger.entries)),head:L.versionChainHead,monitor,charged,
  inspectedAlongsideDecay:masked,episodes,validObservations:Object.fromEntries(ids.map(k=>[k,ic[k].length])),
  promotions:L.approvedPromotions,productionWeightsChanged:L.productionWeightsChanged,recovery:L.recoveryDrill,budget:L.budget}};
}
const A=run(before,'before'),B=run(after,'after');assert.deepEqual(A.ids,B.ids);assert.deepEqual(A.details.charged,B.details.charged);
assert.equal(A.details.consumerSha,B.details.consumerSha);
const n={icReversed:0,effectChanged:0,stateChanged:0,warningChanged:0,alertOnlyBefore:0,alertOnlyAfter:0};
const table=[],changes=[],date={};
for(let i=0;i<A.history.length;i++){
 const a=A.history[i],b=B.history[i],day=a.day;assert.equal(day,b.day);assert.equal(a.used,b.used);assert.equal(a.remaining,b.remaining);
 if(a.stage!==b.stage)changes.push({day,monitorBefore:a.stage,monitorAfter:b.stage});
 for(const [j,s]of a.states.entries()){
  const t=b.states[j];assert.equal(s.id,t.id);assert.equal(s.ic===null,t.ic===null);
  if(s.ic*t.ic<0)n.icReversed++;
  if(s.status!==t.status)n.effectChanged++;if(s.state!==t.state)n.stateChanged++;if(s.warning!==t.warning)n.warningChanged++;
  if(s.alert!==t.alert){n[s.alert?'alertOnlyBefore':'alertOnlyAfter']++;(date[s.id]??=[]).push({day,alertOnly:s.alert?'before':'after'});}
  table.push([day,s.id,s.ic,t.ic,s.status,t.status,s.state,t.state,+s.alert,+t.alert,s.warning,t.warning,a.stage,b.stage,a.display,b.display,a.used,a.remaining].join(','));
 }
}
const csv=['day,factor,icOriginal,icUnique,statusOriginal,statusUnique,stateOriginal,stateUnique,decayOriginal,decayUnique,reasonsOriginal,reasonsUnique,monitorOriginal,monitorUnique,lastRecordOriginal,lastRecordUnique,used,remaining',...table].join('\n')+'\n';
assert.equal(table.length,545);assert.equal(n.icReversed,27);assert.equal(n.effectChanged,16);
const summary={originalPin:'649386b78cd12f41f0698da6368d01a2973d6f23',candidate:'19739e0ab5c7fef6c40ec41002877c2fe1c30e89',source:src,consumer:gate,earlierProposal:sha(path.join(O,'../unique-targets.patch')),wb122:plan.wb122,rows:table.length,csv:hash(csv),n,date,changes,original:A.details,unique:B.details,
 basis:'WB122 fixed 24, 109 reporting days, paired historical diagnostics. Input availability, corporate actions and duplicated forward receipt identity are separate questions. Per-factor threshold crossing is not model recovery, an inspection approval, an executed rollback or a prospective claim.'};
assert.equal(hash(csv),sha(path.join(O,'../dedup-health.csv')));summary.csvEqualPreviouslyRecovered=true;
fs.writeFileSync(path.join(O,'dedup-health.json'),JSON.stringify(summary,null,2)+'\n');console.log({n,changes,date,monitor:A.details.monitor,masked:A.details.inspectedAlongsideDecay});
