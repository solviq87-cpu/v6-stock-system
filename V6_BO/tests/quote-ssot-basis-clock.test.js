'use strict';
// Original74.d/51.a: preserve explicit quote basis and calendar identity.
// These are bounded synthetic counterexamples, not market acceptance.
const test=require('node:test'),assert=require('node:assert/strict');
const {auditQuoteSsot:audit,normalizeQuoteAtMs}=require('../src/core/quote-ssot-audit');
const at=Date.parse('2026-12-15T10:00:00+08:00');
const row=(extra={})=>({code:'600000',price:10,quoteAt:at,...extra});
const views=(a,b)=>[{view:'card',rows:[a]},{view:'detail',rows:[b]}];
for(const basis of ['qfq','hfq'])for(const skew of [0,1000])
 test('same price cannot certify differing '+basis+' basis with clock skew '+skew,()=>{
  const result=audit(views(row({priceBasis:'unadjusted'}),row({priceBasis:basis,quoteAt:at+skew}))).rows[0];
  assert.equal(result.status,'unknown');assert.ok(result.reasons.includes('price-basis-mismatch'));
 });
for(const basis of ['unknown','not-a-basis'])
 test('explicit '+basis+' price basis stays unknown at equal price',()=>{
  const result=audit(views(row({priceBasis:basis}),row({priceBasis:'unadjusted'}))).rows[0];
  assert.equal(result.status,'unknown');assert.match(result.reasons.join(','),/price-basis/);
 });
test('conflicting explicit price basis aliases cannot select a convenient value',()=>{
 for(const extra of [{adjust:'qfq'},{adjustment:'qfq'},{priceAdjustment:{mode:'qfq'}}]){
  const result=audit(views(row({priceBasis:'unadjusted',...extra}),row({priceBasis:'unadjusted'}))).rows[0];
  assert.equal(result.status,'unknown');assert.match(result.reasons.join(','),/price-basis-alias-conflict/);
 }
});
test('mixed known bases cannot certify one common comparison even with a same-basis conflict',()=>{
 const result=audit([...views(row({priceBasis:'unadjusted'}),row({priceBasis:'qfq'})),
  {view:'pool',rows:[row({priceBasis:'unadjusted',price:11})]}]).rows[0];
 assert.equal(result.status,'unknown');assert.ok(result.reasons.includes('price-basis-mismatch'));
});
test('impossible ISO calendar dates cannot normalize into a different real date',()=>{
 for(const date of ['2026-02-30','2026-02-29','2026-04-31']){
  const impossible=date+'T10:30:00+08:00';assert.equal(normalizeQuoteAtMs(impossible),null,impossible);
  const result=audit(views(row({quoteAt:impossible}),row({quoteAt:Date.parse(impossible)}))).rows[0];
  assert.equal(result.status,'unknown');
 }
});
test('valid leap date, zone offsets and milliseconds retain exact instants',()=>{
 for(const iso of ['2024-02-29T10:30:00.123+08:00','2024-02-29T10:30:00-07:00','2026-12-15T24:00:00+08:00'])
  assert.equal(normalizeQuoteAtMs(iso),Date.parse(iso));
 const known=views(row({priceBasis:'unadjusted',adjust:'unadjusted'}),row({priceBasis:'unadjusted'}));
 assert.equal(audit(known).rows[0].status,'consistent');
 known[1].rows[0].price=11;assert.equal(audit(known).rows[0].status,'conflict');
});
