'use strict';
const {savedWindow}=require('./pick-review-horizons');
const firstWindow=row=>savedWindow(row?.windows,1);
// Compare original simultaneous decision receipts. Multiple stocks in a session do not become independent days.
function dailyDiagnostics(frozen,rows,prior=null,asOf=null,revisionOutcomes=rows){
 const warnings=[],first=frozen[0],last=frozen.at(-1);
 // A duplicate outcome is disputed evidence for one frozen security, not
 // two independent samples or whichever copy appeared last.
 const unique=new Map(),disputedRows=new Set();let duplicateReviewRows=0;
 for(const [i,row] of rows.entries()){
  const key=typeof row.freezeHash==='string'&&typeof row.code==='string'?JSON.stringify([row.freezeHash,row.code]):i;
  const old=unique.get(key);
  if(!old){unique.set(key,row);continue;}
  duplicateReviewRows++;disputedRows.add(key);
  const base=old.role==='selected'?old:row.role==='selected'?row:old;
  unique.set(key,{...base,windows:[{...firstWindow(base),days:1,status:'conflict',changePct:null},...(base.windows||[]).filter(w=>w?.days!==1)]});
 }
 rows=[...unique.values()];
 const coverage=e=>{const n=e?.data.scan?.examined,v=e?.data.scan?.validQuotes;
  return Number.isSafeInteger(n)&&n>0&&Number.isSafeInteger(v)&&v>=0&&v<=n?v/n:null;};
 const observed=row=>{const w=firstWindow(row);return w?.status==='observed'&&Number.isFinite(w.changePct);};
 const start=coverage(first),end=coverage(last);
 // 类型码稳定落痕：code 为跨日聚合键，reason 原文保留供人读；
 // 新增警告须先登记新 code，不得复用旧 code 表达新语义。
 const add=(code,reason,e)=>warnings.push({code,reason,day:e.data.day||null,at:e.data.at,rule:e.data.rule,freezeHash:e.hash});
 if(duplicateReviewRows)add('duplicate-review-row','同一冻结证券存在重复复盘回执，结果按冲突处理',last);
 if(start!==null&&end!==null&&end<start)add('quote-coverage-declined-intraday','留存时段有效报价覆盖下降',last);
 const incomplete=frozen.filter(e=>e.data.scan?.status!=='finished');
 if(incomplete.length)add('scan-evidence-incomplete','有未取得完整扫描证据的时段',incomplete.at(-1));
 const picked=rows.filter(r=>r.role==='selected');
 if(!picked.length)add('no-selected-records','留存时段没有入选记录，需核对采集连续性',last);
 const firstSectors=picked.map(r=>r.sector).filter(Boolean),sectorCount=new Set(firstSectors).size;
 if(firstSectors.length>=2&&sectorCount===1)add('sector-concentration','有行业身份的入选样本集中于同一行业',last);
 const comparisons=[],byFreeze=new Map();
 for(const row of rows){
  if(!byFreeze.has(row.freezeHash))byFreeze.set(row.freezeHash,new Map());
  byFreeze.get(row.freezeHash).set(row.code,row);
 }
 for(const event of frozen){
  const study=event.data.study;
  if(!study||!event.data.selected.length)continue;
  const codes=event.data.selected.map(x=>x.code),eligible=byFreeze.get(event.hash);
  function describe(alternative){
   const relevant=new Set([...codes,...alternative]),members=[...relevant].map(code=>eligible?.get(code));
   const paired=members.length>0&&members.every(observed);
   const mean=list=>paired&&list.length?list.reduce((sum,code)=>sum+firstWindow(members.find(row=>row.code===code)).changePct/list.length,0):null;
   return {changed:codes.length!==alternative.length||codes.some(code=>!alternative.includes(code)),
    paired,selectedCount:codes.length,comparisonCount:alternative.length,selectedGross:mean(codes),comparisonGross:mean(alternative)};
  }
  comparisons.push({at:event.data.at,freezeHash:event.hash,weather:event.data.weather,baseline:describe(study.baseline),
   without:study.without.map(s=>({remove:s.remove,...describe(s.codes)}))});
 }
 const lags=picked.map(r=>r.receivedAt-r.quoteAt).filter(t=>Number.isFinite(t)&&t>=0).sort((a,b)=>a-b);
 const peakLagMs=lags.at(-1)??null,priced=picked.filter(observed);
 // Keep unsuccessful and unverified T+1 outcomes separate from losses. These
 // are descriptive failure cohorts, not automatic learning/trade authority.
 const failureCounts={down:0,missing:0,conflict:0,suspended:0,invalid:0,unknown:0,pending:0};
 const failureCases=[];
 for(const row of picked){
  const w=firstWindow(row),status=w?.status;
  const kind=observed(row)?(w.changePct<0?'down':null):status==='pending-close'?'pending':
   ['missing-bar','awaiting-review'].includes(status)?'missing':status==='conflict'?'conflict':status==='suspended-or-no-volume'?'suspended':
   ['invalid-bar','invalid-return'].includes(status)||status==='observed'?'invalid':'unknown';
  if(kind){failureCounts[kind]++;if(kind!=='pending')failureCases.push({code:row.code,freezeHash:row.freezeHash,target:w?.target??null,kind,status:status??null});}
 }
 const currentDown=priced.filter(r=>firstWindow(r).changePct<0).length;
 const screenedEmpty=frozen.every(e=>e.data.status==='screened-empty');
 const priorZeros=prior?.zeroBasis==='completed-source-scan'&&Number.isSafeInteger(prior.zeroObservedSessions)?prior.zeroObservedSessions:0;
 // A recorded selection or unavailable/risk-blocked scan cannot certify an empty completed scan.
 const zeroBasis=picked.length?'selected-recorded':screenedEmpty?'completed-source-scan':'source-scan-unverified';
 const recent={day:last.data.day,zeroBasis,zeroObservedSessions:picked.length?0:screenedEmpty?1+priorZeros:null,
  peakLagMs,coverage:end,selected:picked.length,down:currentDown,observed:priced.length,failureCounts,duplicateReviewRows};
 if(prior?.coverage!=null&&end!==null&&end<prior.coverage)add('quote-coverage-below-prior-day','有效报价覆盖低于上一交易日最后留存时段',last);
 if(prior?.peakLagMs!=null&&peakLagMs!==null&&peakLagMs>prior.peakLagMs)add('quote-latency-above-prior-day','最大报价接收延迟高于上一交易日已冻结样本',last);
 if(recent.zeroObservedSessions>1)add('consecutive-zero-selection-days','连续 '+recent.zeroObservedSessions+' 个相邻交易日的留存时段零入选',last);
 if(currentDown&&prior?.down>0)add('consecutive-down-selection-days','相邻交易日均有入选后收低样本，需复核原判断',last);
 const controls=rows.filter(r=>r.role==='blocked'||r.role==='near'),observedControls=controls.filter(observed);
 const pairedDay=require('./pick-review-protocol').pairedDay(frozen,comparisons);
 const scanStageCounts={};
 for(const row of rows){const stage=typeof row.scanStage==='string'?row.scanStage:'unknown';
  scanStageCounts[stage]=(scanStageCounts[stage]||0)+1;}
 return {warnings,recent,pairedDay,coverage:{first:start,last:end},sectorsKnown:firstSectors.length,distinctSectors:sectorCount,
  scanStages:{counts:scanStageCounts,scope:'frozen-central-rows-only',rejectionCauseVerified:false,
   note:'逐股扫描阶段来自原冻结档案（stagesHash精确匹配）；unknown含历史档案无此字段，不推定拒绝原因。'},
  controls:{total:controls.length,observed:observedControls.length,up:observedControls.filter(r=>firstWindow(r).changePct>0).length,
   down:observedControls.filter(r=>firstWindow(r).changePct<0).length},comparisons,failureCases,
  horizonDiagnostics:caseTime(asOf)?longHorizonDiagnostics(frozen,revisionOutcomes,disputedRows,asOf):null,
  cohortDays:1,independentEffect:null,netEffect:null,changesWeights:false};
}
// This is a bounded read index of the original receipts. It neither replaces
// the T+1 denominator above nor creates another journal or learning authority.
const CASE_MODE='original-review-case-index-v1',CASE_HORIZONS=[1,3,5,10,20];
const MAX_CASE_ROWS=2000,MAX_KNOWLEDGE=500,MAX_ERRORS=20,MAX_CASES=24000;
const caseHash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const caseTime=x=>Number.isSafeInteger(x)&&x>0&&x<=253402271999999;
const caseDay=x=>typeof x==='string'&&/^\d{4}-\d\d-\d\d$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const caseText=(x,max=600)=>typeof x==='string'&&x.length<=max&&x.trim().length>0&&!/[\x00-\x1f\x7f]/.test(x);
const caseFinite=x=>typeof x==='number'&&Number.isFinite(x);
const caseClose=d=>Date.parse(d+'T15:10:00+08:00');
const caseDigest=x=>require('./research-workspace-store').digest(x);
const caseFlags={researchOnly:true,canTrade:false,canNotify:false,accountMutated:false,changesWeights:false,autoPromotion:false,sourceAuthenticityVerified:false};
function originalWindowObserved(row,w,asOf){
 if(!caseTime(asOf)||!caseTime(row?.at)||row.at>asOf||!CASE_HORIZONS.includes(w?.days)||
  !caseDay(w.target)||w.target<=require('./a-share-calendar').aShareCalendarDate(row.at))return false;
 const o=w.ohlc;
 const complete=w.days===1||w.windowEvidenceVersion==='complete-original-window-v1'&&Array.isArray(w.windowEvidenceDates)&&
  w.windowEvidenceDates.length===w.days&&Array.from(w.windowEvidenceDates).every((d,i,all)=>caseDay(d)&&d>require('./a-share-calendar').aShareCalendarDate(row.at)&&
   (i===0||d>all[i-1]))&&w.windowEvidenceDates.at(-1)===w.target;
 return w?.status==='observed'&&caseDay(w.target)&&caseClose(w.target)<=asOf&&
  row.priceBasis==='unadjusted'&&caseText(row.source,80)&&caseFinite(row.price)&&row.price>0&&w.source===row.source&&
  caseTime(w.receivedAt)&&w.receivedAt>=caseClose(w.target)&&w.receivedAt<=asOf&&
  caseHash(w.archiveHash)&&caseHash(w.observationHash)&&caseFinite(w.changePct)&&
  o&&['open','high','low','close'].every(k=>caseFinite(o[k])&&o[k]>0)&&
  o.high>=Math.max(o.open,o.close,o.low)&&o.low<=Math.min(o.open,o.close,o.high)&&
  Math.abs(w.changePct-100*(o.close/row.price-1))<=1e-8&&complete;
}
function originalManualNonexecutionVerified(row,asOf){
 const execution=row?.execution,projected=execution?.observationExecution,settled=execution?.settledReturn;
 return caseTime(asOf)&&caseHash(row?.decisionId)&&caseHash(row?.freezeHash)&&/^\d{6}$/.test(row?.code||'')&&
  projected?.version===1&&projected.symbol===row.code&&projected.decisionId===row.decisionId&&
  projected.researchOnly===true&&projected.canTrade===false&&projected.canNotify===false&&projected.accountMutated===false&&projected.brokerVerified===false&&
  settled?.status==='not-executed'&&settled.basis==='manual-reconciled-round-trip'&&settled.reason==='manual-nonexecution-receipt'&&
  settled.brokerVerified===false&&caseHash(settled.planRecordId)&&settled.symbol===row.code&&settled.decisionId===row.decisionId&&
  caseTime(row.at)&&caseTime(settled.recordedAt)&&settled.recordedAt>=row.at&&settled.recordedAt<=asOf&&
  Array.isArray(projected.manualFills)&&projected.manualFills.length===0&&Array.isArray(execution.confirmed)&&execution.confirmed.length===0;
}
// Descriptive long-window comparisons of the same frozen decisions. The
// registered T+1 pairedDay, outcome journal, and original denominator stay
// unchanged; these windows grant no research promotion or net-return claim.
function longHorizonDiagnostics(frozen,rows,disputedRows,asOf){
 const key=(freeze,code)=>JSON.stringify([freeze,code]);
 const members=new Map(),outcomeConflicts=new Set(disputedRows);
 for(const row of rows){
  const k=key(row.freezeHash,row.code);
  if(members.has(k))outcomeConflicts.add(k);else members.set(k,row);
 }
 const roleOK=role=>['selected','near','blocked','contrast'].includes(role);
 // Count frozen attempts, not just the first per-security outcome projection.
 // A later freeze without its own receipt is missing evidence, not zero or
 // an invitation to copy the first freeze's price/return.
 const registrations=new Map(),registrationConflicts=new Set();
 for(const event of frozen){
  for(const [group,isSelected] of [[event.data.selected,true],[event.data.controls||[],false]]){
   for(const registered of group){
    const k=key(event.hash,registered.code),role=registered.role||(isSelected?'selected':null);
    if(registrations.has(k)){
     registrationConflicts.add(k);
     if(!isSelected)continue;
    }
    registrations.set(k,{event,registered,role,isSelected});
   }
  }
 }
 function outcome(k,entry,h){
  if(outcomeConflicts.has(k)||registrationConflicts.has(k))return {status:'conflict'};
  const row=members.get(k),{event,registered,role}=entry;
  if(!row)return {status:'missing-frozen-receipt'};
  if(!roleOK(role)||row.role!==role||!caseTime(row.at)||row.at!==event.data.at||row.at>asOf||
   row.price!==registered.price||row.source!==registered.source||row.priceBasis!==registered.priceBasis)return {status:'identity-unverified'};
  const matches=Array.isArray(row.windows)?row.windows.filter(w=>w?.days===h):[];
  if(matches.length!==1)return {status:matches.length?'conflict':'missing-window'};
  const w=matches[0];
  if(w.status==='observed')return originalWindowObserved(row,w,asOf)?{status:'observed',window:w}:{status:'invalid-observed-window'};
  if(w.status==='pending-close')return {status:caseDay(w.target)&&w.target>event.data.day&&caseClose(w.target)>asOf?'pending-close':'invalid-pending-window'};
  return {status:caseText(w.status,80)?w.status:'unknown'};
 }
 return {scope:'descriptive-original-frozen-gross-change',asOf,registeredPrimaryHorizon:1,
  preRegisteredLongWindowEffect:false,independentEffect:null,netEffect:null,changesWeights:false,
  horizons:[3,5,10,20].map(h=>{
   const outcomes=new Map([...registrations].map(([k,entry])=>[k,outcome(k,entry,h)]));
   function summarize(group){
    const statuses=new Map(),counts={total:group.length,observed:0,up:0,down:0,flat:0,pending:0,unknown:0};
    for(const [k] of group){
     const o=outcomes.get(k);
     statuses.set(o.status,(statuses.get(o.status)||0)+1);
     if(o.status==='observed'){counts.observed++;counts[o.window.changePct>0?'up':o.window.changePct<0?'down':'flat']++;}
     else counts[o.status==='pending-close'?'pending':'unknown']++;
    }
    return {...counts,statuses:Object.fromEntries(statuses)};
   }
   const comparisons=[];
   for(const event of frozen){
    const codes=event.data.selected.map(x=>x.code),study=event.data.study;
    if(!study||!codes.length)continue;
    function compare(alternative){
     const valid=Array.isArray(alternative)&&alternative.length>0&&new Set(alternative).size===alternative.length&&
      codes.length===new Set(codes).size;
     const other=Array.isArray(alternative)?alternative:[];
     const union=[...new Set([...codes,...other])];
     const observed=union.map(code=>outcomes.get(key(event.hash,code)));
     const complete=valid&&observed.every(o=>o?.status==='observed');
     const first=complete?observed[0].window:null;
     const paired=Boolean(complete&&observed.every(o=>o.window.source===first.source&&o.window.target===first.target&&
      o.window.windowEvidenceDates.every((d,i)=>d===first.windowEvidenceDates[i])));
     const mean=list=>paired?list.reduce((sum,code)=>sum+outcomes.get(key(event.hash,code)).window.changePct/list.length,0):null;
     return {paired,reason:paired?null:!valid?'invalid-original-cohort':!complete?'incomplete-original-cohort':'incomparable-source-or-window',
      selectedCount:codes.length,comparisonCount:other.length,uniqueRequired:union.length,
      observedRequired:observed.filter(o=>o?.status==='observed').length,target:paired?first.target:null,
      selectedGross:mean(codes),comparisonGross:mean(other)};
    }
    comparisons.push({freezeHash:event.hash,at:event.data.at,baseline:compare(study.baseline),
     without:(Array.isArray(study.without)?study.without:[]).map(s=>({remove:s.remove,...compare(s.codes)}))});
   }
   return {days:h,selected:summarize([...registrations].filter(([,r])=>r.isSelected)),
    controls:summarize([...registrations].filter(([,r])=>!r.isSelected)),comparisons,
    unmatchedOutcomeRows:rows.filter(r=>!registrations.has(key(r.freezeHash,r.code))).length,
    denominator:'unique-security-per-original-freeze-not-independent-trades'};
  })};
}
function buildReviewCaseIndex({day,rows,knowledge,asOf,reviewHash=null,offset=0,limit=50,code,category}={}){
 const coverage={inputRows:Array.isArray(rows)?rows.length:null,inspectedRows:0,invalidRows:0,duplicateRows:0,
  conflictingRows:0,windowOverBudgetRows:0,rowBudget:MAX_CASE_ROWS,rowsOverBudget:0,caseBudget:MAX_CASES,casesOverBudget:0,
  duplicateCases:0,conflictingCases:0,knowledgeStatus:'unavailable',inspectedKnowledge:0,knowledgeOverBudget:0,
  invalidKnowledge:0,errorsOverBudget:0,unmatchedCounterexamples:0,relatedSelectionsTruncated:0};
 const counts={total:0,loss:0,missing:0,nonexecution:0,modelCounterexample:0,pending:0};
 const base={schemaVersion:1,mode:CASE_MODE,day:caseDay(day)?day:null,asOf:caseTime(asOf)?asOf:null,
  reviewHash:caseHash(reviewHash)?reviewHash:null,scope:'original-receipts-at-requested-cutoff',counts,cases:[],coverage,
  filters:{code:typeof code==='string'&&/^\d{6}$/.test(code)?code:null,
   category:['loss','missing','nonexecution','modelCounterexample','pending'].includes(category)?category:null},matchedCases:0,
  pagination:{offset:Number.isSafeInteger(offset)?offset:null,limit:Number.isSafeInteger(limit)?limit:null,total:0,hasMore:false,nextOffset:null},
  limitations:['原T+1统计分母保持；本索引案例数不是独立样本数或策略胜率。',
   '仅索引本次读取的原冻结窗口、执行回执和相关原模型反例；旧版本仍保留在原档案。',
   '模型价格误差不等于该次选股误判；同股同源关联不证明原选股使用了该预测。'],...caseFlags};
 if(!caseDay(day)||!caseTime(asOf)||day>require('./a-share-calendar').aShareCalendarDate(asOf)||!Array.isArray(rows)||
  !Number.isSafeInteger(offset)||offset<0||offset>MAX_CASES||!Number.isSafeInteger(limit)||limit<1||limit>100||
  code!==undefined&&(typeof code!=='string'||!/^\d{6}$/.test(code))||
  category!==undefined&&!['loss','missing','nonexecution','modelCounterexample','pending'].includes(category))
  return {...base,status:'unavailable',reason:'review-case-input-or-pagination-invalid'};
 const byCase=new Map(),selections=new Map(),rowIds=new Map();
 function offer(value,key){
  const item={id:caseDigest([CASE_MODE,...key]),day,reviewHash:base.reviewHash,...value},prior=byCase.get(item.id);
  if(prior){
   coverage.duplicateCases++;
   if(caseDigest(prior)!==caseDigest(item)){
    coverage.conflictingCases++;
    // Keep only agreed fields: reversing conflicting input order must not
    // select the first archive, target, price or execution identity.
    const agreed=Object.fromEntries([...new Set([...Object.keys(prior),...Object.keys(item)])].map(k=>
     [k,caseDigest(prior[k]??null)===caseDigest(item[k]??null)?prior[k]??null:null]));
    byCase.set(item.id,{...agreed,kind:prior.kind.startsWith('window-')?'window-evidence':prior.kind===item.kind?prior.kind:'execution-evidence',
     category:'missing',status:'conflict',reason:'duplicate-case-identity-with-conflicting-evidence',changePct:null,
     usableForResearch:false,conflictingEvidence:true});
   }
   return;
  }
  if(byCase.size>=MAX_CASES){coverage.casesOverBudget++;return;}
  byCase.set(item.id,item);
 }
 const pickedRows=rows.slice(0,MAX_CASE_ROWS);
 coverage.rowsOverBudget=Math.max(0,rows.length-MAX_CASE_ROWS);
 for(const row of pickedRows){
  // Future selections are invisible at an earlier replay cutoff.
  if(caseTime(row?.at)&&row.at>asOf)continue;
  coverage.inspectedRows++;
  if(!row||!/^\d{6}$/.test(row.code||'')||!caseHash(row.freezeHash)||!caseTime(row.at)||
   require('./a-share-calendar').aShareCalendarDate(row.at)!==day||!['selected','blocked','near','contrast'].includes(row.role)){
   coverage.invalidRows++;continue;
  }
  const rowKey=JSON.stringify([row.freezeHash,row.code,row.role]);
  const comparable={price:caseFinite(row.price)?row.price:null,source:caseText(row.source,80)?row.source:null,
   priceBasis:caseText(row.priceBasis,80)?row.priceBasis:null,decisionId:caseHash(row.decisionId)?row.decisionId:null};
  const earlier=rowIds.get(rowKey);
  if(earlier){coverage.duplicateRows++;if(caseDigest(earlier)!==caseDigest(comparable))coverage.conflictingRows++;}
  else rowIds.set(rowKey,comparable);
  const identity={code:row.code,role:row.role,freezeHash:row.freezeHash,decisionId:comparable.decisionId,selectedAt:row.at,
   source:comparable.source,priceBasis:comparable.priceBasis};
  const selectionKey=JSON.stringify([row.code,comparable.source,comparable.priceBasis]),linked=selections.get(selectionKey)||new Map();
  linked.set(rowKey,{freezeHash:row.freezeHash,decisionId:comparable.decisionId,role:row.role,at:row.at});selections.set(selectionKey,linked);
  const windows=Array.isArray(row.windows)&&row.windows.length<=20?row.windows:[];
  if(Array.isArray(row.windows)&&row.windows.length>20)coverage.windowOverBudgetRows++;
  for(const horizon of CASE_HORIZONS){
   const matches=windows.filter(w=>w?.days===horizon),w=matches.length===1?matches[0]:null;
   const target=caseDay(w?.target)&&w.target>day?w.target:null;
   const conflict=matches.length>1||Boolean(earlier&&caseDigest(earlier)!==caseDigest(comparable));
   let status=conflict?'conflict':!w?'missing-window':caseText(w.status,80)?w.status:'unknown';
   const observed=!conflict&&target&&originalWindowObserved(row,w,asOf);
   if(status==='observed'&&!observed)status='invalid-observed-window';
   const pending=status==='pending-close'&&target&&caseClose(target)>asOf;
   if(status==='pending-close'&&!pending)status='invalid-pending-window';
   // Successful windows remain internal comparison markers so a duplicate
   // positive/negative pair becomes one disputed case in either input order.
   const loss=observed&&w.changePct<0,kind=loss?'window-loss':observed?'window-observed':pending?'window-pending':'window-evidence';
   offer({...identity,kind,category:loss?'loss':observed?null:pending?'pending':'missing',horizon,target,status,
    reason:loss?'original-window-close-below-frozen-price':status,changePct:observed?w.changePct:null,
    knownAt:caseTime(w?.receivedAt)&&w.receivedAt<=asOf?w.receivedAt:null,
    archiveHash:caseHash(w?.archiveHash)?w.archiveHash:null,observationHash:caseHash(w?.observationHash)?w.observationHash:null,
    usableForResearch:Boolean(observed),selectionErrorCertified:false},['window',row.freezeHash,row.code,row.role,horizon]);
  }
  const execution=row.execution,projected=execution?.observationExecution,settled=execution?.settledReturn;
  const projectionMatches=caseHash(row.decisionId)&&projected?.version===1&&projected.symbol===row.code&&projected.decisionId===row.decisionId&&
   projected.researchOnly===true&&projected.canTrade===false&&projected.canNotify===false&&projected.accountMutated===false&&projected.brokerVerified===false;
  if(settled?.status==='not-executed'){
   const verified=originalManualNonexecutionVerified(row,asOf);
   offer({...identity,kind:verified?'manual-nonexecution':'execution-evidence',category:verified?'nonexecution':'missing',horizon:null,target:null,
    status:verified?'recorded-not-executed':'unknown',reason:verified?'original-manual-nonexecution-receipt':'manual-nonexecution-identity-unverified',
    nonexecutionReason:verified&&caseText(settled.nonexecutionReason)?settled.nonexecutionReason:null,
    planRecordId:verified?settled.planRecordId:null,knownAt:verified?settled.recordedAt:null,changePct:null,
    usableForResearch:Boolean(verified),brokerVerified:false,selectionErrorCertified:false},['manual-nonexecution',row.freezeHash,row.code,row.role]);
  }
  const nonexecution=projected?.nonexecution,intent=projected?.intent;
  if(projectionMatches&&nonexecution&&['cancelled','expired','unauthorized'].includes(intent?.status)){
   const verified=nonexecution.kind==='original-checklist-state-only'&&nonexecution.unfillableCertified===false&&
    nonexecution.symbol===row.code&&nonexecution.decisionId===row.decisionId&&caseHash(nonexecution.reportHash)&&
    caseText(nonexecution.planId,160)&&nonexecution.planId===intent.planId&&caseText(intent.id,160)&&
    intent.source==='original-paper-conditional-intent'&&intent.exchangeSubmissionCertified===false&&
    caseTime(intent.createdAt)&&intent.createdAt>=row.at&&caseTime(intent.updatedAt)&&intent.updatedAt>=intent.createdAt&&
    nonexecution.recordedAt===intent.updatedAt&&intent.updatedAt<=asOf&&projected.paperFill===null&&
    (intent.status!=='expired'||caseTime(intent.expiresAt)&&intent.expiresAt<=intent.updatedAt);
   offer({...identity,kind:verified?'paper-nonexecution':'execution-evidence',category:verified?'nonexecution':'missing',horizon:null,target:null,
    status:verified?intent.status:'unknown',reason:verified?'original-ended-paper-intent-without-matching-fill':'paper-nonexecution-identity-unverified',
    planId:verified?nonexecution.planId:null,intentId:verified?intent.id:null,reportHash:verified?nonexecution.reportHash:null,
    knownAt:verified?nonexecution.recordedAt:null,changePct:null,usableForResearch:Boolean(verified),unfillableCertified:false,selectionErrorCertified:false},
   ['paper-nonexecution',row.freezeHash,row.code,row.role]);
  }
 }
 // Share the bounded association projection across errors from the same
 // original security/source/basis instead of re-sorting every selection.
 const relatedByIdentity=new Map([...selections].map(([key,related])=>{
  const refs=[...related.values()].sort((a,b)=>a.freezeHash.localeCompare(b.freezeHash)||a.role.localeCompare(b.role));
  return [key,{count:refs.length,refs:refs.slice(0,20)}];
 }));
 const knowledgeShape=knowledge?.schemaVersion===1&&knowledge.mode==='research-knowledge-v1'&&knowledge.status==='available'&&
  knowledge.researchOnly===true&&knowledge.canTrade===false&&knowledge.canNotify===false&&knowledge.canTrain===false&&
  caseTime(knowledge.asOf)&&knowledge.asOf<=asOf&&Array.isArray(knowledge.rows);
 if(knowledgeShape){
  coverage.knowledgeStatus=knowledge.asOf===asOf?'available':'older-cutoff';
  coverage.knowledgeOverBudget=Math.max(0,knowledge.rows.length-MAX_KNOWLEDGE);
  for(const k of knowledge.rows.slice(0,MAX_KNOWLEDGE)){
   if(caseTime(k?.recordedAt)&&k.recordedAt>asOf)continue;
   coverage.inspectedKnowledge++;
   if(k?.type!=='counterexample')continue;
   if(!caseHash(k.recordId)||!caseHash(k.knowledgeKey)||!Number.isSafeInteger(k.version)||k.version<1||
    !caseTime(k.recordedAt)||k.validFrom!==k.recordedAt||!caseTime(k.validUntil)||k.validUntil<=k.recordedAt||
    k.previousId!==null&&!caseHash(k.previousId)||!caseHash(k.sourceId)||!caseHash(k.sourceFingerprint)||
    !Number.isSafeInteger(k.sourceRevision)||k.sourceRevision<1||!caseTime(k.sourceAsOf)||!caseTime(k.sourceRecordedAt)||
    k.sourceAsOf>k.sourceRecordedAt||k.sourceRecordedAt>k.recordedAt||
    !['current-research','withdrawn','expired','superseded','source-unavailable'].includes(k.status)||
    k.summary?.objective!=='forecast-error-vs-naive-v1'||!Array.isArray(k.summary.errors)||k.summary.errors.length<2||
    !Array.isArray(k.references)||k.references.length>41){coverage.invalidKnowledge++;continue;}
   coverage.errorsOverBudget+=Math.max(0,k.summary.errors.length-MAX_ERRORS);
   for(const error of k.summary.errors.slice(0,MAX_ERRORS)){
    if(caseTime(error?.outcomeKnownAt)&&error.outcomeKnownAt>asOf)continue;
    if(!error||!['forecastId','modelKey','inputFingerprint','outcomeRunId'].every(f=>caseHash(error[f]))||
     !/^\d{6}$/.test(error.symbol||'')||!['eastmoney','tencent','sina'].includes(error.provider)||
     ![1,5,20,60].includes(error.horizon)||!['point','mean','median'].includes(error.pointKind)||
     !caseDay(error.originDate)||!caseDay(error.targetDate)||error.originDate>=error.targetDate||
     !caseTime(error.outcomeKnownAt)||error.outcomeKnownAt<Date.parse(error.targetDate+'T15:00:00+08:00')||error.outcomeKnownAt>k.sourceRecordedAt||
     !caseFinite(error.absoluteError)||!caseFinite(error.naiveError)||error.naiveError<0||error.absoluteError<=error.naiveError||
     !k.references.some(r=>r?.kind==='research-problem'&&r.id===k.sourceId&&caseHash(r.inputHash))||
     !k.references.some(r=>r?.kind==='forecast'&&r.id===error.forecastId)||
     !k.references.some(r=>r?.kind==='outcome-analysis'&&r.id===error.outcomeRunId)){coverage.invalidKnowledge++;continue;}
    const related=relatedByIdentity.get(JSON.stringify([error.symbol,error.provider,k.priceBasis]));
    if(!related){coverage.unmatchedCounterexamples++;continue;}
    const refs=related.refs;
    coverage.relatedSelectionsTruncated+=Math.max(0,related.count-refs.length);
    const withdrawn=k.status==='withdrawn',withdrawalValid=caseHash(k.withdrawal?.id)&&caseTime(k.withdrawal.recordedAt)&&k.withdrawal.recordedAt>=k.recordedAt&&k.withdrawal.recordedAt<=asOf;
    if(withdrawn&&!withdrawalValid)coverage.invalidKnowledge++;
    const usable=coverage.knowledgeStatus==='available'&&k.status==='current-research'&&k.usableForResearch===true&&k.currentVersion===true&&asOf<k.validUntil;
    const status=withdrawn&&!withdrawalValid?'invalid-withdrawal-receipt':asOf>=k.validUntil&&k.status==='current-research'?'expired':k.status;
    offer({kind:'model-counterexample',category:'modelCounterexample',code:error.symbol,role:null,freezeHash:null,decisionId:null,
     source:error.provider,priceBasis:k.priceBasis,horizon:error.horizon,target:error.targetDate,status,
     reason:'original-mature-forecast-error-exceeds-same-input-naive-reference',changePct:null,knownAt:error.outcomeKnownAt,
     forecastId:error.forecastId,modelKey:error.modelKey,inputFingerprint:error.inputFingerprint,originDate:error.originDate,
     targetDate:error.targetDate,pointKind:error.pointKind,outcomeRunId:error.outcomeRunId,outcomeKnownAt:error.outcomeKnownAt,
     absoluteError:error.absoluteError,naiveError:error.naiveError,knowledgeKey:k.knowledgeKey,knowledgeRecordId:k.recordId,
     knowledgeVersion:k.version,previousKnowledgeRecordId:k.previousId,knowledgeRecordedAt:k.recordedAt,validUntil:k.validUntil,
     sourceId:k.sourceId,sourceRevision:k.sourceRevision,sourceAsOf:k.sourceAsOf,sourceFingerprint:k.sourceFingerprint,
     withdrawal:withdrawn&&withdrawalValid?{id:k.withdrawal.id,recordedAt:k.withdrawal.recordedAt}:null,
     references:[{kind:'research-problem',id:k.sourceId,inputHash:k.references.find(r=>r?.kind==='research-problem'&&r.id===k.sourceId)?.inputHash??null},
      {kind:'forecast',id:error.forecastId},{kind:'outcome-analysis',id:error.outcomeRunId}],
     objective:k.summary.objective,association:'related-original-model-counterexample',
     relatedSelections:refs.map(ref=>({...ref,knowledgeKnownBySelection:k.recordedAt<=ref.at,originalSelectionUsageVerified:false})),relatedSelectionCount:related.count,
     selectionErrorCertified:false,usableForResearch:usable,sourceAuthenticityVerified:false},
    ['model-counterexample',k.recordId,k.version,error.forecastId,error.horizon,error.outcomeRunId]);
   }
  }
 }
 const cases=[...byCase.values()].filter(c=>c.category!==null).sort((a,b)=>a.code.localeCompare(b.code)||(a.freezeHash||'').localeCompare(b.freezeHash||'')||
  (a.horizon??0)-(b.horizon??0)||a.kind.localeCompare(b.kind)||a.id.localeCompare(b.id));
 for(const row of cases){counts.total++;counts[row.category]++;}
 const partial=coverage.invalidRows+coverage.conflictingRows+coverage.windowOverBudgetRows+coverage.rowsOverBudget+
  coverage.casesOverBudget+coverage.conflictingCases+coverage.knowledgeOverBudget+coverage.invalidKnowledge+coverage.errorsOverBudget+
  coverage.relatedSelectionsTruncated>0||coverage.knowledgeStatus!=='available';
 const next=offset+limit;
 const matching=cases.filter(c=>(code===undefined||c.code===code)&&(category===undefined||c.category===category));
 return {...base,status:partial?'partial':'available',matchedCases:matching.length,cases:matching.slice(offset,next),
  pagination:{offset,limit,total:matching.length,hasMore:next<matching.length,nextOffset:next<matching.length?next:null}};
}
// warnings 稳定类型码表：跨日聚合只认 code，不从中文 reason 反推；
// 历史无 code 的警告归 unknown-warning-code 单独披露，不猜测归类。
const WARNING_CODES=['duplicate-review-row','quote-coverage-declined-intraday','scan-evidence-incomplete',
 'no-selected-records','sector-concentration','quote-coverage-below-prior-day','quote-latency-above-prior-day',
 'consecutive-zero-selection-days','consecutive-down-selection-days'];
