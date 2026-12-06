'use strict';
// Isolated candle-method fixtures; never real market evidence.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {advancePriceEventResearch:advance}=require('../src/core/price-event-research-agent');
const dates=Array.from({length:35},(_,i)=>new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10));
const at=d=>Date.parse(d+'T16:30:00+08:00');
function input(n=30){return {stock:{symbol:'600000',provider:'fixture',source:'fixture',priceBasis:'unadjusted',observedAt:at(dates[n-1]),bars:dates.slice(0,n).map(date=>({date,open:10,high:10.1,low:9.9,close:10.05,volume:10000,knownAt:at(date)}))},decisionAt:at(dates[n-1]),tradeDates:dates,observationHash:'a'.repeat(64),evidenceBundleHash:'b'.repeat(64)};}
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-price-source-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));let clock=at(dates[29]);t.mock.method(Date,'now',()=>clock);return {root,setClock:value=>{clock=value;}};}
test('a foreign historical candle cannot be relabelled as the enclosing research symbol',t=>{
 const {root}=setup(t);
 for(const patch of [{code:'000001'},{symbol:'600001'},{exchange:'SZSE'}]){
  const x=input();Object.assign(x.stock.bars[0],patch);
  assert.throws(()=>advance(root,x),/证券|身份/);assert.deepEqual(fs.readdirSync(root),[]);
 }
});
test('explicit parent, feed and nested candle conflicts reject before any archive write',t=>{
 const {root}=setup(t);
 for(const location of ['parent','feed','bar'])for(const value of [true,null,'false']){
  const x=input(),row=location==='parent'?x.stock:location==='bar'?x.stock.bars[0]:(x.stock.feed={});row.sourceConflict=value;
  assert.throws(()=>advance(root,x),/冲突|证据/);assert.deepEqual(fs.readdirSync(root),[]);
 }
});
test('a withdrawn input cannot score or revise an already frozen hypothesis',t=>{
 const {root,setClock}=setup(t),first=input();advance(root,first);setClock(at(dates[30]));
 const before=fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.json')).map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]);assert.equal(before.length,1);
 for(const field of ['withdrawn','retracted','superseded'])for(const location of ['parent','bar']){
  const x=input(31);(location==='parent'?x.stock:x.stock.bars.at(-1))[field]=true;
  assert.throws(()=>advance(root,x),/撤回|证据/);
  assert.deepEqual(fs.readdirSync(root,{recursive:true}).filter(n=>n.endsWith('.json')).map(n=>[n,fs.readFileSync(path.join(root,n),'utf8')]),before);
 }
});
test('explicit false conflict flags and matching candle ownership remain compatible',t=>{
 const {root}=setup(t),x=input();x.stock.sourceConflict=false;x.stock.feed={quoteSourceConflict:false};
 for(const b of x.stock.bars)Object.assign(b,{code:'600000',exchange:'SSE',conflict:false});
 const r=advance(root,x);assert.ok(r.currentHypothesis);assert.equal(r.forwardValidation.evaluated,0);assert.equal(r.canTrade,false);assert.equal(r.verifiedLive,false);
});
