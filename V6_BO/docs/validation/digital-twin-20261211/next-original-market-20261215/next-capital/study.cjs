'use strict';
// One original capital projection, using only the pinned single-day disclosure scope.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const sha=bytes=>require('node:crypto').createHash('sha256').update(bytes).digest('hex');
function pinned(file,hash){
 const raw=fs.readFileSync(path.resolve(__dirname,file));
 assert.equal(sha(raw),hash);
 return raw;
}
const pins={
 'PLAN.md':'4754561f3a7e279e82e2ce635d8b46da44d0c12c3a9734d275157e91c84c8bd7',
 'metadata.json':'38571ba7ba6b14798c7a9dc28c2bc8dd88cdd42ef2f464425ca3168aa9aca31b',
 '../result.json':'04f357c2d8b7b94eed7a691da3e4a3c48db1385f55249ac4f36617b26d3ac285',
 '../../../../../src/core/observed-market-regime.js':'1278ac4c3f0c4de9f7e18aaea787027726126ffaa7f789b23b51cbbe052455ca'
};
const data=Object.fromEntries(Object.entries(pins).map(([file,hash])=>[file,pinned(file,hash)]));
const {projectCapitalRecoveryOrder}=require('../../../../../src/core/observed-market-regime.js');
const meta=JSON.parse(data['metadata.json']),prior=JSON.parse(data['../result.json']).disclosure;
const dates=meta.map(m=>m.day),scope='打板客每日龙虎榜单日披露按证券去重的来源净买额合计';
const asOf=Date.parse('2026-12-15T18:14:00+08:00');
assert.equal(meta.length,12);
assert.equal(prior.day,dates.at(-1));
const clock=t=>new Date(t+28800000).toISOString().replace('Z','+08:00');
const count=(rows,test)=>rows.filter(test).length;
const sum=values=>values.reduce((acc,n)=>{
 assert(Number.isSafeInteger(n)&&Number.isSafeInteger(acc+n));
 return acc+n;
},0);
function aggregate(m){
 const fail=reason=>({day:m.day,status:'unknown',reason});
 if(!(m.single>0&&m.uniqueSingle>0&&m.publishedAt<=m.knownAt&&m.knownAt<=m.allChannelsAt&&m.allChannelsAt<=asOf))
  return fail('missing-or-out-of-time');
 if(m.day===prior.day){
  for(const k of ['source','day','single','multiExcluded','uniqueSingle','publishedAt','knownAt'])assert.equal(prior[k],m[k]);
  return {...prior,status:'observed',inherited09h:true};
 }
 const raw=fs.readFileSync(path.join(process.argv[2],'dabanke-'+m.day+'.json'));
 assert.equal(sha(raw),m.sha256);
 const doc=JSON.parse(raw),d=doc.disclosures,unique=new Map();
 assert.equal(doc.version,m.version);assert.equal(d.source,m.source);assert.equal(d.day,m.day);
 const single=d.rows.filter(r=>r.span.multi===false&&r.span.start===m.day&&r.span.end===m.day);
 if(single.length!==m.single)return fail('single-day-mismatch');
 for(const x of single){
  const values=[x.buy,x.sell,x.net];
  if(!values.every(Number.isFinite)||x.buy<0||x.sell<0)return fail('invalid-amount');
  const cents=values.map(n=>Math.round(n*100));
  if(!cents.every(Number.isSafeInteger))return fail('invalid-cents');
  if(unique.has(x.code)&&unique.get(x.code).some((v,i)=>v!==cents[i]))return fail('conflicting-amounts');
  unique.set(x.code,cents);
 }
 if(unique.size!==m.uniqueSingle)return fail('distinct-code-mismatch');
 const rows=[...unique.values()];
 return {day:m.day,source:m.source,knownAt:m.knownAt,publishedAt:m.publishedAt,single:m.single,multiExcluded:m.multiExcluded,
  uniqueSingle:rows.length,repeatedReasons:m.single-rows.length,positive:count(rows,x=>x[2]>0),
  negative:count(rows,x=>x[2]<0),zero:count(rows,x=>x[2]===0),
  reportedNetCents:sum(rows.map(x=>x[2])),buyLessSellCents:sum(rows.map(x=>x[0]-x[1])),
  notExact:count(rows,x=>x[0]-x[1]!==x[2]),oppositeSigns:count(rows,x=>Math.sign(x[0]-x[1])!==Math.sign(x[2])),
  status:'observed',inherited09h:false};
}
const days=meta.map(aggregate);
const complete=days.every(r=>r.status==='observed');
const start=complete?days.findIndex(r=>r.reportedNetCents<0):-1;
const output={pins,asOf:clock(asOf),scope,unit:'CNY',storageUnit:'fen',dates,days,complete,
 originalProjection:null,reported:null,arithmeticSensitivity:null,historicalKnowledgeCertified:false,
 sameSecurities:false,crossScopeRanking:false,canTrade:false,canNotify:false};
function timeline(key){
 const xs=days.slice(start);
 let knownAt=Math.max(...days.slice(0,start).map(x=>x.knownAt),0),cum=0;
 const path=xs.map(x=>{
  knownAt=Math.max(knownAt,x.knownAt);
  cum=sum([cum,x[key]]);
  return {day:x.day,netCents:x[key],cumulativeCents:cum,requiredArchiveClock:clock(knownAt)};
 });
 const crossing=path.findIndex((x,i)=>i>0&&x.cumulativeCents>=0);
 const pair=path.findIndex((x,i)=>i>0&&x.cumulativeCents>=0&&path[i+1]?.cumulativeCents>=0);
 const beginsNegative=path[0].netCents<0;
 return {anchor:path[0].day,beginsNegative,path,firstCrossing:beginsNegative&&crossing>0?path[crossing].day:null,
  firstConfirmedStart:beginsNegative&&pair>0?path[pair].day:null,
  confirmation:beginsNegative&&pair>0?path[pair+1].day:null,
  confirmationKnownByArchive:beginsNegative&&pair>0?path[pair+1].requiredArchiveClock:null,
  verdict:!beginsNegative?'not-negative-at-primary-anchor':pair>0?'confirmed':
   crossing<0?'never-crossed':path.at(-1).cumulativeCents>=0?'end-crossing-unconfirmed':'transient-only'};
}
if(start>=0&&start<days.length-1){
 const rows=days.map(x=>({tradeDate:x.day,scope,netFlow:x.reportedNetCents/100,firstKnownAt:x.knownAt}));
 output.originalProjection=projectCapitalRecoveryOrder({tradeDates:dates,troughDate:dates[start],asOf,
  capital:{scope,rows},qs:{cumulativeRecoveryThreshold:-days[start].reportedNetCents/100}});
 if(output.originalProjection.status==='descriptive-only'){
  output.reported=timeline('reportedNetCents');
  output.arithmeticSensitivity=timeline('buyLessSellCents');
 }
}else output.reason=!complete?'incomplete-window':start<0?'no-negative-session':'no-following-session';
console.log(JSON.stringify(output,null,2));
