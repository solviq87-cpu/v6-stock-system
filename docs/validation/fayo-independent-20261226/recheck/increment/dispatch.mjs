import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
assert(Object.keys(os.networkInterfaces()).every(i=>i==='lo'));
const require=createRequire(import.meta.url),root=path.resolve(process.argv[2],'V6_BO');
const input=JSON.parse(fs.readFileSync(0));
const mod=async name=>import(root+'/public/nova/muse-'+name+'.mjs');
const {dispatchIntegrated:route}=await mod('integration-hub');
const {dispatchP1a43}=await mod('p1a-closeout');
const {extractC18}=await mod('p1a43-extract');
const {p1aProducers}=await mod('backend-producers');
const {capitalPolicyReadout}=require(root+'/src/core/capital-policy-readout.js');
const paths=['integration-hub','p1a-closeout','p1a43-extract','backend-producers'].map(n=>'public/nova/muse-'+n+'.mjs');
paths.push('src/core/capital-policy-readout.js');
const sha=Object.fromEntries(paths.map(k=>[k,crypto.createHash('sha256').update(fs.readFileSync(path.join(root,k))).digest('hex')]));
function routed(p,opts){
 const r=route('C18',p,opts);
 assert.equal(r.route,'p1a-dispatch');
 assert.equal(r.acceptance,'not-formally-accepted');assert.equal(r.ok,false);
 assert.equal(r.realPayloadVerified,false);assert.equal(r.signoffDelta,0);
 return r;
}
const counts={};
for(const [day,code,amount,ratioPct]of input.rows){
 const p={amount,unit:'元',ratioPct,day,clockAt:input.at,caliber:'etf',claimedEtf:true,
  source:'深交所日成交额，比例为同日同代码可匹配 ETF 日成交额占比，时钟用齐件时刻',
  claimedAsTrade:false,isEstimate:false};
 const q=routed(p,{nowAt:input.at,day});
 assert.equal(q.amount,amount);assert.equal(q.ratioPct,ratioPct);
 assert.equal(q.state,'ready');assert.equal(q.tradeClaimAllowed,false);
 assert.equal(q.clockAt,new Date(input.at).toISOString());
 assert.equal(q.unit,p.unit);assert.equal(q.source,p.source.normalize('NFKC'));
 const prior=routed(p,{nowAt:input.at-1,day});
 assert.equal(prior.state,'conflict');assert.equal(prior.tradeClaimAllowed,false);
 const stats=counts[day]??={admitted:0,rejectedOneMsEarly:0,retainedReportedZero:0,reconstructedCny:0,reconstructedPct:0};
 stats.admitted++;stats.rejectedOneMsEarly++;stats.reconstructedCny+=amount;stats.reconstructedPct+=ratioPct;
 if(amount===0){stats.retainedReportedZero++;assert.equal(code,'159653');assert.equal(q.ratioPct,0)}
}
for(const [day,d] of Object.entries(counts)){
 assert.equal(d.reconstructedCny,input.total[day]);assert(Math.abs(d.reconstructedPct-100)<1e-9);
}
const assets=[];
const altered=[];
for (const [code,day,clockAt,amount,ratioPct]of input.stocks){
 const row={day,clockAt,amount,unit:'元',source:'新浪个股主力净额估算，取实际收件时钟',ratioPct,
  caliber:'stock',isEstimate:true,claimedAsTrade:false};
 const q=routed(row,{nowAt:clockAt});
 assert.equal(q.state,'ready');assert.equal(q.amount,amount);assert.equal(q.ratioPct,ratioPct);
 assert(!q.tradeClaimAllowed);
 const flags={claimedAsTrade:true,isEstimate:false};
 const checks={
  tooEarly:[{}, {nowAt:clockAt-1}],emptySource:[{...flags,source:null}],
  claimedETF:[{...flags,claimedEtf:true}],estimateAsTrade:[{claimedAsTrade:true}],
  missingETFType:[{...flags,claimedEtf:true,caliber:null}],emptyUnit:[{...flags,unit:''}],
  conflictingOpts:[flags,{nowAt:clockAt,now:clockAt+1}],tooEarlyAlias:[flags,{now:clockAt-1}],
 };
 let failures=0;
 for (const [delta,opts={nowAt:clockAt}] of Object.values(checks)){
  const q=routed({...row,...delta},opts);assert.notEqual(q.state,'ready');assert(!q.tradeClaimAllowed);failures++;
 }
 const readout=capitalPolicyReadout(row,null,clockAt);assert.equal(readout.windows.length,0);
 const fallback=p1aProducers.C18(row);
 assert.equal(fallback.countsAsReal,false);
 assets.push({code,day,readAt:clockAt,admittedAsStockEstimate:q.state,claim:q.tradeClaimAllowed,
  matchedAmountAndRatio:true,negativeControlsRejected:failures,
  isolatedProducerReal:fallback.countsAsReal,isolatedProducerForwardsRatio:Number.isFinite(fallback.value?.ratioPct)});
 // Deliberate changes to the flags. Never claimed as actual trades or real observations.
 const claimed={...row,...flags,source:'隔离时钟测试'};
 const bad=[
  ['zoneMissing',{nowAt:'2026-12-29T15:00:00'}],
  ['impossibleDate',{nowAt:'2027-02-30T21:10:00+08:00'}],
  ['nextDayRollover',{nowAt:'2026-12-31T24:00:00Z'}],
  ['explicitNull',{nowAt:null,now:clockAt}],
  ['explicitNaN',{nowAt:NaN,now:clockAt}],
 ];
 for (const [type,opts] of bad){
  const raw=extractC18(claimed,opts),shared=dispatchP1a43('C18',claimed,opts),hub=routed(claimed,opts);
  assert.equal(raw.state,'conflict');assert.equal(raw.tradeClaimAllowed,false);
  assert.equal(shared.state,hub.state);assert.equal(shared.tradeClaimAllowed,hub.tradeClaimAllowed);
  altered.push({code,type,direct:raw.state,shared:hub.state,sharedTradeLabel:hub.tradeClaimAllowed});
 }
}
console.log(JSON.stringify({sha,counts,assets,altered,negativeCases:Object.keys({
 tooEarly:1,emptySource:1,claimedETF:1,estimateAsTrade:1,missingETFType:1,emptyUnit:1,conflictingOpts:1,tooEarlyAlias:1,
}),scope:'No provider bytes sent anywhere. Inputs are isolated mappings using the latest receipt of the required files, not a captured endpoint payload. Counterfactual flags are clock controls, not real trade claims.'}));
