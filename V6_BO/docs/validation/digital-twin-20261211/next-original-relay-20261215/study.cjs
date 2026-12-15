'use strict';
// Aggregate legacy observation identities. They are not frozen pick decisions.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const sha=b=>require('node:crypto').createHash('sha256').update(b).digest('hex');
const hashes={
 'legacy-zt-learning-private-research-projection.json':'40f274f8ffa3d35d32b19b3b7ca46b81b53202a99a4be52cb4b4d7bdd0749c31',
 'legacy-zt-learning-private-research-projection-identity.json':'2402438589b0e4ed5c4e8965a4196b47f9b134573723f37c07f6b9cd9fdd7727'
};
const [source,identity]=Object.entries(hashes).map(([file,digest])=>{
 const raw=fs.readFileSync(path.join(process.argv[2],file));assert.equal(sha(raw),digest);return JSON.parse(raw);
});
const {originalDenominator,rejected,sourceFileSha256,rows}=source;
assert.equal(originalDenominator,rows.length+Object.values(rejected).reduce((s,n)=>s+n,0));
assert.equal(identity.sourceFileSha256,sourceFileSha256);
assert.equal(identity.parentProjectionSha256,Object.values(hashes)[0]);assert.equal(identity.rows.length,rows.length);
process.env.V6_TRADING_CALENDAR_FILE=path.resolve(__dirname,'../../../../config/research-calendar-2026.json');
const calendar=sha(fs.readFileSync(process.env.V6_TRADING_CALENDAR_FILE));
assert.equal(calendar,'013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f');
const I=require('../../../../src/core/learning-outcome-integrity');
const {targetFor}=require('../../../../src/core/probability-contract');
const asOf='2026-12-15T16:45:00+08:00';
const count=(xs,f)=>xs.filter(f).length;
const day=r=>new Date(r.ts+28800000).toISOString().slice(0,10);
const symbols=xs=>new Set(xs.map(x=>x.code)).size;
const version=x=>x.originalStrategyVersionHash;
const group=(xs,key,report)=>Object.fromEntries(Array.from(Map.groupBy(xs,key),([k,rs])=>[k,report(rs)]));
const valid=r=>r.originalIntegrity.validNext&&I.validNext(r);
const same=r=>r.originalIntegrity.validSameDay&&I.validSameDay(r);
const label=r=>same(r)?r.resolved.limitUp?'sealed':'notSealed':r.resolved?'wrongDate':'missing';
const due=r=>Date.parse(I.nextDay(r.date)+'T15:10:00+08:00')<=Date.parse(asOf);
const ids=new Set(),keys=new Set();
for(const [i,r] of rows.entries()){
 const proof=identity.rows[i];assert.equal(proof.index,i);
 for(const k of ['type','date','code','ts'])assert.equal(proof[k],r[k]);
 assert(/^[a-f0-9]{64}$/.test(proof.originalSignalIdHash));ids.add(proof.originalSignalIdHash);
 assert(/^\d{6}$/.test(r.code)&&/^[a-f0-9]{64}$/.test(version(r)));keys.add(r.code+'|'+day(r));
 assert(['yier','lianban'].includes(r.type));assert.equal(targetFor(r.type),'ztNext');
 if(r.type==='lianban')assert.equal(r.level,2);
 assert.equal(day(r).replaceAll('-',''),r.date);assert(I.tradeDay(r.date)&&I.nextDay(r.date));
 assert(r.ts>=Date.parse(day(r)+'T15:30:00+08:00')&&r.ts<=Date.parse(asOf));
 assert(Number.isFinite(r.price)&&r.price>0&&Number.isFinite(r.prob)&&Number.isFinite(r.sealRatio));
 assert(!r.void&&!r.hist&&r.resolved?.mode!=='历史回测');assert.equal(r.evidenceArchiveStatus,'archived');
 assert.equal(r.originalIntegrity.validSameDay,I.validSameDay(r));
 assert.equal(r.originalIntegrity.validNext,I.validNext(r));
 if(valid(r))assert(due(r)&&typeof r.nd.limitUp==='boolean'&&typeof r.nd.oneLine==='boolean');
 if(label(r)==='wrongDate')assert.equal(r.resolved.date.replaceAll('-',''),I.nextDay(r.date).replaceAll('-',''));
}
assert.equal(keys.size,rows.length);assert.equal(ids.size,rows.length);
function distribution(ns){
 if(!ns.length)return null;
 const v=ns.toSorted((a,b)=>a-b),n=v.length;
 return [v[0],(v[(n-1)>>1]+v[n>>1])/2,v[n-1]];
}
function results(rs){
 const validRows=rs.filter(valid);
 return {registered:rs.length,symbols:symbols(rs),nextValid:validRows.length,
  notDue:count(rs,r=>!due(r)),missingDue:count(rs,r=>due(r)&&!r.nd),invalidDue:count(rs,r=>due(r)&&r.nd&&!valid(r)),
  nextSealed:count(validRows,r=>r.nd.limitUp),highHit:count(validRows,r=>r.nd.hit),oneLine:count(validRows,r=>r.nd.oneLine),
  nextUp:count(validRows,r=>r.nd.closeGain>0),nextFlat:count(validRows,r=>r.nd.closeGain===0),
  nextDown:count(validRows,r=>r.nd.closeGain<0),changeRange:distribution(validRows.map(r=>r.nd.closeGain))};
}
const comparable=x=>label(x)==='sealed'&&valid(x);
const byType=group(rows,r=>r.type,rs=>{
 const sequences=Array.from(Map.groupBy(rs,r=>r.code).values(),g=>g.toSorted((a,b)=>a.ts-b.ts));
 const repeats=sequences.filter(g=>g.length>1);
 const later=repeats.flatMap(g=>g.slice(1).map((r,i)=>({first:g[0],previous:g[i],r})));
 const sameVersion=later.filter(p=>version(p.first)===version(p.r));
 const adjacent=later.filter(p=>I.nextDay(p.previous.date)===day(p.r));
 const observed=adjacent.filter(p=>valid(p.previous)&&same(p.r));
 const confirmed=rs.filter(comparable);
 const firsts=sequences.map(g=>g[0]);
 return {all:results(rs),base:group(rs,label,results),first:results(firsts),
  sealedFeatures:group(confirmed,x=>x.nd.limitUp?'nextSealed':'nextNotSealed',xs=>({
   rows:xs.length,model:distribution(xs.map(x=>x.prob)),sealRatio:distribution(xs.map(x=>x.sealRatio)),
   zeroRatio:count(xs,x=>x.sealRatio===0)})),
  repeats:{symbols:repeats.length,later:later.length,byLength:group(sequences,g=>g.length,gs=>gs.length),
   sameVersion:sameVersion.length,overlap:count(later,p=>I.nextDay(p.previous.date)>day(p.r)),
   consecutive:adjacent.length,confirmedBoth:observed.length,
   labelConflict:count(observed,p=>p.previous.nd.limitUp!==p.r.resolved.limitUp),
   bothDatesSealed:count(observed,p=>label(p.previous)==='sealed'&&label(p.r)==='sealed'),
   laterNotSealed:count(observed,p=>label(p.r)==='notSealed'),
   laterUnknown:adjacent.length-observed.length,
   confirmedPairs:count(sameVersion,p=>comparable(p.first)&&comparable(p.r)&&I.nextDay(p.previous.date)<=day(p.r)),
   decay:null},
  daily:group(rs.toSorted((a,b)=>a.ts-b.ts),day,xs=>group(xs,version,ys=>({
   registered:ys.length,confirmedBase:count(ys,x=>label(x)==='sealed'),
   maturity:count(ys,valid),nextSealed:count(ys,r=>valid(r)&&r.nd.limitUp),
   confirmedNextSealed:count(ys,r=>comparable(r)&&r.nd.limitUp)})))};
});
console.log(JSON.stringify({hashes,sourceFileSha256,originalDenominator,rejected,calendar,asOf,
 identities:ids.size,status:I.status(rows,{}).counts,all:results(rows),byBase:group(rows,label,results),
 mixedTypeSymbols:count([...Map.groupBy(rows,r=>r.code).values()],rs=>new Set(rs.map(r=>r.type)).size>1),byType},null,2));
