import {verifiedCloseRules} from './close-strategy-panel.mjs';
import {archiveMatches} from './observation-archive.mjs';
import {marginDisclosure} from './margin-disclosure.mjs';
import {fieldDependencies} from './field-dependencies.mjs';
import {declaredBookForReview,declarationCardFacts} from './account-readout.mjs';
import {checkedNoticeReview} from './push-log-readout.mjs';
import {cardWorkspace} from './card-workspaces.mjs';
import {newsRiskFacts,newsRiskReceipt} from './news-risk-receipt.mjs';
import {learningCardFacts,projectLearningRuntime} from './learning-readout.mjs';
import {coverageFacts} from './coverage-readout.mjs';
const coveragePaths=new Set(['/api/system/readiness','/api/research/deep']);
import {savedSectorSummary} from './research.js';
import {riskAuditReadout} from './risk-audit.mjs';
import {assistantAuditReadout,assistantAuditFacts} from './investment-assistant-view.mjs';
import {pairedAuditReceipt} from './review-pool-contract.mjs';
import {cardReadIssue,diagnosticAuditReadout} from './card-read-integrity.mjs';
import {labelUrl,labelFacts} from './close-labels.mjs';
import {matchedCloseMarket,retainedReviewUrl,closeUrl,checkedPage,digestUrl,digestFacts,sectorFacts,checkSectorPage} from './close-scan-panel.mjs';
import {radarCardCheck,radarItemFacts,receiverAuditReceipt} from './radar-card-check.mjs';
import {issuerNote,stockResearchLines} from './news-risk-receipt.mjs';
import {h,button} from './ui.js';
import {registry} from './muse-wiring-registry.mjs';
import {planCardQuery} from './muse-wiring-cards.mjs';
import {verifyCardWithTier} from './muse-card-tier-verify.mjs';
import {payloadRejection,isStrictDateString,receiptOk} from './muse-wiring-state.mjs';

import {preferencesCardCheck} from './preferences-card-check.mjs';
import {paperCardCheck,executionScoreReceipt} from './paper-card-check.mjs';
import {closeCardCheck} from './close-card-check.mjs';
import {reviewCardFacts,verifyArchiveReceipt} from './review-card-facts.mjs';
import {stockCloseBinding,reportedChartBinding,closeStockUrl,checkCloseStock} from './stock-close-binding.mjs';
import {projectReferenceIndexes} from './reference-index-read.mjs';
import {historicalDisplay,projectStateRead} from './market-read-scope.mjs';


const dated=new Set(['/api/decision-center/pick-review','/api/auction-review','/api/signals/evidence','/api/decision-sector-context',
 '/api/research/strategy36','/api/review-detail','/api/kline-marks','/api/paper/execution-score',
 '/api/paper/execution-report','/api/close-review-evidence']);
