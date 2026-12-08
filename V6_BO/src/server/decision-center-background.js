'use strict';
const runtimeTrace=require('../core/runtime-trace');
const {digest}=require('../core/research-workspace-store');
const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const timeOK=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;
const NO_ARCHIVE='尚无已封存的原始财报回执';

// One bounded research task per minute. Page reads never launch collectors and
// neither collector can create executable quotes or modify the paper account.
function createDecisionCenterBackground({enabled, isPrimary, session, candidates, getAuthorityVersion=()=>0,
  collectHistory, collectFinancials, historyCandidates = async () => [], readExistingFinancials, clock = Date.now, trace=runtimeTrace, onChange}) {
  let pending = false, nextAt = 0, day = '', financialCursor=0;
  let historyCache = {day:'',at:0,codes:[],cursor:0};
  const attempts = new Map();
  const state = {running:false,lastAttempt:null,lastResult:null,lastSuccessAt:null,supplyReview:null};
  const notify=value=>{if(typeof onChange==='function')try{void Promise.resolve(onChange(value)).catch(()=>{});}catch{/* Observers cannot alter collection receipts. */}};
  const normalizeDay = value => String(value || '').replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3');
  const authorityVersion=()=>{try{const value=getAuthorityVersion();return Number.isSafeInteger(value)&&value>=0?value:null;}catch{return null;}};
  function due(kind, code, now) {
    const row = attempts.get(kind + '/' + code);
    if (!row) return true;
    if (row.success) return kind === 'financials' && now - row.at >= 6*3600000;
    return row.count < 3 && now >= (row.nextEligibleAt ?? row.at + 15*60000);
  }
  // Consume the original worker-validated, bounded cache before reserving a
  // supplier attempt. A pending or corrupt local receipt is not a reason to
  // repeatedly call the network. An archive reuse is not a new capture.
  async function financialNeeds(codes,requestedAt,currentDay,authority){
    if(typeof readExistingFinancials!=='function')return {codes,stats:null};
    let result;try{result=await readExistingFinancials(codes,{now:requestedAt});}catch{}
    const now=clock();
    if(!Number.isSafeInteger(now)||now<requestedAt||now>8e15)return {codes:[],stats:null};
    const ready=[],stats={asOf:now,considered:codes.length,reused:0,pending:0,blocked:0,needsCollection:0,latestOriginalReceiptAt:null};
    for(const code of codes){
      const validation=result?.validationByCode?.[code],data=result?.byCode?.[code];
      if(validation?.status==='pending'){stats.pending++;continue;}
      if(validation?.status!=='ready'||!Number.isSafeInteger(validation.asOf)||validation.asOf<=0||validation.asOf>now||
        !Number.isSafeInteger(validation.completedAt)||validation.completedAt<validation.asOf||validation.completedAt>now||
        !Number.isSafeInteger(validation.expiresAt)||validation.expiresAt<=now){stats.blocked++;continue;}
      if(!data){
        // Only the original reader's explicit no-archive state is a
        // collection gap; integrity errors are recovery tasks, not refetches.
        if(result?.missingByCode?.[code]===NO_ARCHIVE){ready.push(code);stats.needsCollection++;}
        else stats.blocked++;
        continue;
      }
      const sets=Object.values(data.datasets||{}),times=sets.map(set=>set?.receivedAt);
      if(result?.missingByCode?.[code]!=null||data.symbol!==code||(data.code!=null&&data.code!==code)||data.source!=='eastmoney-financials'||!times.length||
        times.some(at=>!Number.isSafeInteger(at)||at<=0||at>validation.asOf)){stats.blocked++;continue;}
      const oldest=Math.min(...times),newest=Math.max(...times);
      let evidence;try{evidence=require('../core/decision-evidence').fundamentalEvidence(data,{code,day:currentDay,now});}catch{}
      if(now-oldest<6*3600000&&typeof evidence?.score==='number'&&Number.isFinite(evidence.score)&&Array.isArray(evidence.missing)&&!evidence.missing.length){
        stats.reused++;stats.latestOriginalReceiptAt=Math.max(stats.latestOriginalReceiptAt??0,newest);
        // Reuse doesn't enter the success/attempt cache: the original worker
        // must continue to recheck raw receipts, and corrections may invalidate.
      }else{ready.push(code);stats.needsCollection++;}
    }
    const rechecks=[];
    for(const code of codes){
      const proof=attempts.get('financials/'+code)?.proof;
      if(proof&&proof.authority===authority)rechecks.push({code,reasonCode:archiveProblem(proof,result,now),at:now});
    }
    return {codes:ready,stats,rechecks};
  }
  // The collector returns its in-memory calculation. Only the existing decision
  // reader checks both original byte files and the sealed archive, at its cutoff.
  function archiveProblem({code,fingerprint,receivedAt:requestedAt},result,now) {
    const checked=result?.validationByCode?.[code];
    if(!checked&&result?.missingByCode?.[code]==='原始财报校验队列已满，请稍后重试')return 'FINANCIAL_ARCHIVE_QUEUE_FULL';
    if(checked?.status==='pending')return 'FINANCIAL_ARCHIVE_VALIDATION_PENDING';
    if(!Number.isSafeInteger(now)||now<requestedAt||checked?.status!=='ready'||
      !Number.isSafeInteger(checked.asOf)||checked.asOf<requestedAt||checked.asOf>now||
      !Number.isSafeInteger(checked.completedAt)||checked.completedAt<checked.asOf||checked.completedAt>now||
      !Number.isSafeInteger(checked.expiresAt)||checked.expiresAt<=now)return 'FINANCIAL_ARCHIVE_VALIDATION_UNAVAILABLE';
    const stored=result.byCode?.[code],missing=result.missingByCode?.[code];
    if(!stored){
      if(missing===NO_ARCHIVE)return 'FINANCIAL_ARCHIVE_NOT_FOUND';
      if(missing==='相同时点的财报档案冲突')return 'FINANCIAL_ARCHIVE_CONFLICT';
      return 'FINANCIAL_ARCHIVE_REJECTED';
    }
    try {
      if(missing!=null||stored.symbol!==code||(stored.code!=null&&stored.code!==code)||stored.source!=='eastmoney-financials'||digest(stored.datasets)!==fingerprint)
        return 'FINANCIAL_ARCHIVE_RECEIPT_MISMATCH';
    }catch{return 'FINANCIAL_ARCHIVE_REJECTED';}
    return null;
  }
  function successful(kind, result, task, now) {
    if (!result || result.ok === false) return false;
    if (kind === 'history') {
      const receipt=result.result??result;
      if(receipt.ok!==true||receipt.code!==task.code||receipt.day!==day||
         !Number.isSafeInteger(receipt.admittedGroups)||receipt.admittedGroups<1||
         !Number.isSafeInteger(receipt.capturedAt)||receipt.capturedAt<=0||receipt.capturedAt>now||
         new Date(receipt.capturedAt+28800000).toISOString().slice(0,10)!==day||
         typeof receipt.fingerprint!=='string'||!/^[a-f0-9]{64}$/.test(receipt.fingerprint))return false;
      return receipt.status==='admitted'&&receipt.capturedAt>=task.dispatchedAt||
        receipt.status==='already-collected'&&receipt.reused===true;
    }
    const financials = result.result?.marketContext?.financials || result.marketContext?.financials;
    if(!financials||!['period','quarter'].every(kind=>{
      const received=financials.datasets?.[kind]?.receivedAt;
      return Number.isSafeInteger(received)&&received>=task.dispatchedAt&&received<=now;
    }))return false;
    const evidence=require('../core/decision-evidence').fundamentalEvidence(financials,{code:task.code,
      day:new Date(now+28800000).toISOString().slice(0,10),now});
    return typeof evidence.score==='number'&&Number.isFinite(evidence.score)&&evidence.missing.length===0;
  }
  async function tick() {
    const now = clock(), current = session(), authority=authorityVersion();
    if (authority===null||!timeOK(now)||pending || now < nextAt || !enabled() || !isPrimary() || current?.openDay!==true||current.calendarKnown===false) return null;
    const currentDay = normalizeDay(current.day);
    if (!isAShareCalendarDate(currentDay)||currentDay!==aShareCalendarDate(now)) return null;
    if (day !== currentDay) { day=currentDay;attempts.clear();financialCursor=0;historyCache={day:'',at:0,codes:[],cursor:historyCache.cursor}; }
    const codesOf = (rows,limit=30) => [...new Set((Array.isArray(rows)?rows:[]).map(row => typeof row === 'string' ? row : row?.code)
      .filter(code => typeof code === 'string' && /^\d{6}$/.test(code)))].slice(0,limit);
    // The local financial archive lookup can yield to the original live
    // candidate publisher. Recheck that same bounded universe before starting
    // research; a historical frozen signal is a separate outcome obligation.
    const currentCodes=()=>codesOf(candidates() || []);
    const codes=currentCodes(), afterClose=current.minute>=960;
    if (!afterClose&&!current.trading) return null;
    // Hold the busy guard across the asynchronous archive read too. A previous
    // signal still needs its outcome after it leaves today's candidate pool.
    nextAt=now+60000;pending=true;state.running=true;
    return trace.async('task.decision-background',async root=>{
    let currentRun=true;
    // Re-promotion cannot authorize a lookup or collector from before the
    // original demotion. The same closure guards the worker's write checkpoint.
    const stillEligible=(at=clock(),notBefore=now)=>{try{const live=session();return currentRun&&authorityVersion()===authority&&enabled()&&isPrimary()&&live?.openDay&&
      live.calendarKnown!==false&&live.openDay===true&&normalizeDay(live.day)===currentDay&&timeOK(at)&&at>=notBefore&&aShareCalendarDate(at)===currentDay&&
      (live.minute>=960)===afterClose&&(afterClose||live.trading)&&authorityVersion()===authority;}catch{return false;}};
    const lateResult=(at,dispatchAt)=>{
      root.mark('blocked','BUSINESS_REJECTED');
      state.lastResult={...state.lastAttempt,completedAt:Number.isSafeInteger(at)&&at>=dispatchAt&&at<=8e15?at:null,
        status:'superseded',reasonCode:'COLLECTION_CONTEXT_CHANGED',reason:'采集回执到达时原交易日、时段、时钟、候选资格或授权已变化；仅保留原采集档案，不认作当前成功'};
      return state.lastResult;
    };
    try {
      if(afterClose&&(historyCache.day!==day||now<historyCache.at||now-historyCache.at>=5*60000)){
        try{
          const result=await historyCandidates({day,now,cursor:historyCache.cursor});
          if(!stillEligible()){root.mark('blocked','BUSINESS_REJECTED');return null;}
          if(Array.isArray(result)||result?.ok===true&&Array.isArray(result.codes)){
            const nextCursor=result?.coverage?.nextCursor;
            const retained=[...historyCache.codes,...(Array.isArray(result)?result:result.codes)].filter(code=>{
              const attempt=attempts.get('history/'+code);
              return !attempt?.success&&(attempt?.count||0)<3;
            });
            const pendingCodes=codesOf(retained,Infinity),overflow=pendingCodes.length>120;
            // A full pending page must not move its cursor past unqueued work.
            // Re-read that same immutable pending page after capacity frees.
            historyCache={day,at:now,codes:pendingCodes.slice(0,120),
              cursor:overflow?historyCache.cursor:Number.isSafeInteger(nextCursor)&&nextCursor>=0?nextCursor:0};
          }
        }catch{ root.mark('unknown','SOURCE_UNAVAILABLE'); /* Retain prior pending codes; collector evidence remains unchanged. */ }
      }
      if(!stillEligible()){root.mark('blocked','BUSINESS_REJECTED');return null;}
      const historyCodes=afterClose?codesOf([...historyCache.codes,...codes].filter(code=>due('history',code,now))):[];
      // Retain the original history priority. Only read financial archives when
      // their lane could run, using the existing cache/worker admission budget.
      const dueFinancials=historyCodes.length?[]:codes.filter(code=>due('financials',code,now)||
        attempts.get('financials/'+code)?.proof?.authority===authority);
      let financialCodes=[];
      if(dueFinancials.length){
       const start=financialCursor%dueFinancials.length;
       const selected=typeof readExistingFinancials==='function'?
        [...dueFinancials.slice(start),...dueFinancials.slice(0,start)].slice(0,10):dueFinancials;
       const review=await financialNeeds(selected,now,currentDay,authority);
       if(!stillEligible(clock(),review.stats?.asOf??now)){root.mark('blocked','BUSINESS_REJECTED');return null;}
       financialCursor=(start+selected.length)%dueFinancials.length;
       state.supplyReview=review.stats;
       // A delayed validation may complete a capture; later damage can revoke it.
       // Only local verifications occur here, under the original reader's budget.
       for(const check of review.rechecks||[]){
         const previous=attempts.get('financials/'+check.code),last=state.lastResult;
         const wasReady=previous.success;previous.success=!check.reasonCode;
         if(wasReady!==previous.success)notify({code:check.code,kind:'financials',available:previous.success});
         if(last?.kind!=='financials'||last.code!==check.code||last.at!==previous.at||
           (last.reasonCode??null)===check.reasonCode)continue;
         state.lastResult={...last,completedAt:check.at,archiveRecheckedAt:check.at,status:previous.success?'collected':'incomplete',
           reasonCode:check.reasonCode,reason:previous.success?null:'本次财报尚未由原决策档案读回同一版本'};
         if(previous.success)state.lastSuccessAt=check.at;
       }
       const currentCandidates=new Set(currentCodes());
       financialCodes=review.codes.filter(code=>currentCandidates.has(code)&&due('financials',code,now));
      }
      const tasks=[...historyCodes.map(code=>({kind:'history',code})),...financialCodes.map(code=>({kind:'financials',code}))];
      if(!tasks.length){root.mark('skipped','NO_CANDIDATE');return null;}
      const task=tasks[0],key=task.kind+'/'+task.code,prior=attempts.get(key);
      // Recheck before admission; rejected attempts must not consume retries.
      const dispatchAt=clock();
      if (!stillEligible(dispatchAt)){root.mark('blocked','BUSINESS_REJECTED');return null;}
      if(task.kind==='financials'&&!currentCodes().includes(task.code)){
       root.mark('skipped','NO_CANDIDATE');return null;
      }
      // A financial task is admitted only for a current needs-based candidate.
      // The original worker asks this guard again before each commit. Once a
      // removal is observed, reappearance cannot revive this in-flight task.
      // Frozen historical outcome obligations are deliberately independent.
      let candidateRevoked=false;
      const taskEligible=(at=clock(),notBefore=dispatchAt)=>{
        if(candidateRevoked||!stillEligible(at,notBefore))return false;
        if(task.kind==='financials')try{
          if(!currentCodes().includes(task.code))candidateRevoked=true;
        }catch{candidateRevoked=true;}
        return !candidateRevoked;
      };
      const row={at:dispatchAt,count:(prior?.success?0:prior?.count||0)+1,success:false};
      attempts.set(key,row);state.lastAttempt={kind:task.kind,code:task.code,day,at:dispatchAt};
      let receiptAt=null,admitted=false,deferredReason=null,historyReceipt=null,reasonCode=null,checkFailure=null;
      await trace.async(task.kind==='history'?'market.history':'market.financials',async span=>{
        try{
          const result=await (task.kind === 'history' ? collectHistory : collectFinancials)({code:task.code,day,now:dispatchAt},
            {authorize:()=>taskEligible(clock(),dispatchAt)});
          receiptAt=clock();
          if(!taskEligible(receiptAt,dispatchAt)){span.mark('blocked','BUSINESS_REJECTED');return;}
          admitted=true;
          const receipt=result?.result??result;
          if(result?.ok===false&&result.code==='WORKSPACE_BUSY'){
            // Admission failed before either upstream was contacted.
            row.count=prior?.success?0:prior?.count??0;
            reasonCode='COLLECTION_QUEUE_BUSY';
            deferredReason='研究工作器正在处理其他任务，保留采集次数并退避重试';
          }else if(task.kind==='history'&&receipt?.ok===false&&receipt.status==='bounded-retry-wait'&&
             receipt.code===task.code&&receipt.day===day&&Number.isInteger(receipt.attempts)&&
             receipt.attempts>=1&&receipt.attempts<=3&&
             (receipt.attempts===3?receipt.nextEligibleAt===null:Number.isSafeInteger(receipt.nextEligibleAt)&&
              receipt.nextEligibleAt>=dispatchAt&&receipt.nextEligibleAt<=receiptAt+15*60000)){
            // A persisted attempt journal survives a process restart. Respect
            // its remaining budget and original retry deadline.
            row.count=receipt.attempts;row.nextEligibleAt=receipt.nextEligibleAt;
            reasonCode='HISTORY_RETRY_BUDGET';
            deferredReason=row.count===3?'原归档显示今日采集次数已满':'按原归档记录的下次采集时点重试';
          }else {
            row.success=successful(task.kind,result,{...task,dispatchedAt:dispatchAt},receiptAt);
            if(row.success&&task.kind==='financials'&&typeof readExistingFinancials==='function'){
              const financials=result.result?.marketContext?.financials||result.marketContext.financials;
              const proof={code:task.code,authority,receivedAt:receiptAt,fingerprint:digest(financials.datasets)};
              let archived;try{archived=await readExistingFinancials([task.code],{now:receiptAt});}catch{}
              const validatedAt=clock();
              if(!taskEligible(validatedAt,receiptAt)){row.success=false;admitted=false;span.mark('blocked','BUSINESS_REJECTED');return;}
              checkFailure=archiveProblem(proof,archived,validatedAt);
              receiptAt=validatedAt;
              row.proof=proof;row.success=!checkFailure;
              reasonCode=checkFailure;
            }
            if(!row.success&&!reasonCode)reasonCode=result?.httpStatus===403?'COLLECTION_PERMISSION_DENIED':'COLLECTOR_RECEIPT_INCOMPLETE';
            if(row.success&&task.kind==='history')historyReceipt=Object.freeze({capturedAt:receipt.capturedAt,fingerprint:receipt.fingerprint,
              reused:receipt.status==='already-collected'});
          }
          if(['COLLECTION_QUEUE_BUSY','FINANCIAL_ARCHIVE_QUEUE_FULL'].includes(reasonCode))span.mark('blocked','QUEUE_FULL');
          else if(checkFailure==='FINANCIAL_ARCHIVE_VALIDATION_PENDING')span.mark('blocked','BUSINESS_REJECTED');
          else if(checkFailure)span.mark('blocked','STAGE_FAILED');
          else if(deferredReason||reasonCode==='COLLECTION_PERMISSION_DENIED')span.mark('blocked','BUSINESS_REJECTED');
          else if(!row.success)span.mark('unknown','SOURCE_UNAVAILABLE');
        }catch(error){
          receiptAt=clock();
          if(!taskEligible(receiptAt,dispatchAt)){span.mark('blocked','BUSINESS_REJECTED');return;}
          throw error;
        }
      });
      const completedAt=clock();
      if(!admitted||!taskEligible(completedAt,receiptAt)){delete row.proof;row.success=false;return lateResult(completedAt,dispatchAt);}
      if(['COLLECTION_QUEUE_BUSY','FINANCIAL_ARCHIVE_QUEUE_FULL'].includes(reasonCode))root.mark('blocked','QUEUE_FULL');
      else if(checkFailure==='FINANCIAL_ARCHIVE_VALIDATION_PENDING')root.mark('blocked','BUSINESS_REJECTED');
      else if(checkFailure)root.mark('blocked','STAGE_FAILED');
      else if(deferredReason||reasonCode==='COLLECTION_PERMISSION_DENIED')root.mark('blocked','BUSINESS_REJECTED');
      else if(!row.success)root.mark('unknown','SOURCE_UNAVAILABLE');
      if(task.kind==='history'&&row.success)historyCache.codes=historyCache.codes.filter(code=>code!==task.code);
      state.lastResult={...state.lastAttempt,completedAt,status:deferredReason?'deferred':row.success?'collected':'incomplete',
        ...(historyReceipt?{historyReceipt}:{}),...(reasonCode?{reasonCode}:{}),
        ...(deferredReason?{nextEligibleAt:row.count>=3?null:row.nextEligibleAt??row.at+15*60000}:{}),
        reason:deferredReason|| (checkFailure?'本次财报尚未由原决策档案读回同一版本':row.success?null:task.kind==='history'?'后复权独立来源或原时点证据未齐，保留原回执并退避重试':'财报原始回执未齐，保留缺项并退避重试')};
      if(row.success){state.lastSuccessAt=state.lastResult.completedAt;notify({code:task.code,kind:task.kind,available:true});}
      return state.lastResult;
    } catch (error) {
      root.fail(error);
      state.lastResult={...state.lastAttempt,completedAt:clock(),status:'unavailable',reason:'研究采集暂不可用；原档案保留，15分钟后有限重试'};
      return state.lastResult;
    } finally { currentRun=false;pending=false;state.running=false; }
    });
  }
  return {tick,status:()=>({...state,lastAttempt:state.lastAttempt&&{...state.lastAttempt},lastResult:state.lastResult&&{...state.lastResult},supplyReview:state.supplyReview&&{...state.supplyReview}})};
}

module.exports={createDecisionCenterBackground};
