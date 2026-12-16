'use strict';
/**
 * DTL preparation layer for the 27 data-cycle + 14 receipt conditions
 * (remaining-96 ledger, Issue #168). This module only validates receipts /
 * accumulated series that original owners (DAT/C/QS/A) will supply and plans
 * maturity + incremental rerun. It never fabricates data, never accepts a
 * condition, and missing evidence stays unknown/waiting (fail-closed).
 * Consumers: buildSystemReadiness projection (formal caller in server.js
 * systemReadinessFor, fed by dtl-rerun-schedule evidence loading), and
 * runDailyCycle, which
 * executes executeDtlIncrementalRerun against caller-registered original
 * consumers when apply=true with explicit research-only admission.
 */
const {createHash}=require('node:crypto');
const fs=require('node:fs'),path=require('node:path');
const hash64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_./-]{0,127}$/.test(v);
const timeOK=v=>Number.isSafeInteger(v)&&v>0&&v<=8640000000000000;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
// Illegal calendar dates (2026-13-40, 2026-02-30) must be a safe rejection,
// never a RangeError from toISOString() on an Invalid Date: the finite
// guard short-circuits before any formatting (same pattern as the rest of
// the codebase). Callers turn a false here into invalid-receipt.
const dateOK=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)&&
  Number.isFinite(Date.parse(v+'T00:00:00Z'))&&
  new Date(v+'T00:00:00Z').toISOString().slice(0,10)===v;
const closeMs=d=>Date.parse(d+'T15:00:00+08:00');
const dayStartMs=d=>Date.parse(d+'T00:00:00+08:00');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
// Canonical JSON identity of an evidence payload: key order must not change
// identity, but any content change must. Non-JSON values (functions, BigInt,
// NaN/Infinity, cycles, undefined array holes) have no stable identity and
// are rejected instead of being silently dropped/coerced by JSON.stringify
// (NaN and null would otherwise collide).
function canonical(v,depth=0,seen=new Set()){
 if(v===null||typeof v==='string'||typeof v==='boolean')return v;
 if(typeof v==='number')return Number.isFinite(v)?v:undefined;
 if(depth>32||typeof v!=='object'||seen.has(v))return undefined;
 seen.add(v);
 let out;
 if(Array.isArray(v)){
  if(v.length>50000)out=undefined;
  else{out=[];for(let i=0;i<v.length;i++){
   if(!Object.hasOwn(v,i)){out=undefined;break;}
   const c=canonical(v[i],depth+1,seen);
   if(c===undefined){out=undefined;break;}out.push(c);}}
 }else{
  const proto=Object.getPrototypeOf(v);
  if(proto!==Object.prototype&&proto!==null)out=undefined;
  else{out={};for(const k of Object.keys(v).sort()){
   const c=canonical(v[k],depth+1,seen);
   if(c===undefined){out=undefined;break;}out[k]=c;}}
 }
 seen.delete(v);
 return out;
}
const contentFingerprintOf=r=>{
 const c=canonical(r);
 return c===undefined?null:digest(c);
};

