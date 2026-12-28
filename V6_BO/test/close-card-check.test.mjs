import test from 'node:test';
import assert from 'node:assert/strict';
import {closeCardCheck} from '../public/nova/close-card-check.mjs';
import research from '../src/strategy/research36.js';
import close from '../src/strategy/research36-close.js';
import native from '../myrules.js';

const code='600000',date='2025-12-19',expected={code,date};
const quoteAt=Date.parse(date+'T15:15:00+08:00'),receivedAt=quoteAt+1000,now=quoteAt+3000;
const flags={retrospective:true,canTrade:false,canTrain:false,canNotify:false};
const quoteRecordId='b'.repeat(64);
function analysis(){
 const r=native.evaluateOne({stock:{code,price:10,floatCap:6e9},rows:[]},null,{includeComparisons:true});
 for(const item of r.items)if(!item.unknown)Object.assign(item,{at:receivedAt,source:'tencent'});
 const fourteenReview={...r,...flags,tradeDate:date,comparisonVersion:1,status:'available',
   quoteRecordId,quoteAt,receivedAt,evaluatedAt:now};
 return {'/api/analyze':{ok:true,code,price:10,quoteAt,quoteRecordId,fourteenReview,asOf:date},
   '/api/kline':{ok:true,code,asOf:date,rows:[{date,close:10}]}};
}
function rules(){
 const focusBar={date,close:10,low:9,high:10,periodComplete:true,adjustedPreviousClose:9};
 const closeMeasures={...flags,code,tradeDate:date,source:'tencent',scope:'market-close',price:10,
  receivedAt,availableAt:receivedAt,quoteAt,quoteRecordId,turnoverStatus:'consistent',turnover:4};
 const result=close.evaluateClose(expected,{focusBar,closeMeasures},now);
 return {'/api/research/strategy36':{ok:true,catalog:research.getCatalog(),result}};
}
test('C06 cross-checks all native rows against the selected close and keeps missing board evidence explicit',()=>{
 const lines=closeCardCheck('C06',analysis(),expected);
 assert.match(lines[0],/可判 2\/14/);
 assert.equal(lines.filter(s=>/^\d+ ·/.test(s)&&!s.startsWith(code)).length,14);
 assert.match(lines.join(' '),/不能准入/);
 for(const mutate of [
  t=>t['/api/analyze'].fourteenReview.items[1].branches[0][0].val=50,
  t=>t['/api/analyze'].fourteenReview.hits++,
  t=>t['/api/kline'].rows[0].close=11,
  t=>t['/api/kline'].code='000001',
  t=>t['/api/analyze'].ok=false]){
  const t=analysis();mutate(t);assert.match(closeCardCheck('C06',t,expected)[0],/未采信/);
 }
});
test('C29 verifies 36 catalog definitions and rejects contradictory passes, units, codes and clocks',()=>{
 const lines=closeCardCheck('C29',rules(),expected);
 assert.match(lines[0],/可判 1\/36/);assert.equal(lines.length,37);
 assert.match(lines.join(' '),/研究候选/);assert.match(lines.join(' '),/缺少字段证据/);
 for(const mutate of [
  (r,c)=>c.pass=false,(r,c)=>c.threshold=[1,7],(r,c)=>c.evidence.unit='shares',
  (r,c)=>c.evidence.recordedAt=now+1,(r,c)=>c.evidence.code='000001',
  r=>r.evaluations.pop(),r=>r.evaluations[0].checks=[],r=>r.canTrain=true]){
  const table=rules(),r=table['/api/research/strategy36'].result;
  mutate(r,r.evaluations.find(e=>e.id==='turnover').checks[0]);
  assert.match(closeCardCheck('C29',table,expected)[0],/未采信/);
 }
});
test('no unsolicited evaluation for other cards or an absent dated result',()=>{
 assert.deepEqual(closeCardCheck('C03',{},expected),[]);
 assert.match(closeCardCheck('C29',{},expected)[0],/缺少/);
 assert.match(closeCardCheck('C06',analysis(),{code,date:'2025-02-30'})[0],/缺少/);
});
