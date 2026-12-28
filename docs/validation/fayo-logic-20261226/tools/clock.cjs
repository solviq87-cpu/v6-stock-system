'use strict';
// Extract the existing server adapter without starting a collector. All inputs are synthetic.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const S=fs.readFileSync('server.js','utf8'),R=require(require('node:path').resolve('src/core/overnight-gap-risk-evaluation'));
const fn=vm.runInNewContext('('+S.slice(S.indexOf('function overnightGapRiskOf('),S.indexOf('const SignalEvidence =')).trim()+')',{OvernightGapRisk:R,Date});
const day='2026-12-25',at=t=>Date.parse(day+'T'+t+'+08:00');
const z={code:'600000',price:9.5,pct:-5,preClose:10};
const call=(v,gap)=>fn(v,{sigDate:day},{},false,gap);
const auction={...z,open:9.5,volume:10000,amount:95000,quoteAt:at('09:25:10'),receivedAt:at('09:25:12'),quoteSource:'eastmoney',auctionEvidenceKind:'provider-opening-field-before-continuous'};
const cases={absent:call(z),noIndependentClose:call({...z,receivedAt:at('14:58:33'),preClose:undefined}),sourceTime:call({...z,receivedAt:at('14:58:33')}),wrongDay:call({...z,receivedAt:at('14:58:33')-86400000}),future:call({...z,receivedAt:Date.now()+86400000}),naked:call(z,-5),auction:call(auction,-5),conflict:call(auction,5)};
const rows=Object.fromEntries(Object.entries(cases).map(([k,v])=>[k,{status:v.status,knownAt:v.knownAt,level:v.level,reason:v.reason}]));
console.log(JSON.stringify({test:'synthetic source-time contract',cases:rows},null,2));
for(const k of ['absent','noIndependentClose','wrongDay','future','naked','conflict']){
 assert.equal(rows[k].status,'insufficient-data',k);assert.equal(rows[k].knownAt,k==='conflict'?auction.receivedAt:null,k);
}
assert.equal(rows.sourceTime.status,'insufficient-data');
assert.equal(rows.sourceTime.knownAt,at('14:58:33'));
assert.equal(rows.auction.status,'evaluated');
assert.equal(rows.auction.knownAt,auction.receivedAt);

assert.equal(call({...auction,open:undefined,volume:undefined,amount:undefined},-5).status,'insufficient-data');
