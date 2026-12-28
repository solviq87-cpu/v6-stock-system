'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const I=require('../src/core/learning-outcome-integrity');
const now=Date.parse('2026-11-11T16:00:00+08:00');
const bar=date=>({date,open:10,high:11,low:9,close:10.5,volume:100,pct:5});
const feed=()=>({src:'synthetic',adjust:'qfq',receivedAt:now,rows:[bar('2026-11-09'),bar('2026-11-10')]});
test('requires the exact supported next session, finalized complete bars and known basis',()=>{
 const signal={date:'20261109'};assert.equal(I.usableBars(signal,feed(),now).target,'2026-11-10');
 for(const mutate of [k=>k.rows[1].date='2026-11-12',k=>k.rows[1].volume=0,k=>delete k.rows[1].close,k=>k.adjust=null,k=>k.receivedAt=Date.parse('2026-11-10T14:00:00+08:00')]){const k=feed();mutate(k);assert.equal(I.usableBars(signal,k,now),null);}
 assert.equal(I.nextDay('20270104'),'2027-01-05');
 assert.equal(I.nextDay('20280104'),null);
});
test('legacy outcomes remain present but quarantined; current proof must match calendar',()=>{
 const s={date:'20261109',nd:{date:'20261112',hit:true,nextPct:5,maxGain:5,closeGain:2,openGap:0}};
 assert.equal(I.validNext(s),false);assert.equal(s.nd.hit,true);
 s.nd.date='20261110';s.nd.integrity={version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'};assert.equal(I.validNext(s),true);
});
test('status distinguishes invalid legacy from pending, void and hindsight',()=>{
 const s=[{type:'trend',date:'20261109',nd:{date:'20261112'}},{type:'trend',date:'20261109'}, {type:'trend',void:true},{type:'trend',resolved:{mode:'历史回测'}},{type:'zt'}];
 assert.deepEqual(I.status(s,{state:'idle'}).counts,{total:5,pending:1,matured:0,live:2,backtest:1,posthoc:1,void:1,invalid:1,malformed:0});
});
test('push multiplier excludes invalid, historical, posthoc and missing values and requires 10 valid',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),code=src.slice(src.indexOf('function pushLearnStats()'),src.indexOf('function pushIntensityOf('));
 const mk=(pct,extra={})=>({date:'20261109',type:'trend',code:'600000',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},nextPct:pct,maxGain:1,closeGain:1,openGap:0,hit:false},...extra});
 const signals=[mk(1),...Array.from({length:9},()=>mk(null)),...Array.from({length:10},()=>mk(9,{resolved:{mode:'历史回测'}}))];
 const context={S:{learn:{signals}},A:{limitPctOf:()=>10},LearningIntegrity:I,isLiveSample:s=>s.resolved?.mode!=='历史回测',_pushLearnCache:{t:0,map:{}}};
 vm.runInNewContext(code+';globalThis.run=pushLearnStats',context);let r=context.run().trend;assert.equal(r.n,1);assert.equal(r.mult,1);
 context.S.learn.signals=Array.from({length:9},()=>mk(-10));context._pushLearnCache.t=0;r=context.run().trend;assert.equal(r.n,9);assert.equal(r.mult,1);
});
test('real next-day function preserves a legacy result and only replaces it with a verified session',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),code=src.slice(src.indexOf('function resolveNextDay('),src.indexOf('// 用K线回验信号'));
 const clock={usableBars:(s,k)=>I.usableBars(s,k,now),validNext:I.validNext};
 const ctx={LearningIntegrity:clock,A:{isLimitUp:()=>false,isOneLineBoard:()=>false},HIT_THR:3};
 vm.runInNewContext(code+';globalThis.run=resolveNextDay',ctx);
 const old={date:'20261112',hit:true},signal={date:'20261109',code:'600000',nd:old};
 const gap=feed();gap.rows[1].date='2026-11-12';assert.equal(ctx.run(signal,gap),false);assert.equal(signal.nd,old);
 assert.equal(ctx.run(signal,feed()),true);assert.equal(signal.ndLegacy,old);assert.equal(signal.nd.date,'20261110');assert.equal(I.validNext(signal),true);assert.equal(ctx.run(signal,feed()),false);
});
test('shared operation prevents concurrent manual and automatic runs and reports failed save',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),start=src.indexOf('let learningOperation = '),end=src.indexOf('// ── 全A股走势自主学习引擎',start),code=src.slice(start,end);
 let release;const task=new Promise(r=>{release=r});
 const ctx={S:{learn:{signals:[]}},LearningIntegrity:I,LearningSampleAudit:require('../src/core/learning-sample-audit'),isLiveSample:()=>true,seedLearnFromHistoryImpl:()=>task,resolveSignalsDeepImpl:async()=>{throw Error('sensitive path');}};
 vm.runInNewContext(code+';globalThis.seed=seedLearnFromHistory;globalThis.force=resolveSignalsDeep;globalThis.status=learningStatus',ctx);
 const first=ctx.seed();await assert.rejects(ctx.force(),{code:'LEARNING_BUSY'});release({added:0});await first;
 await assert.rejects(ctx.force(),/sensitive path/);const status=ctx.status();assert.equal(status.operation.state,'failed');assert.equal(status.operation.error,'学习任务未完成，请稍后重试');assert.ok(!JSON.stringify(status).includes('sensitive path'));
});
test('auction completion requires the actual session, finite values and both booleans',()=>{
 const s={type:'auczt',date:'20261109',resolved:{}};assert.equal(I.hasOutcome(s),false);
 s.resolved={date:'20261110',nextPct:1,maxGain:2,hit:false,limitUp:false};assert.equal(I.hasOutcome(s),false);
 s.resolved.date='20261109';assert.equal(I.hasOutcome(s),true);s.resolved.hit=null;assert.equal(I.hasOutcome(s),false);
 const bad=I.status([null,{type:'__proto__',date:'20261109'}, {type:'auczt',date:'20261109',resolved:{}}],{});
 assert.equal(bad.counts.malformed,1);assert.equal(bad.counts.invalid,1);assert.equal(bad.byType.__proto__.pending,1);
});
test('real auction repair preserves malformed old data and uses final same-day bar',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),code=src.slice(src.indexOf('function resolveWithKline('),src.indexOf('// ⚠️ 口径分离'));
 class FakeDate extends Date {constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}getHours(){return 16;}getMinutes(){return 0;}}
 const ctx={Date:FakeDate,LearningIntegrity:I,normDate:d=>String(d||'').replace(/-/g,''),A:{isLimitUp:()=>false},HIT_THR:3};vm.runInNewContext(code+';globalThis.run=resolveWithKline',ctx);
 const old={date:'20261109'},sig={type:'auczt',date:'20261109',price:10,code:'600000',resolved:old};
 assert.equal(ctx.run(sig,feed()),true);assert.equal(sig.resolvedLegacy,old);assert.equal(I.validSameDay(sig),true);
});
test('deep receipt counts actual successful fetches, not requested codes',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),code=src.slice(src.indexOf('async function resolveSignalsDeepImpl('),src.indexOf('// One shared lock'));
 const sigs=[{code:'600000'},{code:'600001'}],klines=new Map();
 const ctx={S:{learn:{signals:sigs},klines},LearningIntegrity:{hasOutcome:()=>false,dueForDeepReview:()=>true},
 KLINE_CACHE:__dirname,require:require('node:module').createRequire(require.resolve('../server.js')),resolveWithKline:()=>false,resolveNextDay:()=>false,
 em:{pool:async(codes,fn)=>Promise.all(codes.map(fn)),fetchKline:async code=>code==='600000'?{rows:[{}]}:null},klineSet:(c,k)=>klines.set(c,k)};
 vm.runInNewContext(code+';globalThis.run=resolveSignalsDeepImpl',ctx);const r=await ctx.run(2);assert.equal(r.attempted,2);assert.equal(r.fetched,1);assert.equal(r.pending,2);
});
test('valid timing does not invent missing event outcomes or erase quality diagnostics',()=>{
 const signal={date:'20261109',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},nextPct:1,maxGain:4,closeGain:1,openGap:0,quality:'fake'}};
 assert.equal(I.temporalNext(signal),true);assert.equal(I.validNext(signal),false);assert.equal(I.hasOutcome(signal),false);
});

