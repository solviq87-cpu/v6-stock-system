'use strict';
// Read the original fetchBatchFlowEM result (or its error receipt) before
// serialization: fundsCoverage is non-enumerable. This never requests data.
const {aShareIdentity,barOwnersMatch}=require('../strategy/kline-bar-validation');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {consistentNetBuckets}=require('./fund-history-cache');
const finite=Number.isFinite;
const stamp=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const validCode=c=>typeof c==='string'&&/^\d{6}$/.test(c)&&aShareIdentity(c);
const counts=()=>({N:0,E:0,P:0,A:0,R:0,V:0,T:0,zeroEstimates:0});
const method='vendor-order-size-estimate';

function assess(row,batch,at) {
 const reject=reason=>({valid:false,timely:false,reason});
 if(row.tradeDate!=null&&!isAShareCalendarDate(row.tradeDate)||row.mode!=null&&row.mode!==method||
    row.fundsConflict||row.fundsSourceConflict||marketEvidenceAdverse(row)||
    row.source!=='eastmoney'||row.upstream!==row.source||row.fundsMethod!==method||
    row.fundsUnit!=='CNY'||row.unit!=='CNY'||!barOwnersMatch({code:row.code},[row])||
    [['fundsSource','source'],['fundsSourceTimestamp','sourceTimestamp'],['fundsRetrievedAt','retrievedAt'],
     ['fundsTradeDate','tradeDate'],['mainInflow','today'],['main','today'],['mainInflowYuan','today'],
     ['netInflowYuan','today'],['mainPct','pct'],['big','bigNet'],['super','superNet'],['mid','midNet'],['small','smallNet']].some(([a,b])=>row[a]!=null&&row[a]!==row[b]))
  return reject('conflict-or-invalid-provenance');
 if(!stamp(row.retrievedAt)||row.retrievedAt<batch.startedAt||row.retrievedAt>batch.finishedAt)
  return reject('receipt-clock-conflict');
 if(row.today==null||row.pct==null)return reject('missing-fields');
 if(['today','pct','superNet','bigNet','midNet','smallNet','d5','d10','superPct','bigPct','midPct','smallPct']
   .some(k=>row[k]!=null&&(!finite(row[k])||/pct$/i.test(k)&&Math.abs(row[k])>100))||
   !consistentNetBuckets({main:row.today,super:row.superNet,big:row.bigNet,mid:row.midNet,small:row.smallNet}))
  return reject('invalid-fields-or-bucket-conflict');
 const source=row.sourceTimestamp;
 if(source!=null&&(!stamp(source)||source>row.retrievedAt||row.tradeDate!=null&&row.tradeDate!==aShareCalendarDate(source)))
  return reject('source-clock-conflict');
 const stale=row.stale||row.freshness==='stale'||row.tradeDate!=null&&row.tradeDate!==aShareCalendarDate(at);
 const reason=stale?'stale':source==null?'missing-funds-time':
  at-source>15000||aShareCalendarDate(source)!==aShareCalendarDate(at)?'stale':null;
 return {valid:true,timely:reason===null,reason};
}