const FAILURE_KINDS=['down','missing','conflict','suspended','invalid','unknown'];
/**
 * 重复错误跨日聚合（只读，供 readPickReviewResearch 原复盘入口消费）：
 * 输入逐日 {day,warnings,failureCases}（原 dailyDiagnostics 产物）。
 * - 出现身份：警告 [day,code,freezeHash]、失败案例
 *   [day,freezeHash,code]；同身份重复输入只计一次（重复执行/重读
 *   幂等），同身份内容冲突（reason/at/rule 或 kind 不一致）整组
 *   fail-closed 剔除计数并披露，不取先到/后到冒充事实。
 * - 未知/缺失 code 不猜：归 unknown-warning-code；未知 failure kind
 *   同理剔除计数并披露 invalidFailureCases。
 * - 计数可追溯：每 code 给出 days/freezeHashes（有界），repeated
 *   仅表示跨 >=2 个交易日重复出现，不证明因果或策略缺陷。
 */
function aggregateReviewDiagnosticsHistory(dayEntries=[]){
 const MAX_DAYS=366,MAX_REFS=50;
 const entries=Array.isArray(dayEntries)?dayEntries:[];
 const byIdentity=new Map(),conflicted=new Set();
 let duplicateOccurrencesIgnored=0,invalidEntries=0,invalidFailureCases=0;
 const offer=(identity,value)=>{
  const key=JSON.stringify(identity),prior=byIdentity.get(key);
  if(conflicted.has(key))return;
  if(!prior){byIdentity.set(key,value);return;}
  if(caseDigest(prior)===caseDigest(value)){duplicateOccurrencesIgnored++;return;}
  byIdentity.delete(key);conflicted.add(key);
 };
 const seenDays=new Set();
 for(const entry of entries.slice(0,MAX_DAYS)){
  if(!caseDay(entry?.day)){invalidEntries++;continue;}
  seenDays.add(entry.day);
  for(const w of Array.isArray(entry.warnings)?entry.warnings:[]){
   const code=WARNING_CODES.includes(w?.code)?w.code:'unknown-warning-code';
   const freezeHash=caseHash(w?.freezeHash)?w.freezeHash:null;
   offer(['warning',entry.day,code,freezeHash],{kind:'warning',day:entry.day,code,freezeHash,
    reason:caseText(w?.reason,600)?w.reason:null,at:caseTime(w?.at)?w.at:null,
    rule:caseText(w?.rule,120)?w.rule:null,declaredCode:caseText(w?.code,80)?w.code:null});
  }
  for(const f of Array.isArray(entry.failureCases)?entry.failureCases:[]){
   if(!FAILURE_KINDS.includes(f?.kind)||!/^\d{6}$/.test(f?.code||'')||!caseHash(f?.freezeHash)){invalidFailureCases++;continue;}
   offer(['failure',entry.day,f.freezeHash,f.code],{kind:'failure',day:entry.day,code:f.code,
    freezeHash:f.freezeHash,failureKind:f.kind,target:caseDay(f.target)?f.target:null,
    status:caseText(f.status,80)?f.status:null});
  }
 }
 const summarize=(items,keyOf)=>{
  const groups=new Map();
  for(const item of items){
   const key=keyOf(item);
   if(!groups.has(key))groups.set(key,{code:key,occurrences:0,days:new Set(),freezeHashes:new Set()});
   const g=groups.get(key);g.occurrences++;g.days.add(item.day);
   if(item.freezeHash)g.freezeHashes.add(item.freezeHash);
  }
  return [...groups.values()].map(g=>{
   const days=[...g.days].sort();
   return {code:g.code,occurrenceCount:g.occurrences,dayCount:days.length,days:days.slice(0,MAX_REFS),
    daysTruncated:Math.max(0,days.length-MAX_REFS),firstDay:days[0]||null,lastDay:days.at(-1)||null,
    repeated:days.length>=2,freezeHashes:[...g.freezeHashes].sort().slice(0,MAX_REFS),
    freezeHashesTruncated:Math.max(0,g.freezeHashes.size-MAX_REFS)};
  }).sort((a,b)=>b.dayCount-a.dayCount||b.occurrenceCount-a.occurrenceCount||a.code.localeCompare(b.code));
 };
 const items=[...byIdentity.values()];
 const warnings=items.filter(i=>i.kind==='warning'),failures=items.filter(i=>i.kind==='failure');
 return {schemaVersion:1,kind:'dtl-review-diagnostics-history',readOnly:true,formalReviewUnchanged:true,
  inputDays:seenDays.size,daysOverBudget:Math.max(0,entries.length-MAX_DAYS),invalidEntries,
  daysWithWarnings:new Set(warnings.map(w=>w.day)).size,
  warningOccurrences:warnings.length,unknownCodeOccurrences:warnings.filter(w=>w.code==='unknown-warning-code').length,
  byWarningCode:summarize(warnings,w=>w.code),
  repeatedWarningCodes:summarize(warnings,w=>w.code).filter(g=>g.repeated&&g.code!=='unknown-warning-code').map(g=>g.code),
  failureOccurrences:failures.length,invalidFailureCases,
  byFailureKind:summarize(failures,f=>f.failureKind),
  repeatedFailureKinds:summarize(failures,f=>f.failureKind).filter(g=>g.repeated).map(g=>g.code),
  duplicateOccurrencesIgnored,conflictingIdentities:conflicted.size,
  limitations:['跨日重复只表示同类型码在多个交易日出现，不证明因果、策略缺陷或独立样本。',
   '身份冲突整组剔除计数；未知类型码不从文本猜测归类。'],
  canTrade:false,changesWeights:false,autoPromotion:false};
}