test('declared wrong security, invalid receipt and retracted bars remain unavailable for original learning',()=>{
 const signal={date:'20261109',code:'600000'};
 for(const patch of [{code:'600001'},{symbol:'600001'},{sourceConflict:true},{retracted:true},{final:false},{closed:false},{receivedAt:now+1},{recordedAt:null},{priceBasis:'unadjusted'},{corporateAction:true}]){
  const k=feed();Object.assign(k.rows[1],patch);assert.equal(I.usableBars(signal,k,now),null,JSON.stringify(patch));
 }
 const valid=feed();Object.assign(valid.rows[1],{code:'600000',receivedAt:now,final:true,priceBasis:'qfq'});assert.equal(I.usableBars(signal,valid,now).target,'2026-11-10');
 const foreign=feed();foreign.code='600001';assert.equal(I.usableBars(signal,foreign,now),null);
});
test('explicitly invalid original learning labels are quarantined without changing the original values',()=>{
 const s={date:'20261109',type:'trend',code:'600000',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},nextPct:5,maxGain:5,closeGain:2,openGap:0,hit:true,sourceConflict:true}};
 const old=JSON.stringify(s);assert.equal(I.validNext(s),false);
 const r=I.status([s],{});assert.equal(r.counts.invalid,1);assert.equal(r.evidenceReview.invalidRetainedLabels,1);assert.equal(r.evidenceReview.autoPromotionApproved,false);assert.equal(JSON.stringify(s),old);
});