function routeUrl({path,url},code,date){
 const query=new URLSearchParams(url.split('?')[1]||'');
 if(coveragePaths.has(path))return path+'?view=coverage';
 if(path==='/api/risk-workbench')return path+'?account=pool&code='+encodeURIComponent(code);
 if(path==='/api/research/workspace')return path+'?view=archive&symbol='+code;
 if(path==='/api/research/automatic-evidence'&&date)return path+'?symbol='+code+'&view=measurements&date='+date;
 if(path==='/api/research/stock-observation-status')return path+'?view=workload';
 if(path==='/api/research/evidence-workbench')return path+'?mode=templates';
 if(path==='/api/decision-center/pick-review'&&date)return path+'?day='+date+'&view=central';
 if(date&&path==='/api/opportunity-radar/receiver')query.set('day',date);
 if(dated.has(path)&&date)query.set('date',date);
 if(path==='/api/close-review-evidence')query.set('retained','1');
 if(['/api/research/strategy36','/api/research/news-evidence'].includes(path))query.set('symbol',code);
 if(path==='/api/research/stock-observations'){query.set('provider','tencent');query.set('view','bars');}
 return path+(query.size?'?'+query:'');
}
// The API client rejects business failures before the audit sees the payload.
// Only name a known condition for the requested scope. Never print server text.
function failedRead(path,error,code,date,received){
 const {status,body}=error;
 const prefix=status===200?'业务条件未满足':status?'HTTP '+Number(status):
  received?'数据异常 · 已收到响应，内容与预期不符':'请求失败或超时';
 if(body?.ok!==false)return prefix;
 if(status===200&&path==='/api/auction-review'&&date&&body.status==='archive-unavailable'&&
    body.code===code&&body.date===date.replaceAll('-',''))
  return prefix+' · '+code+' 在 '+date+' 缺少竞价信号留档，不能判定是否入选';
 if(status===200&&path==='/api/reference-indexes'&&body.source==='tencent-qt'&&
    body.canTrade===false&&body.verifiedLive===false&&body.items&&typeof body.items==='object'&&!Array.isArray(body.items)&&Object.keys(body.items).length===0)
  return prefix+' · 指数原始身份、价格或日期无法核实';
 if(status===503&&path==='/api/close-review-evidence'&&date&&body.error==='公开渠道尚未返回这一天的收盘回执')
  return prefix+' · '+date+' 缺少收盘回执，暂不能核对两池';
 return prefix;
}
// Explain expected absences without converting a gated response to evidence.
function unavailableReason(path,value,code){
 if(path==='/api/fast-stock-moves'&&value?.schemaVersion===1&&value.fastStockMoves===null){
  if(value.trading===false&&value.isSnapshot===true)return '非交易时段，暂无异动快照';
  if(value.trading===true&&value.isSnapshot===false)return '盘中尚无异动采样结果，不能判定是否触发';
 }
 if(value?.ok!==true||value.error)return null;
 if(path==='/api/decision-center/account-summary'&&value.summary?.schemaVersion===1&&
    value.summary.notice?.state==='unavailable')return '通知历史无法核对，账户摘要不计完整证据';
 if(path==='/api/stock-news-risk'&&value.status==='unknown'&&value.canRecommend===false&&
    value.verified===false&&value.reason==='NEWS_SNAPSHOT_UNAVAILABLE_OR_STALE'){
  const c=value.coverage;
  if(c?.schemaVersion===1&&c.source==='eastmoney-fast-news'&&c.status==='unknown'){
   if(c.checkedAt===null&&c.validUntil===null&&c.columnsComplete===false)return '未取得东方财富两栏快讯覆盖快照，风险未知，不能推荐';
   if(Number.isSafeInteger(c.checkedAt)&&c.checkedAt>0&&c.validUntil===c.checkedAt+300000&&c.validUntil<Date.now())
    return '东方财富两栏快讯覆盖快照已过期，风险未知，不能推荐';
  }
  return '新闻覆盖快照缺失或过期，风险未知，不能推荐';
 }
 const r=value.result;
 if(path==='/api/research/public-sectors'&&r?.status==='unknown'&&r.catalogueFailures?.length){
  // A successful archive GET can describe failed upstream reads. Keep the
  // original rejection and use the same validated receipt as the workspace.
  const {failure}=savedSectorSummary(r);
  if(failure)return '板块档案 · '+failure;
 }
 if(path==='/api/research/public-sectors'&&r?.status==='not-observed'&&r.selectionRequired===true)
  return '未选择板块，无对应观察记录';
 if(path==='/api/risk-workbench'&&r?.accountSummary?.status==='incomplete-evidence'&&riskAuditReadout(value,code).length){
  const rows=r.risks.filter(x=>x.assessmentState==='unable-to-assess');
  if(rows.length&&rows.length===r.summary.assessmentCounts?.unable){
   const reasons=Object.entries({missing:'数据缺失',stale:'数据过期',interrupted:'数据断流'})
    .map(([key,label])=>[label,rows.filter(x=>x.dataState===key).length])
    .filter(([,n])=>n).map(([label,n])=>label+' '+n+' 项');
   return '账户风险证据不完整，含共享约束的标的范围有 '+rows.length+' 项无法评估'+(reasons.length?' · '+reasons.join('、'):'');
  }
  return '账户风险证据不完整，请核对账户和本股的未知项';
 }
 // Runtime configuration and the optional local model are independent.
 // A successful GET may still be a blocked or incomplete research preflight.
 if(path==='/api/research/learning-runtime'){
  const {issue}=projectLearningRuntime(value,String);
  return issue||null;
 }
 if(path==='/api/learn-fused'&&value.report?.ready===false&&value.report.fusedN===0&&
    value.report.rows?.every?.(x=>x.rawN===0&&x.fusedN===0))return '尚无历史学习样本，未计算命中率';
 if(path==='/api/reference-strategy-stats'&&value.items&&Object.keys(value.items).length&&
    Object.values(value.items).every(x=>x?.status==='unavailable'))return '暂无可确认的策略统计';
 return null;
}
function validDay(value,limit){
 return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&isStrictDateString(value)&&value<=limit?value:null;
}