// kind: receipt = waiting on an owner receipt; data = waiting on natural
// accumulation/maturity. owner/release mirror the remaining-96 rows.
const CATALOG=[
 {key:'source-scope-receipt',ids:['09.a'],kind:'receipt',owner:'DAT/C',
  release:'DAT/C确认现有来源可用范围、许可用途及同日完整原件后按原日期积累',
  next:'obtain-source-scope-receipt',fields:['licenseScope','priceBasis']},
 {key:'fund-flow-receipt',ids:['09.h','30.c'],kind:'receipt',owner:'DAT/C资金owner',
  release:'DAT/C取得合格资金回执及统计范围/单位/首次可知；价格强弱不代净流入、不补零',
  next:'obtain-fund-flow-receipt',fields:['unit','scope']},
 {key:'producer-exclusion-receipt',ids:['09.o','09.r'],kind:'receipt',owner:'C原producer',
  release:'沿原中央决策身份或原冻结事件字节及控制行位置复验排除；缺逐股依据或后效仍unknown',
  next:'obtain-producer-exclusion-fields',fields:['exclusionKind']},
 {key:'auction-minute-method-receipt',ids:['16.a','16.b','17.a'],kind:'receipt',owner:'QS方法/DAT竞价分钟',
  release:'QS明确旧窗口方法数值语义且DAT给竞价/分钟/资金及首次可知',
  next:'obtain-qs-method-ruling-and-auction-data',fields:['methodId','methodVersion','methodHash']},
 {key:'event-original-receipt',ids:['23.a'],kind:'receipt',owner:'C事件接口/DAT合法源',
  release:'已授权事件原件带首次可知/修订版本链后复用原事件journal消费',
  next:'obtain-authorized-event-original',fields:['eventId','revision']},
 {key:'recovery-contract-receipt',ids:['30.a'],kind:'receipt',owner:'QS恢复合同',
  release:'QS恢复合同明确各维口径后按维积累；资金/分钟缺失不阻其他维',
  next:'obtain-qs-recovery-contract',fields:['contractId','contractVersion','dimensions']},
 {key:'daily-eligibility-receipt',ids:['32.h','32.j'],kind:'receipt',owner:'DAT/C逐日资格',
  release:'DAT/C逐日资格与环境状态准入回执到后沿原形态runner自然补跑',
  next:'obtain-daily-eligibility-receipt',fields:['environmentBasis']},
 {key:'trading-rule-contract-receipt',ids:['36.h'],kind:'receipt',owner:'C/A规则合同',
  release:'C复用按日期/板型/ST原规则或未知拒绝，A核真实caller；DTL不实现规则',
  next:'obtain-c-rule-contract-receipt',fields:['ruleVersion','boardTypes','stHandling']},
 {key:'liquidity-original-receipt',ids:['40.a'],kind:'receipt',owner:'DAT原件/QS口径',
  release:'DAT提供合法市值/量额/市场流动性原件走原capacity manifest补跑',
  next:'obtain-liquidity-original',fields:['unit','scope']},
 {key:'frozen-cohort-maturity',ids:['09.l','09.m','09.n','09.q','41.a','41.b','41.c','41.d','50.e'],
  kind:'data',owner:'C producer/QS标签/DTL',
  release:'原冻结同分母候选/排除待同期限真实标签成熟后补跑原统计；null不当0',
  next:'await-cohort-maturity-then-rerun-original-statistics'},
 {key:'index-breadth-same-window',ids:['10.a'],kind:'data',owner:'DAT/QS/C',
  release:'补合法权重/成分历史与市场广度同窗资料；复用旧119对不重算',
  next:'accumulate-same-window-index-breadth',series:['indexReturn','advancers','decliners']},
 {key:'extreme-session-coverage',ids:['11.a','11.b','12.a','13.a'],kind:'data',owner:'DAT/C执行数据/QS',
  release:'取得同范围极端阶段限停/停牌/量额与真实策略冻结后效；日线只答其能答部分',
  next:'accumulate-extreme-session-coverage',series:['limitUp','limitDown','advancers','decliners','turnover']},
 {key:'long-window-regime-accumulation',ids:['14.a','25.a'],kind:'data',owner:'DAT/QS/C',
  release:'自然积累多日同口径量价及不同阶段资料，按原数值分类保unknown',
  next:'accumulate-long-window-same-scope',series:['advancers','decliners','turnover']},
 {key:'intraday-minute-clock',ids:['15.a','15.b','18.a'],kind:'data',owner:'DAT/C/A时序',
  release:'合法分钟/逐笔与事件/任务/通知实际时钟回执到后验证日内响应；不阻日线研究',
  next:'obtain-intraday-minute-and-clock-receipts'},
 {key:'style-membership-pit',ids:['21.a','21.b'],kind:'data',owner:'DAT/QS/C',
  release:'合法市值/风格成员时点与策略信号后效同窗；未覆盖范围保持未知',
  next:'obtain-style-membership-pit-receipt',fields:['styleBasis']},
 {key:'recovery-dimension-series',ids:['30.b','30.e','30.f','30.g'],kind:'data',owner:'DAT/C各维/QS',
  release:'各维真实首次可知积累后分维看恢复顺序；缺维unknown不阻其他维',
  next:'accumulate-recovery-dimensions',dimensions:['breadth','volume','coreStocks','strategySignals']},
 {key:'ablation-independent-sample',ids:['48.c','48.e'],kind:'data',owner:'QS统计/DAT/C',
  release:'合法独立时期/证券与成本同口径检验原假设；不为PASS删因子',
  next:'await-independent-ablation-sample'}
];
const ALL_IDS=CATALOG.flatMap(c=>c.ids);

