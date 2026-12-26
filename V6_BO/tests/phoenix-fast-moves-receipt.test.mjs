import test from 'node:test';
import assert from 'node:assert/strict';
import {createFastStockMoves} from '../src/core/fast-stock-moves.js';
import {readCardEvidence} from '../public/nova/card-audit.mjs';

const path='/api/fast-stock-moves',day='2026-12-22',code='600884';
const at=Date.parse(day+'T14:20:00+08:00');
const servedAt=Date.parse(day+'T22:50:00+08:00');

async function inspect(fastStockMoves,providerLimits){
 const response={schemaVersion:1,servedAt,trading:false,isSnapshot:true,fastStockMoves};
 if(providerLimits)response.providerLimits=providerLimits;
 const calls=[];
 const api=async(url,{method})=>{
  assert.equal(method,'GET');
  if(url==='/api/state')return {sessionRole:'edit',authenticated:true,snapshotSchemaVersion:1,dashboard:{},
   marketClock:{day,trading:false,openDay:true}};
  calls.push(url);
  return response;
 };
 const {cards}=await readCardEvidence({api,role:'edit',code,signal:new AbortController().signal,onlyPaths:[path]});
 assert.deepEqual(calls,[path]);
 const routes=cards.flatMap(c=>c.routes.filter(r=>r.path===path));
 assert.ok(routes.length);
 return routes.map(r=>r.reason);
}

for(const [name,limits] of [['absent',undefined],['idle',[{provider:'tencent',active:0,queued:0,restrictionStatus:null}]]]){
 test('C38 missing after-hours publication remains unconfirmed, providerLimits '+name,async()=>{
  for(const reason of await inspect(null,limits))
   assert.match(reason,/业务条件未满足.*非交易时段.*暂无异动快照/);
 });
 test('C38 same-session observation with no triggered event remains readable, providerLimits '+name,async()=>{
  const publication=createFastStockMoves()([code],[{code,price:10,quoteAt:at,receivedAt:at+100,
   canTrade:true,priceBasis:'unadjusted',quoteSource:'tencent',quoteMode:'public-live-unverified'}],at+300);
  assert.equal(publication.tradeDate,day);
  assert.equal(publication.observed,1);
  assert.deepEqual(publication.minuteSpeeds,[]);
  for(const reason of await inspect(publication,limits))assert.match(reason,/^已读取/);
 });
}
