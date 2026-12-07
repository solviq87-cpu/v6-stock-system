'use strict';
// Read-side facts captured at original myrules execution; never a second strategy.
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const number=v=>finite(v)?v:null;
const positive=v=>finite(v)&&v>0;
const nonnegative=v=>finite(v)&&v>=0;
const validDate=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
 Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
function createNativePatternReceipt(rows,config={}){
 const inputEndDate=Array.isArray(rows)&&validDate(rows.at(-1)?.date)?rows.at(-1).date:null;
 const barCount=Array.isArray(rows)?rows.length:null;
 const results=new Map();
 function record(id,ruleId,known,match,observed,threshold){
  results.set(id,{id,ruleId,status:known&&typeof match==='boolean'?(match?'pass':'fail'):'unknown',observed,threshold});
 }
 function group3(f={}){
  const means={ma5:number(f.m5),ma10:number(f.m10),ma20:number(f.m20),ma60:number(f.m60)};
  const glueThreshold=nonnegative(config.glueSpread)?config.glueSpread:null;
  const channelThreshold=finite(config.channelR2)&&config.channelR2>=0&&config.channelR2<=1?config.channelR2:null;
  const hasMeans=[f.m5,f.m10,f.m20].every(positive);
  record('fourteen/ma-bull',3,hasMeans&&positive(f.m60),f.bull,means,{order:'ma5>ma10>ma20>ma60'});
  record('fourteen/ma-glue-break',3,hasMeans&&positive(f.close)&&nonnegative(f.spread)&&glueThreshold!==null,f.glueBreak,
   {ma5:means.ma5,ma10:means.ma10,ma20:means.ma20,close:number(f.close),spreadPct:number(f.spread)},
   {spreadPctBelow:glueThreshold,closeAbove:'max(ma5,ma10,ma20)'});
  record('fourteen/rising-channel',3,finite(f.slope)&&(f.slope<=0||finite(f.r2))&&channelThreshold!==null,f.channel,
   {slope:number(f.slope),r2:number(f.r2)},{slopeAbove:0,r2AtLeast:channelThreshold,window:20});
 }
 function volume13(f={}){
  const threshold=nonnegative(config.volRatio)?config.volRatio:null;
  const known=nonnegative(f.vr)&&positive(f.hi60)&&positive(f.close)&&threshold!==null;
  record('fourteen/volume-left-peak',13,known,f.matched,
   {volumeRatio:number(f.vr),priorHigh60:number(f.hi60),close:number(f.close)},
   {volumeRatioAtLeast:threshold,closeAbove:'prior60High',priorWindow:60});
 }
 function finish(){
  return {schemaVersion:1,scope:'original-fourteen-bar-input',evaluatorVersion:'v6-fourteen-native-2',
   inputEndDate,barCount,verifiedLive:false,canTrade:false,patterns:[...results.values()].map(x=>({...x,observed:{...x.observed},threshold:{...x.threshold}}))};
 }
 return {group3,volume13,finish};
}
module.exports={createNativePatternReceipt};
