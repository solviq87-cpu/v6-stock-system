'use strict';

// Cross-source A-share volumes only. Immutable receipts, identity checks and
// decisions are separate: an agreement never grants a trade or a signal.
const {isAShareCalendarDate,aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const LOT=100, MAX_DIFFERENCE=3*LOT;
function shares(value,unit,sharesPerLot=LOT){
 return require('./quote-observation-view').quoteMeasureFields({volume:value,volumeUnit:unit,sharesPerLot}).volumeShares??null;
}
function compareVolumes(a,b,{sensitive=false,unchanged}={}){
 const absent=reason=>({accepted:false,reason,selected:null});
 if(!a||!b||typeof a.code!=='string'||!/^\d{6}$/.test(a.code)||!isAShareCalendarDate(a.day)||
    ![a.source,b.source,a.period,a.scope,a.basis].every(k=>typeof k==='string'&&k.trim())||
    ['code','day','period','scope','basis','at'].some(k=>a[k]!==b[k])||
    (a.period!=='1d'||a.at!=null)&&(!Number.isSafeInteger(a.at)||a.at<=0||a.at>MAX_MARKET_INSTANT||aShareCalendarDate(a.at)!==a.day))return absent('identity');
 const left=shares(a.value,a.unit,a.sharesPerLot),right=shares(b.value,b.unit,b.sharesPerLot);
 if(left==null||right==null)return absent('units');
 const delta=Math.abs(left-right);
 const reject=reason=>({...absent(reason),left,right,delta});
 if(a.disputed||b.disputed)return reject('conflict');
 if(delta){
  if(a.source.trim().toLowerCase()===b.source.trim().toLowerCase()||
     (a.upstream??a.source)===(b.upstream??b.source))return reject('same-source');
  if(delta>MAX_DIFFERENCE)return reject('conflict');
  if(!left||!right)return reject('zero-volume');
  // Evidence-backed rounding is handled by the source adapter, never inferred
  // from a small gap. The smaller original is the conservative denominator.
  if(delta*100>Math.min(left,right))return reject('relative-conflict');
  if(a.suspended||b.suspended)return reject('conflict');
  if(sensitive||a.sensitive||b.sensitive){
   if(typeof unchanged!=='function'||unchanged(left,right)!==true)return reject('decision-review');
  }
 }
 // Input order is the existing trusted source ordering for equal precision.
 const precision=r=>r.trusted===true?(['股','share','shares'].includes(r.unit)?2:1):0;
 const preferRight=precision(b)>precision(a);
 return {accepted:true,reason:delta?'within-three-lots':'exact',left,right,delta,
  selected:preferRight?right:left,source:preferRight?b.source:a.source};
}
// Alignment, price basis and provider identity have already been checked by
// the caller. A closing quote and a bar share only the raw daily volume scope.
function dailyVolume(code,day,primary,secondary,options){
 const scope={code,day,period:'1d',scope:'session-total',basis:'raw-shares'};
 return compareVolumes({...scope,...primary},{...scope,...secondary},options);
}
module.exports={LOT,MAX_DIFFERENCE,shares,compareVolumes,dailyVolume};
