#!/usr/bin/env node
'use strict';
// #168 SYS42 STR08. Synthetic local inputs, the registered experiment,
// the original append-only journal, and its historical match reader.
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {runUnifiedStrategyProject:run}=req('./src/core/unified-strategy-project');
const {readExperimentMatches:read}=req('./src/core/native-experiment-matches');
const {experimentInput,day,last,symbol,at}=req('./tests/helpers/native-experiment-fixture.cjs');
const S=req('./src/core/research-workspace-store');
function check(patch,where='gptSnapshot'){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'independent-native-'));
 try{
  const root=path.join(dir,'workspace'),{history,options,bars}=experimentInput(root);
  const receipt=options.snapshots[symbol+'/'+day];
  const target=where==='bar'?bars[68]:where==='stock'?history.stocks[0]:where==='ctx'?receipt:receipt[where];
  Object.assign(target,patch);
  run(history,options);
  const events=S.readEvents(root),cutoff=events.at(-1).recordedAt;
  const older=read(events,day,cutoff-1),a=read(events,day,cutoff),b=read(events,last,cutoff);
  assert.equal(older.signals.length,0);
  assert.ok(a.signals.every(s=>s.code===symbol&&s.reference===events.at(-1).hash));
  assert.deepEqual(S.readEvents(root),events);
  return [a.signals.length,a.signals.filter(s=>s.strategyId==='fourteen').length,b.signals.length];
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
const targets={bar:[0,0,6],ctx:[0,0,6],fourteenEvidence:[6,0,6],gptSnapshot:[1,1,6],market:[1,1,6]};
const cases={asOf:at(last),decisionAt:at(last),validUntil:at(day)-1,expiresAt:at(day)-1};
const leaked=[];
let controls=0,negative=0;
for(const [where,expected]of Object.entries(targets)){
 const valid={asOf:at(day),decisionAt:at(day),validUntil:at(last),expiresAt:at(last)};
 assert.deepEqual(check(valid,where),[7,1,6],where+' original day and later deadline');
 controls++;
 for(const [k,v]of Object.entries(cases)){
  const result=check({[k]:v},where);
  negative++;
  if(result.join()!==expected.join())leaked.push(where+'/'+k);
 }
}
console.log(JSON.stringify({isolated:true,controls,negative,leaked}));
assert.deepEqual(leaked,[]);
