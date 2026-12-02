'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {barsToIndicators}=require('../src/strategy/historical-indicators');
const {historicalIndicatorDictionary}=require('../src/strategy/historical-indicator-dictionary');
const bars=Array.from({length:80},(_,i)=>{
 const close=20+i/10+[0,1,-.5,.25,-.75][i%5];
 return {date:new Date(Date.UTC(2026,0,i+1)).toISOString().slice(0,10),open:close,close,high:close+.5,low:close-.5,volume:i%11?1000+100*i:0,complete:true};
});
const rounded=x=>+x.toFixed(4);
test('historical entry rejects unfinished, mixed, impossible and nonmonotonic dates; legacy undated contract survives',()=>{
 for(const patch of [{complete:false},{date:'2026-02-30'},{date:'2026-01-01'},{date:null},{date:0},{date:''}]){
  const changed=structuredClone(bars);Object.assign(changed[25],patch);
  assert.equal(barsToIndicators(changed).valid,false,JSON.stringify(patch));
 }
 const missing=structuredClone(bars);delete missing[25].date;
 assert.equal(barsToIndicators(missing).valid,false);
 assert.equal(barsToIndicators([...bars].reverse()).valid,false);
 assert.equal(barsToIndicators(bars.map(({date,...r})=>r)).valid,true);
 assert.equal(barsToIndicators(bars).valid,true);
});
test('all 80 prefixes agree with independent chronological arithmetic, including warmup and gaps',()=>{
 let fast,slow,dea=0,k=50,d=50;
 for(let end=1;end<=bars.length;end++){
  const t=end-1,c=bars[t].close,previous=bars.slice(0,end),actual=barsToIndicators(previous);
  // Difference recurrence independently verifies the production weighted-sum EMA.
  fast=end===1?c:fast+(c-fast)*2/13;slow=end===1?c:slow+(c-slow)*2/27;
  const dif=fast-slow;dea+=(dif-dea)*2/10;
  assert.deepEqual(actual.macd,{dif:rounded(dif),dea:rounded(dea),hist:rounded(2*(dif-dea))});
  for(const n of [5,10,20])assert.equal(actual['ma'+n],end<n?null:rounded(previous.slice(-n).reduce((a,b)=>a+b.close/n,0)));
  const window=previous.slice(-9),h=Math.max(...window.map(r=>r.high)),l=Math.min(...window.map(r=>r.low));
  k+=(100*(c-l)/(h-l)-k)/3;d+=(k-d)/3;
  assert.deepEqual(actual.kdj,{k:rounded(k),d:rounded(d),j:rounded(3*k-2*d)});
  let gains=0,loss=0;
  for(let i=Math.max(1,end-14);i<end;i++){const change=bars[i].close-bars[i-1].close;gains+=Math.max(0,change);loss+=Math.max(0,-change);}
  assert.equal(actual.rsi14,end<15?null:rounded(loss?100*gains/(gains+loss):gains?100:50));
  const v=previous.slice(-6,-1).reduce((sum,r)=>sum+r.volume/5,0);
  assert.equal(actual.volumeRatio,end<6||v===0?null:rounded(bars[t].volume/v));
  assert.equal(actual.breakout20,end>=21&&c>Math.max(...previous.slice(-21,-1).map(r=>r.close)));
 }
});
test('unitless outputs are price-scale invariant and unfinished future rows cannot alter a frozen prefix',()=>{
 const before=structuredClone(bars),snapshot=barsToIndicators(bars.slice(0,40));
 barsToIndicators([...bars,{...bars.at(-1),date:'2028-01-01',close:999,high:1000,complete:false}]);
 assert.deepEqual(bars,before);assert.deepEqual(barsToIndicators(bars.slice(0,40)),snapshot);
 const factor=4,scaled=bars.map(r=>({...r,...Object.fromEntries(['open','high','low','close'].map(k=>[k,r[k]*factor]))}));
 const a=barsToIndicators(bars),b=barsToIndicators(scaled);
 for(const key of ['rsi14','kdj','volumeRatio','breakout20'])assert.deepEqual(a[key],b[key]);
});
test('constant price, legal zero volume and missing values have distinct semantics',()=>{
 const constant=bars.map(r=>({...r,open:10,high:10,low:10,close:10,volume:0})),r=barsToIndicators(constant);
 assert.equal(r.valid,true);assert.equal(r.rsi14,50);assert.equal(r.volumeRatio,null);assert.equal(r.breakout20,false);
 assert.deepEqual(r.kdj,{k:50,d:50,j:50});assert.deepEqual(r.macd,{dif:0,dea:0,hist:0});
 for(const value of [null,undefined,false,' ',NaN,Infinity]){
  const invalid=structuredClone(constant);invalid[5].volume=value;assert.equal(barsToIndicators(invalid).valid,false,String(value));
 }
});
test('dictionary identifies concrete formulas and cannot be mutated by consumers',()=>{
 const dictionary=historicalIndicatorDictionary(),fresh=historicalIndicatorDictionary();
 assert.deepEqual(dictionary,fresh);assert.equal(new Set(dictionary.indicators.map(r=>r.id)).size,8);
 assert.match(dictionary.fingerprint,/^[a-f0-9]{64}$/);
 assert.match(dictionary.indicators.find(r=>r.field==='rsi14').caveat,/NOT Wilder/);
 assert.equal(dictionary.indicators.find(r=>r.field==='breakout20').warmupBars,21);
 assert.ok(dictionary.indicators.every(r=>r.formula&&r.seed&&r.source&&r.license&&r.availability&&r.tradingAuthority===false));
 dictionary.indicators[0].parameters.period=999;assert.deepEqual(historicalIndicatorDictionary(),fresh);
});
