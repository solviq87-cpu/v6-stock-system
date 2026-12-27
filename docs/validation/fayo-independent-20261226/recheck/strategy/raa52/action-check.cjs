'use strict';
// No writes to either source. Explicitly audit the engine check sub-sample; keep gross price labels unchanged.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const O=__dirname,F='src/core/taskbook-real-verification-runtime.cjs',req=p=>require('node:module').createRequire(path.resolve(p,'server.js'));
const E=req('.')('./'+F),patched=path.resolve(process.argv[2]),V=req(patched)('./'+F),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),H=f=>sha(fs.readFileSync(f));
const file='../docs/validation/fayo-wb122-real-market-input-20261225.json',model=require('./label.json'),events=require('../action-source.json').events;
const {stocks,tradeDates:d,splitDay:k}=JSON.parse(fs.readFileSync(file)),syms=stocks.map(s=>s.symbol);
assert.equal(H(file),model.archive);assert.equal(H(F),model.sourceHashes[F]);
const map=new Map(stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
const series=E.freezeDailyCohorts(d,syms,map,k);
let rows=0,total=0,changed=0,checks=0;const positive=[],frozen=crypto.createHash('sha256');
for(let i=k;i<d.length;i++){
 const a=E.maturedLabelsForDay(i,d,syms,map,series),b=V.maturedLabelsForDay(i,d,syms,map,series);
 assert.deepEqual(a.labels,b.labels);assert.equal(a.forwardConsumerCalls,b.forwardConsumerCalls);total+=a.labels.length;
 frozen.update(JSON.stringify(a.labels));assert.equal(a.engineChecks.length,15);assert.equal(b.engineChecks.length,15);
 for(const [j,original]of a.engineChecks.entries()){
  const {symbol:s,horizon:h}=original,x=b.engineChecks[j],p=map.get(s),raw=(p.get(d[i]).close/p.get(d[i-h]).close-1)*100;
  assert(!d.slice(i-h+1,i+1).some(day=>Object.hasOwn(p.get(day),'corporateAction')));
  assert.equal(original.status,'observed');assert.equal(original.corporateActionEvidence,'declared-no-action');assert.equal(original.changePct,+raw.toFixed(6));
  assert.equal(x.status,'corporate-action-unknown');assert.equal(x.corporateActionEvidence,'unknown');assert.equal(x.changePct,null);
  assert.equal(x.rawChangePct,original.changePct);assert(x.arithmeticConsistent&&original.arithmeticConsistent);
  const ex=events.find(e=>e.symbol===s&&e.day>d[i-h]&&e.day<=d[i]);
  if(ex)positive.push({s,h,from:d[i-h],target:d[i],action:ex.day});
  rows++;
 }
}
const focus=syms[1],controls=[];
const t=d.indexOf('2026-07-24');assert.equal(focus,'600004');
for(const [name,mutate]of Object.entries({
 missing:()=>{},late:r=>Object.assign(r,{corporateAction:false,corporateActionKnownAt:r.date+'T17:00:00+08:00'}),
 absentTime:r=>Object.assign(r,{corporateAction:false}),safeNegative:r=>Object.assign(r,{corporateAction:false,corporateActionKnownAt:r.knownAt}),
 knownAction:r=>Object.assign(r,{corporateAction:true,corporateActionKnownAt:r.knownAt}),suspended:r=>Object.assign(r,{halt:true})
})){
 const data=structuredClone(map),b=data.get(focus).get(d[t]);mutate(b);
 const read=e=>e.maturedLabelsForDay(t,d,syms,data,series).engineChecks.find(c=>c.symbol===focus&&c.horizon===1);
 const source=read(E),fix=read(V),unresolved=['missing','late','absentTime'].includes(name);
 if(unresolved)assert.equal(source.corporateActionEvidence,'declared-no-action');
 assert.equal(fix.status,unresolved?'corporate-action-unknown':name==='safeNegative'?'observed':'unavailable-archive-window');
 controls.push({name,before:source.status,after:fix.status,beforeScope:source.corporateActionEvidence,afterScope:fix.corporateActionEvidence,rawCompared:fix.arithmeticConsistent});
}
const out={pin:model.pin,source:H(F),proposal:H(path.join(patched,F)),archive:model.archive,signalSecurities:syms.slice(0,3),days:d.length-k,grossReceiptCount:total,receiptHash:frozen.digest('hex'),receiptsUnchanged:true,
 checks:rows,beforeDeclaredNone:rows,afterUnknown:rows,afterRawValuesVerified:rows,confirmedImpacted:positive.length,examples:positive.slice(0,6),controls,
 scope:'Only the original first-three-symbol engine arithmetic checks. Conditional controls modify an event in memory. No declared no-action received for these original sessions; no backfill or economic return certification.'};
fs.writeFileSync(path.join(O,'action-check.json'),JSON.stringify(out,null,2)+'\n');console.log(rows,total,positive.length,positive.slice(0,2));
