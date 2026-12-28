'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {compare}=require('./monitor.cjs');
const sample=require('../../../docs/validation/fayo-c/shadow/monitor.json');
const run=days=>compare(days,['a','b'],{a:1,b:1},{a:.5,b:1.5});
const days=sample.raw.byDay.slice(0,15).map(({day},i)=>({day,baseline:0,shadow:i<5?-.10:.10}));
test('STR13 controlled loss and two independent recovery blocks',()=>{
  const {events,byDay}=run(days);
  assert.deepEqual(events.map(e=>e.day),[days[4].day,days[14].day]);
  assert.ok(byDay[13].cooldown);
  assert.equal(byDay[14].cooldown,null);
  for(const e of events){
    const status=e.decay??e.recovery;
    assert.equal(status.productionWeightsChanged,false);
    assert.equal(status.canTrade,false);
  }
});
test('53.e missing or duplicate days cannot clear quarantine',()=>{
  const broken=structuredClone(days);
  broken[7].shadow=broken[7].baseline=null;
  assert.equal(run(broken).lastCooldown,days[4].day);
  broken[7]=broken[6];
  assert.throws(()=>run(broken),/严格递增/);
});
test('09.p dated inputs and frozen paired denominator, no completed forward trial',()=>{
  assert.equal(sample.raw.byDay.length,108);
  const names=Object.keys(sample.weights);
  for(const arm of [sample.raw,sample.sensitivity]){
    assert.deepEqual(arm,compare(arm.byDay,names,Object.fromEntries(names.map(id=>[id,1])),sample.weights));
    for(const r of arm.byDay){
      assert.ok(r.day>r.signal);
      assert.equal(r.baseline===null,r.shadow===null);
      assert.equal(r.shadow===null,arm===sample.sensitivity&&r.action);
    }
  }
  assert.equal(sample.forwardDaysAdded,0);
  for(const window of Object.values(sample.windows)){
    assert.equal(window.observed+window.calendarIncomplete,456);
    assert.ok(window.crossAction<=window.observed);
  }
});