// Counts in pending-list describe historical decisions. They never grant
// access. Preserve envelope and row rejections, including unexpected keys.
function pendingCounts(data){
 const {stats,list,recent}=data??{};
 const keys=['pending','allowed','denied','superseded'];
 if(data?.ok!==true||!Array.isArray(list)||!Array.isArray(recent)||!stats||
    Object.keys(stats).length!==keys.length||stats.pending!==list.length||
    !keys.every(k=>Object.hasOwn(stats,k)&&Number.isSafeInteger(stats[k])&&stats[k]>=0))return data;
 return {...data,stats:keys.map(key=>({category:key,count:stats[key]}))};
}

// One authenticated read per URL, no payload cache across runs or durable copies.
export async function readCardEvidence({api,role,code,signal,progress=()=>{},onlyPaths=null}){
 if(!['edit','view'].includes(role)||!/^\d{6}$/.test(code))throw new Error('请登录并输入六位证券代码');
 const params={code,keyword:code};
 const plans=registry.cards.map(card=>planCardQuery(card.id,params,role)).map(plan=>
  onlyPaths?{...plan,requests:plan.requests.filter(r=>onlyPaths.includes(r.path))}:plan)
  .filter(plan=>!onlyPaths||plan.requests.length);
 const pending=new Map(plans.flatMap(plan=>plan.requests.map(r=>[r.url,r])));
 const results=new Map(),failures=new Map(),diagnostics=new Map();
 const batch=new AbortController();
 const active=AbortSignal.any([signal,batch.signal]);
 const read=url=>api(url,{method:'GET',signal:active,timeoutMs:20000});
 const snapshot=async()=>{
  active.throwIfAborted();
  const state=await read('/api/state');
  if(state?.sessionRole!==role||state.authenticated!==true||state.snapshotSchemaVersion!==1||!state.marketClock?.day)throw new Error('无法确认身份或市场日期，请刷新后重试');
  const projected=projectStateRead(state);
  if(payloadRejection(projected.state))throw new Error('数据状态异常');
  return {...projected,state:historicalDisplay(projected.state,matchedCloseMarket(projected.state)?projected.excluded:[])};
 };
 const {state,excluded}=await snapshot(),day=state.marketClock.day;
 // An empty snapshot date is legal on a fresh instance but proves no observation.
 if(state.snapshotDay==='')delete state.snapshotDay;
 let date=validDay(state.snapshotDay,day) || validDay(state.localCloseBreadth?.day,day) || (state.marketClock.openDay===true?day:null);
 pending.delete('/api/state');
 results.set('/api/state',state);
 const total=pending.size;
 const requests=[...pending.values()];
 const queue=requests.filter(r=>r.path==='/api/kline');
 let binding,checkedMatches;
 const scopedPaths=new Set(['/api/kline','/api/analyze','/api/kline-marks','/api/research/strategy36']);
 let done=0;
 async function worker(){
  while(queue.length){
   active.throwIfAborted();
   const request=queue.shift(),{path}=request;
   if(!date&&dated.has(path)){
    failures.set(path,'缺少可确认的交易日');
    progress(++done,total);
    continue;
   }
   const pair=path==='/api/close-review-evidence'&&state.localCloseBreadth?.day===date&&date;
   const close=closeUrl(path,state,date),digest=path==='/api/mobile-digest'&&digestUrl(state);
   const labels=path==='/api/learnall-status'&&state.closeScan?.day===date&&labelUrl(state.closeScan);
   const sectors=path==='/api/research/public-sectors'&&state.closeScan?.day===date&&sectorFacts(state.closeScan);
   let url=close||digest||labels||(pair&&retainedReviewUrl(date,'paired'))||(sectors&&path+'?scope=close&day='+date)||routeUrl(request,code,date);
   if(path==='/api/kline'&&date&&state.closeScan?.day===date&&state.marketClock.trading===false)
    url+='&prefer=reported&day='+date;
   let received=false;
   try{
    let reference=null;
    if(scopedPaths.has(path)&&date&&state.closeScan?.day===date){
     // Search may prefer a retained market row. After the first worker
     // finishes, use the dated chart already read by this historical audit.
     const chart=results.get('/api/kline');
     reference=chart?.closeSnapshotId&&matchedCloseMarket(state)?
       reportedChartBinding(chart,state.closeScan,code):
       await (binding??=stockCloseBinding(state,code,read));
    }
    const strategy=path==='/api/research/strategy36';
    if(reference)url=strategy?url+'&snapshot='+reference.snapshot:closeStockUrl(url,reference);
    // When C29 actually used a retained series, inspect that revision once
    // for C26. A missing or changed receipt cannot be replaced by a different stock feed.
    const rules=path==='/api/research/stock-observations'&&results.get('/api/research/strategy36');
    const history=rules?.result?.originalHistory;
    if(history){
     if(!rules.closeSnapshotId||rules.closeSnapshotId!==state.closeScan?.snapshotId||
        rules.result.evidence?.closeSnapshotId!==rules.closeSnapshotId||
        !verifiedCloseRules(rules,code,date)||!Number.isSafeInteger(rules.result.asOf))
       throw Error('策略原始记录批次不符');
     url=path+'?'+new URLSearchParams({symbol:code,provider:history.provider,asOf:rules.result.asOf,
       observationHash:history.hash,view:'bars'});
    }
    const raw=await read(url);
    received=true;
    if(history&&(!archiveMatches(raw?.result,code,history.provider)||raw.result.history.tradeDate!==date||
       raw.result.observation.observationHash!==history.hash||raw.result.observation.observedAt!==history.receivedAt||
       raw.result.asOf!==rules.result.asOf))throw Error('原始记录版本或时间不符');
    if(reference){
     if(!strategy)checkCloseStock(raw,reference);
     else if(raw.closeSnapshotId!==reference.snapshot)throw Error('策略批次与日线不一致');
    }
    if(path==='/api/research/workspace')verifyArchiveReceipt(raw,code);
    if(sectors)checkSectorPage(state.closeScan,raw);
    if(labels)labelFacts(raw,state.closeScan);
    if(digest)digestFacts(state,raw);
    if(close){
     checkedPage(path,state.closeScan,raw);
     if(path==='/api/v6/matches')checkedMatches=raw;
    }
    if(path==='/api/stock-news-risk'&&raw?.code!==code)throw Error('新闻数据与所选证券不一致');
    let value=pair?pairedAuditReceipt(raw,date):
     path==='/api/opportunity-radar/receiver'?receiverAuditReceipt(raw,date):
     path==='/api/paper/execution-score'?executionScoreReceipt(raw,results.get('/api/paper'),date):
     path==='/api/diag'?diagnosticAuditReadout(raw):
     path==='/api/holdings'?declaredBookForReview(raw):
     path==='/api/stock-news-risk'&&raw?.status!=='unknown'?newsRiskReceipt(raw,code):
     path==='/api/investment-assistant'?assistantAuditReadout(raw):
     path==='/api/lock/pending-list'?pendingCounts(raw):
     path==='/api/reference-indexes'?projectReferenceIndexes(raw,date):raw;
    if(coveragePaths.has(path))coverageFacts(path,raw);
    if(raw?.ok===true)diagnostics.set(path,raw);
    active.throwIfAborted();
    if(path==='/api/kline'&&value?.code!==code){
     failures.set(path,'证券代码不匹配');
     progress(++done,total);
     continue;
    }
    if(['/api/paper/execution-score','/api/paper/execution-report'].includes(path)&&value?.day!==date)
      throw Error('模拟执行日期不符');
    const rejection=cardReadIssue(path,value);
    const reason=unavailableReason(path,value,code);
    // Provider diagnostics do not establish that the sampler published a round.
    if(value==null||rejection||path==='/api/research/learning-runtime'&&reason||
       path==='/api/fast-stock-moves'&&value.fastStockMoves==null||
       path==='/api/research/public-sectors'&&value?.result?.status==='not-observed')
     failures.set(path,reason?'业务条件未满足 · '+reason:'数据异常 · '+(rejection||'缺失'));
    else {
     if(path==='/api/push-log'){
      const {result:ignored,...listing}=value;
      value=listing;
      const row=role==='edit'&&Array.isArray(listing.log)&&listing.log.find(x=>x?.extra?.planNotice?.code===code);
      const id=row?.extra?.planNotice?.deliveryId;
      if(typeof id==='string'&&/^[a-f0-9]{64}$/.test(id)){
       try{
        const detail=checkedNoticeReview(await read(path+'?planNotice='+id),row);
        if(detail.original)value={...listing,result:detail};
       }catch(error){
        active.throwIfAborted();
        if([401,403].includes(error.status)||error.name==='AbortError')throw error;
        // The independently verified list remains readable on detail failure.
       }
      }
     }
     results.set(path,value);
    }
   }catch(error){
    active.throwIfAborted();
    if(error.status===401||error.name==='AbortError'){batch.abort();throw error;}
    if(path==='/api/research/learning-runtime'&&[422,503].includes(error.status)&&receiptOk(error.body)===false&&error.body.reason)diagnostics.set(path,error.body);
    if(error.status===200&&['/api/strategy/dashboard','/api/v6/matches'].includes(path)&&
       error.body?.closeReview?.kind==='local-close-review')diagnostics.set(path,error.body);
    failures.set(path,failedRead(path,error,code,date,received));
   }
   active.throwIfAborted();
   progress(++done,total);
  }
 }
 await worker();
 const bars=results.get('/api/kline');
 if(bars?.code===code&&Array.isArray(bars.rows)&&bars.rows.at(-1)?.date===bars.asOf)
  date??=validDay(bars.asOf,day);
 // Research routes share a single backend worker. Do not compete for its lock.
 const shared=r=>r.path==='/api/paper/execution-score'||/^\/api\/(research\/|investment-assistant|decision-center)/.test(r.path);
 queue.push(...requests.filter(r=>r.path!=='/api/kline'&&!shared(r)));
 await Promise.all(Array.from({length:3},worker));
 const archiveRequest=r=>r.path==='/api/research/stock-observations';
 queue.push(...requests.filter(r=>shared(r)&&!archiveRequest(r)),...requests.filter(archiveRequest));
 await worker();
 const final=(await snapshot()).state;
 if(final.closeScan?.snapshotId!==state.closeScan?.snapshotId||final.marketClock.day!==day||(final.snapshotDay||null)!==(state.snapshotDay||null)||final.localCloseBreadth?.day!==state.localCloseBreadth?.day)throw new Error('市场日期已变更，请重新查看');
 if(state.opportunityRadar&&JSON.stringify(state.opportunityRadar.items)!==JSON.stringify(final.opportunityRadar?.items)){
  delete state.opportunityRadar;
  excluded.push({key:'opportunityRadar',reason:'原始记录已变更，请重新核对'});
 }
 // A reference read can populate the separate close receipt during this batch.
 if(state.dashboard?.historicalOnly&&final.dashboard?.historicalOnly&&
    state.dashboard.snapshotId===final.dashboard.snapshotId){
  const d={...state.dashboard,indices:final.dashboard.indices,indexObservedAt:final.dashboard.indexObservedAt};
  results.set('/api/state',{...state,dashboard:d,reviewDashboard:d});
 }
 active.throwIfAborted();
 const cards=plans.map(({requests,skipped,cardId})=>{
  const table={},raw={},routes=[...skipped];
  for(const {path} of requests){
   const value=results.get(path);
   if(diagnostics.has(path))raw[path]=diagnostics.get(path);
   if(value!=null)table[path]=value;
   const transportFailures=path==='/api/diag'&&raw[path]?.backoff?.marketRequests?.filter?.(s=>
    s?.measurement?.rejectedBeforeStart>0||s?.measurement?.rejectedAfterStart>0);
   const empty=transportFailures?.length?'有 '+transportFailures.length+' 个行情源记录过请求失败，详见检测中心':
    path==='/api/opportunity-radar/receiver'&&value&&!['observed','valid-empty'].includes(value.result.status)?
      '已确认接收设置，扫描结果尚未确认':
    path==='/api/research/workspace'&&value?.result?.status==='empty'?'暂无该证券的历史研究记录':
    path==='/api/holdings'&&value?.valuationStatus==='empty'&&value.items?.length===0?'暂无手工申报持仓':
    path==='/api/fast-stock-moves/watch'&&value?.items?.length===0?'尚未设置异动关注':
    path==='/api/push-log'&&value?.log?.length===0?'暂无推送记录':
    path.startsWith('/api/paper/execution-')&&value?.dailyReport?.report?.score?.status==='无冻结计划'?'模拟账户无冻结计划，不计算评分':'';
   const omitted=empty?' · '+empty:value?.result?.scope==='closing-measurements'?' · 收盘量价与规则覆盖，不含知识库':
    value?.result?.source==='eastmoney+tencent'&&path==='/api/close-review-evidence'?' · 收盘两池逐股核对'+
      (value.result.supplement?.down?'':' · 缺少跌停池原档')+
      (value.result.supplement?.yesterday?'':' · 缺少昨日表现池原档'):
    ['dated-close-scan','dated-close-digest','dated-close-labels','dated-close-sectors'].includes(value?.source)?' · 历史收盘复算':path==='/api/reference-indexes'&&value?.historicalOnly?' · 原时点收盘参考，不可交易':path==='/api/state'&&excluded.length?' · 未采用 '+excluded.map(x=>x.key+'('+x.reason+')').join('、'):'';
   routes.push({path,reason:failures.get(path)??(table[path]?'已读取'+omitted:'数据异常')});
  }
  const context={role,...params,tradeDay:date,now:Date.now()};
  const check=verifyCardWithTier(cardId,table,context);
  // Compare the China calendar clock with the session day. A Sunday is
  // never used as the observation date for Friday's retained evidence.
  if(date!==day&&check.fieldStates?.some(f=>f.route==='/api/state'&&f.field==='marketClock.day')){
   const clock=verifyCardWithTier(cardId,table,{...context,tradeDay:day});
   check.fieldStates=check.fieldStates.map(f=>f.route==='/api/state'&&f.field==='marketClock.day'
    ?clock.fieldStates.find(x=>x.route===f.route&&x.field===f.field)??f:f);
  }
  let facts,radarFacts;
  try{
   facts=reviewCardFacts(cardId,table,raw,{code,date,scan:state.closeScan});
   if(check.fieldStates?.some(f=>f.route==='/api/state'&&f.field==='opportunityRadar.items[]'&&f.state==='ok'))
    radarFacts=radarItemFacts(table['/api/state']?.opportunityRadar,date);
   if(radarFacts)facts.push(...radarFacts);
   if(check.fieldStates?.some(f=>f.route==='/api/state'&&f.field==='external.items.margin.sourceQuoteAt'&&f.state==='ok-null')){
    const disclosure=marginDisclosure(table['/api/state'],date);
    if(disclosure)facts.push(disclosure.label,...disclosure.details);
   }
   if(cardId==='C06'&&raw['/api/analyze']?.asOf===date)facts.push(...stockResearchLines(raw['/api/analyze'],code));
   if(raw['/api/stock-news-risk'])facts.push(...newsRiskFacts(raw['/api/stock-news-risk'],code));
   if(role==='edit')facts.push(...declarationCardFacts(cardId,table['/api/holdings'],code));
   if(cardId==='C11'&&table['/api/push-log']){
    const detail=table['/api/push-log'].result?.original;
    facts.push(detail?detail.code+' · 原触发价 '+detail.price+' 元 · 观察凭据 '+detail.observationId.slice(0,12):
     code+' · 本次流水未核实该股的原计划触发凭据，无法判断计划状态。');
   }
   if(cardId==='C32')facts.push(...learningCardFacts(cardId,raw));
   for(const path of coveragePaths)if(table[path])facts.push(...coverageFacts(path,table[path]));
   if(cardId==='C09'&&raw['/api/risk-workbench'])facts.push(...riskAuditReadout(raw['/api/risk-workbench'],code));
   if(cardId==='C39'&&table['/api/investment-assistant'])facts.push(...assistantAuditFacts(table['/api/investment-assistant']));
   if(cardId==='C37'||cardId==='C38')facts.push(...radarCardCheck(cardId,raw,{code,date}));
   if(cardId==='C06'||cardId==='C29')facts.push(...closeCardCheck(cardId,table,{code,date}));
   if(cardId==='C36')facts.push(...preferencesCardCheck());
   if((cardId==='C10'||cardId==='C27')&&role==='edit')facts.push(...paperCardCheck(results));
  }catch{
   radarFacts=null;
   facts=['本卡数据结构异常，未展示结论；异常原因：结构无法核对。'];
  }
  const fields=(check.fieldStates??[]).map(f=>{
   const data=table[f.route];
   if(f.state==='ok'||!data)return f;
   // A validated close scan is deliberately partial. Preserve the original
   // field verdict and explain the false flag without certifying the scope.
   if(f.route==='/api/v6/matches'&&f.field==='completeForScope'&&data===checkedMatches&&data.completeForScope===false)
    return {...f,detail:'盘后复算范围不完整，核算 '+data.totalScanned+' 只，已知命中 '+data.totalStocks+' 只，不能推断全市场结果'};
   const empty=f.route==='/api/holdings'&&data.valuationStatus==='empty'&&data.items?.length===0&&f.field==='items[]'||
    f.route==='/api/fast-stock-moves/watch'&&data.items?.length===0&&f.field.startsWith('items[]')||
    f.route==='/api/push-log'&&data.log?.length===0&&['log[]','result'].includes(f.field);
   return empty?{...f,empty:true}:f;
  });
  return {cardId,name:check.name,routes,facts,fields,...(radarFacts?{radarFacts}:{}),issues:check.issueCount??0,
   absent:check.noteFieldsAbsent,present:check.noteFieldsPresent};
 });
 return {day,date,code,cards};
}