test('actual auction resolver rejects duplicate, foreign, unclosed or explicitly disqualified original history',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8'),code=src.slice(src.indexOf('function resolveWithKline('),src.indexOf('// ⚠️ 口径分离'));
 class FakeDate extends Date{constructor(...a){super(...(a.length?a:[now]));}static now(){return now;}getHours(){return 16;}getMinutes(){return 0;}}
 const resolve=vm.runInNewContext(code+'\nresolveWithKline',{Date:FakeDate,LearningIntegrity:I,normDate:d=>String(d||'').replace(/-/g,''),A:{isLimitUp:()=>false},HIT_THR:3});
 const cases=[
  k=>k.sourceConflict=true,k=>k.code='600001',k=>k.adjust=null,k=>delete k.src,
  k=>k.rows.push({...k.rows[0]}),k=>k.rows[0].code='600001',k=>k.rows[0].receivedAt=now+1,
  k=>k.rows[0].priceBasis='unadjusted',k=>k.rows[0].recordedAt=null,k=>k.evidenceStatus='conflicting'
 ];
 for(const mutate of cases){
  const k=feed(),old={date:'20261110',hit:true},s={type:'auczt',date:'20261109',price:10,code:'600000',resolved:old};
  mutate(k);const before=JSON.stringify(s);
  assert.equal(I.usableSameDayBar(s,k,now),null);assert.equal(resolve(s,k),false);
  assert.equal(s.resolved,old);assert.equal(JSON.stringify(s),before);
 }
 const k=feed(),s={type:'auczt',date:'20261109',price:10,code:'600000'};
 assert.equal(I.usableSameDayBar(s,k,now),k.rows[0]);assert.equal(resolve(s,k),true);assert.equal(I.validSameDay(s),true);
});


test('B22 original auction, next-day and archived label evidence preserve ambiguous conflicts without rewriting failures',()=>{
 const signal={date:'20261109',type:'trend',code:'600000',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},nextPct:-5,maxGain:1,closeGain:-5,openGap:0,hit:false}};
 const auction={date:'20261109',type:'auczt',code:'600000',resolved:{date:'20261109',nextPct:-5,maxGain:1,hit:false,limitUp:false}};
 assert.equal(I.validNext(signal),true);assert.equal(I.validSameDay(auction),true);
 const variants=['sourceConflict','quoteSourceConflict','conflict'].flatMap(k=>[true,null,0,'false'].map(v=>({[k]:v}))).concat([{quoteStatus:'conflict'}]);
 for(const patch of variants){
  for(const scope of ['signal','feed','base','target','quality']){
   const s=structuredClone(signal),k=feed();
   const row=scope==='signal'?s:scope==='feed'?k:scope==='base'?k.rows[0]:scope==='target'?k.rows[1]:(k.rows[0].quality={});
   Object.assign(row,patch);const before=structuredClone([s,k]);
   assert.equal(I.usableBars(s,k,now),null);
   if(scope!=='target')assert.equal(I.usableSameDayBar(s,k,now),null);
   assert.deepEqual([s,k],before);
  }
  for(const scope of ['signal','label','integrity','quality']){
   const s=structuredClone(signal),a=structuredClone(auction);
   Object.assign(scope==='signal'?s:scope==='label'?s.nd:scope==='integrity'?s.nd.integrity:(s.nd.quality={}),patch);
   Object.assign(scope==='signal'?a:scope==='label'?a.resolved:scope==='integrity'?(a.resolved.integrity={}):(a.resolved.quality={}),patch);
   const old=structuredClone([s,a]);assert.equal(I.validNext(s),false);assert.equal(I.validSameDay(a),false);
   assert.equal(I.status([s,a],{}).counts.invalid,2);assert.deepEqual([s,a],old);
  }
 }
 for(const patch of [{complete:false},{firstKnownAt:now+1},{sourceTimestamp:now+1},{observedAt:now+1},{sourceTimestamp:now,knownAt:now-1000},{recordedAt:now-1000,receivedAt:now}]) {
  const k=feed();Object.assign(k.rows[1],patch);assert.equal(I.usableBars(signal,k,now),null);
 }
 for(const k of [feed(),feed()]){for(const row of [k,...k.rows])for(const key of ['sourceConflict','quoteSourceConflict','conflict'])row[key]=false;assert.equal(I.usableBars(signal,k,now).target,'2026-11-10');}
 const conflicting={...signal,symbol:'600001'};assert.equal(I.usableBars(conflicting,feed(),now),null);assert.equal(I.validNext(conflicting),false);
});


