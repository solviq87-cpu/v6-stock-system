import test from 'node:test';
import assert from 'node:assert/strict';
import {adaptWire08} from '../public/nova/muse-batch72-wire08.mjs';
import {consumeComplex52} from '../public/nova/muse-p2a-complex52.mjs';

const code='600000',date='2026-12-18',ctx={role:'edit',now:Date.parse(date+'T16:00:00+08:00'),tradeDay:date,requestCode:code};
const bar={date,volume:494764.86,volumeUnit:'lots',volumeShares:49476486,volumeStatus:'reported',
  amount:516867852,amountUnit:'CNY',amountYuan:516867852,amountMethod:'reported',amountStatus:'reported'};
function read(id,patch={},envelope={}){
 const response={code,rows:[{...bar,...patch}],...envelope};
 return consumeComplex52({'/api/kline':response},ctx).rows.find(x=>x.id===id).state;
}
test('FD024 accepts original FAYO lots, keeps exact shares and vetoes conflicting evidence',()=>{
 const first=adaptWire08({klineRows:[bar]},ctx).find(x=>x.id==='FD024');
 assert.equal(first.evidence.rows[0].normalized,49476486);
 assert.equal(first.evidence.rows[0].rawUnit,'lots');
 assert.equal(read('FD024'),'consumed');
 for(const patch of [{volumeShares:49476500},{sharesPerLot:10},{volumeStatus:'conflict'},
   {volume:0.001,volumeShares:null},{volumeStatus:'invalid'},{volumeUnitConflict:true}])
  assert.equal(read('FD024',patch),'invalid',JSON.stringify(patch));
 assert.equal(read('FD024',{volumeUnit:undefined}),'missing');
});
test('FD025 respects the original amount status and does not promote estimates',()=>{
 assert.equal(read('FD025'),'consumed');
 for(const patch of [{amountStatus:'conflict'},{amountYuan:1},{amountStatus:'invalid'},
   {amountMethod:'close-times-volume-estimate'}])
  assert.equal(read('FD025',patch),'invalid');
 assert.equal(read('FD025',{amountStatus:'estimate',amountYuan:null,amountMethod:'close-times-volume-estimate'}),'undetermined');
});
test('C06 binds actual envelope identity and bar dates before consuming units',()=>{
 for(const id of ['FD024','FD025']){
  assert.equal(read(id,{}, {code:'000001'}),'invalid');
  assert.equal(read(id,{code:'000001'}),'invalid');
  assert.equal(read(id,{date:'2026-02-29'}),'invalid');
  assert.equal(read(id,{}, {rows:[bar,bar]}),'invalid');
  assert.equal(read(id,{}, {dataQuality:{securityIdentity:'mismatched'}}),'invalid');
  assert.equal(read(id,{date:undefined}),'undetermined');
  assert.equal(read(id,{}, {code:undefined}),'undetermined');
  assert.equal(read(id,{date:'2026-12-17'}),'stale');
 }
});

test('C06 evidence view uses the same source units and conflicts as dispatch',async()=>{
 const {verifyCardWithTier}=await import('../public/nova/muse-card-tier-verify.mjs');
 for(const status of ['reported','conflict']){
  const payload={code,rows:[{...bar,volumeStatus:status,amountStatus:status}]};
  const denied=verifyCardWithTier('C06',{'/api/kline':payload},{...ctx,role:'view'});
  assert.equal(denied.responseVerified,false);
  const fields=verifyCardWithTier('C06',{'/api/kline':payload},ctx).fieldStates;
  for(const key of ['rows[].volume','rows[].amount']){
   assert.equal(denied.fieldStates.find(f=>f.field===key).state,'skipped');
   assert.equal(fields.find(f=>f.field===key).state,status==='reported'?'ok':'invalid');
  }
 }
});

import {chartSeries} from '../src/core/stock-measurements.js';
import {klineObservation} from '../src/core/quote-observation-view.js';
import {simulatedMarker,observationSimulated} from '../public/nova/muse-wiring-state.mjs';
import {verifyCardWithTier} from '../public/nova/muse-card-tier-verify.mjs';
function produced() {
 const session = d => ![0,6].includes(new Date(d).getUTCDay());
 const history={code,adjust:'qfq',frequency:'1d',receivedAt:ctx.now-100,src:'em',
  volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported',
  rows:[{date,open:10,high:11,low:9.5,close:10,volume:800,turnover:1,amount:800000}]};
 return JSON.parse(JSON.stringify({ok:true,code,...chartSeries(history,{period:'day',code,session,now:ctx.now}),
   currentQuote:null,dataQuality:klineObservation(history,history.rows,{now:ctx.now,expectedCode:code,session})}));
}
test('C06 accepts dated provider envelope for observation only, without reclassifying historical data as live',()=>{
 const p=produced();
 assert.equal(simulatedMarker(p),true);
 assert.equal(observationSimulated('/api/state',p),true);
 assert.equal(observationSimulated('/api/kline',p),false,JSON.stringify(p));
 const result=verifyCardWithTier('C06',{'/api/kline':p},ctx);
 assert.equal(result.responseVerified,false);
 for(const key of ['rows[].volume','rows[].amount'])
  assert.equal(result.fieldStates.find(f=>f.field===key).state,'ok',JSON.stringify(p));
 for(const id of ['FD024','FD025']){
  assert.equal(read(id,{},p),'consumed');
  for(const patch of [{retracted:true},{withdrawn:true},{sourceConflict:true},{amountUnitConflict:true},
    {receivedAt:ctx.now+1},{simulated:true},{nested:{mode:'historical-bars'}},
    {canTrade:true},{verifiedLive:true},{periodComplete:false},{canNotify:true}])
   assert.notEqual(read(id,{}, {...p,rows:[{...p.rows[0],...patch}]}),'consumed');
  for(const patch of [{canTrade:true},{canNotify:true},{verifiedLive:true},{dataQuality:null},
      {status:'simulated'},{status:'mock'},{status:'replay'},{status:'fixture'}])
   assert.notEqual(read(id,{}, {...p,...patch}),'consumed');
  for(const patch of [{amountMethod:'close-times-volume-estimate'},{receivedAt:ctx.now+1},
      {source:' '},{source:{}},{mode:'live'},{mode:undefined},{dailyFinality:'not-settled'},
      {priceBasis:'unadjusted'},{receivedAt:Date.parse(date+'T15:09:59.999+08:00')},
      {freshness:'future'},{verifiedLive:true},{canTrade:true},{canNotify:true},
      {dailyBarFinalityUsable:false},{mode:'historical-bars-mock'},{simulated:true}])
   assert.notEqual(read(id,{}, {...p,dataQuality:{...p.dataQuality,...patch}}),'consumed',JSON.stringify(patch));
 }
});

test('Observation source check rejects replay index rows without changing the live guard',()=>{
 assert.equal(observationSimulated('/api/state',{dashboard:{indices:[{priceType:'replay'}]}}),true);
 assert.equal(observationSimulated('/api/state',{dashboard:{indices:[{status:'mock'}]}}),true);
});
