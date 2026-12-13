'use strict';
/**
 * DTL preparation layer for the 27 data-cycle + 14 receipt conditions
 * (remaining-96 ledger, Issue #168). This module only validates receipts /
 * accumulated series that original owners (DAT/C/QS/A) will supply and plans
 * maturity + incremental rerun. It never fabricates data, never accepts a
 * condition, and missing evidence stays unknown/waiting (fail-closed).
 * Consumers: buildSystemReadiness projection; original research consumers
 * (runDailyCycle, enrichMarketLinkageHistory, classifyObservedMarket,
 * dailyReview/buildEvolutionStatistics) remain the actual data consumers.
 */
const {createHash}=require('node:crypto');
const hash64=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const idOK=v=>typeof v==='string'&&/^[A-Za-z0-9][A-Za-z0-9_./-]{0,127}$/.test(v);
const timeOK=v=>Number.isSafeInteger(v)&&v>0;
const finite=v=>typeof v==='number'&&Number.isFinite(v);
// Illegal calendar dates (2026-13-01, 2026-12-32) make Date invalid and
// toISOString() throws RangeError; validate arithmetically so malformed
// receipts are rejected fail-closed instead of crashing the assessor.
const dateOK=v=>{
 if(typeof v!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v))return false;
 const [y,m,d]=v.split('-').map(Number);
 if(m<1||m>12||d<1)return false;
 const leap=y%4===0&&(y%100!==0||y%400===0);
 return d<=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31][m-1];
};
const closeMs=d=>Date.parse(d+'T15:00:00+08:00');
const digest=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');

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
  release:'producer冻结行带exclusionKind/decisionId/freezeHash后沿原复盘消费；缺字段保持unknown',
  next:'obtain-producer-exclusion-fields',fields:['exclusionKind','decisionId','freezeHash']},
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

