'use strict';
// Two restricted projections only. Never open the original mixed learning store.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const sha=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
const files={
 'legacy-auction-learning-research-projection.json':'2e1fecdc66c846e8dae366ab66298f4c7fc2dab1772f6ae1e51bb63f7c5fd48b',
 'legacy-auction-cal-presence.json':'7a9d5b0426129d422616e5a413d9a04865e962f100f8bad1fd2df43cc94b4a42'
};
const [study,cal]=Object.entries(files).map(([name,hash])=>{
 const raw=fs.readFileSync(path.join(process.argv[2],name));
 assert.equal(sha(raw),hash);return JSON.parse(raw);
});
const base=path.resolve(__dirname,'../../../..');
process.env.V6_TRADING_CALENDAR_FILE=path.join(base,'config/research-calendar-2026.json');
const calendar=sha(fs.readFileSync(process.env.V6_TRADING_CALENDAR_FILE));
assert.equal(calendar,'013dbddcd5b60175000d82c18051ccaebcf7476c72a13d9a6da7c48942d8e00f');
const integrity=require('../../../../src/core/learning-outcome-integrity');
const targets=require('../../../../src/core/probability-contract');
const asOf='2026-12-15T16:45:00+08:00';
const {rows,sourceFileSha256,sourceBytes,originalDenominator,rejected}=study;
assert.equal(originalDenominator,rows.length+Object.values(rejected).reduce((s,v)=>s+v,0));
assert.equal(sourceFileSha256,cal.sourceFileSha256);
assert.equal(cal.parentProjectionSha256,Object.values(files)[0]);
assert.equal(cal.rows.length,rows.length);
const identity=r=>r.type+'|'+r.date+'|'+r.code;
assert.equal(new Set(rows.map(identity)).size,rows.length);
const unique=xs=>new Set(xs.map(x=>x.code)).size;
const count=(xs,fn)=>xs.filter(fn).length;
const day=r=>new Date(r.ts+8*3600000).toISOString().slice(0,10);
const hhmm=r=>new Date(r.ts+8*3600000).toISOString().slice(11,16);
const inAuction=r=>hhmm(r)>='09:15'&&hhmm(r)<'09:30';
for(const [i,r] of rows.entries()){
 const proof=cal.rows[i];
 assert.equal(proof.index,i);assert.equal(identity(r),identity(proof));assert.equal(r.ts,proof.ts);
 assert.equal(proof.originalHasCal,true); // isRetiredProbScale short-circuits here. No inference about its contents.
 assert.equal(r.type,'auczt');assert.equal(targets.targetFor(r.type),'ztToday');
 assert(/^\d{6}$/.test(r.code)&&Number.isSafeInteger(r.ts)&&r.price>0&&Number.isFinite(r.price));
 assert.equal(day(r).replaceAll('-',''),r.date);assert(integrity.tradeDay(r.date));
 assert(/^[a-f0-9]{64}$/.test(r.originalStrategyVersionHash));
 assert.equal(r.evidenceArchiveStatus,'archived');
 assert.equal(r.void,false);assert(!r.hist&&r.resolved?.mode==='当日');
 assert(Number.isFinite(r.score)&&Number.isFinite(r.prob)&&r.probKind==='prob');
 // Any disagreement with the unredacted verifier aborts; no override by projection.
 assert.equal(integrity.validSameDay(r),r.originalIntegrity.validSameDay);
 assert.equal(integrity.validNext(r),r.originalIntegrity.validNext);
 assert.equal(r.originalIntegrity.validSameDay,true);
 assert(hhmm(r)<'15:00');
}
const status=integrity.status(rows,{}).counts;
const nextStatus=r=>{
 const target=integrity.nextDay(r.date);
 if(!target)return 'calendarUnknown';
 if(Date.parse(target+'T15:10:00+08:00')>Date.parse(asOf))return 'immature';
 if(!r.originalIntegrity.validNext||!integrity.validNext(r))return r.nd?'invalid':'missing';
 return 'mature';
};
const next=xs=>{
 const good=xs.filter(r=>nextStatus(r)==='mature');
 return {mature:good.length,immature:count(xs,r=>nextStatus(r)==='immature'),
  calendarUnknown:count(xs,r=>nextStatus(r)==='calendarUnknown'),
  invalid:count(xs,r=>nextStatus(r)==='invalid'),missing:count(xs,r=>nextStatus(r)==='missing'),
  highHit:count(good,r=>r.nd.hit),limitUp:count(good,r=>r.nd.limitUp),
  down:count(good,r=>r.nd.closeGain<0),flat:count(good,r=>r.nd.closeGain===0),up:count(good,r=>r.nd.closeGain>0),
  oneLine:count(good,r=>r.nd.oneLine===true),oneLineUnknown:count(good,r=>typeof r.nd.oneLine!=='boolean'),
  closeGain:summary(good.map(r=>r.nd.closeGain))};
};
function summary(values){
 if(!values.length)return null;
 const sorted=values.toSorted((a,b)=>a-b),n=sorted.length;
 return {min:sorted[0],median:(sorted[Math.floor(n/2)]+sorted[Math.floor((n-1)/2)])/2,max:sorted[n-1]};
}
function group(xs){
 return {rows:xs.length,symbols:unique(xs),down:count(xs,r=>r.resolved.nextPct<0),
  flat:count(xs,r=>r.resolved.nextPct===0),up:count(xs,r=>r.resolved.nextPct>0),
  score:summary(xs.map(r=>r.score)),modelEstimate:summary(xs.map(r=>r.prob)),
  dayChange:summary(xs.map(r=>r.resolved.nextPct)),next:next(xs)};
}
const success=r=>r.resolved.limitUp;
const split=xs=>({sealed:group(xs.filter(success)),notSealed:group(xs.filter(r=>!success(r)))});
const posthoc=r=>integrity.status([r],{}).counts.posthoc===1;
const live=rows.filter(r=>!posthoc(r));
assert.equal(live.length,status.matured);
const first=new Map();
for(const r of rows.toSorted((a,b)=>a.ts-b.ts))if(!first.has(r.code))first.set(r.code,r);
const firstOnly=live.filter(r=>first.get(r.code)===r);
const dates=Array.from(Map.groupBy(rows,day),([date,xs])=>{
 const eligible=xs.filter(r=>!posthoc(r));
 const versions=[...new Set(xs.map(r=>r.originalStrategyVersionHash))];assert.equal(versions.length,1);
 return {date,target:integrity.nextDay(date),versionDigest:versions[0],
  registrationMinutes:Object.fromEntries(Array.from(Map.groupBy(xs,hhmm),([time,rs])=>[time,rs.length])),
  retained:xs.length,posthoc:xs.length-eligible.length,eligible:split(eligible)};
}).sort((a,b)=>a.date.localeCompare(b.date));
console.log(JSON.stringify({files,calendar,asOf,sourceFileSha256,sourceBytes,originalDenominator,rejected,
 count:rows.length,symbols:unique(rows),withCal:count(cal.rows,r=>r.originalHasCal),inAuction:count(rows,inAuction),
 afterAuctionBeforeClose:count(rows,r=>hhmm(r)>='09:30'&&hhmm(r)<'15:00'),
 status,allLabelsNext:next(rows),posthoc:group(rows.filter(posthoc)),dates,
 beforeClose:{symbols:unique(live),...split(live),next:next(live)},firstOnly:split(firstOnly)},null,2));