function auditFundBatch({roster,eligible,rows=[],coverage=rows.fundsCoverage,asOf}={}){
 if(!stamp(asOf)||asOf>Date.now()||!Array.isArray(roster)||!roster.length||roster.length>10000||
    !Array.isArray(eligible)||eligible.length>roster.length||!Array.isArray(rows)||rows.length>eligible.length||
    coverage?.schemaVersion!==1||coverage.provider!=='eastmoney'||!stamp(coverage.startedAt)||
    !stamp(coverage.finishedAt)||coverage.startedAt>coverage.finishedAt||coverage.finishedAt>asOf||
    !Array.isArray(coverage.batches)||coverage.batches.length>100||coverage.returned!==rows.length)
  throw Error('资金名册或原批次回执无效');
 const all=new Set(roster),scope=new Set(eligible),plan=new Map(),returned=new Map();
 if(all.size!==roster.length||scope.size!==eligible.length||eligible.some(c=>!all.has(c))||roster.some(c=>!validCode(c)))
  throw Error('资金名册重复或适用范围越界');
 for(const row of rows){
  if(!scope.has(row?.code)||returned.has(row.code))throw Error('资金返回身份重复或越界');
  returned.set(row.code,row);
 }
 for(const [i,b] of coverage.batches.entries()){
  if(b?.index!==i||!Number.isSafeInteger(b.attempts)||b.attempts<0||b.attempts>2||
     b.reasonCode!=null&&(typeof b.reasonCode!=='string'||!/^[A-Z][A-Z0-9_]{0,80}$/.test(b.reasonCode))||
     !Array.isArray(b.codes)||!b.codes.length||b.codes.length>100)throw Error('资金分批回执无效');
  for(const code of b.codes){
   if(!scope.has(code)||plan.has(code)||!b.attempts&&returned.has(code))throw Error('资金请求范围或尝试记录冲突');
   plan.set(code,b);
  }
  const missing=b.codes.filter(c=>!returned.has(c));
  const incomplete=b.codes.filter(c=>returned.has(c)&&(!finite(returned.get(c).today)||!finite(returned.get(c).pct)));
  if(b.incompleteTodayCodes!==undefined&&JSON.stringify(b.incompleteTodayCodes)!==JSON.stringify(incomplete))
   throw Error('资金不完整字段回执冲突');
  if(b.returned!==b.codes.length-missing.length||JSON.stringify(missing)!==JSON.stringify(b.missingCodes))
   throw Error('资金缺失清单与返回行不一致');
 }
 if(coverage.originalTimeKnownRows!==undefined&&coverage.originalTimeKnownRows!==rows.filter(r=>stamp(r.sourceTimestamp)).length||
    coverage.completeTodayRows!==undefined&&coverage.completeTodayRows!==rows.filter(r=>finite(r.today)&&finite(r.pct)).length)
  throw Error('资金字段统计与原始回执冲突');
 if(plan.size!==coverage.requested||rows.some(row=>!plan.has(row.code)))throw Error('资金请求分母冲突');
 const total=counts(),byExchange={SSE:counts(),SZSE:counts(),BSE:counts()};
 const details=roster.map(code=>{
  const {exchange}=aShareIdentity(code),b=plan.get(code),row=returned.get(code);
  const result=row?assess(row,coverage,asOf):{valid:false,timely:false,reason:
   !scope.has(code)?'not-applicable':!b?'not-planned':!b.attempts?'not-attempted':'not-returned'};
  const zero=result.valid&&row.today===0;
  const timelyZero=result.timely&&row.today===0; // stale/missing-time zero is not a timely true zero
  for(const group of [total,byExchange[exchange]]){
   group.N++;if(scope.has(code))group.E++;if(b)group.P++;if(b?.attempts)group.A++;
   if(row)group.R++;if(result.valid)group.V++;if(result.timely)group.T++;if(zero)group.zeroEstimates++;
  }
  return {code,exchange,...result,zero,timelyZero,batchReason:b?.reasonCode??null};
 });
 return {asOf,total,byExchange,details,method,validPerAttempt:total.A?total.V/total.A:null,
  validPerEligible:total.E?total.V/total.E:null,currentUseCertified:false,canTrade:false,canNotify:false};
}
// Multiple consumers can overlap. Report each exact dependency scope without
// summing them, changing scores, or treating a missing optional input as a veto.
function auditFundDependencies(input,consumers){
 const batch=auditFundBatch(input),rows=new Map(batch.details.map(row=>[row.code,row]));
 if(!Array.isArray(consumers)||consumers.length>128)throw Error('资金消费者范围无效');
 const ids=new Set();
 const impact=consumers.map(({id,codes,required})=>{
  if(typeof id!=='string'||!id.trim()||id.length>128||ids.has(id)||typeof required!=='boolean'||
     !Array.isArray(codes)||codes.length>rows.size||new Set(codes).size!==codes.length||
     codes.some(c=>!rows.has(c)||rows.get(c).reason==='not-applicable'))throw Error('资金依赖重复或超出适用范围');
  ids.add(id);
  const states=codes.map(c=>rows.get(c)),missing=states.filter(r=>!r.timely);
  return {id,required,eligible:states.length,validEstimates:states.filter(r=>r.valid).length,
   timelyEstimates:states.length-missing.length,requiredUnknown:required?missing.length:0,
   optionalUnknown:required?0:missing.length};
 });
 return {...batch,impact};
}
module.exports={auditFundBatch,auditFundDependencies};
