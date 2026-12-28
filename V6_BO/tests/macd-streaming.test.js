'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {calcMACD}=require('../analysis');

// Independent array reference for the pre-existing EMA seed and rounding.
function reference(rows,fast,slow,signal){
 if(rows.length<slow+signal)return null;
 function ema(values,n){
  const out=[values[0]],k=2/(n+1);
  for(const v of values.slice(1))out.push(v*k+out.at(-1)*(1-k));
  return out;
 }
 const close=rows.map(r=>r.close),slowLine=ema(close,slow);
 const d=ema(close,fast).map((x,i)=>x-slowLine[i]),s=ema(d,signal);
 const dif=d.at(-1),prevDif=d.at(-2),dea=s.at(-1),prevDea=s.at(-2);
 return {dif:+dif.toFixed(3),prevDif:+prevDif.toFixed(3),dea:+dea.toFixed(3),prevDea:+prevDea.toFixed(3),
  gold:dif>dea&&prevDif<=prevDea,aboveWater:dif>0&&dea>0};
}
test('MACD preserves full precision crosses, every prefix and configurable warmup',()=>{
 for(const prices of [i=>10,i=>10+Math.sin(i)*0.0001,i=>12+(i%7)*0.05-i/100]){
  const rows=Array.from({length:240},(_,i)=>Object.freeze({close:prices(i)}));
  for(const args of [[12,26,9],[3,5,2],[8,20,6]]){
   for(let n=0;n<=rows.length;n++){
    const prefix=Object.freeze(rows.slice(0,n));
    assert.deepEqual(calcMACD(prefix,...args),reference(prefix,...args));
   }
  }
 }
});
test('invalid closes cannot manufacture an EMA crossing',()=>{
 for(const pos of [0,20,39])for(const close of [null,0,-1,NaN,Infinity,'10',undefined]){
  const rows=Array(40).fill({close:10});
  rows[pos]={close};
  assert.equal(calcMACD(rows),null);
  delete rows[pos];
  assert.equal(calcMACD(rows),null);
 }
});