function envelopeMissing(r,asOf,{intraday=false}={}){
 const m=[];
 if(!r||typeof r!=='object'||Array.isArray(r))return['receipt'];
 if(!idOK(r.source))m.push('source');
 if(!idOK(r.datasetId))m.push('datasetId');
 if(!hash64(r.receiptHash))m.push('receiptHash');
 if(!timeOK(r.knownAt)||r.knownAt>asOf)m.push('knownAt');
 if(!timeOK(r.recordedAt)||r.recordedAt>asOf||(timeOK(r.knownAt)&&r.recordedAt<r.knownAt))m.push('recordedAt');
 if(!dateOK(r.coverageStart)||!dateOK(r.coverageEnd)||r.coverageStart>r.coverageEnd)m.push('coverageWindow');
 else if((intraday?dayStartMs(r.coverageEnd):closeMs(r.coverageEnd))>asOf)m.push('coverage-not-yet-known');
 if(!Number.isSafeInteger(r.denominator)||r.denominator<=0)m.push('denominator');
 if(!Number.isSafeInteger(r.observedCount)||r.observedCount<=0||
    (Number.isSafeInteger(r.denominator)&&r.observedCount>r.denominator))m.push('observedCount');
 if(r.simulated===true)m.push('simulated-not-allowed');
 if(r.conflict===true)m.push('conflict');
 return m;
}
function fieldMissing(r,fields){
 const m=[];
 for(const f of fields||[]){
  const v=r?.[f];
  if(f==='freezeHash'||f==='methodHash'){if(!hash64(v))m.push(f);}
  else if(f==='dimensions'||f==='boardTypes'){
   if(!Array.isArray(v)||!v.length||v.length>32||!v.every(idOK)||new Set(v).size!==v.length)m.push(f);}
  else if(f==='revision'){if(!Number.isSafeInteger(v)||v<1)m.push(f);}
  else if(!idOK(v)&&!(typeof v==='string'&&v.trim().length>0&&v.length<=128))m.push(f);
 }
 return m;
}
function producerExclusionCheck(r,asOf){
 const missing=[...envelopeMissing(r,asOf),...fieldMissing(r,['exclusionKind'])];
 if(r?.decisionId!=null)missing.push(...fieldMissing(r,['decisionId','freezeHash']));
 else{
  if(!hash64(r?.freezeEventFileSha256))missing.push('freezeEventFileSha256');
  if(!Number.isSafeInteger(r?.controlIndex)||r.controlIndex<0)missing.push('controlIndex');
  if(typeof r?.symbol!=='string'||!/^\d{6}$/.test(r.symbol))missing.push('symbol');
  if(r?.freezeHash!==undefined&&!hash64(r.freezeHash))missing.push('freezeHash');
 }
 return {missing,detail:{identity:r?.decisionId!=null?'central-decision':'original-control-row'}};
}
function seriesCheck(r,asOf,fields){
 const m=envelopeMissing(r,asOf);
 if(!Array.isArray(r?.rows)||!r.rows.length||r.rows.length>5000){m.push('rows');return{missing:m,detail:null};}
 let prev=null,complete=0;
 for(const row of r.rows){
  if(!dateOK(row?.date)||(prev&&row.date<=prev)){m.push('rows.date-order');break;}
  prev=row.date;
  if(fields.every(f=>finite(row[f])))complete++;
  else if(fields.some(f=>row[f]!==null&&row[f]!==undefined&&!finite(row[f])))m.push('rows.nonfinite');
  // Counts and amounts are non-negative by definition; a negative advancer
  // or turnover count is a unit/identity error, not a bearish observation.
  if(fields.some(f=>f!=='indexReturn'&&f!=='value'&&finite(row[f])&&row[f]<0))
   m.push('rows.negative-count');
 }
 const firstDate=dateOK(r.rows[0]?.date)?r.rows[0].date:null;
 const lastDate=dateOK(r.rows.at(-1)?.date)?r.rows.at(-1).date:null;
 if(dateOK(r.coverageStart)&&dateOK(r.coverageEnd)&&firstDate&&lastDate&&
    (firstDate<r.coverageStart||lastDate>r.coverageEnd))m.push('rows.outside-coverage');
 // Rows dated after asOf cannot be known evidence yet, however early the
 // receipt claims to have been recorded (future-data leakage guard).
 if(lastDate&&closeMs(lastDate)>asOf)m.push('rows.future-date');
 if(dateOK(r.coverageEnd)&&closeMs(r.coverageEnd)>asOf)
  m.push('coverage-not-yet-known');
 if(complete===0)m.push('rows.no-complete-session');
 return{missing:[...new Set(m)],detail:{sessions:r.rows.length,completeSessions:complete,
  incompleteSessions:r.rows.length-complete,firstDate,lastDate,
  coverageRatio:Number.isSafeInteger(r.denominator)&&r.denominator>0&&
   Number.isSafeInteger(r.observedCount)?r.observedCount/r.denominator:null}};
}
function cohortCheck(r,asOf){
 const m=[];
 const cal=r?.calendar;
 if(!cal||!idOK(cal.source)||!hash64(cal.hash)||!Array.isArray(cal.tradeDates)||
    cal.tradeDates.length<2||cal.tradeDates.length>5000||
    !cal.tradeDates.every((d,i)=>dateOK(d)&&(!i||d>cal.tradeDates[i-1])))m.push('calendar');
 if(!Array.isArray(r?.frozen)||!r.frozen.length||r.frozen.length>5000)m.push('frozen');
 if(m.length)return{missing:m,detail:null};
 const index=new Map(cal.tradeDates.map((d,i)=>[d,i])),seen=new Set(),byHorizon=new Map();
 let unknownRows=0;
 for(const f of r.frozen){
  if(!dateOK(f?.signalDate)||!index.has(f.signalDate)||
     closeMs(f.signalDate)>asOf||!hash64(f.freezeHash)||
     seen.has(f.freezeHash)||!Array.isArray(f.horizons)||!f.horizons.length||
     !f.horizons.every(h=>Number.isSafeInteger(h)&&h>0&&h<=250)){unknownRows++;continue;}
  seen.add(f.freezeHash);
  for(const h of new Set(f.horizons)){
   const cell=byHorizon.get(h)||{horizonSessions:h,matured:0,pending:0,nextMaturityDate:null};
   const at=index.get(f.signalDate)+h;
   if(at<cal.tradeDates.length&&closeMs(cal.tradeDates[at])<=asOf)cell.matured++;
   else{cell.pending++;
    const next=at<cal.tradeDates.length?cal.tradeDates[at]:null;
    if(next&&(!cell.nextMaturityDate||next<cell.nextMaturityDate))cell.nextMaturityDate=next;}
   byHorizon.set(h,cell);
  }
 }
 const horizons=[...byHorizon.values()].sort((a,b)=>a.horizonSessions-b.horizonSessions);
 return{missing:unknownRows?['frozen.unknown-or-duplicate-rows']:[],detail:{
  frozenRows:r.frozen.length,unknownRows,horizons,
  allMatured:unknownRows===0&&horizons.length>0&&horizons.every(h=>h.pending===0),labelsVerified:false}};
}
function intradayCheck(r,asOf){
 // An observed minute is known at its original minute clock, not only at
 // the day's close. Coverage completeness stays a separate count; daily
 // series keep their close gate and future/backdated minutes still fail.
 const m=envelopeMissing(r,asOf,{intraday:true});
 if(!Number.isSafeInteger(r?.expectedMinutesPerDay)||r.expectedMinutesPerDay<=0||r.expectedMinutesPerDay>300)
  m.push('expectedMinutesPerDay');
 if(!Array.isArray(r?.rows)||!r.rows.length||r.rows.length>20000){m.push('rows');return{missing:m,detail:null};}
 const seen=new Set(),perDay=new Map();let bad=false;
 for(const row of r.rows){
  const key=row?.date+':'+row?.minute;
  const minuteAt=dateOK(row?.date)&&Number.isSafeInteger(row.minute)
   ?dayStartMs(row.date)+row.minute*60000:NaN;
  if(!dateOK(row?.date)||!Number.isSafeInteger(row.minute)||row.minute<0||row.minute>=1440||
     seen.has(key)||minuteAt>asOf||!timeOK(row.knownAt)||row.knownAt<minuteAt||row.knownAt>asOf||!timeOK(row.recordedAt)||
     row.recordedAt>asOf||row.recordedAt<row.knownAt){bad=true;break;}
  seen.add(key);perDay.set(row.date,(perDay.get(row.date)||0)+1);
 }
 if(bad)m.push('rows.clock-or-duplicate');
 if(dateOK(r.coverageStart)&&dateOK(r.coverageEnd)&&r.rows.some(row=>
    dateOK(row?.date)&&(row.date<r.coverageStart||row.date>r.coverageEnd)))
  m.push('rows.outside-coverage');
 const completeDays=[...perDay.values()].filter(n=>n>=r.expectedMinutesPerDay).length;
 return{missing:[...new Set(m)],detail:{days:perDay.size,completeDays,
  incompleteDays:perDay.size-completeDays,bars:r.rows.length}};
}
function recoveryCheck(r,asOf,dimensions){
 const detail={};let any=false;const missing=[];
 for(const d of dimensions){
  const sub=r?.[d];
  if(!sub){detail[d]={status:'unknown'};missing.push(d);continue;}
  any=true;
  const c=seriesCheck(sub,asOf,['value']);
  detail[d]=c.missing.length?{status:'invalid',missing:c.missing}:{status:'ready',...c.detail};
  if(c.missing.length)missing.push(d+':'+c.missing.join(','));
 }
 return{missing:any?missing:['dimensions'],detail:{dimensions:detail,
  readyDimensions:dimensions.filter(d=>detail[d].status==='ready')}};
}
function ablationCheck(r,asOf){
 const m=[];
 const side=(s,name)=>{
  if(!s||!dateOK(s.periodStart)||!dateOK(s.periodEnd)||s.periodStart>s.periodEnd||
     !Array.isArray(s.symbols)||!s.symbols.length||s.symbols.length>10000||
     !s.symbols.every(idOK)||!hash64(s.receiptHash))m.push(name);
 };
 side(r?.reference,'reference');side(r?.independent,'independent');
 if(m.length)return{missing:m,detail:null};
 if(new Set(r.reference.symbols).size!==r.reference.symbols.length||
    new Set(r.independent.symbols).size!==r.independent.symbols.length)
  m.push('duplicate-symbols');
 // A sample period that has not closed by asOf cannot be known evidence yet.
 if(closeMs(r.reference.periodEnd)>asOf||closeMs(r.independent.periodEnd)>asOf)
  m.push('period-not-yet-known');
 const ref=new Set(r.reference.symbols);
 const symbolOverlap=r.independent.symbols.filter(s=>ref.has(s)).length;
 const periodOverlap=r.independent.periodStart<=r.reference.periodEnd&&
  r.reference.periodStart<=r.independent.periodEnd;
 if(symbolOverlap||periodOverlap)m.push('not-independent-overlap');
 if(r.reference.receiptHash===r.independent.receiptHash)m.push('reused-receipt');
 return{missing:m,detail:{symbolOverlap,periodOverlap,
  independentSymbols:r.independent.symbols.length}};
}
// Every receipt identity a check rests on, including nested originals
// (recovery dimensions, ablation sides). Reuse detection must see these:
// a hash hidden in a sub-receipt is still the same original.
function receiptHashesOf(cat,r){
 const out=[];
 const add=v=>{if(hash64(v))out.push(v);};
 add(r?.receiptHash);
 if(cat.key==='recovery-dimension-series')
  for(const d of cat.dimensions)add(r?.[d]?.receiptHash);
 if(cat.key==='ablation-independent-sample'){
  add(r?.reference?.receiptHash);add(r?.independent?.receiptHash);}
 return out;
}
function checkOne(cat,evidence,asOf){
 const r=evidence?.[cat.key];
 const base={key:cat.key,conditionIds:[...cat.ids],kind:cat.kind,owner:cat.owner,
  releaseCondition:cat.release,nextAction:cat.next,acceptanceClaimed:false,dispatchAllowed:false};
 if(r===undefined||r===null)
  return{...base,status:cat.kind==='receipt'?'waiting-receipt':'waiting-data',
   missing:['evidence'],detail:null,receiptHash:null,receiptHashes:[],
   contentFingerprint:null};
 const contentFingerprint=contentFingerprintOf(r);
 let out;
 if(cat.key==='producer-exclusion-receipt')out=producerExclusionCheck(r,asOf);
 else if(cat.key==='frozen-cohort-maturity')out=cohortCheck(r,asOf);
 else if(cat.key==='intraday-minute-clock')out=intradayCheck(r,asOf);
 else if(cat.key==='recovery-dimension-series')out=recoveryCheck(r,asOf,cat.dimensions);
 else if(cat.key==='ablation-independent-sample')out=ablationCheck(r,asOf);
 else if(cat.series)out=seriesCheck(r,asOf,cat.series);
 else out={missing:[...envelopeMissing(r,asOf),...fieldMissing(r,cat.fields)],detail:{
   coverageRatio:Number.isSafeInteger(r.denominator)&&r.denominator>0&&Number.isSafeInteger(r.observedCount)?r.observedCount/r.denominator:null,
   coverageStart:dateOK(r.coverageStart)?r.coverageStart:null,
   coverageEnd:dateOK(r.coverageEnd)?r.coverageEnd:null}};
 // Extreme-session candidate flag only under caller-declared thresholds;
 // this layer invents no strategy/risk threshold of its own.
 if(cat.key==='extreme-session-coverage'&&!out.missing.length){
  const t=r.thresholds;
  if(t&&((finite(t.limitDownAtLeast)&&t.limitDownAtLeast<0)||
         (finite(t.limitUpAtLeast)&&t.limitUpAtLeast<0))){
   out.missing=[...out.missing,'thresholds.negative-count'];
   out.detail={...out.detail,candidateExtremeDays:null,thresholdBasis:'invalid-negative-threshold'};
  }else if(t&&(finite(t.limitDownAtLeast)||finite(t.limitUpAtLeast))){
   const days=r.rows.filter(row=>
    (finite(t.limitDownAtLeast)&&finite(row.limitDown)&&row.limitDown>=t.limitDownAtLeast)||
    (finite(t.limitUpAtLeast)&&finite(row.limitUp)&&row.limitUp>=t.limitUpAtLeast)).map(row=>row.date);
   out.detail={...out.detail,candidateExtremeDays:days,thresholdBasis:'caller-declared'};
  }else out.detail={...out.detail,candidateExtremeDays:null,thresholdBasis:'unknown-no-declared-threshold'};
 }
 if(contentFingerprint===null&&!out.missing.includes('evidence-not-json'))
  out.missing=[...out.missing,'evidence-not-json'];
 if(cat.key==='frozen-cohort-maturity'&&!out.missing.length&&!out.detail.allMatured)
  return{...base,status:'waiting-data',missing:['maturity'],detail:out.detail,
   receiptHash:null,receiptHashes:receiptHashesOf(cat,r),contentFingerprint};
 const ready=!out.missing.length;
 return{...base,status:ready?'ready-to-consume':'invalid-receipt',
  missing:out.missing,detail:out.detail,
  receiptHash:hash64(r.receiptHash)?r.receiptHash:null,
  receiptHashes:receiptHashesOf(cat,r),contentFingerprint};
}
function assessDtlDataReceiptReadiness({asOf,evidence={}}={}){
 if(!timeOK(asOf))throw Error('dtl readiness clock invalid');
 // Bad evidence is a fail-closed invalid-receipt verdict for every check,
 // never a throw that could take down the readiness surface and never a
 // silent waiting that hides a corrupt owner original. Only a bad clock
 // throws, matching buildSystemReadiness.
 const evidenceValid=Boolean(evidence)&&typeof evidence==='object'&&
  !Array.isArray(evidence);
 const rows=evidenceValid?CATALOG.map(c=>checkOne(c,evidence,asOf))
  :CATALOG.map(c=>({key:c.key,conditionIds:[...c.ids],kind:c.kind,
    owner:c.owner,releaseCondition:c.release,nextAction:c.next,
    acceptanceClaimed:false,dispatchAllowed:false,status:'invalid-receipt',
    missing:['evidence-not-object'],detail:null,receiptHash:null,
    receiptHashes:[],contentFingerprint:null}));
 // Same receipt identity reused across checks (or across nested originals
 // of one check) is an identity conflict for the WHOLE group: rejecting
 // only the later row would let the first claim consume an original whose
 // identity is already in dispute, and would make the verdict depend on
 // catalog order. Every row resting on a reused hash is invalidated.
 const uses=new Map();
 for(const row of rows)for(const h of row.receiptHashes)
  uses.set(h,(uses.get(h)||0)+1);
 for(const row of rows)
  if(row.receiptHashes.some(h=>uses.get(h)>1)){
   row.status='invalid-receipt';
   if(!row.missing.includes('reused-receipt-across-checks'))
    row.missing=[...row.missing,'reused-receipt-across-checks'];}
 const counts={};for(const row of rows)counts[row.status]=(counts[row.status]||0)+1;
 const fingerprint=digest(rows.map(r=>[r.key,r.status,r.receiptHashes,
  r.contentFingerprint,r.missing]));
 // A misspelled evidence key must be visible, not silently waiting forever.
 const knownKeys=new Set(CATALOG.map(c=>c.key));
 const unknownEvidenceKeys=evidenceValid?Object.keys(evidence).filter(k=>!knownKeys.has(k)).sort():[];
 return{schemaVersion:1,scope:'dtl-data27-receipt14-preparation-only',asOf,
  conditionCount:ALL_IDS.length,checkCount:rows.length,counts,rows,fingerprint,
  unknownEvidenceKeys,
  acceptanceClaimed:false,completeCoverage:false,actualDispatch:false,
  researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionCertified:false};
}
// Incremental rerun plan: newly-ready checks rerun original consumers, a
// ready check whose evidence CONTENT changed reruns even though its status
// did not (a corrected original must not leave a stale projection in
// place), and a check that regresses from ready withdraws its projection.
const PLAN_STATUSES=new Set(['waiting-receipt','waiting-data',
 'ready-to-consume','invalid-receipt']);
