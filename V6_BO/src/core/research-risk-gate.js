'use strict';
/** Read-only evidence gate. No orders, no rewriting legacy scores. */
const {isDeepStrictEqual}=require('node:util');
const {classifyQuoteTime,snapshotCaptureWindow}=require('./market-snapshot-quote-time');
const {QUOTE_NOTIFY_MAX_AGE_MS,negativeQuoteDeclaration,declaredDelayedQuote}=require('./quote-observation-view');
const {researchCandidateAligned,sameResearchDay,sameResearchBatch}=require('./market-research-context');
const {hasQuoteConflict}=require('../strategy/feed-quality');
const declared=x=>typeof x==='string'&&x.trim().length>0?x:null;
const rank=x=>Number.isSafeInteger(x)&&x>0?x:null;
const record=x=>!!x&&typeof x==='object'&&!Array.isArray(x);
const codeValue=x=>(typeof x==='string'||Number.isSafeInteger(x))&&/^\d{6}$/.test(String(x))?String(x):null;
const codeOf=x=>codeValue(x?.code??x?.symbol);
const dateOK=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+'T00:00:00Z'))&&new Date(x+'T00:00:00Z').toISOString().slice(0,10)===x;
const scoreOK=x=>Number.isFinite(x)&&x>=0&&x<=100;
const riskFlags=['isST','suspended','halt','riskWarning','blocked','riskBlocked','excluded','bad','blacklisted'];
const negativeFlags=['tradable','canOpen','currentSourceConfirmed'];
const artificialFlags=['simulated','synthetic','fixture','mock','imported','readOnlyBackup'];
const conflict=hasQuoteConflict;
// A fresh receipt or a favorable rank cannot rehabilitate an explicitly
// withdrawn original price, risk input or market-regime observation.
const invalidationFlags=['retracted','withdrawn','revoked','invalidated','superseded','expired'];
const invalidated=x=>invalidationFlags.some(k=>x?.[k]!=null&&x[k]!==false)||
 invalidationFlags.some(k=>x?.[k+'At']!=null)||
 ['quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>x?.[k]!=null)||
 ['quoteStatus','quoteFreshness','freshness','evidenceStatus','status'].some(k=>typeof x?.[k]==='string'&&/^(?:retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|stale|future|not-realtime)$/i.test(x[k].trim()));
const artificial=x=>artificialFlags.some(k=>x?.[k]===true)||/simulat|synthetic|fixture|mock|demo/i.test(typeof x?.source==='string'?x.source:'');
const identityOK=x=>!!codeOf(x)&&(x.code==null||x.symbol==null||codeValue(x.code)===codeValue(x.symbol));
const knownRisk=x=>riskFlags.some(k=>x[k]===true)||negativeFlags.some(k=>x[k]===false)||
 x.cap==='空仓'||x.decisionReview?.action==='sell'||(Number.isFinite(x.riskScore)&&x.riskScore>=85);
const missingRisk=x=>[...riskFlags,...negativeFlags,...artificialFlags].some(k=>x[k]!==undefined&&typeof x[k]!=='boolean')||
 (x.riskScore!==undefined&&!scoreOK(x.riskScore))||
 (x.selectionEvidenceStatus!==undefined&&x.selectionEvidenceStatus!=='complete')||conflict(x)||invalidated(x)||artificial(x);
function groupRows(rows){
 const groups=new Map(),badCodes=new Set(),positions=new Map();
 const supplied=Array.isArray(rows)?rows:[];
 for(let index=0;index<supplied.length;index++){
  const row=supplied[index];
  if(!record(row))continue;
  const code=codeOf(row);
  if(!identityOK(row)){
   for(const raw of [row.code,row.symbol]){const id=codeValue(raw);if(id)badCodes.add(id);}
  }
  if(!code)continue;
  if(!groups.has(code)){groups.set(code,[]);positions.set(code,[]);}
  groups.get(code).push(row);positions.get(code).push(index+1);
 }
 return {groups,badCodes,positions};
}
function sameRows(rows){return rows.length>0&&rows.every(row=>isDeepStrictEqual(rows[0],row));}
function compatibleContext(value,snapshot){
 return record(value)&&sameResearchDay(value,snapshot?.date)&&sameResearchBatch(value,snapshot)&&
  (value.source===undefined||value.source===snapshot?.source)&&!conflict(value)&&!invalidated(value)&&!artificial(value);
}
// 保留各策略的原始引用与排序；同股冲突证据不能因去重而被隐藏。
function candidateOrigin(c,inputPosition){
 return {inputPosition,candidateId:declared(c.candidateId),signalId:declared(c.signalId),
  strategyId:declared(c.strategyId),strategyVersion:declared(c.strategyVersion),
  originalRank:rank(c.originalRank??c.rank),originalScore:scoreOK(c.finalScore)?c.finalScore:null,
  explicitHardRisk:knownRisk(c)};
}
const originKeys=new Set(['candidateId','signalId','strategyId','strategyVersion','rank','originalRank']);
function compatibleCandidates(rows){
 const content=row=>Object.fromEntries(Object.entries(row).filter(([key])=>!originKeys.has(key)));
 if(!rows.length)return false;
 const first=content(rows[0]);
 return rows.every(row=>isDeepStrictEqual(first,content(row)));
}
function assessCandidateEvidence(snapshot, breadth, regime, candidates=[], intersection={}, {requireOriginalQuoteTime=false,asOf,scores,publication}={}) {
 const originals=groupRows(snapshot?.stocks),joined=groupRows(intersection?.items),candidateGroups=groupRows(candidates);
 const snapshotReady=record(snapshot)&&dateOK(snapshot.date)&&typeof snapshot.source==='string'&&!!snapshot.source.trim()&&
  !conflict(snapshot)&&!invalidated(snapshot)&&!artificial(snapshot)&&Array.isArray(snapshot.stocks);
 const breadthReady=snapshotReady&&breadth?.usable===true&&breadth.decisionUsable!==false&&compatibleContext(breadth,snapshot);
 const regimeReady=snapshotReady&&regime?.usable===true&&compatibleContext(regime,snapshot)&&
  (regime.breadth===undefined||(regime.breadth?.usable===true&&compatibleContext(regime.breadth,snapshot)));
 const intersectionReady=snapshotReady&&compatibleContext(intersection,snapshot)&&
  (intersection.usable===undefined||intersection.usable===true)&&Array.isArray(intersection.items);
 const researchInstantOfReceipt=snapshotCaptureWindow(snapshot||{}).originalRetrievedAt;
 const supplied=Array.isArray(candidates)?candidates:[];
 const validCount=supplied.filter(row=>record(row)&&codeOf(row)).length;
 const items=[];
 for(const [code,rows] of candidateGroups.groups){
  if(items.length>=50)break;
  const origins=rows.map((row,index)=>candidateOrigin(row,candidateGroups.positions.get(code)[index]));
  const c=rows[0],reasons=[],raws=originals.groups.get(code)||[],matches=joined.groups.get(code)||[];
  const observed=raws[0],match=matches[0];
  // A strategy projection may omit source fields; it cannot erase a veto or
  // unknown risk already carried by the same security's original evidence.
  const riskEvidence=[...rows,...raws,...matches];
  const publishedOriginal=publication?.originals?.get(code);
  if(publishedOriginal)riskEvidence.push(publishedOriginal);
  const risk=riskEvidence.some(knownRisk),riskUnknown=riskEvidence.some(missingRisk);
  const identityReady=!candidateGroups.badCodes.has(code)&&compatibleCandidates(rows)&&
   sameResearchBatch(snapshot,observed,c,breadth,intersection,match,regime,scores,publication)&&
   rows.every(row=>researchCandidateAligned(row,observed,snapshot,asOf??researchInstantOfReceipt,{scores,publication}));
  const scoreReady=scoreOK(c.finalScore)&&(match?.candidateScore===undefined||Object.is(match.candidateScore,c.finalScore));
  const rawReady=!originals.badCodes.has(code)&&sameRows(raws)&&!conflict(observed)&&!invalidated(observed)&&!artificial(observed)&&
   (observed?.source===undefined||observed.source===snapshot?.source)&&
   Number.isFinite(observed?.pctChange)&&Math.abs(observed.pctChange)<=100;
  const matchReady=intersectionReady&&rawReady&&!joined.badCodes.has(code)&&sameRows(matches)&&
   compatibleContext(match,snapshot)&&(match.requestDate===undefined||match.requestDate===snapshot.date)&&
   (match.pctChange===undefined||Object.is(match.pctChange,observed.pctChange));
  const timeLabels=new Set(matches.map(row=>row.quoteTimeStatus||'unknown'));
  let timeStatus=timeLabels.size>1?'conflicting':matchReady&&typeof match.quoteTimeStatus==='string'?match.quoteTimeStatus:'unknown';
  let timeReady=requireOriginalQuoteTime===false;
  if(matchReady&&requireOriginalQuoteTime===true&&timeStatus==='recent-source-unverified'){
   // Use the same original provider-time classifier. The later decision clock
   // may increase age relative to the receipt; it cannot decrease that age.
   const {originalRetrievedAt:receipt,invalidStart}=snapshotCaptureWindow(snapshot);
   if(receipt!==null&&!invalidStart){
    const cutoff=asOf===undefined?receipt:asOf;
    const original=Number.isSafeInteger(cutoff)&&cutoff>=receipt&&cutoff<=8e15?
      classifyQuoteTime(observed,{requestDate:snapshot.date,retrievedAt:cutoff,originalRetrievedAt:receipt,
       maxAgeMs:QUOTE_NOTIFY_MAX_AGE_MS,invalidStart}):{};
    timeReady=original.quoteTimeStatus==='recent-source-unverified'&&match.source===snapshot.source&&match.requestDate===snapshot.date&&
     match.quoteAt===original.quoteAt&&match.quoteDate===original.quoteDate&&Number.isSafeInteger(match.quoteAgeMs)&&
     match.quoteAgeMs>=original.quoteAgeMs&&match.quoteAgeMs<=QUOTE_NOTIFY_MAX_AGE_MS&&
     (asOf===undefined||match.quoteAgeMs===original.quoteAgeMs)&&
     ![snapshot,observed,match].some(r=>negativeQuoteDeclaration(r)||declaredDelayedQuote(r));
   }
   if(!timeReady)timeStatus='unknown';
  }
  if(risk)reasons.push('候选或原始同股证据标记为高风险或不可交易');
  if(!identityReady)reasons.push('候选证券身份或重复证据存在冲突，或时点、批次、发布回执不一致');
  if(riskUnknown)reasons.push('原风险或选股证据缺失、异常或冲突');
  if(!breadthReady)reasons.push('市场宽度覆盖不足或来源日期不一致');
  if(!matchReady)reasons.push('未匹配到唯一一致的原始公开行情');
  if(!regimeReady)reasons.push('缺少独立且同日期的市场环境评分');
  if(!timeReady)reasons.push('缺少该股可核对的近期供应商自报报价时点；请求日期不能冒充报价时间');
  if(!scoreReady)reasons.push('原候选评分未知、越界或与交集评分不一致');
  if(risk)reasons.push('风险拦截优先于研究证据完整性');
  const evidenceReady=Boolean(!risk&&!riskUnknown&&identityReady&&breadthReady&&matchReady&&regimeReady&&timeReady&&scoreReady);
  items.push({code,name:String(c.name||code).slice(0,64),originalScore:Number.isFinite(c.finalScore)?c.finalScore:null,
   origins,originCount:origins.length,
   riskStatus:risk?'blocked':evidenceReady?'research-only':'unknown',
   evidenceReady,quoteTimeStatus:timeStatus,canTrade:false,
   reason:reasons.length?reasons.join('；'):'仅研究候选；原始报价时点仍未获得交易所独立认证及交易放行'});
 }
 return {mode:'read-only',rankingModified:false,canTrade:false,items,
  candidateCoverage:{suppliedCount:supplied.length,validCount,invalidCount:supplied.length-validCount,
   uniqueCodeCount:candidateGroups.groups.size,displayedCodeCount:items.length,
   omittedCodeCount:candidateGroups.groups.size-items.length,
   omittedOriginCount:validCount-items.reduce((sum,row)=>sum+row.originCount,0),
   duplicateOriginCount:validCount-candidateGroups.groups.size},
  tradingValueStatus:'not-assessed',canQualify:false,canNotify:false,
  counts:{total:items.length,blocked:items.filter(x=>x.riskStatus==='blocked').length,
   unknown:items.filter(x=>x.riskStatus==='unknown').length,evidenceReady:items.filter(x=>x.evidenceReady).length},
  warning:'研究门禁仅根据明确字段判定；未知不等于通过；未执行交易前完整风控或回测，不生成买入指令'};
}
module.exports={assessCandidateEvidence};
