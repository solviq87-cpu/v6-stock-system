'use strict';
// Synthetic pipeline characterization: no market-fetch, orders or notifications.
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {loadPack,evaluateCandidate}=require('../src/strategy/strategy-service');
const {scanUniverseWithRationale}=require('../src/strategy/scan-with-rationale');
const {screeningRecord}=require('../src/core/research-workspace-decision');
const market={breadthScore:68,indexTrendScore:72,marketVolumeScore:65,riskScore:30,volatilityScore:42,sentimentScore:70};
function fixture(){
 const bars=[];
 for(let i=0;bars.length<46;i++){
  const date=new Date(Date.UTC(2026,0,5+i));if([0,6].includes(date.getUTCDay()))continue;
  const value=10+bars.length*.055;
  bars.push({date:date.toISOString().slice(0,10),open:value,high:value+.2,low:value-.2,close:value+.06,volume:1000000,amount:11000000});
 }
 const now=Date.parse(bars.at(-1).date+'T15:10:00+08:00');
 return {now,stock:{symbol:'600001',code:'600001',name:'合成版本核对',bars,close:bars.at(-1).close,feed:{source:'imported',timestamp:now},
  trendScore:75,relativeStrengthScore:70,maAlignmentScore:70,momentumScore:65,closeStrengthScore:65,turnoverQualityScore:60,
  breakoutScore:68,volumeScore:62,positionScore:65,fundFlowScore:70,liquidityScore:70,riskScore:25,oversoldScore:20,reversalScore:20}};
}
const withoutMetadata=({strategyVersion,strategyConfigHash,...rest})=>rest;
test('the actual configured pack version and content identity survive the original evaluation',()=>{
 const {stock}=fixture(),pack=loadPack(),before=structuredClone(pack);
 const original=evaluateCandidate({stock,market}),explicit=evaluateCandidate({stock,market,strategies:pack});
 assert.equal(original.strategyVersion,pack.version);
 assert.equal(original.strategyConfigHash,crypto.createHash('sha256').update(JSON.stringify(pack)).digest('hex'));
 assert.equal(original.strategyConfigHash,explicit.strategyConfigHash);
 assert.deepEqual(withoutMetadata(original),withoutMetadata(explicit));assert.deepEqual(pack,before);
 const changed=structuredClone(pack);changed.strategies[0].minScore++;
 const revision=evaluateCandidate({stock,market,strategies:changed});
 assert.equal(revision.strategyVersion,pack.version);assert.notEqual(revision.strategyConfigHash,original.strategyConfigHash);
});
test('a custom config without a declared version retains unknown version and identical evaluation behavior',()=>{
 const {stock}=fixture(),pack=loadPack(),full=evaluateCandidate({stock,market,strategies:pack});
 for(const strategies of [pack.strategies,{strategies:pack.strategies},{...pack,version:''},{...pack,version:null}]){
  const out=evaluateCandidate({stock,market,strategies});assert.equal(out.strategyVersion,null);
  assert.match(out.strategyConfigHash,/^[a-f0-9]{64}$/);assert.deepEqual(withoutMetadata(out),withoutMetadata(full));
 }
});
test('original scanner, candidate rationale and frozen screen consume the same real pack metadata without invented horizons',()=>{
 const {stock,now}=fixture(),risk={...structuredClone(stock),symbol:'600002',code:'600002',isST:true};
 const before=structuredClone([stock,risk]),out=scanUniverseWithRationale({stocks:[stock,risk],market,now});
 const expected=evaluateCandidate({stock,market}),row=out.items.find(x=>x.symbol===stock.symbol);
 assert.equal(row.strategy.version,loadPack().version);assert.equal(row.strategy.configHash,expected.strategyConfigHash);
 assert.equal(row.rationale.strategyVersion,row.strategy.version);assert.equal(row.rationale.strategyConfigHash,row.strategy.configHash);
 assert.equal(row.score,expected.finalScore);assert.equal(row.strategy.pass,expected.pass);
 assert.equal(out.items.find(x=>x.symbol===risk.symbol).tradable,false);assert.equal(out.items.find(x=>x.symbol===risk.symbol).blockedBySafety,true);
 const record=screeningRecord(out,{asOf:now,provenance:'synthetic-metadata-consumer-test'}),saved=record.rows.find(x=>x.symbol===stock.symbol).researchContext;
 assert.equal(saved.strategyVersion,row.rationale.strategyVersion);assert.equal(saved.strategyConfigHash,row.rationale.strategyConfigHash);
 assert.equal(saved.horizon,null);assert.equal(saved.holdingPeriod,null);assert.equal(saved.expiresAt,null);assert.equal(saved.validUntil,null);
 assert.equal(saved.signalId,null);assert.deepEqual([stock,risk],before);
});
