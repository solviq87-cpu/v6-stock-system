'use strict';
// Pure historical bar indicators. Input bars oldest -> newest; no future leakage.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const {completeOHLCV}=require('./kline-bar-validation');
const round=x=>finite(x)?+x.toFixed(4):null;
// A context belongs to one synchronous evaluation, not a global quote cache.
// Only formula inputs are retained; provenance, freshness and permissions are
// validated by their original callers on every invocation.
const contexts=new WeakMap(),MAX_CONTEXT_BARS=2048;
function createHistoricalIndicatorContext(){
 const context=Object.freeze({});
 contexts.set(context,{inputs:new Map(),nodes:new Map(),revision:0,computed:0,hits:0,bypassed:0});
 return context;
}
function releaseHistoricalIndicatorContext(context){contexts.delete(context);}
function historicalIndicatorContextStats(context){
 const state=contexts.get(context);
 if(!state)return null;
 return {computed:state.computed,hits:state.hits,bypassed:state.bypassed,
  retainedNodes:state.nodes.size,retainedBars:state.inputs.get('close')?.value.length||0,
  nodes:Object.fromEntries([...state.nodes].map(([id,node])=>[id,node.computed]))};
}
const sameSeries=(a,b)=>a.length===b.length&&a.every((v,i)=>Object.is(v,b[i]));
function formulaNodes(clean,closes,volumes,context){
 const state=contexts.get(context);
 if(!state)return (_id,_deps,compute)=>compute();
 if(clean.length>MAX_CONTEXT_BARS){
  state.inputs.clear();state.nodes.clear();state.bypassed++;
  return (_id,_deps,compute)=>compute();
 }
 for(const [id,value] of [['close',closes],['volume',volumes],['high-low',clean.flatMap(b=>[b.high,b.low])]]){
  const previous=state.inputs.get(id);
  if(!previous||!sameSeries(previous.value,value))state.inputs.set(id,{value,revision:++state.revision});
 }
 return (id,deps,compute)=>{
  const revisions=deps.map(dep=>(state.inputs.get(dep)||state.nodes.get(dep)).revision);
  const previous=state.nodes.get(id);
  if(previous&&sameSeries(previous.dependencies,revisions)){state.hits++;return previous.value;}
  const value=compute();
  state.nodes.set(id,{value,dependencies:revisions,revision:++state.revision,computed:(previous?.computed||0)+1});
  state.computed++;return value;
 };
}
function ema(values,period){
 if(!Number.isInteger(period)||period<1)throw Error('invalid EMA period');
 let prev=null;return values.map(v=>{
  if(!finite(v)){prev=null;return null;}
  prev=prev===null?v:(2*v/(period+1))+(1-2/(period+1))*prev;
  return prev;
 });
}
function sma(values,period){
 if(!Number.isInteger(period)||period<1)throw Error('invalid SMA period');
 return values.map((v,i)=>{
  if(i+1<period)return null;
  const window=values.slice(i-period+1,i+1);
  return window.every(finite)?window.reduce((a,b)=>a+b,0)/period:null;
 });
}
// For already validated dense inputs only. Preserve left-to-right addition.
function meanEndingAt(values,period,end){
 if(end<period-1)return null;
 let sum=0;
 for(let i=end-period+1;i<=end;i++)sum+=values[i];
 return sum/period;
}