const nb2Day=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const nb2Fin=x=>typeof x==='number'&&Number.isFinite(x);
const nb2Mean=xs=>xs.length?+(xs.reduce((a,b)=>a+b,0)/xs.length).toFixed(6):null;
/**
 * Repeat-recommendation decay projection (14.b). Rows are original frozen
 * recommendations (decisionId/freezeHash identity required); outcomes are
 * grouped by the ordinal of the recommendation for that symbol so a decay
 * pattern can be seen without cherry-picking a later standout. Unmatured
 * outcomes stay unknown, duplicate identities invalidate the whole input,
 * and no decay verdict is issued without a caller/QS minimum sample.
 */
function projectRepeatRecommendationDecay(rows,{minSample=null}={}){
 const base={mode:'repeat-recommendation-decay-v1',status:'unknown',ordinals:[],
  symbols:0,acceptanceClaimed:false,canTrade:false,reason:null};
 if(!Array.isArray(rows)||!rows.length||rows.length>200000)
  return {...base,reason:'rows-required'};
 if(minSample!==null&&(!Number.isSafeInteger(minSample)||minSample<1))
  return {...base,reason:'invalid-min-sample'};
 const seen=new Set(),bySymbol=new Map();
 for(const r of rows){
  const id=r?.decisionId??r?.freezeHash;
  if(typeof id!=='string'||!id||id.length>128||seen.has(id)||
     !/^\d{6}$/.test(r?.code||'')||!nb2Day(r?.date)||
     !(r.maturedReturnPct===null||(nb2Fin(r.maturedReturnPct)&&r.maturedReturnPct>=-100)))
   return {...base,reason:'invalid-or-duplicate-frozen-identity'};
  seen.add(id);
  if(!bySymbol.has(r.code))bySymbol.set(r.code,[]);
  bySymbol.get(r.code).push(r);
 }
 // Preserve the complete ordinal summaries. Only compare a later signal
 // with its own symbol's first observation. Repeated 5+ rows share a symbol
 // weight. The original T+n sessions begin after the formation day, so a
 // subsequent formation on the prior target has no shared forward session.
 const byOrdinal=new Map();
 for(const xs of bySymbol.values()){
  xs.sort((a,b)=>a.date.localeCompare(b.date));
  let through=null;
  for(const [i,r] of xs.entries()){
   if(i&&xs[i-1].date===r.date)return {...base,reason:'ambiguous-same-day-recommendation'};
   const ord=Math.min(i+1,5);
   if(!byOrdinal.has(ord))byOrdinal.set(ord,{rows:[],pairs:new Map(),overlappingOutcomes:0});
   const g=byOrdinal.get(ord);
   g.rows.push(r);
   if(r.maturedReturnPct===null)continue;
   if(r.target!=null&&(!nb2Day(r.target)||r.target<=r.date))return {...base,reason:'invalid-recommendation-target'};
   if(through&&r.date<through)g.overlappingOutcomes++;
   else {
    through=r.target??null;
    if(i&&xs[0].maturedReturnPct!==null){
     if(!g.pairs.has(r.code))g.pairs.set(r.code,[]);
     g.pairs.get(r.code).push(r.maturedReturnPct-xs[0].maturedReturnPct);
    }
   }
  }
 }
 const ordinals=[...byOrdinal].sort((a,b)=>a[0]-b[0]).map(([ordinal,{rows:xs,pairs,overlappingOutcomes}])=>{
  const matured=xs.filter(x=>x.maturedReturnPct!==null);
  return {ordinal:ordinal===5?'5+':ordinal,count:xs.length,matured:matured.length,
   unknownOutcome:xs.length-matured.length,overlappingOutcomes,pairedSymbols:pairs.size,
   meanPairedDeltaPp:nb2Mean([...pairs.values()].map(nb2Mean)),
   meanMaturedReturnPct:nb2Mean(matured.map(x=>x.maturedReturnPct)),
   winRatePct:matured.length?+(100*matured.filter(x=>x.maturedReturnPct>0).length/matured.length).toFixed(4):null};
 });
 const later=ordinals.slice(1);
 const decayComparable=minSample!==null&&later.length>0&&later.every(o=>o.pairedSymbols>=minSample);
 const decayObserved=decayComparable?later.every(o=>o.meanPairedDeltaPp<0):null;
 return {...base,status:'descriptive-unverified',ordinals,symbols:bySymbol.size,
  decayObserved,
  decayBasis:minSample===null?'unknown-qs-min-sample-required':'caller-min-sample-descriptive',
  note:'序次均值保留全部成熟观察。衰减只描述同股相对首次的配对差值，重叠后效不入配对，第五次起同股差值先取均值。'};
}
/**
 * Score calibration / divergence projection (09.q/50.e). Frozen score at
 * signal time against matured outcome, bucketed by caller/QS score edges.
 * Bucket denominators and unknown outcomes are always shown; monotonicity
 * is descriptive and a high-score advantage is claimed only when every
 * compared bucket meets the caller minimum sample. Scores recorded after
 * the outcome window are the caller's identity problem: rows must carry a
 * freeze identity and signal date, duplicates invalidate the input.
 */