test('B22 timestamp-only withdrawals invalidate original labels and keep all loss, missing and withdrawn records',()=>{
 const negative={date:'20261109',type:'trend',code:'600000',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},nextPct:-5,maxGain:1,closeGain:-5,openGap:0,hit:false}};
 const auction={date:'20261109',type:'auczt',code:'600000',resolved:{date:'20261109',nextPct:-5,maxGain:1,hit:false,limitUp:false}};
 for(const location of ['signal','label','integrity','quality','feed']){
  const a=structuredClone(negative),b=structuredClone(auction);
  for(const s of [a,b]){
   const label=s.nd||s.resolved;
   const row=location==='signal'?s:location==='label'?label:location==='integrity'?(label.integrity||= {}):location==='quality'?(label.quality={}):(label.feed={});
   row.withdrawnAt=now;
  }
  const signals=[structuredClone(negative),{date:'20261109',type:'trend',code:'600001'},a,b],before=structuredClone(signals),r=I.status(signals,{});
  assert.equal(I.validNext(a),false,location);assert.equal(I.validSameDay(b),false,location);
  assert.equal(r.counts.total,4);assert.equal(r.counts.matured,1);assert.equal(r.counts.pending,1);assert.equal(r.counts.invalid,2);
  assert.deepEqual(signals,before);assert.equal(r.evidenceReview.autoPromotionApproved,false);
 }
 for(const location of ['feed','base','target','quality']){
  const k=feed(),row=location==='feed'?k:location==='base'?k.rows[0]:location==='target'?k.rows[1]:(k.rows[0].quality={});row.withdrawnAt=now;
  const before=structuredClone(k);assert.equal(I.usableBars(negative,k,now),null,location);assert.deepEqual(k,before);
 }
});

test('historical seeding keeps failed writes retryable and does not count the same session twice',async()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const body=src.slice(src.indexOf('function resolveNextDay('),src.indexOf('\n}',src.indexOf('function resolveNextDay('))+2)+'\n'+src.slice(src.indexOf('async function seedLearnFromHistoryImpl'),src.indexOf('async function resolveSignalsDeepImpl'));
 const stock={...feed(),name:'test',rows:Array.from({length:10},(_,i)=>bar('2026-10-'+(10+i))).concat(feed().rows)};
 stock.rows[10].pct=10;
 const saved={signals:[]}, S={learn:saved,klines:new Map(Array.from({length:50},(_,i)=>[String(600000+i),stock]))};
 let ok=false,writes=0;
 const ctx={S,LEARN_SIGNAL_LIMIT:2600,Date:{now:()=>now},A:{isLimitUp:(_code,_name,pct)=>pct===10,isOneLineBoard:()=>false},LearningIntegrity:I,
   normDate:v=>v,HIT_THR:3,pruneSignals(){},recomputeBuckets(options){assert.equal(options.historyOnly,true);},saveLearn(){writes++;return ok;}};
 vm.runInNewContext(body+';globalThis.seed=seedLearnFromHistoryImpl',ctx);
 await assert.rejects(ctx.seed(),/保存失败/);
 assert.equal(S.learn,saved);assert.equal(saved.signals.length,0);
 ok=true;
 assert.equal((await ctx.seed()).added,50);
 assert.equal((await ctx.seed()).added,0);
 assert.equal(writes,2);
 assert.equal(S.learn.signals.length,50);
 ctx.LEARN_SIGNAL_LIMIT=50;
 assert.equal((await ctx.seed()).capacityReached,true);
 assert.equal(writes,2);
});

