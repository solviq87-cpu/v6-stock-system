const path=require('path'),fs=require('fs'),crypto=require('crypto'),assert=require('assert/strict');
const root=path.resolve(process.argv[2]),core=path.join(root,'V6_BO/src/core');
const {baseQuoteEligibility,quoteObservationView}=require(core+'/quote-observation-view');
const raw=fs.readFileSync(path.join(root,'docs/validation/fayo-1149-focus-comparison.json')),d=JSON.parse(raw);
const steps=[5440,15000,15001,600000,600001];
const clocks=d.sources.filter(x=>x.status==='eligible-for-comparison').map(p=>{
 const row={code:d.code,price:p.observedPrice,quoteAt:p.quoteAt,quoteSource:p.provider,receivedAt:p.receivedAt,priceBasis:'unadjusted'};
 const observations=steps.map(age=>{
  const now=p.quoteAt+age,b=baseQuoteEligibility(row,now),i=quoteObservationView(row,now);
  return {age,base:b.eligible,baseReason:b.missingReason,immediate:i.quoteStatus,immediateReason:i.missingReason};
 });
 assert.deepEqual(observations.map(x=>x.base),[true,true,true,true,false]);
 assert.deepEqual(observations.map(x=>x.immediate),['recent-unverified','recent-unverified','stale','stale','stale']);
 return {source:p.provider,observations};
});
assert.equal(clocks.length,2);
console.log(JSON.stringify({sourceSHA256:crypto.createHash('sha256').update(raw).digest('hex'),clocks,scope:'Same original receipts. The first evaluation reuses the published cutoff. The later four publication clocks are controlled, no new quote is supplied, and live status is not certified.'},null,2));
