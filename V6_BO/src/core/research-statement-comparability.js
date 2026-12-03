'use strict';
// C08 财报可比性与盈利持续性（离线研究）：合并/母公司口径、年度/季度、
// 累计/单季、是否重述、币种单位必须显式一致才可比较；单季度由累计值
// 差分时检查会计范围与版本一致；不允许混用当时尚未披露的报表
// （asOf 时点之后披露的记录对研究不可见）。
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
function comparablePair(a,b,{asOf}){
 // record: {scope:'consolidated'|'parent', periodType:'annual'|'quarter-cumulative'|'quarter-single',
 //   periodEnd, disclosedAt, restated:bool, currency, value, fiscalYear}
 for(const [tag,r] of [['a',a],['b',b]]){
  if(!r||!['consolidated','parent'].includes(r.scope)||!['annual','quarter-cumulative','quarter-single'].includes(r.periodType)||
     !day(r.periodEnd)||!day(r.disclosedAt)||typeof r.restated!=='boolean'||typeof r.currency!=='string'||!/^[A-Z]{3}$/.test(r.currency)||
     !finite(r.value))return {status:'unknown',reason:'invalid-record-'+tag};
 }
 if(!day(asOf))return {status:'unknown',reason:'invalid-asof'};
 const invisible=[a,b].filter(r=>r.disclosedAt>asOf);
 if(invisible.length)return {status:'unknown',reason:'not-yet-disclosed',blocked:['asOf 时点尚未披露的记录不可用于研究']};
 const mismatches=[];
 if(a.scope!==b.scope)mismatches.push('scope');
 if(a.periodType!==b.periodType)mismatches.push('periodType');
 if(a.currency!==b.currency)mismatches.push('currency');
 return {status:mismatches.length?'not-comparable':'ok',mismatches,
  restatedPair:a.restated||b.restated,
  note:a.restated||b.restated?'含重述版本：比较须标注重述身份，不得与原始版本静默混用':null,
  delta:mismatches.length?null:b.value-a.value};
}
// 单季差分：Q2 单季 = Q2累计 − Q1累计；两期累计须同口径同财年同币种，
// 且任一为重述版时结果标记 derived-from-restated。
function deriveSingleQuarter(currentCumulative,previousCumulative,{asOf}){
 const pair=comparablePair(currentCumulative,previousCumulative,{asOf});
 if(pair.status!=='ok')return {...pair,reason:pair.status==='unknown'?pair.reason:null};
 if(currentCumulative.periodType!=='quarter-cumulative')return {status:'unknown',reason:'not-cumulative'};
 if(currentCumulative.fiscalYear!==previousCumulative.fiscalYear)return {status:'unknown',reason:'fiscal-year-mismatch'};
 if(currentCumulative.periodEnd<=previousCumulative.periodEnd)return {status:'unknown',reason:'period-order-invalid'};
 return {status:'ok',singleQuarterValue:currentCumulative.value-previousCumulative.value,
  derivedFromRestated:pair.restatedPair,
  provenance:['cumulative-difference',currentCumulative.periodEnd,previousCumulative.periodEnd],
  note:'差分单季仅在两期累计口径、财年、币种一致时有效'};
}
module.exports={comparablePair,deriveSingleQuarter};
