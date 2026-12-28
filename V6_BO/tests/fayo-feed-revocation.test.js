'use strict';
const assert=require('node:assert/strict'),test=require('node:test');
const {invalidSpotPayload}=require('../em');
const {baseQuoteEligibility,quoteSnapshotFields,quoteUseEligibility,quoteObservationView}=require('../src/core/quote-observation-view');
const {parseCandidate}=require('../src/core/hithink-candidate');
const now=Date.parse('2026-12-28T13:35:00+08:00');
const current={code:'000001',price:12,quoteAt:now-5000,receivedAt:now-700,quoteSource:'eastmoney',
 quoteMode:'public-live-unverified',priceBasis:'unadjusted',canTrade:true,canNotify:true};
const wire={f12:current.code,f124:current.quoteAt/1000,f2:current.price};
const adverse=[{feedStatus:'withdrawn'},{feedStatus:' REVOKED '},{feedStatus:'conflicting'},{feedStatus:'delayed'},
 {feedStatus:'suspended'},{feedStatus:'expired'},{status:'withdrawn'},{status:'stale'},{status:'suspended'},
 {status:'delayed'},{state:'retracted'},{quoteStatus:'halted'},{quoteStatus:'suspended'}];

test('MD12 MD30 original provider, publication and both consuming layers preserve adverse quote declarations',t=>{
 const errors=[];
 for(const flags of adverse){
  const row={...current,...flags};
  const projected={code:row.code,price:row.price,...quoteSnapshotFields(row)};
  const record={flags,rawRejected:invalidSpotPayload({...wire,...flags},'eastmoney',now),
    availableForScreening:baseQuoteEligibility(row,now).screeningEligible,
    availableForNotification:quoteUseEligibility(row,now).canNotify,
    availableForTrading:quoteUseEligibility(row,now).canTrade,
    current:quoteObservationView(row,now).quoteStatus==='recent-unverified',
    projected:quoteUseEligibility(projected,now).canNotify,
    projectedScreening:baseQuoteEligibility(projected,now).screeningEligible};
  t.diagnostic(JSON.stringify(record));
  if(!record.rawRejected||Object.values(record).slice(2).some(Boolean))errors.push(flags);
 }
 assert.deepEqual(errors,[]);
});
test('MD13 MD30 a normal batch can still be screened for ten minutes without immediate signal permission',()=>{
 for(const age of [0,15000,15001,100000,600000,600001]){
  const row={...current,receivedAt:now,quoteAt:now-age,feedStatus:'available',status:'observed'};
  assert.equal(baseQuoteEligibility(row,now).screeningEligible,age<=600000);
  assert.equal(quoteUseEligibility(row,now).canNotify,age<=15000);
 }
 assert.equal(invalidSpotPayload({...wire,status:'observed',feedStatus:'valid'},'eastmoney',now),false);
});
test('MD08 observation-only Financial API packets cannot restore an explicitly withdrawn price or imply a per-stock clock',()=>{
 const topic={scope:'snapshot',codes:[current.code],at:now},item={ticker:current.code,thscode:'000001.SZ',last_price:12,volume:125};
 const data={timestamp:now-1,item:[item]};
 const good=parseCandidate(data,topic);
 assert.equal(good.status,'observation-only');assert.equal(good.eligible15s,false);assert.equal(good.rows[0].sourceAt,null);
 for(const patch of [{feedStatus:'withdrawn'},{quoteStatus:'retracted'},{status:'revoked'}]){
  for(const bad of [{...data,...patch},{...data,item:[{...item,...patch}]}]){
   const result=parseCandidate(bad,topic);
   assert.equal(result.status,'source-conflict',JSON.stringify(patch));
   assert.equal(result.rows.length,0);
  }
 }
});