// 数据状态业务口径：内部状态码只在详情中对照，正文先说人话。
export function fieldStateLabel(state){
 return {ok:'数据正常',consumed:'已采用',conflict:'数据冲突，待核对',missing:'数据缺失',
  invalid:'数据异常',rejected:'数据被拒绝',stale:'数据已过期',simulated:'模拟数据',
  undetermined:'待确认',unknown:'待确认'}[state]||state||'待确认';
}
// 卡片汇总：异常卡逐张计数，缺项不补零、不把待确认算正常。
export function cardDataSummary(cards){
 const abnormal=cards.filter(card=>card.issues>0||
  card.fields?.some(f=>f.state!=='ok'&&!f.empty)).length;
 return {total:cards.length,abnormal,normal:cards.length-abnormal};
}
function dependencyPanel(ctx,code){
 const query=h('input',{type:'search','aria-label':'查找指标依赖',placeholder:'编号、数据项、接口或卡片'}),
  select=h('select',{'aria-label':'数据项说明',style:'max-width:100%'}),
  description=h('div',{}),status=h('p',{role:'status'}),receipt=h('div',{'aria-live':'polite'});
 let all=[],selected,run;
 const reset=()=>{run?.abort();run=null;receipt.replaceChildren();read.disabled=selected?.method!=='GET';};
 const read=button('查看所选数据项状态',async()=>{
  reset();
  const row=selected;
  if(!row||row.method!=='GET'||ctx.role!=='edit'||ctx.signal.aborted)return;
  if(!/^\d{6}$/.test(code.value.trim())){receipt.textContent='请先输入六位证券代码。';return;}
  const current=run=new AbortController();
  read.disabled=true;receipt.textContent='正在读取数据来源与更新时间…';
  try{
   const report=await readCardEvidence({api:ctx.api,role:ctx.role,code:code.value.trim(),
    signal:current.signal,onlyPaths:[row.route]});
   if(current!==run)return;
   const reasons=new Set();
   receipt.replaceChildren(h('p',{},report.code+' · 查询交易日 '+(report.date||'待核')+' · '+row.id),
    ...row.cards.map(id=>{
     const card=report.cards.find(c=>c.cardId===id);
     const route=card?.routes.find(r=>r.path===row.route),field=card?.fields.find(f=>f.route===row.route&&f.field===row.field);
     const [label,...detail]=(route?.reason||'未读取').split(' · ');
     if(detail.length)reasons.add(detail.join(' · '));
     const verdict=field?.empty?'暂无个人记录':field?.state==='ok'?'数据正常':field?.state==='conflict'?'数据冲突，待核对':fieldStateLabel(field?.state);
     return h('p',{},id+' · '+label+' · '+verdict);
    }));
   if(row.field==='opportunityRadar.items[]'){
    const [summary,...records]=report.cards.find(c=>c.cardId===row.cards[0])?.radarFacts||[];
    if(summary)receipt.append(h('details',{'data-radar-audit':''},h('summary',{},summary),records.map(line=>h('p',{},line))));
   }
   if(reasons.size)receipt.append(h('details',{},h('summary',{},'数据范围与排除原因'),...[...reasons].map(x=>h('p',{},x))));
  }catch{if(current===run)receipt.textContent='会话、行情或数据来源未能确认，请重新读取。';}
  finally{current.abort();if(current===run){run=null;read.disabled=false;}}
 });
 function show(){
  const row=selected=all.find(r=>r.id===select.value);
  reset();description.replaceChildren();
  if(!row)return;
  const links=(label,ids)=>ids.length?[h('p',{},label,...ids.map(id=>{
   const target=all.find(p=>p.id===id);
   return button(id+' '+target.field+' · '+target.impact,()=>{query.value=id;filter();});
  }))]:[];
  description.append(h('p',{},row.interface+' · '+row.field+' · '+row.type+' · 权限 '+row.permission),
   h('p',{},row.meaning+' · '+row.unit+' · '+row.calc),
   h('p',{},row.timing),
   ...links('上级字段 ',row.parents),...links('同口径核对依据（仅供复核） ',row.checks),
   ...links('直接受影响字段 ',row.affected),
   h('p',{},'数据异常时需复核 '+row.impact+'，不可据此推断未命中。'),
   ...row.cards.map(id=>{
    const url=cardWorkspace(id,ctx.role),label=id+' '+registry.cards.find(c=>c.id===id).name;
    return url?h('p',{},h('a',{href:url},label)):h('p',{},label);
   }));
  if(row.method!=='GET')receipt.textContent='仅查看写入说明，不提交操作。';
 }
 function filter(){
  const key=query.value.trim().toLowerCase();
  const exact=all.find(r=>r.id.toLowerCase()===key);
  const rows=exact?[exact]:all.filter(r=>[r.id,r.interface,r.field,r.meaning,r.impact,r.calc,...r.deps].some(s=>s.toLowerCase().includes(key)));
  select.replaceChildren(...rows.map(r=>h('option',{value:r.id},r.id+' · '+r.meaning+' · '+r.interface+' '+r.field)));
  status.textContent='匹配 '+rows.length+' / '+all.length+' 个数据项。说明文字不代表当前数据正常，状态以读取结果为准。';
  show();
 }
 try{all=fieldDependencies();filter();}
 catch{status.textContent='数据依赖关系无法确认，已停止本项查询。';read.disabled=true;}
 query.addEventListener('input',filter);select.addEventListener('change',show);
 return {reset,element:h('details',{class:'fy-details'},h('summary',{},'指标依赖与异常影响'),
  h('div',{class:'fy-stack'},query,status,select,description,read,receipt))};
}

