'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {screeningRecord}=require('../src/core/research-workspace-decision');
const original=require('../strategies/a-share-strategy-pack.json');
function stocks(){
 return ['600519','600000'].map(symbol=>({
  symbol,market:'main',feed:{source:'imported',timestamp:Date.now()-1000},
  bars:Array.from({length:42},(_,i)=>({open:10+i,low:10+i,high:11+i,close:10.5+i,volume:500000}))
 }));
}
for(const variant of ['','research-v2-']){
 const {scanUniverse}=require('../src/strategy/'+variant+'universe-scanner');
 const {ledgerBacktest}=require('../src/strategy/'+variant+'position-ledger-backtest');
 const {rankCandidates}=require('../src/strategy/'+variant+'strategy-service');
 test(variant+'default pack is pinned per scan, ranking and multi-session ledger',t=>{
  let reads=0;
  const read=fs.readFileSync;
  t.mock.method(fs,'readFileSync',function(file,...args){
   if(!String(file).replaceAll('\\','/').endsWith('/a-share-strategy-pack.json'))return read.call(this,file,...args);
   const pack=structuredClone(original);
   pack.strategies[0].minScore+=reads++;
   pack.privateKey='NEVER_EXPORT';
   return JSON.stringify(pack);
  });
  const input={stocks:stocks()};
  const report=scanUniverse(input);
  assert.equal(reads,1);
  assert.equal(report.items.length,2);
  assert.ok(report.items.every(i=>i.strategy.configHash===report.strategyBinding.configHash));
  assert.equal(report.strategyBinding.parameters.length,5);
  assert.throws(()=>{report.strategyBinding.parameters[0].minScore=0;});
  const stored=screeningRecord(report);
  assert.equal(stored.strategyBinding.configHash,report.strategyBinding.configHash);
  assert.ok(!JSON.stringify(stored).includes('NEVER_EXPORT'));
  const later=scanUniverse(input);
  assert.equal(reads,2);
  assert.notEqual(later.strategyBinding.configHash,stored.strategyBinding.configHash);
  assert.equal(later.strategyBinding.parameters[0].minScore,stored.strategyBinding.parameters[0].minScore+1);
  assert.equal(screeningRecord(structuredClone(report)).strategyBinding,undefined);
  report.items[0].strategy.configHash=later.strategyBinding.configHash;
  assert.throws(()=>screeningRecord(report),/策略版本/);
  const ranked=rankCandidates(input);
  assert.equal(reads,3);
  assert.equal(ranked[0].strategyConfigHash,ranked[1].strategyConfigHash);
  const ledger=ledgerBacktest({...input,start:27,end:39});
  assert.equal(ledger.equity.length,13);
  assert.equal(reads,4);
  ledgerBacktest({...input,selectCandidates:()=>[]});
  assert.equal(reads,4);
 });
}