test('reviewed outcomes publish exactly once after save, retaining concurrent signals and refusing removed inputs',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=src.indexOf('function publishReviewedSignals('),end=src.indexOf('function resolveSignals()',start);
 const original={code:'002077'},addition={code:'600519'},review={...original,nd:{hit:true}};
 const state={signals:[original,addition],scoreThreshold:75},events=[];
 const ctx={S:{learn:state},_empCache:{t:1},uniqueMaturedLearning:()=>ctx.S.learn.signals.filter(s=>s.nd).length,
  recomputeBuckets({record}){ctx.S.learn.scoreThreshold=76;record('outcome');},
  saveLearn(){events.push('save');return false;},noteLearnChange:k=>events.push(k),
  invalidatePushLearnCache(){events.push('invalidate');},similarSelfOptimize(){events.push('adjust');}};
 vm.runInNewContext(src.slice(start,end),ctx);
 const run=()=>ctx.publishReviewedSignals([original],[review]);
 assert.throws(run,/保存失败/);
 assert.equal(ctx.S.learn,state);assert.equal(state.scoreThreshold,75);
 assert.equal(ctx._empCache.t,1);assert.deepEqual(events,['save']);
 ctx.saveLearn=()=>{events.push('saved');return true;};
 assert.equal(run(),true);
 assert.equal(ctx.S.learn.signals[1],addition);
 assert.deepEqual(events,['save','saved','invalidate','outcome','adjust']);
 assert.throws(run,/原始样本已变化/);
 assert.equal(events.length,5);
});

test('retained same-day and next-session labels wait for both finality and original receipt',()=>{
 const date='2026-11-10',close=Date.parse(date+'T15:10:00+08:00');
 const result={date,nextPct:0,maxGain:1,closeGain:0,openGap:null,hit:false,limitUp:false};
 for(const same of [true,false]){
  const outcome=structuredClone(result);
  outcome.integrity={version:'calendar-final-ohlcv-v1',targetDate:date};
  const row=same?{type:'auczt',date,resolved:outcome}:{type:'trendsig',date:'20261109',nd:outcome};
  const check=(at,state)=>{
   assert.equal(I.statusCategory(row,at),state);
   assert.equal(I.hasOutcome(row,at),state==='matured');
   assert.equal(I.outcomeWindow(row,same,at),state);
  };
  check(close-1,'pending');check(close,'matured');
  outcome.integrity.receivedAt=close+20000;
  check(close,'pending');check(close+20000,'matured');
  outcome.knownAt=close+50000;
  check(close+30000,'pending');check(close+50000,'matured');
  outcome.integrity.receivedAt=close-1;
  check(close+50000,'invalid');
  outcome.integrity.receivedAt='bad';
  check(close+50000,'invalid');
 }
});

test('next-morning auction retry uses the original final bar and keeps its receipt time',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const body=src.slice(src.indexOf('function resolveWithKline('),src.indexOf('// ⚠️ 口径分离'));
 const readAt=Date.parse('2026-11-10T09:45:00+08:00');
 class Morning extends Date{static now(){return readAt}getHours(){return 9}getMinutes(){return 45}}
 const resolve=vm.runInNewContext(body+'\nresolveWithKline',{Date:Morning,LearningIntegrity:I,
  normDate:d=>String(d).replace(/-/g,''),A:{isLimitUp:()=>false},HIT_THR:3});
 const s={date:'20261109',code:'600000',price:10,type:'auczt'};
 const history=feed();
 history.receivedAt=Date.parse('2026-11-09T16:00:00+08:00');
 history.rows[1].high=20;
 assert.equal(resolve(s,history),true);
 assert.equal(s.resolved.date,'20261109');
 assert.equal(s.resolved.maxGain,10);
 assert.equal(s.resolved.integrity.receivedAt,history.receivedAt);
 assert.equal(I.validSameDay(s,history.receivedAt-1),false);
 assert.equal(I.validSameDay(s,readAt),true);
 assert.equal(resolve(s,history),false);
});
