import test from 'node:test';
import assert from 'node:assert/strict';
import {deriveCoreInputs} from '../public/nova/muse-core-chain.mjs';
import {recheckFourteen} from '../public/nova/muse-fourteen-recheck.mjs';
import {evidenceBoard} from '../public/nova/muse-wiring-shell.mjs';
import {runMarketPoolStockFlow} from '../public/nova/muse-flow-market-pool-stock.mjs';
const CODE='600000',DAY='2026-12-18';
const fourteen=(at=DAY+'T10:00:00+08:00',top=CODE)=>({code:top,fourteenReview:{code:CODE,tradeDate:DAY,status:'available',items:Array.from({length:14},(_,i)=>({i:i+1,name:'c'+(i+1),val:2,threshold:1,op:'>=',ok:true,at}))}});
test('模块14 十四未来时点不借view判hit，顶层异股拦截',()=>{
 const future=fourteen('2026-12-19T10:00:00+08:00');
 const d=deriveCoreInputs({code:CODE,analyzePayload:future,analyzeCode:CODE});
 assert.equal(d.fourteen.length,14);
 assert.ok(d.fourteen.every(x=>x.value===null));
 assert.equal(recheckFourteen(fourteen(DAY+'T10:00:00+08:00','000001'),{code:CODE}).status,'invalid');
});
test('模块14 自创形态不进证据组',()=>{
 const d=deriveCoreInputs({code:CODE,matchesPayload:{rows:[{code:CODE,pattern:'自创形态',reason:'x'},{code:CODE,pattern:'N字反转',reason:'y'}]}});
 assert.deepEqual(d.patterns.map(x=>x.id),['pattern-N字反转']);
});
test('模块14 evidenceBoard十四只认analyze',()=>{
 const only36=evidenceBoard({'/api/research/strategy36':{result:{evaluations:[]}}},'edit');
 assert.equal(only36.conditions.state,'missing');
 const onlyAnalyze=evidenceBoard({'/api/analyze':{fourteenReview:{items:[]}}},'edit');
 assert.notEqual(onlyAnalyze.conditions.state,'missing');
 assert.equal(onlyAnalyze.rules.state,'missing');
});
test('模块14 rules36重复id/目录不一致不ready，matched计数',()=>{
 const payload={catalog:{strategies:Array.from({length:36},(_,i)=>({id:'S'+(i+1)}))},result:{code:CODE,tradeDate:DAY,evaluations:Array.from({length:36},(_,i)=>({id:i===35?'S1':'S'+(i+1),status:'matched',checks:[]}))}};
 const r=runMarketPoolStockFlow({code:CODE,day:DAY,strategy36Payload:payload,strategy36Code:CODE,strategy36Date:DAY});
 const step=r.steps.find(s=>s.step==='rules36');
 assert.equal(step.state,'undecided');
 assert.equal(step.counts.matched,36);
});