function projectScoreCalibration(rows,{edges=null,minSample=null}={}){
 const base={mode:'score-calibration-v1',status:'unknown',buckets:[],
  acceptanceClaimed:false,canTrade:false,reason:null};
 if(!Array.isArray(rows)||!rows.length||rows.length>200000)
  return {...base,reason:'rows-required'};
 if(!Array.isArray(edges)||!edges.length||edges.length>20||
    !edges.every((e,i)=>nb2Fin(e)&&(!i||e>edges[i-1])))
  return {...base,reason:'qs-score-edges-required'};
 if(minSample!==null&&(!Number.isSafeInteger(minSample)||minSample<1))
  return {...base,reason:'invalid-min-sample'};
 const seen=new Set(),groups=Array.from({length:edges.length+1},()=>[]);
 for(const r of rows){
  const id=r?.decisionId??r?.freezeHash;
  if(typeof id!=='string'||!id||id.length>128||seen.has(id)||
     !nb2Day(r?.date)||!nb2Fin(r?.score)||
     !(r.maturedReturnPct===null||(nb2Fin(r.maturedReturnPct)&&r.maturedReturnPct>=-100)))
   return {...base,reason:'invalid-or-duplicate-frozen-identity'};
  seen.add(id);
  let i=edges.findIndex(e=>r.score<e);if(i<0)i=edges.length;
  groups[i].push(r);
 }
 const buckets=groups.map((xs,i)=>{
  const matured=xs.filter(x=>x.maturedReturnPct!==null);
  // Legacy stand-alone score tables may have no symbols. In the original
  // reader each row has a code. Disclose both observation and symbol counts.
  const bySymbol=new Map();
  for(const r of matured){
   if(!bySymbol.has(r.code))bySymbol.set(r.code,[]);
   bySymbol.get(r.code).push(r.maturedReturnPct);
  }
  const maturedSymbols=matured.every(r=>typeof r.code==='string'&&/^\d{6}$/.test(r.code))?bySymbol.size:null;
  const meanSymbolReturnPct=maturedSymbols===null?null:nb2Mean([...bySymbol.values()].map(nb2Mean));
  return {maturedSymbols,meanSymbolReturnPct,range:i===0?'<'+edges[0]:i===edges.length?'>='+edges.at(-1):
    edges[i-1]+'-'+edges[i],
   count:xs.length,matured:matured.length,unknownOutcome:xs.length-matured.length,
   meanMaturedReturnPct:nb2Mean(matured.map(x=>x.maturedReturnPct)),
   winRatePct:matured.length?+(100*matured.filter(x=>x.maturedReturnPct>0).length/matured.length).toFixed(4):null,
   sampleBasis:minSample===null?'unknown-qs-min-sample-required':
    maturedSymbols===null?'unknown-symbol-identity':maturedSymbols>=minSample?'meets-caller-min-sample':'below-caller-min-sample-descriptive-only'};
 });
 const comparable=buckets.filter(b=>b.matured>0);
 const monotonic=comparable.length>=2?
  comparable.every((b,i)=>!i||b.meanMaturedReturnPct>=comparable[i-1].meanMaturedReturnPct):null;
 const highScoreComparable=minSample!==null&&comparable.length>=2&&
  buckets.at(-1).sampleBasis==='meets-caller-min-sample'&&
  comparable.every(b=>b.sampleBasis==='meets-caller-min-sample');
 const highScoreAdvantage=highScoreComparable?
  comparable.every((b,i)=>!i||b.meanSymbolReturnPct>=comparable[i-1].meanSymbolReturnPct)&&
  buckets.at(-1).meanSymbolReturnPct>comparable[0].meanSymbolReturnPct:null;
 return {...base,status:'descriptive-unverified',buckets,monotonicDescriptive:monotonic,
  highScoreAdvantage,comparisonBasis:'equal-symbol-means-within-bucket-descriptive-only',
  note:'按信号时点冻结分数分桶，保留未知后效。原复盘按桶内成熟证券去重核对调用方样本要求，描述性均值不证明统计优势。'};
}
module.exports={dailyDiagnostics,buildReviewCaseIndex,originalWindowObserved,originalManualNonexecutionVerified,aggregateReviewDiagnosticsHistory,WARNING_CODES,FAILURE_KINDS,projectRepeatRecommendationDecay,projectScoreCalibration};

