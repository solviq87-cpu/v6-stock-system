import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {dateTime,scrubSensitiveString} from '../public/nova/ui.js';
import {projectSearchResults,searchObservation} from '../public/nova/search-evidence.mjs';
import {quoteObservationView} from '../src/core/quote-observation-view.js';
import {stockMeasurements} from '../src/core/stock-measurements.js';

const source=readFileSync(new URL('../public/nova/app.js',import.meta.url),'utf8');
const start=source.indexOf('function searchQuoteValues('),end=source.indexOf('function openSearch()',start);
assert.ok(start>=0&&end>start);
const day='2026-12-25',at=Date.parse(day+'T13:59:00+08:00');
function item(){
 const raw={code:'000063',name:'样本科技',price:12,pct:0,preClose:12,quoteAt:at,receivedAt:at+1200,
  tradeDate:day,quoteSource:'tencent',priceBasis:'unadjusted',canTrade:false,canNotify:false};
 const now=at+15000,session=d=>d===day;
 const currentQuote={code:raw.code,...quoteObservationView(raw,now),priceBasis:raw.priceBasis,
  ...stockMeasurements(raw,null,{session,now}),closingBasisReview:null,baseUntil:at+600000};
 return {code:raw.code,name:raw.name,price:raw.price,pct:raw.pct,currentQuote};
}
function view(now){
 const node={classList:{add(){}},removeAttribute(key){delete this[key];}};
 const {paint,select}=runInNewContext(source.slice(start,end)+'\n({paint:paintSearchQuote,select:searchSelection})',{
  searchObservation:row=>searchObservation(row,now()),dateTime,scrubSensitiveString
 });
 return {paint:row=>{paint(node,row);return node;},select};
}
test('native C05 preserves leading zeroes and true zero, and rechecks on click before repaint',()=>{
 let now=at+15000;
 const {paint,select}=view(()=>now);
 const [row]=projectSearchResults({ok:true,items:[item()]},'科技').items;
 const node=paint(row);
 assert.match(node.textContent,/¥12\.00 · 0\.00%.*未核实.*tencent.*13:59:00/);
 assert.match(node.title,/接收 .*13:59:01/);
 assert.equal(select(row).quoteAt,at);
 assert.equal(select(row).code,'000063');
 now++;
 const late=select(row);
 assert.equal(late.price,undefined);
 assert.equal(late.currentQuote,undefined);
 assert.equal(late.canTrade,false);
 assert.equal(late.canNotify,false);
 paint(row);
 assert.match(node.textContent,/过期/);
 assert.doesNotMatch(node.textContent,/¥|%/);
 assert.equal(node.title,undefined);
});
test('native C05 refuses unbound top-level values, keeps a valid historical selection without passing its price',()=>{
 const {paint,select}=view(()=>at+15000);
 for(const patch of [null,{code:'600000'},{quoteSource:'sina'},{receivedAt:at+15001},{sourceConflict:true}]){
  const row=item();
  row.currentQuote=patch&&{...row.currentQuote,...patch};
  assert.doesNotMatch(paint(row).textContent,/¥|%/);
  assert.equal(select(row).price,undefined);
 }
 const close={code:'000063',name:'样本科技',closeDay:day,closeSnapshotId:'a'.repeat(24),historicalOnly:true,
  canTrade:false,canNotify:false,currentQuote:null,price:null,pct:null};
 const selected=select(projectSearchResults({ok:true,items:[close]},close.code).items[0]);
 assert.equal(selected.closeDay,day);
 assert.equal(selected.closeSnapshotId,close.closeSnapshotId);
 assert.equal(selected.historicalOnly,true);
 assert.equal(selected.price,undefined);
});
