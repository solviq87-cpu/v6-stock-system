'use strict';
// Read-only, exact native analysis predicates, on supplied bars only.
// This neither certifies historical bars nor creates a live radar signal.
const A=require('../../analysis');
const {projectResearchPatternCandidates}=require('./research-pattern-candidates');
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const positive=v=>finite(v)&&v>0;
const day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
 Number.isFinite(Date.parse(v+'T00:00:00Z'))&&new Date(Date.parse(v+'T00:00:00Z')).toISOString().slice(0,10)===v;
const codeOk=v=>typeof v==='string'&&/^(?:60|00|30|68|[48]\d|92)\d{4}$/.test(v);
const flags=['suspended','exRights','noPriceLimit','ipoNoLimit','retracted','invalidated','sourceConflict'];
function barOk(row,code){
 return row&&day(row.date)&&[row.open,row.high,row.low,row.close,row.volume].every(positive)&&
  row.high>=Math.max(row.open,row.close,row.low)&&row.low<=Math.min(row.open,row.close)&&
  finite(row.pct)&&row.pct>=-100&&
  [row.code,row.symbol].every(v=>v==null||v===code)&&
  flags.every(k=>row[k]==null||row[k]===false)&&
  [row.complete,row.finalized,row.tradable].every(v=>v==null||v===true)&&
  (row.corporateAction==null||row.corporateAction===false);
}
function createTechnicalPatternWindow({stock,rows}={}){
 const code=codeOk(stock?.code)?stock.code:null;
 const name=typeof stock?.name==='string'&&stock.name.trim()?stock.name:null;
 const chronology=code&&Array.isArray(rows)&&rows.every((r,i)=>day(r?.date)&&(!i||rows[i-1].date<r.date)&&
  [r.code,r.symbol].every(v=>v==null||v===code));
 function window(n){
  if(!chronology||rows.length<n)return null;
  const bars=rows.slice(-n);
  if(!bars.every(b=>barOk(b,code)))return null;
  const bases=new Set(bars.flatMap(b=>[b.adjustment,b.adjust,b.priceBasis,b.priceAdjustment?.mode].filter(v=>v!=null)));
  if(bases.size>1||[...bases].some(v=>!['qfq','hfq','unadjusted'].includes(v)))return null;
  // Use the declared input security identity instead of the native default 10% board.
  return bars.map(b=>({...b,code,name:b.name||name||''}));
 }
 return {code,name,chronology,window};
}
function projectNativeTechnicalPatterns({stock,rows}={}){
 const {code,name,chronology,window}=createTechnicalPatternWindow({stock,rows});
 function row(id,label,rule,bars,match,details,reason){
  return {id,label,sourceRule:rule,status:typeof match==='boolean'?(match?'pass':'fail'):'unknown',
   windowBars:bars?.length??null,windowStartDate:bars?.[0]?.date??null,
   windowEndDate:bars?.at(-1)?.date??null,details:details??null,
   missingReason:typeof match==='boolean'?null:reason||'原日线输入不足或口径冲突'};
 }
 const n=window(5),p=window(20),t=window(60);
 let nResult=null,pResult=null,tResult=null;
 // Native N-pattern only claims a recent five-bar window, never an exact event date.
 // The global no-limit hook describes TODAY's IPO list, not this window's
 // session identity. Explicit per-bar limited flags are the same-fact
 // identity and win; the hook only fills legacy bars without those flags.
 const explicitLimited=bars=>!!bars&&bars.every(b=>b.noPriceLimit===false&&b.ipoNoLimit===false);
 const unlimitedFor=bars=>!code?true:explicitLimited(bars)?false:A.hasNoLimit(code);
 const unlimited=unlimitedFor(n),trendUnlimited=unlimitedFor(t);
 if(n&&!unlimited){try{const r=A.candlePatternOf(n);if(Array.isArray(r?.names))nResult=r.names.includes('N字涨停');}catch{}}
 if(p){try{const r=A.candlePatternOf(p);if(Array.isArray(r?.names))pResult=r.names.includes('平台突破');}catch{}}
 if(t&&name&&!trendUnlimited){try{
  const r=A.trendPoolCheck({rows:t,price:t.at(-1).close,code,name,
   ...(positive(stock.floatCap)?{floatCap:stock.floatCap}:{})});
  if(typeof r?.strongOk==='boolean'&&r.hi60Win===60&&r.zt60Win===60)tResult=r;
 }catch{}}
 return {schemaVersion:1,scope:'original-analysis-bar-input',code,inputEndDate:chronology&&rows.length?rows.at(-1).date:null,
  verifiedLive:false,canTrade:false,sourceAndFinalityCertified:false,
  patterns:[
   row('analysis/n-limit-window','N字涨停（原近5根）','analysis.candlePatternOf/N字涨停',n,nResult,
    nResult===null?null:{scope:'recent-five-bars',eventDate:null,limitBasis:'native-board-approximation'},unlimited?'原证券无涨跌幅限制或身份未知':null),
   row('analysis/platform-break','原平台突破（日线）','analysis.candlePatternOf/平台突破',p,pResult,
    pResult===null?null:{scope:'last-input-bar',eventDate:pResult?p.at(-1).date:null,priorWindow:15,rangePctBelow:15,volumeMultipleAbove:1.5}),
   row('analysis/strong-trend-shape','强势趋势原形态条件','analysis.trendPoolCheck/strongOk',t,tResult?.strongOk,
    tResult?{nativeChannel:tResult.channel,selectedStrongChannel:tResult.channel==='强势',
     ma20up:tResult.ma20up,aboveMa10:tResult.aboveMa10,partBull:tResult.partBull,
     drawdownPctRounded:tResult.dd60,drawdownRatio:tResult.dd60Ratio,limitGeneCount:tResult.zt60,limitStreak:tResult.lb,
     hiWindow:tResult.hi60Win,geneWindow:tResult.zt60Win,formalPoolAdmission:null}:null,
    !name||trendUnlimited?'原证券名称或限幅身份不足':null)
  ],
  researchPatterns:projectResearchPatternCandidates(window),
  notEvaluated:[
   {id:'research/n-reversal',reason:'一般N字反转不是原N字涨停；独立实验结果见 researchPatterns'},
   {id:'web/box_break',reason:'原WEB运行时未执行；独立收盘公式重放见 researchPatterns'},
   {id:'research/old-duck-head',reason:'尚未确认原生规则；独立实验再金叉定义见 researchPatterns'}
  ]};
}
module.exports={projectNativeTechnicalPatterns,createTechnicalPatternWindow};