// Shared by original case and strategy readers. A retained control has a
// freeze identity, but unlike a selection it need not have a decision ID.
function frozenReviewInputProblem(row,day,asOf){
 return !nb2Day(day)||!caseHash(row.freezeHash)||(row.role==='selected'&&!caseHash(row.decisionId))||
   !/^\d{6}$/.test(row.code||'')?'missing-original-freeze-identity':
   !caseTime(row.at)||row.at>asOf||require('./a-share-calendar').aShareCalendarDate(row.at)!==day?'invalid-signal-clock':
   !caseTime(row.freezeRecordedAt)||row.freezeRecordedAt<row.at||row.freezeRecordedAt>row.at+15000||row.freezeRecordedAt>asOf?'late-or-invalid-freeze':
   row.strategyAt!=null&&(!caseTime(row.strategyAt)||row.strategyAt>row.at)?'strategy-after-signal':
   !caseTime(row.quoteAt)||row.quoteAt>row.at||row.at-row.quoteAt>15000?'stale-or-invalid-quote':
   !caseTime(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>row.at?'invalid-receipt-clock':null;
}
module.exports.frozenReviewInputProblem=frozenReviewInputProblem;

// Original review consumer, not an independently supplied performance table.
// Every horizon reuses the existing full-window validation. Unknown outcomes
// retain their frozen denominator; rejected clocks never enter calibration.
function projectFrozenReviewDiagnostics(reviews,{asOf,horizonDays=1,edges=null,minSample=null,rowBudget=2400}={}){
 const denominator={selectedRowsRead:0,eligibleRows:0,excludedRows:0,omittedRows:0,missingScore:0};
 const excluded={},repeatRows=[],scoreRows=[],identityCounts=new Map();
 // The producer binds day and symbol in decisionId. A revised freeze of
 // the same decision can never supply another independent outcome.
 const base={mode:'original-frozen-review-diagnostics-v1',horizonDays,
  returnBasis:'gross-price-change-not-net-return',denominator,excluded,
  acceptanceClaimed:false,canTrade:false,canNotify:false};
 if(!caseTime(asOf)||!CASE_HORIZONS.includes(horizonDays)||!Array.isArray(reviews)||
  !Number.isSafeInteger(rowBudget)||rowBudget<1||rowBudget>200000)
  return {...base,status:'unknown',reason:'invalid-frozen-review-scope'};
 for(const review of reviews)for(const row of review.rows||[]){
  if(row.role!=='selected')continue;
  const id=row.decisionId;
  identityCounts.set(id,(identityCounts.get(id)||0)+1);
 }
 for(const review of reviews)for(const row of review.rows||[]){
  if(row.role!=='selected')continue;
  denominator.selectedRowsRead++;
  if(denominator.selectedRowsRead>rowBudget){denominator.omittedRows++;continue;}
  const id=row.decisionId;
  const reason=frozenReviewInputProblem(row,review.day,asOf)||
   (identityCounts.get(id)>1?'duplicate-frozen-decision':null);
  if(reason){denominator.excludedRows++;excluded[reason]=(excluded[reason]||0)+1;continue;}
  const matches=(row.windows||[]).filter(w=>w.days===horizonDays);
  const w=matches.length===1?matches[0]:null;
  const value={decisionId:id,code:row.code,target:w?.target??null,
   date:review.day,maturedReturnPct:originalWindowObserved(row,w,asOf)?w.changePct:null};
  repeatRows.push(value);denominator.eligibleRows++;
  if(nb2Fin(row.score))scoreRows.push({...value,score:row.score});else denominator.missingScore++;
 }
 const repeat=projectRepeatRecommendationDecay(repeatRows,{minSample}),calibration=projectScoreCalibration(scoreRows,{edges,minSample});
 if(denominator.omittedRows){repeat.decayObserved=null;calibration.highScoreAdvantage=null;}
 return {...base,status:denominator.eligibleRows?'descriptive-unverified':'unknown',repeat,calibration};
}
module.exports.projectFrozenReviewDiagnostics=projectFrozenReviewDiagnostics;
