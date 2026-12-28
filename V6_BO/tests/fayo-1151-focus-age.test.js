'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
const file=require.resolve('../em.js'),source=fs.readFileSync(file,'utf8');
const start=Date.parse('2026-11-13T10:00:00+08:00');
const plain=x=>JSON.parse(JSON.stringify(x));
function trace(){
 let now=start,open=true;
 const context=vm.createContext({require:createRequire(file),Date:class extends Date{static now(){return now;}},
  providerDay:()=>open});
 vm.runInContext(source.slice(source.indexOf('const focusWindows='),source.indexOf('function batchQuoteWarn(')),context);
 const publish=(deltas=[[12000,0],[1000,0]])=>{
  const quality={eastmoney:new Map(),tencent:new Map()},chosen=new Map(),timing=new Map();
  for(const [i,[age,lag]] of deltas.entries()){
   const code=String(600101+i);
   quality.eastmoney.set(code,'noRow');quality.tencent.set(code,'inWindow');
   chosen.set(code,{code,price:10,quoteSource:'tencent',quoteAt:now-age,receivedAt:now-lag,quoteFreshness:'recent-unverified'});
   timing.set(code,true);
  }
  context.recordFocusQuotes(quality,now,new Set(),chosen,timing);
 };
 const last=()=>plain(context.focusQuoteSummary().tencent);
 const check=()=>{const route={};return {prefer:context.preferFocusBackup(now,route),reason:route.reason};};
 return {publish,last,check,advance:ms=>now+=ms,close:()=>open=false,now:()=>now};
}
function paired(deltas){
 const h=trace();h.publish(deltas);h.advance(5000);h.publish(deltas);h.advance(5000);h.publish(deltas);
 assert.deepEqual(h.check(),{prefer:true,reason:'three-paired-recoveries'});return h;
}
test('MD06 three paired completions cannot promote a source that expired before the next dispatch',()=>{
 const h=paired();
 h.advance(3000);assert.equal(h.check().prefer,true);
 h.advance(1);assert.equal(h.last().currentSession.latest.eligible15s,1);
 assert.deepEqual(h.check(),{prefer:false,reason:'backup-timing-unverified'});
});
test('MD06 the actual receipt, not the later batch completion, governs the ten-second cutoff',()=>{
 const h=paired([[4000,2000],[3000,0]]);
 h.advance(8000);assert.equal(h.check().prefer,true);
 h.advance(1);assert.equal(h.last().currentSession.latest.eligible15s,2);
 assert.equal(h.check().prefer,false);
});
test('MD06 a missing current round or a withdrawn session cannot renew historical routing evidence',()=>{
 for(const action of [h=>h.close(),h=>h.publish([])]){
  const h=paired();h.advance(1);action(h);assert.equal(h.check().prefer,false);
 }
});
test('MD36 monitor aggregate retains distinct receipt and source ages, never codes or prices',async()=>{
 const h=paired([[12000,2000],[1000,0]]);
 h.advance(8001);
 const history=h.last(),period=history.currentSession;
 assert.deepEqual(period.latestAges,{receiptAgeMs:{count:2,min:8001,max:10001},sourceAgeMs:{count:2,min:9001,max:20001},receiptsOver10s:1});
 assert.equal(period.latest.eligible15s,1);
 assert.doesNotMatch(JSON.stringify(history),/600101|600102|quoteSource|pairToken|"price"/);
 const {focusReceipt}=await import('../public/nova/focus-receipt.mjs');
 const render=q=>JSON.stringify(focusReceipt({at:h.now(),backoff:{focusQuotes:{tencent:q}}},'tencent'));
 const valid=render(history);
 assert.match(valid,/最近一批距收件/);assert.match(valid,/最近一批距源报价/);
 assert.match(valid,/距收件超过 10 秒/);assert.match(valid,/8,001–10,001/);assert.match(valid,/9,001–20,001/);
 for(const bad of [{receiptsOver10s:0},{sourceAgeMs:{count:2,min:5,max:100}},
   {receiptAgeMs:{count:1,min:8001,max:10001}},{receiptsOver10s:3}]){
  const changed=structuredClone(history);Object.assign(changed.currentSession.latestAges,bad);
  const out=render(changed);assert.match(out,/实时覆盖待核/);assert.doesNotMatch(out,/最近一批时效覆盖/);
 }
 const old=structuredClone(history);delete old.currentSession.latestAges;
 assert.match(render(old),/最近一批时效覆盖/);assert.doesNotMatch(render(old),/最近一批距源报价/);
});