function planRows(v,label){
 if(!v||!Array.isArray(v.rows)||typeof v.fingerprint!=='string')
  throw Error('dtl rerun '+label+' invalid');
 const known=new Set(CATALOG.map(c=>c.key)),seen=new Set();
 for(const r of v.rows){
  if(!r||!known.has(r.key)||seen.has(r.key)||!PLAN_STATUSES.has(r.status)||
     (r.contentFingerprint!==null&&r.contentFingerprint!==undefined&&
      !hash64(r.contentFingerprint)))
   throw Error('dtl rerun '+label+' invalid');
  seen.add(r.key);
 }
 return new Map(v.rows.map(r=>[r.key,r]));
}
function planDtlIncrementalRerun(previous,current){
 const now=planRows(current,'current');
 const before=(previous===null||previous===undefined)
  ?new Map():planRows(previous,'previous');
 const rerun=[],withdraw=[],stillWaiting=[],reasons={};
 for(const cat of CATALOG){
  const row=now.get(cat.key);
  if(!row){stillWaiting.push(cat.key);continue;}
  const was=before.get(cat.key);
  if(row.status==='ready-to-consume'&&was?.status!=='ready-to-consume'){
   rerun.push(cat.key);reasons[cat.key]='newly-ready';}
  else if(row.status==='ready-to-consume'&&
      // Legacy previous rows carry no content identity: unknown is not
      // unchanged, so rerun once rather than trust a stale projection.
      (was.contentFingerprint??null)!==(row.contentFingerprint??null)){
   rerun.push(cat.key);reasons[cat.key]='content-changed-while-ready';}
  else if(was?.status==='ready-to-consume'&&row.status!=='ready-to-consume'){
   withdraw.push(cat.key);reasons[cat.key]='regressed-from-ready';}
  else if(row.status!=='ready-to-consume')stillWaiting.push(cat.key);
 }
 const planFingerprint=digest([previous?.fingerprint??null,
  current.fingerprint,rerun,withdraw]);
 return{schemaVersion:1,scope:'dtl-incremental-rerun-plan-only',
  unchanged:previous?.fingerprint===current.fingerprint,
  rerunOriginalConsumers:rerun,withdrawPriorProjection:withdraw,stillWaiting,
  reasons,planFingerprint,
  conditionIdsForRerun:CATALOG.filter(c=>rerun.includes(c.key)).flatMap(c=>c.ids),
  actualDispatch:false,acceptanceClaimed:false,canTrade:false};
}
/**
 * Execute a rerun plan against the ORIGINAL consumers registered by the
 * caller (the research entry that owns them). This is the dispatch the
 * preparation layer previously never performed: admission must be explicit
 * research-only authorization, every planned key is attempted in isolation
 * (one consumer failure never blocks or hides the others), and each outcome
 * — completed, failed, or missing consumer — is returned as evidence.
 * actualDispatch is true only when a consumer was really invoked.
 * Re-executing an already-executed plan fingerprint is a no-op.
 */