function envelopeMissing(r,asOf){
 const m=[];
 if(!r||typeof r!=='object'||Array.isArray(r))return['receipt'];
 if(!idOK(r.source))m.push('source');
 if(!idOK(r.datasetId))m.push('datasetId');
 if(!hash64(r.receiptHash))m.push('receiptHash');
 if(!timeOK(r.knownAt)||r.knownAt>asOf)m.push('knownAt');
 if(!timeOK(r.recordedAt)||r.recordedAt>asOf||(timeOK(r.knownAt)&&r.recordedAt<r.knownAt))m.push('recordedAt');
 if(!dateOK(r.coverageStart)||!dateOK(r.coverageEnd)||r.coverageStart>r.coverageEnd)m.push('coverageWindow');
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
function seriesCheck(r,asOf,fields){
 const m=envelopeMissing(r,asOf);
 if(!Array.isArray(r?.rows)||!r.rows.length||r.rows.length>5000){m.push('rows');return{missing:m,detail:null};}
 let prev=null,complete=0;
 for(const row of r.rows){
  if(!dateOK(row?.date)||(prev&&row.date<=prev)){m.push('rows.date-order');break;}
  prev=row.date;
  if(fields.every(f=>finite(row[f])))complete++;
  else if(fields.some(f=>row[f]!==null&&row[f]!==undefined&&!finite(row[f])))m.push('rows.nonfinite');
 }
 if(dateOK(r.coverageStart)&&dateOK(r.coverageEnd)&&
    (r.rows[0].date<r.coverageStart||r.rows.at(-1).date>r.coverageEnd))m.push('rows.outside-coverage');
 if(complete===0)m.push('rows.no-complete-session');
 return{missing:[...new Set(m)],detail:{sessions:r.rows.length,completeSessions:complete,
  incompleteSessions:r.rows.length-complete,firstDate:r.rows[0].date,lastDate:r.rows.at(-1).date,
  coverageRatio:r.denominator>0?r.observedCount/r.denominator:null}};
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
  if(!dateOK(f?.signalDate)||!index.has(f.signalDate)||!hash64(f.freezeHash)||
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
 const m=envelopeMissing(r,asOf);
 if(!Number.isSafeInteger(r?.expectedMinutesPerDay)||r.expectedMinutesPerDay<=0||r.expectedMinutesPerDay>300)
  m.push('expectedMinutesPerDay');
 if(!Array.isArray(r?.rows)||!r.rows.length||r.rows.length>20000){m.push('rows');return{missing:m,detail:null};}
 const seen=new Set(),perDay=new Map();let bad=false;
 for(const row of r.rows){
  const key=row?.date+':'+row?.minute;
  if(!dateOK(row?.date)||!Number.isSafeInteger(row.minute)||row.minute<0||row.minute>=1440||
     seen.has(key)||!timeOK(row.knownAt)||row.knownAt>asOf||!timeOK(row.recordedAt)||
     row.recordedAt<row.knownAt||row.recordedAt>asOf){bad=true;break;}
  seen.add(key);perDay.set(row.date,(perDay.get(row.date)||0)+1);
 }
 if(bad)m.push('rows.clock-or-duplicate');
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
 const ref=new Set(r.reference.symbols);
 const symbolOverlap=r.independent.symbols.filter(s=>ref.has(s)).length;
 const periodOverlap=r.independent.periodStart<=r.reference.periodEnd&&
  r.reference.periodStart<=r.independent.periodEnd;
 if(symbolOverlap||periodOverlap)m.push('not-independent-overlap');
 if(r.reference.receiptHash===r.independent.receiptHash)m.push('reused-receipt');
 return{missing:m,detail:{symbolOverlap,periodOverlap,
  independentSymbols:r.independent.symbols.length}};
}
function checkOne(cat,evidence,asOf){
 const r=evidence?.[cat.key];
 const base={key:cat.key,conditionIds:[...cat.ids],kind:cat.kind,owner:cat.owner,
  releaseCondition:cat.release,nextAction:cat.next,acceptanceClaimed:false,dispatchAllowed:false};
 if(r===undefined||r===null)
  return{...base,status:cat.kind==='receipt'?'waiting-receipt':'waiting-data',
   missing:['evidence'],detail:null,receiptHash:null};
 let out;
 if(cat.key==='frozen-cohort-maturity')out=cohortCheck(r,asOf);
 else if(cat.key==='intraday-minute-clock')out=intradayCheck(r,asOf);
 else if(cat.key==='recovery-dimension-series')out=recoveryCheck(r,asOf,cat.dimensions);
 else if(cat.key==='ablation-independent-sample')out=ablationCheck(r,asOf);
 else if(cat.series)out=seriesCheck(r,asOf,cat.series);
 else out={missing:[...envelopeMissing(r,asOf),...fieldMissing(r,cat.fields)],detail:{
   coverageRatio:r.denominator>0&&Number.isSafeInteger(r.observedCount)?r.observedCount/r.denominator:null,
   coverageStart:dateOK(r.coverageStart)?r.coverageStart:null,
   coverageEnd:dateOK(r.coverageEnd)?r.coverageEnd:null}};
 // Extreme-session candidate flag only under caller-declared thresholds;
 // this layer invents no strategy/risk threshold of its own.
 if(cat.key==='extreme-session-coverage'&&!out.missing.length){
  const t=r.thresholds;
  if(t&&(finite(t.limitDownAtLeast)||finite(t.limitUpAtLeast))){
   const days=r.rows.filter(row=>
    (finite(t.limitDownAtLeast)&&finite(row.limitDown)&&row.limitDown>=t.limitDownAtLeast)||
    (finite(t.limitUpAtLeast)&&finite(row.limitUp)&&row.limitUp>=t.limitUpAtLeast)).map(row=>row.date);
   out.detail={...out.detail,candidateExtremeDays:days,thresholdBasis:'caller-declared'};
  }else out.detail={...out.detail,candidateExtremeDays:null,thresholdBasis:'unknown-no-declared-threshold'};
 }
 if(cat.key==='frozen-cohort-maturity'&&!out.missing.length&&!out.detail.allMatured)
  return{...base,status:'waiting-data',missing:['maturity'],detail:out.detail,receiptHash:null};
 const ready=!out.missing.length;
 return{...base,status:ready?'ready-to-consume':'invalid-receipt',
  missing:out.missing,detail:out.detail,
  receiptHash:hash64(r.receiptHash)?r.receiptHash:null};
}
function assessDtlDataReceiptReadiness({asOf,evidence={}}={}){
 if(!timeOK(asOf))throw Error('dtl readiness clock invalid');
 if(!evidence||typeof evidence!=='object'||Array.isArray(evidence))
  throw Error('dtl readiness evidence invalid');
 const rows=CATALOG.map(c=>checkOne(c,evidence,asOf));
 // Same receipt hash reused across different checks is an identity
 // conflict: EVERY check sharing the hash is invalid, not only later
 // ones -- the first occurrence may be the impostor, so none may stay
 // ready-to-consume on a contested identity.
 const byHash=new Map();
 for(const row of rows)if(row.receiptHash){
  if(!byHash.has(row.receiptHash))byHash.set(row.receiptHash,[]);
  byHash.get(row.receiptHash).push(row);
 }
 for(const group of byHash.values())if(group.length>1)
  for(const row of group){row.status='invalid-receipt';
   row.missing=[...new Set([...row.missing,'reused-receipt-across-checks'])];}
 const counts={};for(const row of rows)counts[row.status]=(counts[row.status]||0)+1;
 const fingerprint=digest(rows.map(r=>[r.key,r.status,r.receiptHash,r.missing,r.detail]));
 return{schemaVersion:1,scope:'dtl-data27-receipt14-preparation-only',asOf,
  conditionCount:ALL_IDS.length,checkCount:rows.length,counts,rows,fingerprint,
  acceptanceClaimed:false,completeCoverage:false,actualDispatch:false,
  researchOnly:true,canTrade:false,canNotify:false,canTrain:false,productionCertified:false};
}
// Incremental rerun plan: only newly-ready checks rerun original consumers;
// a check that regresses from ready must withdraw its prior projection.
function planDtlIncrementalRerun(previous,current){
 const valid=v=>v&&Array.isArray(v.rows)&&typeof v.fingerprint==='string';
 if(!valid(current))throw Error('dtl rerun current invalid');
 if(previous!==null&&previous!==undefined&&!valid(previous))throw Error('dtl rerun previous invalid');
 const before=new Map((previous?.rows||[]).map(r=>[r.key,r]));
 const rerun=[],withdraw=[],stillWaiting=[];
 // A ready check whose receipt/detail changed (new original, more rows,
 // revised coverage) must rerun even though its status did not change;
 // comparing status alone would silently keep the stale projection.
 const signature=r=>JSON.stringify([r.status,r.receiptHash??null,r.missing??[],r.detail??null]);
 for(const row of current.rows){
  const prev=before.get(row.key),was=prev?.status;
  if(row.status==='ready-to-consume'&&(was!=='ready-to-consume'||signature(prev)!==signature(row)))rerun.push(row.key);
  else if(was==='ready-to-consume'&&row.status!=='ready-to-consume')withdraw.push(row.key);
  else if(row.status!=='ready-to-consume')stillWaiting.push(row.key);
 }
 return{schemaVersion:1,scope:'dtl-incremental-rerun-plan-only',
  unchanged:previous?.fingerprint===current.fingerprint,
  rerunOriginalConsumers:rerun,withdrawPriorProjection:withdraw,stillWaiting,
  conditionIdsForRerun:CATALOG.filter(c=>rerun.includes(c.key)).flatMap(c=>c.ids),
  actualDispatch:false,acceptanceClaimed:false,canTrade:false};
}
module.exports={assessDtlDataReceiptReadiness,planDtlIncrementalRerun,
 DTL_READINESS_CATALOG:CATALOG.map(c=>({key:c.key,conditionIds:[...c.ids],kind:c.kind,owner:c.owner}))};
