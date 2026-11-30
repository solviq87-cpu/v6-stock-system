'use strict';

// Read-only projections of records already produced by the original runtime.
// A projection never renews a provider time or grants notification authority.
const {aShareCalendarDate,isAShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {createHash}=require('node:crypto');
const hash=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');
const time=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const count=value=>Number.isSafeInteger(value)&&value>=0&&value<=20000;
const object=value=>value&&typeof value==='object'&&!Array.isArray(value);
const bounded=(value,max=240)=>typeof value==='string'&&value.trim()&&value.length<=max&&
  !/[\x00-\x1f\x7f<>]/.test(value)?value:null;
const rejected=row=>!object(row)||['simulated','synthetic','fixture','mock','testSample','imported','sourceConflict','conflict','retracted'].some(key=>row[key]===true)||
  [row.mode,row.quoteMode].some(value=>typeof value==='string'&&/simulat|synthetic|fixture|mock|test-sample|imported/i.test(value));
const BINS=Object.freeze(['limit_up','over_7','up_5_7','up_3_5','up_0_3','flat',
  'limit_down','below_7','down_5_7','down_3_5','down_0_3']);
const RECEIPT_FIELDS=Object.freeze(['schemaVersion','kind','recordId','revision','accountId','accountEpoch',
  'source','sourceAt','receivedAt','fingerprint']);
function withSourceEvidence(row,kind){
  return {...row,originalSourceEvidence:{schemaVersion:1,kind,recordId:row.sourceRecordId,
    revision:row.sourceRevision,accountId:row.accountId??null,accountEpoch:row.accountEpoch??null,
    source:row.source,sourceAt:row.sourceAt,receivedAt:row.receivedAt,fingerprint:hash(row)}};
}
function validAssistantSourceEvidence(row,now){
  return time(now)&&object(row)&&Object.keys(row).length===RECEIPT_FIELDS.length&&RECEIPT_FIELDS.every(key=>Object.hasOwn(row,key))&&
    row.schemaVersion===1&&['market','learning','portfolio'].includes(row.kind)&&bounded(row.recordId,240)&&
    (typeof row.revision==='string'&&bounded(row.revision,120)||Number.isSafeInteger(row.revision)&&row.revision>0)&&
    bounded(row.source,160)&&time(row.sourceAt)&&time(row.receivedAt)&&row.sourceAt<=row.receivedAt&&row.receivedAt<=now&&
    /^[a-f0-9]{64}$/.test(row.fingerprint||'')&&
    (row.kind==='portfolio'?['pool','pre'].includes(row.accountId)&&/^[a-f0-9]{64}$/.test(row.accountEpoch||''):
      row.accountId===null&&row.accountEpoch===null);
}
function assistantSourceEvidenceMatchesProjection(row,kind,now){
  if(!object(row)||!validAssistantSourceEvidence(row.originalSourceEvidence,now))return false;
  const {originalSourceEvidence:receipt,...projection}=row;
  return receipt.kind===(kind==='research'?'learning':kind)&&receipt.source===row.source&&
    receipt.sourceAt===row.sourceAt&&receipt.receivedAt===row.receivedAt&&receipt.fingerprint===hash(projection);
}

function marketRecord(report,now){
  if(rejected(report)||report.version!==1||!isAShareCalendarDate(report.day)||
    !['盘中','收盘'].includes(report.mode)||!time(report.knownAt)||report.knownAt>now||
    !/^[a-f0-9]{16}$/.test(report.revision||''))return null;
  const index=report.index,row=index?.distribution;
  if(rejected(index)||index.day!==report.day||!time(index.knownAt)||index.knownAt>report.knownAt||
    rejected(row)||row.day!==report.day||row.scope!=='沪深京 A 股（含 ST）'||
    row.kind!==(report.mode==='盘中'?'market-distribution-intraday':'market-distribution')||
    row.source!==(report.mode==='盘中'?'打板客盘中涨跌分布':'打板客收盘涨跌分布')||
    !time(row.quoteAt)||!time(row.knownAt)||row.quoteAt>row.knownAt||row.knownAt>index.knownAt||
    aShareCalendarDate(row.quoteAt)!==row.day||row.day>aShareCalendarDate(now)||
    !['total','observed','adv','dec','flat','upLimit','downLimit'].every(key=>count(row[key]))||
    row.total<3000||row.observed<1||row.observed>row.total||row.adv+row.dec+row.flat!==row.observed||
    !object(row.buckets)||Object.keys(row.buckets).length!==BINS.length||
    !BINS.every(key=>count(row.buckets[key]))||row.buckets.flat!==row.flat||
    row.buckets.limit_up!==row.upLimit||row.buckets.limit_down!==row.downLimit||
    BINS.slice(0,5).reduce((n,key)=>n+row.buckets[key],0)!==row.adv||
    BINS.slice(6).reduce((n,key)=>n+row.buckets[key],0)!==row.dec)return null;
  const minute=new Date(row.quoteAt+28800000).toISOString().slice(11,16);
  if(report.mode==='收盘'?minute<'15:00':!(minute>='09:15'&&minute<='11:30'||minute>='13:00'&&minute<'15:00'))return null;
  return withSourceEvidence({source:row.source,sourceAt:row.quoteAt,receivedAt:row.knownAt,tradeDate:row.day,
    sourceRecordId:report.day+'/'+report.mode,sourceRevision:report.revision,
    sourceFacts:{schemaVersion:1,kind:'market-distribution',scope:row.scope,
      adv:row.adv,dec:row.dec,flat:row.flat,observed:row.observed,total:row.total,
      upLimit:row.upLimit,downLimit:row.downLimit,complete:row.observed===row.total},
    authorizesDelivery:false,canTrade:false},'market');
}
function projectAssistantMarket(records,{now=Date.now()}={}){
  if(!time(now)||!Array.isArray(records)||records.length>3)return null;
  const projected=[];
  for(const record of records){
    if(record==null)continue;
    // A present malformed source is an explicit gap, not an invitation to
    // silently select an older apparently cleaner record.
    const value=marketRecord(record,now);if(!value)return null;projected.push(value);
  }
  projected.sort((a,b)=>b.sourceAt-a.sourceAt||b.receivedAt-a.receivedAt);
  if(projected.length>1&&projected[0].sourceAt===projected[1].sourceAt&&
    JSON.stringify(projected[0].sourceFacts)!==JSON.stringify(projected[1].sourceFacts))return null;
  return projected[0]||null;
}

function projectAssistantLearning(operation,{now=Date.now()}={}){
  const row=operation;
  if(!time(now)||rejected(row)||!['success','failed'].includes(row.state)||!['seed','force','auto'].includes(row.kind)||
    !time(row.startedAt)||!time(row.finishedAt)||row.finishedAt<row.startedAt||row.finishedAt>now||
    !['beforeMatured','afterMatured','newOutcomes','attempted','fetched'].every(key=>Number.isSafeInteger(row[key])&&row[key]>=0)||
    row.state==='success'&&row.newOutcomes!==Math.max(0,row.afterMatured-row.beforeMatured))return null;
  const purpose={seed:'历史样本补齐',force:'结果核对',auto:'原自动学习'}[row.kind];
  const status=row.state==='success'?purpose+'原任务已完成；当时登记成熟结果 '+row.afterMatured+'，本轮新增 '+row.newOutcomes:
    purpose+'原任务未完成；结果仍待核对';
  return withSourceEvidence({source:'original-learning-operation',sourceAt:row.finishedAt,receivedAt:row.finishedAt,
    tradeDate:aShareCalendarDate(row.finishedAt),status,
    sourceRecordId:row.kind+':'+row.startedAt,sourceRevision:row.state+':'+row.finishedAt,startedAt:row.startedAt,
    // The completed operation count is not a fresh recount, sample maturity
    // certificate, success rate or approval of a trading strategy.
    authorizesDelivery:false,canTrade:false},'learning');
}

function projectAssistantHoldings(observations,{now=Date.now()}={}){
  if(!time(now)||!Array.isArray(observations)||observations.length>2)return [];
  const rows=[],accounts=new Set();
  for(const view of observations){
    if(!object(view)||!['pool','pre'].includes(view.accountId)||accounts.has(view.accountId)||
      view.accountKind!=='paper'||!/^[a-f0-9]{64}$/.test(view.accountEpoch||'')||
      !Number.isSafeInteger(view.accountRevision)||view.accountRevision<1||
      !Array.isArray(view.positionCodes)||view.positionCodes.some(code=>!/^\d{6}$/.test(code))||
      !Array.isArray(view.groups)||view.groups.length>2000)continue;
    accounts.add(view.accountId);
    if(!time(view.updatedAt)||view.updatedAt>now)continue;
    const positions=new Set(view.positionCodes);
    for(const group of view.groups){
      if(!object(group)||!time(group.lastSeenAt)||group.lastSeenAt>view.updatedAt||
        !/^[a-f0-9]{64}$/.test(group.notificationEventId||'')||!Array.isArray(group.risks))continue;
      for(const risk of group.risks){
        const code=risk?.object?.id;
        if(!object(risk)||risk.object?.type!=='security'||!positions.has(code)||
          !['active','unknown','resolved'].includes(risk.status)||!bounded(risk.source,240)||
          !time(risk.sourceAt)||risk.sourceAt>group.lastSeenAt||!Array.isArray(risk.facts)||
          !risk.facts.length||risk.facts.some(fact=>!bounded(fact,1200)))continue;
        // Retain the recorded state and the original source time, including
        // stale or conflicting observations. No missing row implies safety.
        const state=group.observationGap?'原观察缺档，后续状态未知':
          risk.status==='resolved'?'原记录已解除（仍按原时点核对）':risk.status==='active'?'原风险仍在观察':'原风险状态未判定';
        rows.push(withSourceEvidence({code,name:bounded(risk.object.label,80)||code,accountKind:'paper',accountId:view.accountId,
          accountEpoch:view.accountEpoch,source:risk.source,sourceAt:risk.sourceAt,receivedAt:group.lastSeenAt,
          tradeDate:aShareCalendarDate(risk.sourceAt),sourceEventId:group.notificationEventId,
          sourceRecordId:risk.id,sourceRevision:group.revision,
          alerts:[state,...risk.facts.slice(0,2)],authorizesDelivery:false,canTrade:false},'portfolio'));
      }
    }
  }
  return rows.slice(0,32);
}

function reviewAssistantSourceEvidence(evidence,sourceRefs,{now=Date.now(),readMarketRecord,readLearningOperation,readRiskObservations}={}){
  if(!time(now)||!Array.isArray(evidence)||!evidence.length||evidence.length>32||!Array.isArray(sourceRefs)||sourceRefs.length>64)return false;
  const seen=new Set(),accounts=new Map();
  const matchesRef=(receipt,ref)=>ref?.kind===(receipt.kind==='learning'?'research':receipt.kind)&&
    ref.source===receipt.source&&ref.sourceAt===receipt.sourceAt&&ref.receivedAt===receipt.receivedAt&&
    ref.tradeDate===aShareCalendarDate(receipt.sourceAt);
  try{
    // These sources enter scheduled summaries only through these original
    // readers. Deleting the marker or one required receipt cannot waive them.
    const required=sourceRefs.filter(ref=>ref?.kind==='portfolio'||
      ref?.kind==='market'&&['打板客盘中涨跌分布','打板客收盘涨跌分布'].includes(ref.source)||
      ref?.kind==='research'&&ref.source==='original-learning-operation');
    // Different account facts can legitimately share provider timestamps.
    // Their final references remain a multiset; one receipt cannot stand in
    // for a second fact that was rendered in the same message.
    if(required.length!==evidence.length)return false;
    const unmatched=required.slice();
    for(const receipt of evidence){
      if(!validAssistantSourceEvidence(receipt,now)||seen.has(receipt.fingerprint))return false;
      seen.add(receipt.fingerprint);
      const index=unmatched.findIndex(ref=>matchesRef(receipt,ref));
      if(index<0)return false;
      unmatched.splice(index,1);
      let current=[];
      if(receipt.kind==='market'){
        if(typeof readMarketRecord!=='function')return false;
        const value=projectAssistantMarket([readMarketRecord(receipt.recordId)],{now});if(value)current=[value];
      }else if(receipt.kind==='learning'){
        if(typeof readLearningOperation!=='function')return false;
        const value=projectAssistantLearning(readLearningOperation(),{now});if(value)current=[value];
      }else{
        if(typeof readRiskObservations!=='function')return false;
        if(!accounts.has(receipt.accountId))accounts.set(receipt.accountId,
          projectAssistantHoldings([readRiskObservations(receipt.accountId)],{now}));
        current=accounts.get(receipt.accountId);
      }
      if(current.filter(row=>RECEIPT_FIELDS.every(key=>row.originalSourceEvidence?.[key]===receipt[key])).length!==1)return false;
    }
    return true;
  }catch{return false;}
}

module.exports={projectAssistantMarket,projectAssistantLearning,projectAssistantHoldings,
  validAssistantSourceEvidence,assistantSourceEvidenceMatchesProjection,reviewAssistantSourceEvidence};
