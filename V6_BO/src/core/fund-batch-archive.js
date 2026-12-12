'use strict';
const {appendDataDiagnostic}=require('./data-archive-append');
// Persist the normalized fetchBatchFlowEM response, including its otherwise
// non-enumerable receipt. No account, HTTP payload or vendor credentials.
const {auditFundDependencies}=require('./fund-batch-coverage');
const {datedRoster}=require('./dated-market-coverage');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const {readEvents,digest,FLAGS}=require('./research-workspace-store');
const protocol='fund-batch-archive-v1';
const metrics=['today','d5','d10','pct','superNet','superPct','bigNet','bigPct','midNet','midPct','smallNet','smallPct'];
const rowFields=['code',...metrics,'source','upstream','fundsMethod','fundsUnit','unit','retrievedAt','sourceTimestamp',
 'tradeDate','mode','freshness','missingReason','canTrade','canNotify'];
const coverageFields=['schemaVersion','provider','startedAt','finishedAt','status','requested','returned','observedMetricRows',
 'completeTodayRows','originalTimeKnownRows','currentUseCertified','batches'];
const batchFields=['index','codes','attempts','reasonCode','returned','missingCodes','incompleteTodayCodes'];
function exact(value,names){
 if(!value||typeof value!=='object'||Array.isArray(value)||Object.keys(value).length!==names.length||
    names.some(k=>!Object.hasOwn(value,k)||value[k]===undefined))throw Error('资金原适配器字段不完整或含额外字段');
}
function checkCapture(rows,c){
 exact(c,coverageFields);
 if(!Array.isArray(rows)||rows.length>10000||!Array.isArray(c.batches)||c.batches.length>100||
    !Number.isSafeInteger(c.startedAt)||!Number.isSafeInteger(c.finishedAt)||!c.requested||
    aShareCalendarDate(c.startedAt)!==aShareCalendarDate(c.finishedAt)||c.currentUseCertified!==false||
    c.originalTimeKnownRows!==0)throw Error('资金批次时间或权限异常');
 // This exact adapter emits no funds clock. Never promote a quote clock,
 // collection time or same-day status to a funds source timestamp.
 for(const r of rows){
  exact(r,rowFields);
  if(!Number.isSafeInteger(r.retrievedAt)||r.sourceTimestamp!==null||r.tradeDate!==null||r.freshness!=='unknown'||r.missingReason!=='missing-original-funds-time'||
     r.canTrade!==false||r.canNotify!==false||r.source!=='eastmoney'||r.upstream!==r.source||r.unit!=='CNY'||
     r.fundsUnit!==r.unit||r.mode!=='vendor-order-size-estimate'||r.fundsMethod!==r.mode||
     metrics.some(k=>r[k]!==null&&!Number.isFinite(r[k])))throw Error('资金批次口径或原时点不符');
 }
 const observed=rows.filter(r=>['today','pct','d5','d10','superNet','bigNet','midNet','smallNet'].some(k=>Number.isFinite(r[k])));
 const status=!rows.length?'unavailable':c.completeTodayRows===c.requested?'observed':'partial';
 if(c.observedMetricRows!==observed.length||c.status!==status)throw Error('资金批次状态或指标数冲突');
 for(const b of c.batches){
  exact(b,batchFields);
  if(!Array.isArray(b.codes)||!Array.isArray(b.incompleteTodayCodes))throw Error('资金批次清单缺失');
  const causes=!b.attempts?['NOT_STARTED_SOURCE_RESTRICTED']:!b.returned?
   ['NO_USABLE_ROWS','SOURCE_RESTRICTED','TRANSPORT_FAILURE','RESPONSE_UNAVAILABLE']:
   b.returned<b.codes.length?['PARTIAL_RESPONSE']:b.incompleteTodayCodes.length?['INCOMPLETE_TODAY_FIELDS']:[null];
  if(!causes.includes(b.reasonCode))throw Error('资金批次失败原因与尝试或返回冲突');
 }
}

