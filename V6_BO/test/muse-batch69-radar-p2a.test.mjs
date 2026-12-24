import test from 'node:test';import assert from 'node:assert/strict';
import {radarEvents} from '../public/nova/takeover-03.mjs';
import {dispatchBinding} from '../public/nova/muse-wiring-runtime.mjs';
import {fieldView,diagView,stateView} from '../public/nova/muse-wiring-batch13.mjs';
import {validateFieldSet} from '../public/nova/muse-wiring-field-semantics.mjs';
import {poolBoard} from '../public/nova/muse-wiring-shell.mjs';
const NOW=1797600000000;
test('radar21 args不得绕语义',()=>{
  for(const id of ['16.a','R21','R23']){const r=dispatchBinding(id,{},[[{code:'600000',type:'x',at:NOW}],NOW]);
    assert.notEqual(r.state,'executed',id);assert.equal(r.ok,false,id);}
});
test('radarEvents时钟规范化冲突标量',()=>{
  assert.deepEqual(radarEvents([{code:'600000',type:'x',at:NOW}],NaN),[]);
  assert.deepEqual(radarEvents([{code:'600000',type:'x',at:-5}],NOW),[]);
  const r=radarEvents([{code:'600000',type:' Speed ',at:NOW,severity:'low'},
    {code:'600000',type:'speed',at:NOW,severity:'critical'},
    {code:'600000',type:'speed',at:NOW,ruleVersion:'v2',severity:{x:1}},
    {code:'600000',type:'future',at:NOW+86400000}],NOW);
  assert.equal(r.length,3);assert.equal(r[0].freshness,'fresh');
  assert.equal(r.at(-1).freshness,'future');
  assert.ok(r.some(e=>e.conflict));assert.ok(r.every(e=>e.severity==null||typeof e.severity!=='object'));
});
test('P2A fieldView数组标量逐值',()=>{
  const spec=[{id:'FD024',method:'GET',route:'/api/kline',path:'rows[].volume',label:'v'}];
  assert.equal(fieldView({rows:[{volume:100},{volume:200}]},spec)[0].state,'ok');
  assert.equal(fieldView({rows:[{volume:100},{volume:'x'}]},spec)[0].state,'invalid');
  assert.equal(fieldView({rows:[]},spec)[0].state,'missing');
});
test('P2A diag/state规格与YYYYMMDD',()=>{
  assert.ok(diagView({ok:true}).rows.some(r=>r.id==='ok'));
  const sv=stateView({snapshotDay:'20261218',marketClock:{day:'2026-12-18'},dashboard:{observedAt:'2026-12-18T10:00:00+08:00'}});
  assert.equal(sv.clockSeparation.stale,false);
});
test('P2A validateFieldSet跨字段',()=>{
  assert.equal(validateFieldSet({snapshotRetained:true},[]).ok,false);
  assert.equal(validateFieldSet({preRate:50},[]).ok,false);
  assert.equal(validateFieldSet({items:[{code:'600000'},{code:'600000'}]},[]).ok,false);
  assert.equal(validateFieldSet({day:'2026-12-18',snapshotDay:'20261217'},[]).ok,false);
});
test('P2A poolBoard元字段透传',()=>{
  const pb=poolBoard({'/api/state':{marketClock:{day:'2026-12-18'},snapshotDay:'20261218'},
    '/api/quant-picks':{items:[{code:'600000'}],count:1,boardFallback:true,snapshotDay:'20261218'}},'edit',{expectDay:'2026-12-18'});
  const q=pb.find(x=>x.source==='/api/quant-picks');
  assert.equal(q.meta.boardFallback,true);assert.equal(q.meta.reportedCount,1);
  assert.match(q.label,/板块兜底/);
});
