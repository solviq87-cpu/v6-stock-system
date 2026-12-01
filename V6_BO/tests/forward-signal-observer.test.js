'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');const {freezeCohort:freeze,evaluateForward:evaluate}=require('../src/core/forward-signal-observer');
const now=Date.parse('2026-11-06T09:00:00Z');const at=d=>Date.parse(d+'T16:00:00+08:00');
function fixture(end=65){const calendar=[];for(let ms=Date.parse('2026-01-05T00:00:00Z');calendar.length<70;ms+=86400000){const d=new Date(ms);if(d.getUTCDay()!==0&&d.getUTCDay()!==6)calendar.push(d.toISOString().slice(0,10));}const feed={source:'fixture',provider:'test-feed',datasetId:'price-series',priceBasis:'unadjusted'};const signal={signalId:'signal-1',symbol:'600519',system:'fourteen',cohort:'selected',signalDate:calendar[0],signalAt:at(calendar[0]),baselineClose:100,provenance:'explicit synthetic test'};const market={schemaVersion:1,feed,asOf:calendar[end],observedAt:at(calendar[end]),calendar,stocks:[{symbol:'600519',corporateActions:[],bars:calendar.slice(0,end+1).map((date,i)=>({date,close:100+i,volume:1000,suspended:false}))}]};return {input:{schemaVersion:1,feed,signals:[signal]},market,calendar};}
function cohort(x){return freeze(x.input,{now:at(x.calendar[6])});}
test('separate IDs retain repeated stock signals and observations never claim execution returns',()=>{const x=fixture();x.input.signals.push({...x.input.signals[0],signalId:'signal-2',signalDate:x.calendar[5],signalAt:at(x.calendar[5]),baselineClose:105});const r=evaluate(cohort(x),x.market,{now});assert.equal(r.records.length,2);assert.equal(r.records[0].windows[3].targetDate,x.calendar[60]);assert.ok(Math.abs(r.records[0].windows[3].priceReturnPct-60)<1e-8);assert.equal(r.executionSimulated,false);assert.equal(r.canTrade,false);assert.notEqual(r.records[0].windows[0].targetDate,r.records[1].windows[0].targetDate);});
test('unmatured horizons remain pending and are excluded from group averages',()=>{const x=fixture(5),r=evaluate(cohort(x),x.market,{now});assert.equal(r.records[0].windows[0].status,'observed');assert.equal(r.records[0].windows[2].status,'pending');assert.equal(r.groups[0].windows[2].meanPriceReturnPct,null);assert.equal(r.groups[0].windows[2].observedCount,0);assert.equal(r.groups[0].windows[2].unobservedCount,1);});
test('incomplete declared calendar does not invent horizon dates',()=>{const x=fixture(5);x.market.calendar=x.calendar.slice(0,6);const r=evaluate(cohort(x),x.market,{now});assert.equal(r.records[0].windows[3].status,'calendar-incomplete');assert.equal(r.records[0].windows[3].targetDate,null);});
test('missing or suspended target does not shift horizon to a later convenient bar',()=>{for(const missing of [true,false]){const x=fixture();if(missing)x.market.stocks[0].bars.splice(5,1);else x.market.stocks[0].bars[5].suspended=true;const r=evaluate(cohort(x),x.market,{now});assert.equal(r.records[0].windows[1].status,'missing-or-suspended');assert.equal(r.records[0].windows[1].priceReturnPct,null);assert.equal(r.records[0].windows[1].targetDate,x.calendar[5]);}});
test('corporate actions block unadjusted price return rather than presenting a fake loss',()=>{const x=fixture();x.market.stocks[0].corporateActions=[x.calendar[3]];const r=evaluate(cohort(x),x.market,{now});assert.equal(r.records[0].windows[0].status,'observed');assert.equal(r.records[0].windows[1].status,'corporate-action-unresolved');});
test('frozen provenance, baseline and feed cannot silently change',()=>{const x=fixture(),c=cohort(x);c.signals[0].baselineClose=1;assert.throws(()=>evaluate(c,x.market,{now}),/指纹/);const y=fixture();y.market.stocks[0].bars[0].close=99;assert.throws(()=>evaluate(cohort(y),y.market,{now}),/基准/);const z=fixture();z.market.feed={...z.market.feed,provider:'other'};assert.throws(()=>evaluate(cohort(z),z.market,{now}),/来源/);});
test('future bars, pre-close or future snapshots and premature signal timestamps reject',()=>{for(const clock of [NaN,Infinity,-1]){const q=fixture();assert.throws(()=>evaluate(cohort(q),q.market,{now:clock}),/时钟/);}const x=fixture();x.market.asOf=x.calendar[60];assert.throws(()=>evaluate(cohort(x),x.market,{now}),/未来/);const y=fixture();y.market.observedAt=at(y.market.asOf)-1;assert.throws(()=>evaluate(cohort(y),y.market,{now}),/时点/);const z=fixture();z.input.signals[0].signalAt=at(z.calendar[0])-1;assert.throws(()=>cohort(z),/时间/);const a=fixture();a.market.observedAt=now+1;assert.throws(()=>evaluate(cohort(a),a.market,{now}),/时点/);});
test('signal IDs are unique but separate strategy cohorts remain independent',()=>{const x=fixture();x.input.signals.push({...x.input.signals[0]});assert.throws(()=>cohort(x),/ID/);x.input.signals[1].signalId='manual-1';x.input.signals[1].system='manual';const r=evaluate(cohort(x),x.market,{now});assert.equal(r.groups.length,2);assert.ok(r.groups.every(g=>g.signalCount===1));});
test('real CLI freezes and evaluates to new files, refuses overwrites and reports pending without account changes',t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'forward-signal-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const x=fixture(5),input=path.join(dir,'in.json'),market=path.join(dir,'market.json'),frozen=path.join(dir,'cohort.json'),out=path.join(dir,'report.json'),script=path.resolve(__dirname,'../scripts/forward-signals.js');fs.writeFileSync(input,JSON.stringify(x.input));fs.writeFileSync(market,JSON.stringify(x.market));const run=args=>spawnSync(process.execPath,[script,...args],{encoding:'utf8'});assert.equal(run(['freeze',input,frozen]).status,0);const before=fs.readFileSync(frozen);assert.match(JSON.parse(before).signals[0].observationProtocol,/^[0-9a-f]{64}$/);assert.equal(run(['freeze',input,frozen]).status,1);assert.deepEqual(fs.readFileSync(frozen),before);assert.equal(run(['evaluate',frozen,market,out]).status,0);const saved=fs.readFileSync(out);assert.equal(JSON.parse(saved).records[0].windows[3].status,'pending');assert.equal(run(['evaluate',frozen,market,out]).status,1);assert.deepEqual(fs.readFileSync(out),saved);});

test('numeric security identities never enter a frozen cohort or market lookup',()=>{
 const x=fixture();x.input.signals[0].symbol=600519;assert.throws(()=>cohort(x),/ID/);
 const y=fixture();y.market.stocks[0].symbol=600519;assert.throws(()=>evaluate(cohort(y),y.market,{now}),/股票/);
});
test('a late signal cannot observe a target close at or before its original signal instant',()=>{
 for(const delta of [0,1000]){const x=fixture();x.input.signals[0].signalAt=at(x.calendar[1])+delta;
  assert.throws(()=>evaluate(cohort(x),x.market,{now}),/倒填观察/);}
});
test('finite positive prices must not generate infinite or rounded total-loss observations',()=>{
 for(const [base,target] of [[Number.MIN_VALUE,Number.MAX_VALUE],[Number.MAX_VALUE,Number.MIN_VALUE]]){
  const x=fixture();x.input.signals[0].baselineClose=base;x.market.stocks[0].bars[0].close=base;
  x.market.stocks[0].bars[1].close=target;
  assert.throws(()=>evaluate(cohort(x),x.market,{now}),/有限数值范围/);
 }
});
test('finite large observations cannot overflow the group mean',()=>{
 const x=fixture(5);x.input.signals[0].baselineClose=1;x.market.stocks[0].bars[0].close=1;
 x.market.stocks[0].bars[1].close=1e306;
 x.input.signals.push({...x.input.signals[0],signalId:'another'});
 const r=evaluate(cohort(x),x.market,{now});
 assert.ok(Number.isFinite(r.groups[0].windows[0].meanPriceReturnPct));
 assert.equal(r.groups[0].windows[0].meanPriceReturnPct,r.records[0].windows[0].priceReturnPct);
});

test('forward protocol stays bound to the original freeze and late reconstruction never enters preregistered observations',()=>{
 const {auditForwardRules}=require('../src/core/forward-rule-audit');
 const {FORWARD_PROTOCOL_HASH}=require('../src/core/forward-signal-observer');
 const x=fixture(5),signal=x.input.signals[0];
 const early=freeze(x.input,{now:signal.signalAt,recordProtocol:true});
 assert.match(early.signals[0].observationProtocol,/^[a-f0-9]{64}$/);
 assert.equal(early.signals[0].observationProtocol,FORWARD_PROTOCOL_HASH);
 const report=evaluate(early,x.market,{now});
 const windows=auditForwardRules(report).groups[0].windows;
 assert.equal(windows[1].preregistered.observedCount,1);
 assert.ok(Math.abs(windows[1].preregistered.averagePriceReturnPct-5)<1e-8);
 assert.equal(windows[2].preregistered.awaitingCount,1);
 assert.equal(windows[3].preregistered.averagePriceReturnPct,null);
 const late=freeze(x.input,{now:at(x.calendar[1]),recordProtocol:true});
 const old=auditForwardRules(evaluate(late,x.market,{now})).groups[0].windows[1];
 assert.equal(old.observedCount,1);assert.equal(old.preregistered.lateOrUnverifiableCount,1);
 assert.equal(old.preregistered.averagePriceReturnPct,null);
 const legacy=freeze(x.input,{now:signal.signalAt});
 assert.equal(Object.hasOwn(legacy.signals[0],'observationProtocol'),false);
 assert.equal(Object.hasOwn(auditForwardRules(evaluate(legacy,x.market,{now})).groups[0].windows[0],'preregistered'),false);
});
