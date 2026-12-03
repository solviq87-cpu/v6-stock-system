'use strict';
// C08: offline, day-granularity comparability. A currency code alone cannot
// certify an amount unit, issuer, consolidation perimeter or restatement basis.
// basisVersion names a common accounting basis, not each period's document ID.
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false});
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const identity=x=>typeof x==='string'&&x.length>0&&x.length<=160&&!/[\x00-\x1f]/.test(x);
const quarterEnds=['03-31','06-30','09-30','12-31'];
const unknown=reason=>({status:'unknown',reason,delta:null,singleQuarterValue:null,...flags});
function validRecord(r){
 if(!r||!['consolidated','parent'].includes(r.scope)||!['annual','quarter-cumulative','quarter-single'].includes(r.periodType)||
  !day(r.periodStart)||!day(r.periodEnd)||!day(r.disclosedAt)||r.periodStart>r.periodEnd||r.disclosedAt<r.periodEnd||
  !/^[0-9]{4}$/.test(r.fiscalYear||'')||r.periodStart.slice(0,4)!==r.fiscalYear||r.periodEnd.slice(0,4)!==r.fiscalYear||
  typeof r.restated!=='boolean'||typeof r.currency!=='string'||!/^[A-Z]{3}$/.test(r.currency)||!finite(r.value))return false;
 if(!['元','千元','万元','百万元','亿元',r.currency].includes(r.unit))return false;
 if(![r.entityId,r.consolidationScopeId,r.basisVersion].every(identity)||r.restated&&!identity(r.restatementVersion))return false;
 const end=quarterEnds.indexOf(r.periodEnd.slice(5));
 if(end<0)return false;
 if(r.periodType==='annual')return r.periodStart===r.fiscalYear+'-01-01'&&end===3;
 if(r.periodType==='quarter-cumulative')return r.periodStart===r.fiscalYear+'-01-01';
 return r.periodStart===r.fiscalYear+'-'+['01-01','04-01','07-01','10-01'][end];
}
function compare(a,b,{asOf}={},allowCumulativePrefix=false){
 for(const [tag,r] of [['a',a],['b',b]])if(!validRecord(r))return unknown('invalid-or-uncertified-record-'+tag);
 if(!day(asOf))return unknown('invalid-asof');
 if(a.disclosedAt>asOf||b.disclosedAt>asOf)return {...unknown('not-yet-disclosed'),blocked:['asOf 时点尚未披露的记录不可用于研究']};
 const mismatches=[];
 for(const key of ['scope','entityId','consolidationScopeId','periodType','currency','unit','basisVersion'])if(a[key]!==b[key])mismatches.push(key);
 if(a.restated!==b.restated||a.restated&&a.restatementVersion!==b.restatementVersion)mismatches.push('restatement');
 // Like-for-like growth compares the same fiscal span. Prefix subtraction is
 // allowed only by deriveSingleQuarter, which checks adjacent quarters below.
 if(!allowCumulativePrefix&&(a.periodStart.slice(5)!==b.periodStart.slice(5)||a.periodEnd.slice(5)!==b.periodEnd.slice(5)))mismatches.push('period-range');
 if(mismatches.length)return {status:'not-comparable',mismatches,delta:null,singleQuarterValue:null,...flags};
 const delta=b.value-a.value;if(!finite(delta))return unknown('non-finite-difference');
 return {status:'ok',mismatches:[],delta,unit:a.unit,currency:a.currency,
  restatedPair:a.restated||b.restated,basisVersion:a.basisVersion,restatementVersion:a.restated?a.restatementVersion:null,
  inputPeriods:[{start:a.periodStart,end:a.periodEnd},{start:b.periodStart,end:b.periodEnd}],
  timePrecision:'disclosure-day-only',note:'相同明确单位直接比较；不自动换算或认证披露日内可得时点。',...flags};
}
function comparablePair(a,b,options={}){return compare(a,b,options&&typeof options==='object'?options:{});}
function deriveSingleQuarter(currentCumulative,previousCumulative,options={}){
 const pair=compare(currentCumulative,previousCumulative,options&&typeof options==='object'?options:{},true);
 if(pair.status!=='ok')return pair;
 if(currentCumulative.periodType!=='quarter-cumulative')return unknown('not-cumulative');
 if(currentCumulative.fiscalYear!==previousCumulative.fiscalYear)return unknown('fiscal-year-mismatch');
 const current=quarterEnds.indexOf(currentCumulative.periodEnd.slice(5)),previous=quarterEnds.indexOf(previousCumulative.periodEnd.slice(5));
 if(current!==previous+1||currentCumulative.periodStart!==previousCumulative.periodStart)return unknown('nonadjacent-cumulative-periods');
 const value=currentCumulative.value-previousCumulative.value;if(!finite(value))return unknown('non-finite-difference');
 const start=new Date(Date.parse(previousCumulative.periodEnd+'T00:00:00Z')+86400000).toISOString().slice(0,10);
 return {status:'ok',singleQuarterValue:value,derivedFromRestated:pair.restatedPair,
  unit:pair.unit,currency:pair.currency,basisVersion:pair.basisVersion,restatementVersion:pair.restatementVersion,
  period:{kind:'quarter-single',start,end:currentCumulative.periodEnd},
  provenance:['cumulative-difference',currentCumulative.periodEnd,previousCumulative.periodEnd],
  timePrecision:pair.timePrecision,note:'仅相邻累计季度、同财年同起点且会计范围和版本一致时差分。',...flags};
}
module.exports={comparablePair,deriveSingleQuarter};
