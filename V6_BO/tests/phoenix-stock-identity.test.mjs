import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import * as marketEvidence from '../public/nova/market-evidence.js';
import * as nativeMarket from '../public/nova/market.js';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const at=Date.parse('2026-12-22T10:30:00+08:00');
const tick={code:'600001',price:10,pct:0,quoteAt:at,quoteSource:'sample',quoteStatus:'recent-unverified',receivedAt:at+10,tradeDate:'2026-12-22'};
function register(){
 const source=html.slice(html.indexOf('var LIVE_STOCKS='),html.indexOf('function liveStockArrays(){'));
 return runInNewContext(source+'({add:regStock,rows:LIVE_STOCKS})',{
  CFG:{endpoints:{}},nativeMarket,marketEvidence,Date:class extends Date{static now(){return at+1000}}
 });
}

test('Phoenix refuses suffix collisions, exchange mismatches and conflicting symbol aliases before caching',()=>{
 const {add,rows}=register();
 for(const patch of [{code:'X600001'},{code:'1600001'},{code:'sz600001'},{code:'600001.SZ'},
   {symbol:'600002'},{code:['600001']},{currentQuote:{...tick,code:'600002'}}])
  assert.equal(add({...tick,...patch},'搜索'),-1,JSON.stringify(patch));
 assert.equal(rows.length,0);
 for(const code of ['600001','sh600001','600001.SH'])assert.equal(add({...tick,code},'搜索'),0);
 assert.equal(rows.length,1);
});
test('Phoenix quarantines conflicting same-tick detail and does not restore on a stale or disputed receipt',()=>{
 const {add,rows}=register();
 add(tick,'自选');
 add({...tick,currentQuote:{...tick,price:11}},'搜索');
 assert.equal(rows[0].price,null);
 assert.equal(rows[0].quoteConflict,true);
 for(const patch of [{sourceConflict:true},{quoteSourceConflict:true},{delayed:true},{priceBasis:'qfq'},{evidenceStatus:'conflict'},{simulated:true},{readOnlyBackup:true},{quoteStatus:'unknown'},{quoteStatus:'stale'},{tradeDate:null},{quoteAt:at+2,receivedAt:null},{tradeDate:'20261221'},{receivedAt:at-1},{receivedAt:at+1100},{withdrawn:true}]){
  add({code:tick.code,currentQuote:{...tick,quoteAt:at+1,...patch}},'搜索');
  assert.equal(rows[0].price,null,JSON.stringify(patch));
 }
 add({code:tick.code,currentQuote:{...tick,quoteAt:at+2,price:12}},'搜索');
 assert.equal(rows[0].price,12);
 assert.equal(rows[0].quoteConflict,false);
});
test('Phoenix rejects cross-day and reversed receipts on first display, including nested quotes',()=>{
 for(const patch of [{tradeDate:'20261221'},{receivedAt:at-1},{receivedAt:at+1100},{withdrawn:true},{quoteSourceConflict:true}]){
  for(const raw of [{...tick,...patch},{code:tick.code,currentQuote:{...tick,...patch}}]){
   const {add,rows}=register();
   add(raw,'自选');
   assert.equal(rows[0]?.price??null,null,JSON.stringify(raw));
  }
 }
});

test('A withdrawal clears an existing quote across pools until a newer complete receipt arrives',()=>{
 for(const patch of [{revoked:true},{invalidatedAt:at},{superseded:true},{quoteStatus:'expired'},{withdrawn:true}]){
  const {add,rows}=register();
  add(tick,'自选');
  add({code:tick.code,currentQuote:{...tick,...patch}},'搜索');
  add(tick,'自选');
  assert.equal(rows[0].price,null);
  assert.equal(rows[0].canNotify,false);
  add({...tick,quoteAt:at+1,price:12},'自选');
  assert.equal(rows[0].price,12);
 }
});
