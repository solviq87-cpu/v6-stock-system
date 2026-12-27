// Original recordFocusQuotes and preferFocusBackup. No network, no orders.
'use strict';
const fs=require('fs'),p=require('path'),vm=require('vm'),assert=require('assert/strict'),crypto=require('crypto');
const root=p.resolve(process.argv[2]), files={};
function read(name){
 const b=fs.readFileSync(p.join(root,name));
 files[name]=crypto.createHash('sha256').update(b).digest('hex');
 return b.toString('utf8');
}
const em=read('V6_BO/em.js'),record=JSON.parse(read('docs/validation/fayo-1149-focus-order.json'));
const calendar=JSON.parse(read('V6_BO/config/research-calendar-2026.json'));
const start=em.indexOf('const focusWindows='),stop=em.indexOf('function focusQuoteSummary',start);
assert(start>0&&stop>start);
const raw=em.slice(start,stop);
const source=record.order.example,seen=source.received;
function run(variant){
 const c=vm.createContext({require:require('module').createRequire(p.join(root,'V6_BO/em.js')),providerDay:day=>calendar.sessions.find(x=>x.date===day)?.open});
 vm.runInContext(raw+'\nthis.samples=focusWindows;',c);
 const trace=[];
 for(let i=0;i<seen.length;++i){
  const [start,dispatch,quote,time,check,price]=seen[i];
  const shifted=(variant!=='as-received'&&i===2)?1000:0;
  const quoteAt=variant==='repeated-clock'&&i===2?seen[i-1][2]:quote;
  const at=check+shifted,receivedAt=time+shifted;
  const code=source.code;
  const row={code,quoteAt,receivedAt,price,quoteSource:source.source};
  const q={eastmoney:new Map([[variant==='unpaired'&&i===0?'600000':code,variant==='not-sent'?'notDispatched':'unavailable']]),tencent:new Map([[code,'inWindow']])};
  c.recordFocusQuotes(q,at,new Set(),new Map([[code,row]]),new Map([[code,true]]));
  const b=c.samples.tencent.at(-1);
  assert.equal(b.timing.eligible,1);
  const why={};
  const preferred=c.preferFocusBackup(at+1,why);
  trace.push({checkedAt:at,receivedAt,quoteAt,receivedGapMs:b.timing.ranges.receivedGapMs.min,eligible:b.timing.eligible,advancedReceived5To10:b.timing.counts.advancedReceived5To10,preferred,reason:why.reason});
 }
 const wait=trace.at(-1).checkedAt+30001,expired={};
 assert.equal(c.preferFocusBackup(wait,expired),false);
 return {variant,trace,after30s:expired.reason};
}
const runs=['as-received','third-plus-1s','unpaired','not-sent','repeated-clock'].map(run);
assert.deepEqual(runs.map(r=>r.trace.map(x=>x.preferred)),[[false,false,false,false],[false,false,true,false],[false,false,false,false],[false,false,false,false],[false,false,false,false]]);
console.log(JSON.stringify({files,code:source.code,startAt:seen[0][0],runs,scope:'605318 Tencent historical receipt fields. Primary failure and pairing are controlled. Variants from second onward move third reception/check 1s later. No claim of an actual primary recovery.'},null,2));