function assess(input,symbol){
 const {rows,coverage,eligible,roster,consumers}=input;
 checkCapture(rows,coverage);
 if(!Array.isArray(consumers)||consumers.length>128)throw Error('资金消费者范围异常');
 for(const consumer of consumers){
  exact(consumer,['id','codes','required']);
  if(typeof consumer.id!=='string'||!/^[-.A-Za-z0-9_一-鿿]{1,128}$/.test(consumer.id))throw Error('资金消费者须用固定标识');
 }
 const asOf=coverage.finishedAt,day=aShareCalendarDate(asOf);
 const audit=auditFundDependencies({rows,coverage,asOf,eligible,roster:roster?.codes??eligible},consumers);
 const cases={};
 for(const r of audit.details)cases[r.reason??'timely']=(cases[r.reason??'timely']||0)+1;
 const total={...audit.total},byExchange=audit.byExchange;
 if(!roster){
  // No dated denominator, even when every planned code was in the response.
  total.N=null;
  for(const group of Object.values(byExchange))group.N=null;
 }
 const scopeHash=digest([day,roster?.sha256??null,[...eligible].sort(),coverage.batches.flatMap(b=>b.codes).sort(),
  consumers.map(c=>[c.id,c.required,[...c.codes].sort()]).sort(([a],[b])=>a<b?-1:a>b?1:0)]);
 const report={day,asOf,scopeHash,total,byExchange,cases,impact:audit.impact,method:audit.method,adapterStatus:coverage.status,
  datedRosterHash:roster?.sha256??null,marketWideCertified:false,currentUseCertified:false,rawResponseVerified:false,...FLAGS};
 if(symbol===undefined)return {report};
 const detail=audit.details.find(r=>r.code===symbol);
 const row=rows.find(r=>r.code===symbol);
 const dependencies=consumers.filter(c=>c.codes.includes(symbol)).map(({id,required})=>({id,required}));
 const observation=detail?{...detail,retrievedAt:row?.retrievedAt??null,sourceTimestamp:null,
  estimateCNY:detail.valid?row.today:null,dependencies}:{code:symbol,reason:'outside-supplied-scope'};
 return {report,observation};
}
function events(root,asOf){
 const entries=readEvents(root,{asOf});
 if(entries.some(e=>e.kind!=='diagnostic'||e.data.protocol!==protocol))throw Error('资金批次必须使用独立私有分区');
 return entries;
}

function archiveFundBatch({root,rosterRoot,eligible,rows=[],coverage=rows.fundsCoverage,consumers=[],beforeCommit}){
 if(!Array.isArray(rows))throw Error('缺少资金响应行');
 if(rows.fundsCoverage!==undefined&&coverage!==rows.fundsCoverage&&digest(structuredClone(coverage))!==digest(structuredClone(rows.fundsCoverage)))
  throw Error('资金附带回执冲突');
 checkCapture(rows,coverage);
 let roster=null;
 if(rosterRoot!==undefined){
  const at=coverage.startedAt;
  const r=datedRoster(rosterRoot,aShareCalendarDate(at),at);
  if(!r)throw Error('资金批次开始时缺少对应日期名册');
  roster={sha256:r.sha256,receivedAt:r.receivedAt,codes:[...r.codes]};
 }
 // Copy the coverage explicitly before any JSON/array boundary.
 const input=structuredClone({eligible,rows:[...rows],coverage,consumers,roster});
 const {report}=assess(input),requestId=digest([protocol,input]);
 const entries=events(root,Date.now()),old=entries.find(e=>e.requestId===requestId);
 const prior=entries.findLast(e=>e.data.report.scopeHash===report.scopeHash);
 const data={protocol,input,asOf:report.asOf,report,priorBatchHash:old?old.data.priorBatchHash:prior?.hash??null};
 const event=appendDataDiagnostic(root,data,{requestId,expectedRevision:entries.length,beforeCommit});
 return {...report,archiveHash:event.hash,priorBatchHash:data.priorBatchHash,recordedAt:event.recordedAt,reused:event.reused};
}

// Keep delivery order and supplier capture order separate. A list is returned
// when no hash was specified so a late import cannot silently become "latest".
function readFundBatches({root,day,asOf,archiveHash,symbol}){
 if(!isAShareCalendarDate(day)||!Number.isSafeInteger(asOf)||day>aShareCalendarDate(asOf)||
    symbol!==undefined&&(typeof symbol!=='string'||!/^\d{6}$/.test(symbol))||
    archiveHash!==undefined&&(typeof archiveHash!=='string'||!/^[a-f0-9]{64}$/.test(archiveHash)))throw Error('资金档案查询日期或身份无效');
 const rows=[];
 for(const e of events(root,asOf)){
  const {input,report,priorBatchHash}=e.data;
  if(report.day!==day||archiveHash!==undefined&&e.hash!==archiveHash)continue;
  const checked=assess(input,symbol);
  if(e.requestId!==digest([protocol,input])||digest(checked.report)!==digest(report))throw Error('资金档案回放不一致');
  rows.push({...report,archiveHash:e.hash,priorBatchHash,recordedAt:e.recordedAt,...(symbol?{observation:checked.observation}:{})});
 }
 return {day,asOf,status:rows.length?'archived':'not-observed',rows,...FLAGS};
}
module.exports={archiveFundBatch,readFundBatches};