/*! Fixed-window adaptation of pandas/_libs/window/aggregations.pyx
 * _roll_min_max, paired for expanding KDJ warm-up. Upstream 4df45fc.
BSD 3-Clause License

Copyright (c) 2008-2011, AQR Capital Management, LLC, Lambda Foundry, Inc. and PyData Development Team
All rights reserved.

Copyright (c) 2011-2026, Open source contributors.

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

* Redistributions of source code must retain the above copyright notice, this
  list of conditions and the following disclaimer.

* Redistributions in binary form must reproduce the above copyright notice,
  this list of conditions and the following disclaimer in the documentation
  and/or other materials provided with the distribution.

* Neither the name of the copyright holder nor the names of its
  contributors may be used to endorse or promote products derived from
  this software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
*/
// Store only the unexpired candidates. A newer equal price lasts longer.
function expandingKdj9(bars){
 const highs=new Int32Array(9),lows=new Int32Array(9);
 let highHead=0,highTail=0,lowHead=0,lowTail=0,k=50,d=50,j=null;
 for(let i=0;i<bars.length;i++){
  const bar=bars[i];
  if(highHead<highTail&&highs[highHead%9]<=i-9)highHead++;
  if(lowHead<lowTail&&lows[lowHead%9]<=i-9)lowHead++;
  while(highHead<highTail&&bars[highs[(highTail-1)%9]].high<=bar.high)highTail--;
  while(lowHead<lowTail&&bars[lows[(lowTail-1)%9]].low>=bar.low)lowTail--;
  highs[highTail%9]=i;highTail++;
  lows[lowTail%9]=i;lowTail++;
  const high=bars[highs[highHead%9]].high,low=bars[lows[lowHead%9]].low;
  const rsv=high===low?50:(bar.close-low)/(high-low)*100;
  k=(2*k+rsv)/3;d=(2*d+k)/3;j=3*k-2*d;
 }
 return {k,d,j};
}
function barsToIndicators(bars=[],context){
 if(!Array.isArray(bars)||!bars.length)return {valid:false,reason:'无历史K线',bars:0};
 // Array#some skips sparse slots; every original observation must actually exist.
 for(let i=0;i<bars.length;i++)if(!Object.hasOwn(bars,i)||!completeOHLCV(bars[i]))
  return {valid:false,reason:'K线字段缺失或无效',bars:bars.length};
 // Undated legacy arrays remain supported. Once dates are supplied, they
 // must describe a single ordered daily series; never silently sort history.
 const dated=bars.some(b=>Object.hasOwn(b,'date'));
 if(bars.some(b=>b.complete===false))return {valid:false,reason:'历史K线未完成',bars:bars.length};
 if(dated&&bars.some(b=>b.date===undefined||b.date===null||b.date===''))
  return {valid:false,reason:'历史K线日期字段不一致',bars:bars.length};
 if(dated&&bars.some((b,i)=>typeof b.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(b.date)||
  !Number.isFinite(Date.parse(b.date))||new Date(b.date).toISOString().slice(0,10)!==b.date||
  i>0&&b.date<=bars[i-1].date))
  return {valid:false,reason:'历史K线日期无效、重复或倒序',bars:bars.length};
 const clean=bars.map(b=>({open:Number(b.open),high:Number(b.high),low:Number(b.low),close:Number(b.close),volume:Number(b.volume ?? b.vol)}));
 if(clean.some(b=>!Object.values(b).every(finite)||b.close<=0||b.open<=0||b.high<Math.max(b.open,b.close,b.low)||b.low<=0||b.low>Math.min(b.open,b.close)||b.volume<0))
  return {valid:false,reason:'K线字段无效',bars:bars.length};
 const closes=clean.map(b=>b.close),volumes=clean.map(b=>b.volume),last=closes.length-1;
 const node=formulaNodes(clean,closes,volumes,context);
 const ma5=node('sma5',['close'],()=>meanEndingAt(closes,5,last)),ma10=node('sma10',['close'],()=>meanEndingAt(closes,10,last)),
  ma20=node('sma20',['close'],()=>meanEndingAt(closes,20,last)),vol5=node('volume-sma5',['volume'],()=>meanEndingAt(volumes,5,last-1));
 const fast=node('ema12',['close'],()=>ema(closes,12)),slow=node('ema26',['close'],()=>ema(closes,26));
 const dif=node('macd-dif',['ema12','ema26'],()=>fast.map((v,i)=>v-slow[i])),
  dea=node('macd-dea',['macd-dif'],()=>ema(dif,9)[last]),
  hist=node('macd-hist',['macd-dif','macd-dea'],()=>2*(dif[last]-dea));
 const rsi=node('rsi14-rolling',['close'],()=>{
 let gains=0,losses=0,rsi=null;
 if(last>=14){
  for(let i=last-13;i<=last;i++){const d=closes[i]-closes[i-1];gains+=Math.max(0,d);losses+=Math.max(0,-d);}
  rsi=losses===0?(gains===0?50:100):100-100/(1+gains/losses);
 }
 return rsi;
 });
 const {k,d,j}=node('kdj9-expanding',['close','high-low'],()=>expandingKdj9(clean));
 const breakout=node('breakout20-close',['close'],()=>{
  const previous20=last>=20?closes.slice(last-20,last):[];
  return previous20.length===20&&closes[last]>Math.max(...previous20);
 });
 const volumeRatio=node('volume-ratio-prior5',['volume','volume-sma5'],()=>last>=5&&vol5>0?volumes[last]/vol5:null);
 return {valid:true,bars:bars.length,close:round(closes[last]),ma5:round(ma5),ma10:round(ma10),ma20:round(ma20),
  macd:{dif:round(dif[last]),dea:round(dea),hist:round(hist)},rsi14:round(rsi),
  kdj:{k:round(k),d:round(d),j:round(j)},volumeRatio:round(volumeRatio),breakout20:breakout,
  ready:bars.length>=26};
}
module.exports={ema,sma,barsToIndicators,createHistoricalIndicatorContext,releaseHistoricalIndicatorContext,historicalIndicatorContextStats};
