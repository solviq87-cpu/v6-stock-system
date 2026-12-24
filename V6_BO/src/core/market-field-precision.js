'use strict';

// Same-instant, same-basis observations in a read-only review. Do not
// grant action eligibility or round the underlying provider measurements.
function withinReportedPrecision(key,a,b,left,right){
 if(!Number.isFinite(a)||!Number.isFinite(b))return false;
 if(a===b)return true;
 if(!a||!b||Math.sign(a)!==Math.sign(b)||left.quoteSource===right.quoteSource||
    (left.upstreamGroup??left.upstream??left.quoteSource)===(right.upstreamGroup??right.upstream??right.quoteSource)||
    [left,right].some(r=>r.decisionUsable!==false||r.canTrade!==false||r.canNotify!==false||
      r.volumeSensitive||r.riskSensitive||r.signalSensitive||r.suspended||r.halt||r.currency!=null&&r.currency!=='CNY'))return false;
 const min=Math.min(Math.abs(a),Math.abs(b));
 const fits=limit=>Math.abs(a-b)<=limit+Number.EPSILON*Math.max(Math.abs(a),Math.abs(b));
 switch(key){
  case 'price':case 'open':case 'close':case 'low':case 'high':case 'preClose':
   return left.tickSize===right.tickSize&&Number.isFinite(left.tickSize)&&left.tickSize>0&&left.tickSize<=.01&&fits(left.tickSize);
  case 'pct':case 'turnover':
   return (key!=='turnover'||left.turnoverBasis&&left.turnoverBasis===right.turnoverBasis&&
    left.turnoverUnit===right.turnoverUnit&&['percent','%'].includes(left.turnoverUnit))&&fits(.05);
  case 'amountYuan':
   return [left,right].every(r=>r.amountMethod==='reported'&&r.amountUnit==='CNY')&&fits(min*.001);
  case 'mktcap':case 'floatCap':
   return [left,right].every(r=>r[key+'Unit']==='CNY')&&fits(min*.005);
  case 'peTtm':case 'pe':case 'pb':
   return !!left.valuationBasis&&left.valuationBasis===right.valuationBasis&&
    !!left.reportDate&&left.reportDate===right.reportDate&&fits(min*.01);
  default:return false;
 }
}
module.exports={withinReportedPrecision};
