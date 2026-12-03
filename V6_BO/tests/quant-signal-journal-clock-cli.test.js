'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createSixLinkageRunner}=require('../src/core/six-linkage-research-runner');
const at=day=>Date.parse(day+'T15:15:00+08:00');
function bars(){
 const end=Date.parse('2026-02-04T00:00:00Z');
 const rows=Array.from({length:35},(_,i)=>({date:new Date(end-(34-i)*86400000).toISOString().slice(0,10),open:10,close:10,low:9.8,high:10.2,volume:1000000,amount:120000000}));
 rows.splice(-3,3,{...rows.at(-3),open:9.8,close:10.1,low:9.7,high:10.15},{...rows.at(-2),open:9.95,close:10.3,low:9.8,high:10.35},{...rows.at(-1),open:10.1,close:10.5,low:9.9,high:10.55});return rows;
}
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-quant-signal-clock-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const output=path.join(root,'isolated-research'),inputFile=path.join(root,'synthetic-snapshot.json');
 const input=(day='2026-02-04',rows=bars())=>({asOfMs:at(day),stocks:[{symbol:'600001',name:'隔离时点夹具',feed:{source:'imported',timestamp:at(day)},bars:rows,market:'main',tradable:true}],calendarByExchange:{SSE:{schemaVersion:1,exchange:'SSE',source:'synthetic-test-only',from:'2026-02-04',to:'2026-02-06',sessions:['2026-02-04','2026-02-05','2026-02-06'].map(date=>({date,open:true}))}}});
 function run(data){
  fs.writeFileSync(inputFile,JSON.stringify(data));
  const child=spawnSync(process.execPath,[path.resolve(__dirname,'../scripts/run-six-linkages.js'),inputFile,output],{encoding:'utf8',timeout:15000});
  assert.equal(child.status,0,child.stderr);return JSON.parse(child.stdout);
 }
 return {input,run,read:()=>createSixLinkageRunner({outputDir:output}).read(),stateFile:path.join(output,'six-linkages-state.json')};
}
for(const field of ['availableAt','knownAt','receivedAt','recordedAt','observedAt'])test('original six-linkage CLI cannot freeze an impossible 24:00 '+field+' as a known signal',t=>{
 const f=fixture(t),input=f.input('2026-02-05');input.stocks[0].bars.at(-1)[field]='2026-02-04T24:00:00+08:00';
 const report=f.run(input);assert.equal(report.scanTotal,1);assert.equal(report.newSignals,0);assert.equal(f.read().journal.length,0);
 assert.equal(report.canTrade,false);assert.equal(report.canNotify,false);
});
for(const field of ['availableAt','knownAt','receivedAt','recordedAt','observedAt'])test('original CLI archives an invalid 24:00 '+field+' outcome as blocked, retains the original signal and replays idempotently',t=>{
 const f=fixture(t);assert.equal(f.run(f.input()).newSignals,1);const original=f.read().journal[0],bytes=JSON.stringify(original);
 const rows=bars();rows.push({date:'2026-02-05',open:10.5,close:10.6,low:10.4,high:10.7,volume:1000000,amount:120000000,[field]:'2026-02-05T24:00:00+08:00'});
 const input=f.input('2026-02-06',rows);f.run(input);const state=f.read();
 const receipts=state.outcomeReceipts.filter(r=>r.attempt.signalId===original.id&&r.attempt.horizon===1);
 assert.equal(receipts.at(-1).attempt.status,'blocked');assert.equal(receipts.at(-1).attempt.outcome,null);
 assert.equal(JSON.stringify(state.journal.find(s=>s.id===original.id)),bytes);
 const archived=JSON.stringify(state.outcomeReceipts);f.run(input);assert.equal(JSON.stringify(f.read().outcomeReceipts),archived);
});
test('original legal millisecond/offset and unbound legacy archives remain readable, while date-only or overprecise times stay unknown',t=>{
 const f=fixture(t),input=f.input();input.stocks[0].bars.at(-1).availableAt='2026-02-04T07:15:00.000Z';
 assert.equal(f.run(input).newSignals,1);const original=JSON.stringify(f.read().journal),raw=fs.readFileSync(f.stateFile);
 assert.equal(JSON.stringify(f.read().journal),original);assert.deepEqual(fs.readFileSync(f.stateFile),raw);
 input.stocks[0].bars.at(-1).availableAt='2026-02-04T15:15:00+08:00';assert.equal(f.run(input).newSignals,0);assert.equal(JSON.stringify(f.read().journal),original);
 for(const availableAt of ['2026-02-04','2026-02-04T15:14:59.9999+08:00']){
  const other=fixture(t),x=other.input();x.stocks[0].bars.at(-1).availableAt=availableAt;assert.equal(other.run(x).newSignals,0);
 }
 const legacy=fixture(t);assert.equal(legacy.run(legacy.input()).newSignals,1);assert.equal(legacy.read().journal[0].researchOnly,true);
});