export function cardAuditPanel(ctx){
 const input=h('input',{'aria-label':'证券代码',inputmode:'numeric',maxlength:6,value:ctx.stock||'',placeholder:'六位证券代码'});
 const status=h('p',{role:'status'}),list=h('div',{class:'fy-stack'});
 let run,day=ctx.state?.marketClock?.day,scanId=ctx.state?.closeScan?.snapshotId;
 const dependencies=dependencyPanel(ctx,input);
 const reset=()=>{dependencies.reset();run?.abort();run=null;start.disabled=false;list.replaceChildren();status.textContent='';};
 const start=button('查看 '+registry.cards.length+' 张卡片数据状态',async()=>{
  reset();
  const current=run=new AbortController();
  start.disabled=true;
  status.textContent='正在确认身份与市场日期…';
  try{
   const report=await readCardEvidence({api:ctx.api,role:ctx.role,code:input.value.trim(),signal:current.signal,
    progress:(n,total)=>{status.textContent='正在读取 '+n+' / '+total;}});
   if(run!==current)return;
   day=report.day;
   status.textContent=report.code+' · 系统日期 '+day+' · 数据日期 '+(report.date||'待确认')+' · 更新时间以各卡数据来源为准，异常原因在各卡详情中。';
   const totals=cardDataSummary(report.cards);
   list.append(h('p',{role:'status'},'数据状态汇总：共 '+totals.total+' 张卡 · 正常 '+totals.normal+' 张 · 有异常或待确认 '+totals.abnormal+' 张；逐卡详情见下。'));
   for(const card of report.cards){
    const destination=cardWorkspace(card.cardId,ctx.role);
    const ok=card.fields.filter(f=>f.state==='ok').length;
    const summary=card.fields.length?'数据正常 '+ok+'/'+card.fields.length+' 项':card.cardId==='C36'?'本机偏好':card.facts.length?'查看详情':'无逐项数据';
    list.append(h('details',{class:'fy-details',dataset:{cardAudit:card.cardId}},
     h('summary',{},card.cardId+' '+card.name+' · '+summary+(card.issues?' · 异常 '+card.issues+' 项':'')),
     destination?h('a',{href:destination},'打开工作区'):null,
     card.facts.map(line=>h('p',{},line)),
     ['C06','C19','C40'].includes(card.cardId)?issuerNote(ctx.api,report.code,{day:report.date,snapshot:scanId}):null,
     h('details',{class:'fy-details'},h('summary',{},'数据来源与异常原因'),
      card.routes.map(r=>h('p',{},r.path+' · '+r.reason))),
     h('details',{class:'fy-details'},h('summary',{},'逐项数据状态'),
      card.fields.map(f=>h('p',{dataset:{fieldState:f.state}},f.route+' · '+f.field+' · '+(f.empty?'暂无个人记录，不计实值':f.detail||fieldStateLabel(f.state)))),
      card.present?.length?h('p',{},'已返回数据项 '+card.present.join('、')):null,
      card.absent?.length?h('p',{},'未返回数据项 '+card.absent.join('、')):null)));
   }
  }catch(error){
   if(run===current)status.textContent=/^\d{6}$/.test(input.value.trim())?'查看中止，请检查会话和市场日期后重试':'请输入六位证券代码';
  }finally{current.abort();if(run===current)start.disabled=false;}
 });
 input.addEventListener('input',reset);
 ctx.signal.addEventListener('abort',reset,{once:true});
 ctx.onStockSelection(({code})=>{reset();input.value=code;});
 ctx.onState(next=>{
  if(next?.marketClock?.day!==day||next?.closeScan?.snapshotId!==scanId){
   reset();day=next?.marketClock?.day;scanId=next?.closeScan?.snapshotId;
  }
 });
 return h('section',{class:'fy-panel',style:'overflow-wrap:anywhere'},h('h2',{},'卡片数据状态'),
  h('p',{},'数据来源：当前身份可见的业务数据，只读查看，不修改任何内容；先看汇总，更新时间与异常原因在各卡详情中。'),input,start,status,dependencies.element,list);
}
