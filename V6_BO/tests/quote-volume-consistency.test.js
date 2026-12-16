'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {parse}=require('../src/core/public-market');
const {reviewQuoteSnapshotFields}=require('../src/core/recommendation-evidence-review');
const {dashboardView}=require('../src/core/dashboard-view');
const {createV6MatchesSnapshotStore}=require('../src/core/v6-matches-snapshot');
const at=Date.parse('2026-12-16T16:14:55+08:00');
function wire(code,volume){
 const a=Array(46).fill('');
 Object.assign(a,{2:code,3:'119.72',4:'120',6:String(volume),30:'20261216161455'});
 return 'v_sh'+code+'="'+a.join('~')+'";';
}
test('Tencent quote and diagnostic use shares for STAR and lots for the main board',()=>{
 for(const code of ['688981','689009']){
  const q=parse('tencent',wire(code,37037915),code);
  assert.equal(q.volume,37037915);assert.equal(q.volumeUnit,'share');
  const avg=4478150000/q.volume;
  assert.ok(avg>=119.11&&avg<=122.58);
 }
 assert.equal(parse('tencent',wire('600000',441482),'600000').volume,44148200);
 assert.equal(parse('tencent',wire('688981',0),'688981').volume,0);
});
test('the same provider observation keeps raw units and an exact share count through selection, dashboard, push and all matches',()=>{
 for(const [unit,volume,shares] of [['shares',37037915,37037915],['lots',441482,44148200],['lots',0,0],[null,441482,null]]){
  const raw={code:'688981',name:'样本',price:119.72,pct:0,volume,volumeUnit:unit,
   amount:4478150000,amountUnit:'CNY',amountMethod:'reported',quoteAt:at,receivedAt:at+100,quoteSource:'tencent'};
  const frozen={...reviewQuoteSnapshotFields(raw),code:raw.code,price:raw.price,pct:0,hit:[{id:2,text:'隔离'}]};
  const d=dashboardView({candidatePool:[frozen],signals:[],stocks:[]},null,at+500);
  const store=createV6MatchesSnapshotStore();
  assert.ok(store.publish({items:[frozen],board:'all',asOf:at+100,totalScanned:1}).ok);
  const projected=[frozen,d.rows[0],d.pushes.items[0],store.page().items[0]];
  for(const x of projected){
   assert.equal(x.volume,volume);assert.equal(x.volumeUnit,unit);
   assert.equal(x.volumeShares,shares);
   assert.equal(x.amountUnit,'CNY');assert.equal(x.amount,4478150000);
   assert.equal(x.amountMethod,'reported');
  }
 }
});

test('ambiguous lot sizes, contradictory totals and estimates stay distinct through repeated projections',()=>{
 for(const extra of [{sharesPerLot:200},{volumeShares:22}]){
  const source={volume:22,volumeUnit:'lots',amount:123,amountUnit:'CNY',amountMethod:'close-times-volume-estimate',...extra};
  const copy=reviewQuoteSnapshotFields(reviewQuoteSnapshotFields(source));
  assert.equal(copy.volume,22);assert.equal(copy.volumeShares,null);
  assert.equal(copy.volumeUnitConflict,true);assert.equal(copy.sourceConflict,true);assert.equal(copy.amountMethod,'close-times-volume-estimate');
 }
 const unknown=reviewQuoteSnapshotFields({volume:800,amount:150});
 assert.equal(unknown.volumeShares,null);assert.equal(unknown.amountUnit,null);assert.equal(unknown.amountMethod,null);
});
