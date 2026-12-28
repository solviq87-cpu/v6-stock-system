'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),Module=require('node:module');
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
const id=require.resolve('../src/core/learning-profile-registry');
const dates=Array.from({length:110},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const timestamp=(i,h='15:05:00')=>dates[i]+'T'+h+'+08:00';
function fixture(){
 const input={schemaVersion:1,source:'simulated',provider:'synthetic-test',version:'fixture',asOf:dates.at(-1),decisionAt:timestamp(109,'16:00:00'),stocks:[{symbol:'600001',bars:dates.map((date,i)=>({date,knownAt:timestamp(i),open:10,close:10,high:11,low:9,volume:1000}))}],
  tradingCalendar:{schemaVersion:1,exchange:'SSE',source:'test-all-days-open',from:dates[0],to:dates.at(-1),sessions:dates.map(date=>({date,open:true}))},simulation:{initialCash:100000,holdDays:1,feeBps:8,slippageBps:10,sellTaxBps:5}};
 const plan={schemaVersion:1,version:'test-plan',trainEnd:dates[65],validationEnd:dates[87],holdoutEnd:dates[109],gates:{minClosedTrades:3,maxDrawdownPct:10,minReturnPct:0,minExcessReturnPct:0,costStressBps:10},candidates:[{id:'prior4',parameters:{learningConfig:{priorStrength:4}}}]};return {input,plan};
}
function receipt(data){return {asOf:data.asOf,decisionAt:data.decisionAt,canTrade:false,brokerConnected:false,datasetFingerprint:hash(data),learning:{ruleStatus:{rule1:{trained:true}}},simulation:{metrics:{closedTrades:5,maxDrawdownPct:2,returnPct:data.learningConfig.priorStrength===4?3:2},statistics:{}}};}
function setup(t,{score=receipt,market=()=>({status:'observed-unverified',deferLearningUpdate:false,evidenceStatus:'imported-unverified',regime:'not-systemic-selloff',tradeDate:dates[109],observedAt:Date.parse(timestamp(109)),provider:'test'})}={}){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'a26-registry-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const calls=[],validated=[],memberships=[];
 // Real registry, files, hashes and date slicing. The expensive scoring engine,
 // dataset checks, calendar, lock and atomic writer are explicit test fixtures.
 const mock={
  './account-process-lock':{withAccountLock:(_f,fn)=>fn()},
  './market-data-center':{atomicWrite:(f,v)=>{fs.writeFileSync(f+'.tmp',v);fs.renameSync(f+'.tmp',f);}},
  './adaptive-market-lab':{runAdaptiveResearch:data=>{calls.push(structuredClone(data));return score(data);}},
  './market-shock-learning-gate':{assessMarketShock:market},
  './historical-validation':{validateDataset:data=>{validated.push(structuredClone(data));if(data.settlements?.some(e=>e.effectiveDate>data.asOf||Date.parse(e.publishedAt)>Date.parse(e.effectiveDate+'T09:30:00+08:00')))throw Error('fixture rejects late settlement');}},
  './historical-universe':{validateUniverseHistory:rows=>{memberships.push(structuredClone(rows));}},
  './trading-calendar':{createTradingCalendar:()=>({assertDates:()=>true})}
 };
 const withMock=fn=>{const original=Module._load;Module._load=function(name,parent,...rest){return parent?.filename===id&&Object.hasOwn(mock,name)?mock[name]:original.call(this,name,parent,...rest);};try{return fn();}finally{Module._load=original;}};
 delete require.cache[id];const loaded=withMock(()=>require(id));delete require.cache[id];
 const wrap=fn=>(...args)=>withMock(()=>fn(...args));
 const api={validation:wrap(loaded.validation),holdout:wrap(loaded.holdout),createRegistry:root=>Object.fromEntries(Object.entries(withMock(()=>loaded.createRegistry(root))).map(([k,v])=>[k,wrap(v)]))};
 const {input,plan}=fixture();return {api,input,plan,calls,validated,memberships,dir:path.join(root,'registry')};
}
const evaluate=a=>a.api.validation(a.input,a.plan);
const held=a=>a.calls.filter(c=>c.simulation.start>87);
function freshInvalid(t,fn,pattern){const a=setup(t);fn(a);assert.throws(()=>evaluate(a),pattern);assert.equal(a.calls.length,0);}
test('ordinary validation only uses training/validation windows and stress; source is unchanged',t=>{const a=setup(t),before=hash(a.input);const e=evaluate(a);assert.equal(e.selectedId,'prior4');assert.equal(e.holdoutRead,false);assert.equal(a.calls.length,6);assert.equal(held(a).length,0);assert.ok(a.calls.every(c=>c.stocks[0].bars.at(-1).date===c.asOf&&c.tradingCalendar.to===c.asOf&&c.tradingCalendar.sessions.at(-1).date===c.asOf));assert.equal(hash(a.input),before);});
test('frozen source decision clock must be explicit and valid before scoring',t=>{for(const bad of [undefined,'2025-04-20T16:00:00','2025-02-30T16:00:00+08:00','2025-04-20T24:00:00+08:00','2099-01-01T16:00:00+08:00',timestamp(108)])freshInvalid(t,a=>{a.input.decisionAt=bad;},/原决策时点/);});
test('holdout may not advance original same-day decision clock to synthetic 16:00',t=>{const a=setup(t);a.input.decisionAt=timestamp(109,'15:30:00');const e=evaluate(a);const h=a.api.holdout(a.input,a.plan,e);assert.equal(h.eligible,true);assert.ok(held(a).length===4);assert.ok(held(a).every(x=>x.decisionAt===a.input.decisionAt));});
test('native inner split must be a safe integer strictly inside original training window',t=>{for(const splitDay of [-1,1.2,'30',null,65,Infinity])freshInvalid(t,a=>{a.input.nativeEvidence={schemaVersion:1,splitDay};},/splitDay/);});
test('valid native split inside training remains compatible',t=>{const a=setup(t);a.input.nativeEvidence={schemaVersion:1,splitDay:40};assert.equal(evaluate(a).selectedId,'prior4');});
test('late-received sector and weight records are absent from every earlier segment',t=>{const a=setup(t);for(const k of ['sectorEvidence','weightEvidence'])a.input[k]=[{tradeDate:dates[10],knownAt:timestamp(10),id:'known'},{tradeDate:dates[20],knownAt:timestamp(75),id:'late'},{tradeDate:dates[100],knownAt:timestamp(100),id:'holdout'}];evaluate(a);for(const c of a.calls){for(const k of ['sectorEvidence','weightEvidence'])assert.deepEqual(c[k].map(x=>x.id),c.asOf===dates[65]?['known']:['known','late']);}});
test('future settlement record is absent from all earlier phases but full input is validated',t=>{const a=setup(t);a.input.simulation.settlements=[{effectiveDate:dates[20],publishedAt:timestamp(19),id:'known'},{effectiveDate:dates[105],publishedAt:timestamp(104),id:'future'}];const e=evaluate(a);assert.ok(a.validated[0].settlements?.length===2);assert.ok(a.calls.every(c=>c.simulation.settlements.length===1&&c.simulation.settlements[0].id==='known'));a.api.holdout(a.input,a.plan,e);assert.ok(held(a).every(c=>c.simulation.settlements.length===2));});
test('late publication and future effective settlement are rejected before running any phase',t=>{for(const record of [{effectiveDate:dates[20],publishedAt:timestamp(21)},{effectiveDate:'2025-12-30',publishedAt:timestamp(21)}])freshInvalid(t,a=>{a.input.simulation.settlements=[record];},/late settlement/);});
test('membership and security master unavailable at cut cannot enter earlier phase',t=>{const a=setup(t);a.input.simulation.universeHistory=[{from:dates[0],knownAt:timestamp(0),id:'known'},{from:dates[1],knownAt:timestamp(75),id:'late'},{from:dates[2],knownAt:timestamp(2),securityMaster:{availableAt:timestamp(75)},id:'late-master'},{from:dates[99],knownAt:timestamp(90),id:'future'}];evaluate(a);assert.equal(a.memberships[0]?.length,4);for(const c of a.calls)assert.deepEqual(c.simulation.universeHistory.map(x=>x.id),c.asOf===dates[65]?['known']:['known','late','late-master']);});
test('declared membership without visible rows is not replaced by unrestricted membership',t=>{const a=setup(t);a.input.simulation.universeHistory=[{from:dates[99],knownAt:timestamp(98)}];evaluate(a);assert.ok(a.calls.every(c=>Array.isArray(c.simulation.universeHistory)&&c.simulation.universeHistory.length===0));});
test('normalized duplicate parameter vectors under different IDs reject before scoring',t=>freshInvalid(t,a=>{a.plan.candidates.push({id:'same',parameters:{learningConfig:{minimumSamples:20,priorStrength:4},selectionPolicy:{maxIndexWeightPct:3,minUpProbability:.5}}});},/重复候选参数向量/));
test('invalid metric coercions and impossible values cannot yield eligible validation',t=>{for(const patch of [{closedTrades:'5'},{closedTrades:Infinity},{closedTrades:1.5},{maxDrawdownPct:-1},{maxDrawdownPct:101},{returnPct:Infinity},{returnPct:-101}]){const a=setup(t,{score:d=>{const r=receipt(d);Object.assign(r.simulation.metrics,patch);return r;}});assert.throws(()=>evaluate(a),/评分回执/);}});
test('wrong phase, clock or explicit authority in score receipt blocks validation',t=>{for(const patch of [{asOf:dates[109]},{decisionAt:timestamp(109)},{canTrade:true},{brokerConnected:true}]){const a=setup(t,{score:d=>({...receipt(d),...patch})});assert.throws(()=>evaluate(a),/评分回执/);}});
test('truthy nonboolean trained status never qualifies as trained',t=>{const a=setup(t,{score:d=>{const r=receipt(d);r.learning.ruleStatus.rule1.trained='true';return r;}});assert.throws(()=>evaluate(a),/评分回执/);});
test('direct holdout entry rejects forged winner before evaluating held-out days',t=>{const a=setup(t);const e=evaluate(a);e.candidates[0].parameters.learningConfig.priorStrength=100;assert.throws(()=>a.api.holdout(a.input,a.plan,e),/验证结果复算不一致/);assert.equal(held(a).length,0);});
test('direct holdout entry rejects fabricated no-winner and claimed holdout read',t=>{for(const edit of [e=>{e.selectedId=null;},e=>{e.holdoutRead=true;}]){const a=setup(t),e=evaluate(a);edit(e);assert.throws(()=>a.api.holdout(a.input,a.plan,e),/验证结果复算不一致/);assert.equal(held(a).length,0);}});
test('valid direct holdout uses frozen winner and original parameter bounds',t=>{const a=setup(t),e=evaluate(a);const r=a.api.holdout(a.input,a.plan,e);assert.equal(r.eligible,true);assert.equal(r.selectedId,'prior4');assert.equal(held(a).length,4);assert.ok(held(a).every(c=>c.simulation.start===88&&c.simulation.end===109));});
test('failed scoring leaves frozen registry revision and bytes unchanged',t=>{const a=setup(t,{score:d=>({...receipt(d),canTrade:true})}),r=a.api.createRegistry(a.dir);r.freeze(a.input,a.plan);const f=path.join(a.dir,'state.json'),before=fs.readFileSync(f);assert.throws(()=>r.evaluate(1),/评分回执/);assert.deepEqual(fs.readFileSync(f),before);assert.equal(r.status().revision,1);});
test('valid registry retains evaluate/holdout idempotency, replay, promote and rollback',t=>{const a=setup(t),r=a.api.createRegistry(a.dir);a.plan.marketGateMode='required-on-promote';assert.equal(r.freeze(a.input,a.plan).revision,1);assert.equal(r.evaluate(1).evaluation.selectedId,'prior4');let calls=a.calls.length;assert.equal(r.evaluate(2).revision,2);assert.equal(a.calls.length,calls);assert.equal(r.testHoldout(2).holdout.eligible,true);calls=a.calls.length;assert.equal(r.testHoldout(3).revision,3);assert.equal(a.calls.length,calls);assert.equal(r.promote(3,{marketContext:{fixture:true}}).active,'prior4');assert.equal(r.activeProfile(4).canTrade,false);assert.equal(r.verify({replay:true}).verified,true);assert.equal(r.rollback(4).active,'baseline');});
test('each registry operation replays training once before its own holdout, without reusing another call',t=>{
 const a=setup(t),r=a.api.createRegistry(a.dir);
 r.freeze(a.input,a.plan);
 r.evaluate(1);
 for(const replay of [()=>r.testHoldout(2),()=>r.verify({replay:true}),()=>r.promote(3),()=>r.activeProfile(4)]){
  a.calls.length=0;
  replay();
  assert.deepEqual(a.calls.map(c=>c.simulation.end),[65,87,87,65,87,87,109,109,109,109]);
 }
});
