'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {bridgeExistingMarketSector:bridge,legacySectorProjection}=require('../src/core/sector-breadth-market-bridge');
const {evaluateDailySectorStrength:evaluate}=require('../src/strategy/daily-sector-strength');
const end=Date.parse('2026-11-10T10:03:00+08:00'),start=end-60000,memberAt=start-60000;
const source='eastmoney-clist-unverified-live',date='2026-11-10';
function fixture(){
 const groups=[[2,3,4,4,5],[15,12,-1,-2,-3],[-4,-3,-2,-1,0]],stocks=[],sectors=[];
 for(let j=0;j<3;j++){
  const members=[];
  for(let i=0;i<5;i++){const code=String(600001+j*100+i);members.push(code);stocks.push({code,pctChange:groups[j][i],vendorQuoteAt:end-5000,limitUp:false});}
  sectors.push({code:'BK'+(j+1),name:['设备','计算','医疗'][j],category:'industry',members,memberCount:5});
 }
 return {market:{date,source,universeSize:15,startedAt:new Date(start).toISOString(),retrievedAt:new Date(end).toISOString(),stocks},membership:{schemaVersion:1,source:'imported',provider:'licensed-industry-versioned',classificationVersion:'2026-11-10-main',tradeDate:date,observedAt:memberAt,sectors}};
}
function derived(){
 const {market,membership}=fixture();return {source:'imported',provider:source,tradeDate:date,observedAt:end,marketChangePct:1,sectors:membership.sectors.map(s=>({...s,source,tradeDate:date,observedAt:end,changePct:1,stocks:s.members.map(symbol=>({symbol,source,tradeDate:date,observedAt:end-5000,changePct:market.stocks.find(q=>q.code===symbol).pctChange,tradingStatus:'trading',isLimitUp:false}))}))};
}
const bad=[{sourceConflict:true},{quoteSourceConflict:true},{conflict:true},{retracted:true},{revoked:true},{evidenceStatus:'conflict'},{status:'withdrawn'},{sampleSet:'synthetic'}];
function assertBlocked(r){assert.equal(r.status,'unknown');assert.equal(r.canTrade,false);}
test('original one-snapshot ranking stays compatible and read-only, legacy member hash can still be projected',()=>{const {market,membership}=fixture(),before=structuredClone({market,membership});const r=bridge(market,membership);assert.equal(r.status,'imported-unverified');assert.equal(r.freshQuotes,15);assert.equal(r.study.rankedSectorCount,3);assert.equal(r.study.sectors.find(x=>x.code==='BK1').rank,1);assert.equal(r.canTrade,false);assert.equal(r.weightsChanged,false);assert.equal(r.rankingModified,false);assert.ok(legacySectorProjection(r));assert.deepEqual({market,membership},before);});
test('conflicted or revoked market snapshots cannot establish the sector benchmark',()=>{for(const flag of bad){const x=fixture();Object.assign(x.market,flag);assertBlocked(bridge(x.market,x.membership));}});
test('conflicted or revoked classification headers cannot produce a board study',()=>{for(const flag of bad){const x=fixture();Object.assign(x.membership,flag);assertBlocked(bridge(x.market,x.membership));}});
test('individual invalid membership rows cannot populate board ranks',()=>{for(const flag of bad){const x=fixture();Object.assign(x.membership.sectors[0],flag);assertBlocked(bridge(x.market,x.membership));}});
test('explicitly invalid quote and simultaneous limit-up/down are excluded without filling zero',()=>{for(const flag of [...bad,{limitUp:true,limitDown:true}]){const x=fixture();Object.assign(x.market.stocks[0],flag);const r=bridge(x.market,x.membership);assert.equal(r.status,'imported-unverified');assert.equal(r.freshQuotes,14);assert.equal(r.study.sectors.find(s=>s.code==='BK1').status,'unknown');assert.equal(r.study.rankedSectorCount,0);}});
test('missing f124, duplicate securities and future membership still fail existing gates',()=>{let x=fixture();delete x.market.stocks[0].vendorQuoteAt;assert.equal(bridge(x.market,x.membership).freshQuotes,14);x=fixture();x.market.stocks[1].code=x.market.stocks[0].code;assertBlocked(bridge(x.market,x.membership));x=fixture();x.membership.observedAt=start+1;assertBlocked(bridge(x.market,x.membership));});
test('direct imported sector study cannot bypass invalid snapshot declarations',()=>{for(const flag of [...bad,{synthetic:true}]){const s=derived();Object.assign(s,flag);assertBlocked(evaluate(s,{asOf:end}));}});
test('direct imported sector study rejects conflicted sector records',()=>{for(const flag of bad){const s=derived();Object.assign(s.sectors[0],flag);const r=evaluate(s,{asOf:end});assert.equal(r.sectors.find(x=>x.code==='BK1').status,'unknown');assert.equal(r.rankedSectorCount,0);}});
test('direct imported sector study rejects conflicted, suspended or contradictory tradable constituents',()=>{for(const flag of [...bad,{suspended:true},{tradable:false},{isLimitUp:true,isLimitDown:true}]){const s=derived();Object.assign(s.sectors[0].stocks[0],flag);const r=evaluate(s,{asOf:end});assert.equal(r.sectors.find(x=>x.code==='BK1').status,'unknown');assert.equal(r.rankedSectorCount,0);}});
test('actual halted member is still a missing observation, not a 0% return',()=>{const s=derived();Object.assign(s.sectors[0].stocks[0],{tradingStatus:'halted',suspended:true,tradable:false,changePct:null});const r=evaluate(s,{asOf:end}),row=r.sectors.find(x=>x.code==='BK1');assert.equal(row.status,'unknown');assert.equal(row.haltedCount,1);assert.equal(row.observedStocks,4);});
test('known good direct import retains original ranking and no authority',()=>{const r=evaluate(derived(),{asOf:end});assert.equal(r.status,'imported-unverified');assert.equal(r.rankedSectorCount,3);assert.equal(r.canTrade,false);assert.equal(r.autoPromotion,false);});