const inFlightPlans=new Set();
// A deadline only stops waiting; an old consumer may ignore cancellation
// and still finish its writes. Without a journal, retain that uncertainty
// in this process instead of automatically dispatching the same plan again.
const uncertainPlans=new Set();
// Consumer registration map: every catalog key, its original condition ids
// and owner, and whether a consume/withdraw handler is actually registered.
// A bare function registers consume only; withdraw needs {withdraw}. This is
// the auditable mapping between a rerun plan and its original consumers —
// an unregistered key is visible here instead of failing silently at run time.
function dtlRerunConsumerMap(consumers={}){
 const valid=consumers&&typeof consumers==='object'&&!Array.isArray(consumers);
 const rows=CATALOG.map(c=>{
  const entry=valid?consumers[c.key]:undefined;
  const consume=typeof entry==='function'||typeof entry?.consume==='function';
  const withdraw=typeof entry?.withdraw==='function';
  return{key:c.key,conditionIds:[...c.ids],owner:c.owner,kind:c.kind,
   registered:{consume,withdraw},
   missingActions:[...(consume?[]:['consume']),...(withdraw?[]:['withdraw'])]};
 });
 return{schemaVersion:1,scope:'dtl-rerun-consumer-registration-map',
  registryValid:!!valid,rows,
  registeredConsume:rows.filter(r=>r.registered.consume).length,
  registeredWithdraw:rows.filter(r=>r.registered.withdraw).length,
  totalKeys:rows.length,acceptanceClaimed:false,canTrade:false};
}
// --- Rerun journal (落痕): plan persisted BEFORE dispatch, sealed result
// persisted after, both immutable wx files under a caller-supplied private
// journalDir. Restart idempotency: a sealed result replays as
// already-executed with its stored per-key evidence and dispatches nothing;
// a plan without a result means a crash mid-dispatch, which fails closed
// (interrupted-plan-requires-audit) rather than risking duplicate consumer
// side effects. Corrupt/tampered journal entries block dispatch. A sealed
// completed-with-failures result may be retried by a later scheduled run:
// only the keys that did not complete are re-dispatched (completed keys are
// never dispatched twice for one plan), each retry writes its own immutable
// attempt intent/result pair, and an attempt intent without a result fails
// closed like an interrupted plan.
function journalPaths(journalDir,planFingerprint){
 if(typeof journalDir!=='string'||!path.isAbsolute(journalDir)||
    journalDir.includes('\0')||!hash64(planFingerprint))
  throw Error('dtl rerun journalDir invalid');
 const dir=path.resolve(journalDir);
 return{dir,
  planFile:path.join(dir,'dtl-rerun-plan-'+planFingerprint+'.json'),
  resultFile:path.join(dir,'dtl-rerun-result-'+planFingerprint+'.json'),
  attemptFile:(n,kind)=>path.join(dir,'dtl-rerun-'+kind+'-'+
   planFingerprint+'-attempt-'+n+'.json')};
}
function writeJournalOnce(file,body){
 const sealedBody={...body,fingerprint:digest(body)};
 try{
  const fd=fs.openSync(file,'wx',0o600);
  try{fs.writeFileSync(fd,JSON.stringify(sealedBody,null,2)+'\n');
   fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  return{written:true,record:sealedBody};
 }catch(e){if(e.code!=='EEXIST')throw e;return{written:false,record:null};}
}
function readJournal(file){
 let raw;try{raw=fs.readFileSync(file,'utf8');}
 catch(e){if(e.code==='ENOENT')return null;throw e;}
 const value=JSON.parse(raw);
 if(!value||typeof value!=='object'||Array.isArray(value)||
    !hash64(value.fingerprint))throw Error('dtl rerun journal corrupt');
 const{fingerprint,...body}=value;
 if(digest(body)!==fingerprint)throw Error('dtl rerun journal corrupt');
 return value;
}
async function executeDtlIncrementalRerun({previous=null,current,consumers={},
    admission=null,alreadyExecutedPlanFingerprint=null,journalDir=null,
    consumerTimeoutMs=120000,now=Date.now()}={}){
 const plan=planDtlIncrementalRerun(previous,current);
 const consumerMap=dtlRerunConsumerMap(consumers);
 const plannedKeys=[...plan.rerunOriginalConsumers,
  ...plan.withdrawPriorProjection];
 const base={schemaVersion:1,scope:'dtl-incremental-rerun-execution',
  planFingerprint:plan.planFingerprint,plan,
  consumerMapping:consumerMap.rows.filter(r=>plannedKeys.includes(r.key)),
  acceptanceClaimed:false,canTrade:false,canNotify:false,researchOnly:true,
  idempotency:journalDir!==null?'journal-sealed':'none'};
 if(admission?.authorized!==true||admission?.researchOnly!==true||
    admission?.canTrade!==false)
  return{...base,status:'admission-rejected',actualDispatch:false,results:[],
   reason:'explicit research-only admission required; nothing dispatched'};
 if(!consumerMap.registryValid)
  return{...base,status:'admission-rejected',actualDispatch:false,results:[],
   reason:'consumer registry invalid; nothing dispatched'};
 if(alreadyExecutedPlanFingerprint===plan.planFingerprint)
  return{...base,status:'already-executed',actualDispatch:false,results:[]};
 if(inFlightPlans.has(plan.planFingerprint))
  return{...base,status:'in-flight',actualDispatch:false,results:[],
   reason:'same plan is currently dispatching; not yet sealed'};
 if(journalDir===null&&uncertainPlans.has(plan.planFingerprint))
  return{...base,status:'interrupted-plan-requires-audit',
   actualDispatch:false,results:[],
   reason:'timed-out consumer side effects remain unknown; audit first'};
 if(!Number.isSafeInteger(now)||now<=0)
  return{...base,status:'admission-rejected',actualDispatch:false,results:[],
   reason:'clock invalid; nothing dispatched'};
 let journal=null,attemptNo=1,retrySubset=null;
 if(journalDir!==null){
  try{
   journal=journalPaths(journalDir,plan.planFingerprint);
   fs.mkdirSync(journal.dir,{recursive:true,mode:0o700});
   let priorResult=readJournal(journal.resultFile);
   if(priorResult){
    if(priorResult.planFingerprint!==plan.planFingerprint||
       priorResult.mode!=='v6-dtl-rerun-result')
     throw Error('dtl rerun journal corrupt');
    // Walk sealed retry attempts; the latest sealed result decides.
    for(let n=2;;n++){
     const intent=readJournal(journal.attemptFile(n,'plan'));
     if(!intent){attemptNo=n;break;}
     if(intent.planFingerprint!==plan.planFingerprint||
        intent.mode!=='v6-dtl-rerun-attempt-plan'||intent.attempt!==n)
      throw Error('dtl rerun journal corrupt');
     const sealed=readJournal(journal.attemptFile(n,'result'));
     if(!sealed)return{...base,status:'interrupted-plan-requires-audit',
      actualDispatch:false,results:[],attempt:n,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:false},
      reason:'retry attempt persisted without sealed result; audit first'};
     if(sealed.planFingerprint!==plan.planFingerprint||
        sealed.mode!=='v6-dtl-rerun-result'||sealed.attempt!==n)
      throw Error('dtl rerun journal corrupt');
     priorResult=sealed;attemptNo=n+1;
    }
    if(priorResult.status==='interrupted-plan-requires-audit'||
       (priorResult.results??[]).some(r=>r?.sideEffectsUnknown===true||
        r?.error==='consumer-timeout'))
     return{...base,status:'interrupted-plan-requires-audit',actualDispatch:false,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:true,
       replayedFromJournal:true},
      priorStatus:priorResult.status,results:priorResult.results??[],
      reason:'timed-out consumer side effects remain unknown; audit first'};
    if(priorResult.status!=='completed-with-failures')
     return{...base,status:'already-executed',actualDispatch:false,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:true,
       replayedFromJournal:true},
      priorStatus:priorResult.status,results:priorResult.results??[]};
    if(attemptNo>10)
     return{...base,status:'retry-exhausted',actualDispatch:false,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:true,
       replayedFromJournal:true},
      priorStatus:priorResult.status,results:priorResult.results??[],
      reason:'retry attempt cap reached; audit before any further dispatch'};
    // Retry only keys that never completed; a completed consumer is never
    // dispatched twice for the same plan fingerprint.
    retrySubset=(priorResult.results??[])
     .filter(r=>r&&r.status!=='completed'&&
      plannedKeys.includes(r.key)&&['rerun','withdraw'].includes(r.action))
     .map(r=>({key:r.key,action:r.action}));
    if(!retrySubset.length)
     return{...base,status:'already-executed',actualDispatch:false,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:true,
       replayedFromJournal:true},
      priorStatus:priorResult.status,results:priorResult.results??[]};
    const wroteAttempt=writeJournalOnce(journal.attemptFile(attemptNo,'plan'),
     {schemaVersion:1,mode:'v6-dtl-rerun-attempt-plan',
      planFingerprint:plan.planFingerprint,attempt:attemptNo,plannedAt:now,
      retrySubset,consumerMapping:base.consumerMapping,
      acceptanceClaimed:false,canTrade:false,researchOnly:true});
    if(!wroteAttempt.written)
     return{...base,status:'interrupted-plan-requires-audit',
      actualDispatch:false,results:[],attempt:attemptNo,
      journal:{dir:journal.dir,planPersisted:true,resultPersisted:false},
      reason:'retry attempt already persisted; audit before any retry'};
   }
   const planRecord={schemaVersion:1,mode:'v6-dtl-rerun-plan',
    planFingerprint:plan.planFingerprint,plannedAt:now,plan,
    consumerMapping:base.consumerMapping,
    previousFingerprint:previous?.fingerprint??null,
    currentFingerprint:current.fingerprint,
    acceptanceClaimed:false,canTrade:false,researchOnly:true};
   const wrote=attemptNo>1?{written:true}
    :writeJournalOnce(journal.planFile,planRecord);
   if(!wrote.written){
    const existing=readJournal(journal.planFile);
    if(!existing||existing.planFingerprint!==plan.planFingerprint||
       existing.mode!=='v6-dtl-rerun-plan')
     throw Error('dtl rerun journal corrupt');
    return{...base,status:'interrupted-plan-requires-audit',
     actualDispatch:false,results:[],
     journal:{dir:journal.dir,planPersisted:true,resultPersisted:false},
     reason:'plan persisted without sealed result; audit before any retry'};
   }
  }catch(e){
   return{...base,status:'journal-blocked',actualDispatch:false,results:[],
    reason:'rerun journal unavailable or corrupt; nothing dispatched: '+
     String(e?.message??e).slice(0,160)};
  }
 }
 inFlightPlans.add(plan.planFingerprint);
 try{
 const rowsByKey=new Map(current.rows.map(r=>[r.key,r]));
 const results=[];let dispatched=0;
 const attempt=async(key,action)=>{
  const entry=consumers[key];
  const fn=typeof entry==='function'?(action==='rerun'?entry:null)
   :(action==='rerun'?entry?.consume:entry?.withdraw);
  if(typeof fn!=='function'){
   results.push({key,action,status:'missing-consumer',
    conditionIds:CATALOG.find(c=>c.key===key)?.ids??[]});
   return;
  }
  dispatched++;
  const controller=new AbortController();
  let timer,timedOut=false;
  try{
   const call=Promise.resolve().then(()=>fn({key,action,
    row:rowsByKey.get(key)??null,
    conditionIds:CATALOG.find(c=>c.key===key)?.ids??[],
    researchOnly:true,canTrade:false,signal:controller.signal}));
   const out=Number.isSafeInteger(consumerTimeoutMs)&&consumerTimeoutMs>0
    ?await Promise.race([call,new Promise((_,reject)=>{
      timer=setTimeout(()=>{
       timedOut=true;
       const error=Object.assign(Error('consumer-timeout'),
        {code:'DTL_CONSUMER_TIMEOUT'});
       controller.abort(error);reject(error);
      },consumerTimeoutMs);})])
    :await call;
   // Returned-failure contract: many original entries report failure by
   // resolving {status:'failed'}/{ok:false} instead of throwing. That is
   // a failed dispatch, never a completed one.
   const consumerStatus=typeof out?.status==='string'&&idOK(out.status)
    ?out.status:null;
   const returnedFailure=out===false||out?.ok===false||
    out?.success===false||['failed','failure','error','blocked',
     'unavailable','rejected','invalid'].includes(consumerStatus);
   if(returnedFailure)results.push({key,action,status:'failed',
    consumerStatus,errorClass:'ConsumerReturnedFailure',
    error:'consumer-returned-failure:'+(consumerStatus??'false')});
   else{
    const proof=action==='rerun'?
     require('./dtl-original-market-consumers').readOriginalMarketProjectionProof(key,out)??
     require('./dtl-original-research-consumers').readOriginalResearchProjectionProof(key,out):null;
    results.push({key,action,status:'completed',consumerStatus,...(proof?{originalProjection:proof}:{})});
   }
  }catch(e){
   // Failure evidence is retained per key; the raw error may carry private
   // paths/payloads, so only a bounded class/message crosses this boundary.
   if(timedOut&&journalDir===null)uncertainPlans.add(plan.planFingerprint);
   results.push({key,action,status:'failed',
    errorClass:timedOut?'ConsumerTimeout':typeof e?.constructor?.name==='string'?e.constructor.name:'Error',
    error:timedOut?'consumer-timeout':String(e?.message??e).slice(0,200),
    ...(timedOut?{sideEffectsUnknown:true}:{})});
  }finally{clearTimeout(timer);}
 };
 if(retrySubset)for(const r of retrySubset)await attempt(r.key,r.action);
 else{
  for(const key of plan.rerunOriginalConsumers)await attempt(key,'rerun');
  for(const key of plan.withdrawPriorProjection)await attempt(key,'withdraw');
 }
 const failed=results.filter(r=>r.status!=='completed').length;
 let status=!results.length?'nothing-to-dispatch'
  :results.some(r=>r.sideEffectsUnknown===true)?'interrupted-plan-requires-audit'
  :failed?'completed-with-failures':'completed';
 let journalEvidence=null;
 if(journal){
  try{
   const resultFile=attemptNo>1?journal.attemptFile(attemptNo,'result')
    :journal.resultFile;
   const wrote=writeJournalOnce(resultFile,
    {schemaVersion:1,mode:'v6-dtl-rerun-result',
     planFingerprint:plan.planFingerprint,attempt:attemptNo,
     executedAt:now,status,
     actualDispatch:dispatched>0,results,
     consumerMapping:base.consumerMapping,
     acceptanceClaimed:false,canTrade:false,researchOnly:true});
   journalEvidence={dir:journal.dir,planPersisted:true,
    resultPersisted:wrote.written};
   if(!wrote.written) // a concurrent finisher sealed first; keep evidence
    journalEvidence.resultPersisted=!!readJournal(resultFile);
  }catch(e){
   journalEvidence={dir:journal.dir,planPersisted:true,
    resultPersisted:false,
    error:String(e?.message??e).slice(0,160)};
  }
  // An unsealed result is not a sealed success: without the journal
  // result a later run cannot prove what dispatched, so the plan must
  // stay retryable/auditable instead of advancing state over the gap.
  if(journalEvidence.resultPersisted!==true)status='journal-blocked';
 }
 return{...base,status,actualDispatch:dispatched>0,results,attempt:attemptNo,
  ...(retrySubset?{retriedKeys:retrySubset.map(r=>r.key)}:{}),
  ...(journalEvidence?{journal:journalEvidence}:{})};
 }finally{inFlightPlans.delete(plan.planFingerprint);}
}
module.exports={assessDtlDataReceiptReadiness,planDtlIncrementalRerun,
 executeDtlIncrementalRerun,dtlRerunConsumerMap,
 DTL_READINESS_CATALOG:CATALOG.map(c=>({key:c.key,conditionIds:[...c.ids],kind:c.kind,owner:c.owner}))};
