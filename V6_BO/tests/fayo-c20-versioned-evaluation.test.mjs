import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {strategyEvalRows} from '../public/nova/phoenix-business-readouts.mjs';
import {readProducerStrategyEvaluation} from '../public/nova/producer-strategy-evaluation.mjs';
import {PRODUCER_LABELS} from '../public/nova/producer-review-contract.mjs';

// Original persisted worker output. Cloned changes below are rejection controls.
const original=JSON.parse(readFileSync(new URL('../../docs/design/fayo-terminal-20261210/evidence/producer-evidence/original-worker-evaluation.json',import.meta.url)));
const asOf=original.asOf;
const display=(evaluation,cutoff=asOf)=>strategyEvalRows({evaluation,asOf:cutoff,producerReceipt:true});
const groups=rows=>rows.filter(([label])=>label.startsWith('策略评价 · '));
const gross=rows=>groups(rows).filter(([,value])=>value.includes('%（未扣费）'));

test('C20 retains every returned producer, original version, horizon and denominator from the worker',()=>{
 const before=structuredClone(original),expected=readProducerStrategyEvaluation(original,{asOf}),shown=groups(display(original));
 assert.equal(expected.groups.length,35);assert.equal(shown.length,expected.groups.length);
 for(const [i,{raw:g,identity,mean}] of expected.groups.entries()){
  const [title,value]=shown[i];assert.equal(identity,true);
  for(const field of [PRODUCER_LABELS[g.producer],g.strategyVersion,'T+'+g.horizon,g.source,g.originalRuleFingerprint.slice(0,12)])
   assert.ok(title.includes(field),field);
  for(const cell of ['样本 '+g.observed+'/'+g.expectedSamples,'待收盘 '+g.pending,'未知 '+g.unknown,'完整日 '+g.completeDays+'/'+g.selectedDays])
   assert.ok(value.includes(cell),cell);
  if(mean===null)assert.ok(!value.includes('%（未扣费）'));
  else assert.ok(value.includes(mean.toFixed(2)+'%（未扣费）'));
 }
 assert.deepEqual(original,before);
});
test('C20 refuses stale, unbound or authority-claiming producer envelopes without borrowing the worker clock',()=>{
 for(const value of [null,asOf-1,asOf+1]){
  assert.equal(gross(display(original,value)).length,0);
 }
 assert.equal(gross(strategyEvalRows({evaluation:original})).length,0);
 for(const patch of [{mode:undefined},{canTrade:true},{rankingCertified:true},{sourceStatus:'unavailable',status:'source-unavailable'},
  {evidenceFingerprint:null},{schemaVersion:2},{totalGroups:999}]){
  assert.equal(gross(display({...original,...patch})).length,0,JSON.stringify(patch));
 }
});
test('C20 keeps valid zeroes separate from damaged counts and missing version evidence',()=>{
 const wrong=structuredClone(original),i=wrong.groups.findIndex(g=>g.meanCompleteDayGrossPct===0);
 assert.ok(i>=0);assert.match(groups(display(original))[i][1],/0\.00%（未扣费）/);
 wrong.groups[i].strategyVersion='';
 assert.doesNotMatch(groups(display(wrong))[i][1],/%（未扣费）/);
 wrong.groups[i].observed++;
 assert.match(groups(display(wrong))[i][1],/分母待核对/);
 assert.equal(groups(display(wrong)).length,original.groups.length);
});
test('C20 distinguishes a short response from an empty archive and names the missing groups',()=>{
 const clipped={...original,groups:original.groups.slice(0,15),truncatedGroups:20};
 assert.ok(display(clipped).some(([,v])=>v.includes('15/35')&&v.includes('20 组未返回')));
 assert.ok(strategyEvalRows({}).some(([,v])=>v.includes('未取得策略成熟证据')));
 const page=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
 assert.match(page,/strategyEvalRows\(\{evaluation:evaluation,\s*asOf:evalRoot\?\.asOf/);
});
test('C20 contradictory source flags and legacy report clocks do not certify a gross change',()=>{
 for(const patch of [{status:'source-unavailable'},{sourceUnavailableDays:1},{status:'calendar-unknown'}]){
  assert.equal(gross(display({...original,...patch})).length,0);
 }
 const legacy={groups:[{label:'旧版',observed:1,expectedSamples:1,meanCompleteDayGrossPct:0}]};
 assert.equal(gross(strategyEvalRows({evaluation:legacy})).length,1);
 for(const patch of [{asOf:asOf+1},{sourceStatus:'unavailable'},{canTrade:true}])
  assert.equal(gross(strategyEvalRows({evaluation:{...legacy,...patch},asOf})).length,0);
});
