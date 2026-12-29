'use strict';
// Display-only projection of existing observed state. No orders, ranking changes or invented scores.
const {isDeepStrictEqual}=require('node:util');
const number=v=>typeof v==='number'&&Number.isFinite(v)?v:null;
const text=v=>typeof v==='string'?v.slice(0,200):'';
const isCode=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const {quoteChangePercent,baseQuoteEligibility,negativeQuoteDeclaration,declaredDelayedQuote,snapshotSourceConflict,quoteRecordId,quoteObservationView,quoteUseEligibility,fundsObservationView,quoteMeasureFields,quoteConstraints}=require('./quote-observation-view');
const {quoteNumbers,stockMeasurements,comparisonWitnesses}=require('./stock-measurements');
const {publicationDenials}=require('./quote-publication-order');
const {aShareCalendarDate}=require('./a-share-calendar');
const {publishedBreadthCount,displayBreadth}=require('./market-breadth');
const {boundedIndexObservation}=require('./session-index-feed');
const {linkIssuerEvents}=require('../strategy/issuer-event-linkage');
const {evaluatePlaybooks}=require('../strategy/research-playbook-engine');
const factorPack=require('../../strategies/extended-factor-pack.json');

const FACTOR_CATALOG=(Array.isArray(factorPack?.factors)?factorPack.factors:[])
 .filter(Boolean)
 .map(x=>({id:text(x.id),field:text(x.field),label:text(x.label||x.field),weight:number(x.weight)}))
 .filter(x=>x.field);
const FACTOR_FIELDS=FACTOR_CATALOG.map(x=>x.field);
const {projectPushLogDelivery}=require('./notification-delivery-view');

function factorValuesOf(row){
 const out={};
 for(const field of FACTOR_FIELDS){
  const v=number(row?.[field]);
  if(v!==null)out[field]=v;
 }
 return out;
}

function signalScopeOfCode(code){
 if(!isCode(code))return 'all';
 if(code.startsWith('68'))return 'star';
 if(code.startsWith('30'))return 'cyb';
 if(/^(60|68)/.test(code))return 'sh';
 return /^(00|30)/.test(code)?'sz':'other';
}

function stageMeta(stage){
 const map={
  candidate:{label:'候选股票',order:5},
  history:{label:'历史推送',order:6},
  triggered:{label:'信号已触发',order:1},
  pending:{label:'投递待核验',order:0},
  sent:{label:'网关受理 · 接收端未确认',order:2},
  failed:{label:'发送失败',order:3},
  expired:{label:'已失效',order:4}
 };
 return map[stage]||{label:'待核验',order:6};
}

function normalizePushLogRecord(record){
 const ts=number(record?.ts);
 const status=text(record?.status);
 const delivery=projectPushLogDelivery(record);
 return {
  ts,
  status,
  title:text(record?.title),
  note:text(record?.note),
  channel:text(record?.channel),
  deliveryStatus:delivery.deliveryStatus,
  sent:delivery.gatewayAccepted===true,
  failed:delivery.attemptFailed||delivery.deliveryStatus==='not-sent'
 };
}

function pushLogIndex(pushLog){
 const historyByCode=new Map();
 const list=Array.isArray(pushLog)?pushLog:[];
 for(const item of list){
  const normalized=normalizePushLogRecord(item);
  const codes=Array.isArray(item?.extra?.codes)?item.extra.codes.filter(isCode):[];
  if(!codes.length||normalized.ts===null||normalized.ts<=0)continue;
  const historyEntry={
   signalRefs:(Array.isArray(item?.extra?.signalRefs)?item.extra.signalRefs:[])
    .filter(ref=>isCode(ref?.code)&&typeof ref?.type==='string'&&number(ref?.ts)!==null)
    .map(ref=>({code:ref.code,type:text(ref.type),ts:ref.ts,...(/^[a-f0-9]{64}$/.test(ref.signalId||'')?{signalId:ref.signalId}:{})})),
   ts:normalized.ts,
   status:normalized.status,
   title:normalized.title,
   note:normalized.note,
   channel:normalized.channel,
   sent:normalized.sent,
   deliveryStatus:normalized.deliveryStatus,
   unknown:!normalized.sent&&!normalized.failed,
   failed:normalized.failed
  };
  for(const code of new Set(codes)){
   const history=historyByCode.get(code)||[];
   history.push(historyEntry);
   historyByCode.set(code,history);
  }
 }
 for(const [code,history] of historyByCode){
  history.sort((a,b)=>(b.ts||0)-(a.ts||0));
  const dedup=[],seen=new Set();
  for(const entry of history){
   const refs=entry.signalRefs.map(ref=>[ref.code,ref.type,ref.ts,ref.signalId||null]).sort();
   const key=JSON.stringify([entry.ts,entry.status,entry.deliveryStatus,entry.title,entry.channel,entry.note,refs]);
   if(seen.has(key))continue;
   seen.add(key);
   dedup.push(entry);
  }
  historyByCode.set(code,dedup);
 }
 return {historyByCode};
}

function conditionLine(id,label,value,threshold,operator,source,updatedAt,fallbackReason='缺失值'){
 const actual=number(value);
 const gate=number(threshold);
 let satisfied=null;
 if(actual!==null&&gate!==null){
  if(operator==='>=')satisfied=actual>=gate;
  else if(operator==='<=')satisfied=actual<=gate;
  else if(operator==='>')satisfied=actual>gate;
  else if(operator==='<')satisfied=actual<gate;
  else if(operator==='===')satisfied=actual===gate;
  else if(operator==='!==')satisfied=actual!==gate;
 }
 const reason=satisfied===null?fallbackReason:(satisfied?'满足':'未满足');
 return {id:text(id),label:text(label),value:actual,threshold:gate,operator:text(operator),satisfied,reason:text(reason),source:text(source),updatedAt:number(updatedAt)};
}

// A metric alone is not a strategy rule. Only causal, attributed snapshots
// can supply thresholds; current global settings must not rewrite old evidence.
function recordedConditions(record,cutoff){
 const list=Array.isArray(record?.conditionEvidence)?record.conditionEvidence:[];
 return list.filter(c=>c&&typeof c==='object').map(c=>{
  const at=number(c.updatedAt),source=text(c.source);
  const causal=source.trim()&&at!==null&&at>0&&at<=cutoff;
  return conditionLine(c.id,c.label,c.value,causal?c.threshold:null,c.operator,source,at,
   causal?'缺少有效数值或比较规则':'缺少触发时点的来源证据');
 });
}
function observedConditions(record,cutoff,fields,source){
 const frozen=recordedConditions(record,cutoff);
 if(frozen.length)return frozen;
 return fields.map(([id,label,value,at])=>conditionLine(id,label,value,null,'',source,at,'未记录策略阈值，仅展示观察值'));
}
function conditionSummary(conditions){
 const met=conditions.filter(c=>c.satisfied===true).length;
 const total=conditions.filter(c=>c.satisfied!==null).length;
 const unknown=conditions.length-total;
 return {met,total,unknown,scope:'recorded-only',label:total?`条件满足 ${met}/${total}`:'条件待核验'};
}

function selectSignalReceipt(receipts) {
 const attempts=new Map();
 for(const receipt of receipts){
  const key=JSON.stringify([receipt.ts,receipt.channel]);
  const previous=attempts.get(key);
  if(!previous)attempts.set(key,receipt);
  else if(previous.deliveryStatus!==receipt.deliveryStatus||previous.failed!==receipt.failed){
   attempts.set(key,{...previous,status:'同一通道回执冲突',deliveryStatus:'unconfirmed',sent:false,failed:false,unknown:true});
  }
 }
 const distinct=[...attempts.values()];
 return distinct.find(record=>record.sent)||distinct.find(record=>record.unknown)||distinct[0]||null;
}

function stageOfSignal(signalRow,pushRecord,candidateRow,now){
 const ts=number(signalRow?.ts)||0;
 const age=ts>0?Math.max(0,now-ts):Infinity;
 if(pushRecord?.sent)return {state:'sent',reason:'原流水有通道受理记录，设备接收及用户查看未确认'};
 if(pushRecord?.failed)return {state:'failed',reason:pushRecord.note||pushRecord.status||'发送未完成'};
 if(pushRecord?.unknown)return {state:'pending',reason:'送达结果未知，不能确认发送成功'};
 if(age>6*60*60*1000&&(!candidateRow||candidateRow.price==null)){
  return {state:'expired',reason:'信号窗口已过且当前候选池无对应行情'};
 }
 return {state:'triggered',reason:age<=10*60*1000?'信号刚触发，等待发送状态':'信号已触发，仍需核验推送回执'};
}

function pushProjection(state,rows,poolByCode,pushMeta,now){
 const signals=Array.isArray(state?.signals)?state.signals:[];
 const pushLast=pushMeta&&typeof pushMeta==='object'?pushMeta.pushLast:null;
 const pushGov=pushMeta&&typeof pushMeta==='object'?pushMeta.pushGov:null;
 const {historyByCode}=pushLogIndex(pushMeta&&typeof pushMeta==='object'?pushMeta.pushLog:[]);
 const items=[];
 const seenSignalCode=new Set();
 const signalsByCode=new Map();
 for(const sig of signals){
  const code=text(sig?.code);
  if(!isCode(code))continue;
  const grouped=signalsByCode.get(code)||[];
  grouped.push(sig);
  signalsByCode.set(code,grouped);
 }
 for(const [code,grouped] of signalsByCode){
  grouped.sort((a,b)=>(number(b?.ts)||0)-(number(a?.ts)||0));
  const sig=grouped[0]||null;
  if(!sig)continue;
  seenSignalCode.add(code);
  const row=poolByCode.get(code)||null;
  // A stock's earlier receipt cannot acknowledge a later signal. Keep it in
  // history, but require a non-future receipt after this trigger for its status.
  const signalAt=number(sig?.ts);
  const receipts=signalAt!==null&&signalAt>0&&signalAt<=now
   ?(historyByCode.get(code)||[]).filter(record=>record.ts>=signalAt&&record.ts<=now&&record.signalRefs.some(ref=>
     ref?.code===code&&ref?.type===sig.type&&ref?.ts===signalAt&&(!sig.signalId||ref.signalId===sig.signalId))):[];
  // Multiple channels describe one delivery attempt. A proven success cannot
  // be undone by another channel's later timeout or failure.
  const pushRecord=selectSignalReceipt(receipts);
  const quote=number(row?.price)!==null?row:sig;
  const signalValidity=signalAt===null||signalAt<=0||signalAt>now?'unknown'
   :now-signalAt>6*60*60*1000?'invalid':'active';
  const stage=stageOfSignal(sig,pushRecord,row,now);
  const conditions=observedConditions(sig,signalAt!==null&&signalAt<=now?signalAt:0,[
   ['probability','信号概率评分',number(sig?.riseProb)??number(sig?.prob),signalAt],
   ['main_pct','主力净占比',sig?.mainPct,signalAt]
  ],'state.signals');
  const stageInfo=stageMeta(stage.state);
  const signalHistory=grouped.map(entry=>({
   signalId:text(entry?.signalId||''),evidenceFingerprint:text(entry?.evidenceFingerprint||''),
   evidenceStatus:text(entry?.evidenceStatus||'unknown'),evidenceArchiveStatus:text(entry?.evidenceArchiveStatus||'unknown'),
   triggerAt:number(entry?.ts),
   triggerStrategy:text(entry?.type||'未标注策略'),
   strategyVersion:text(entry?.strategyVersion||''),
   conditionEvidence:recordedConditions(entry,number(entry?.ts)!==null&&entry.ts<=now?entry.ts:0),
   quoteAt:number(entry?.quoteAt),quoteSource:text(entry?.quoteSource||''),
   probability:number(entry?.riseProb)??number(entry?.prob),
   price:number(entry?.price),
   pct:number(entry?.pct),
   mainPct:number(entry?.mainPct),
   rawMessage:text(entry?.msg||'')
  }));
  items.push({
   id:text((sig?.type||'signal')+'-'+code+'-'+(sig?.ts||'')),
   scope:signalScopeOfCode(code),
   source:'state.signals',
   stage:stage.state,
   stageLabel:stageInfo.label,
   stageReason:stage.reason,
   stageOrder:stageInfo.order,
   code,
   name:text(sig?.name||row?.name||code),
   sector:text(sig?.sector||row?.sector||row?.industry||''),
   price:number(quote?.price),
   pct:number(quote?.pct),
   quoteAt:number(quote?.quoteAt),
   quoteSource:text(quote?.quoteSource||''),
   triggerStrategy:text(sig?.type||'未标注策略'),
   triggerAt:number(sig?.ts),
   pushAt:pushRecord&&pushRecord.ts!==null?pushRecord.ts:null,
   pushStatus:text(pushRecord?.status||''),
   deliveryStatus:pushRecord?.deliveryStatus||'unknown',
   pushChannel:text(pushRecord?.channel||''),
   pushNote:text(pushRecord?.note||''),
   rawMessage:text(sig?.msg||''),
    ...quoteMeasureFields(quote),
    volume:number(quote?.volume),
    amount:number(quote?.amount),
    turnover:number(quote?.turnover),
    mainInflow:number(quote?.mainInflow),
    mainPct:number(quote?.mainPct),
    dataSource:text(quote?.quoteSource||quote?.source||''),
    strategyVersion:text(sig?.strategyVersion||''),
    signalId:text(sig?.signalId||''),evidenceFingerprint:text(sig?.evidenceFingerprint||''),
    evidenceStatus:text(sig?.evidenceStatus||'unknown'),evidenceArchiveStatus:text(sig?.evidenceArchiveStatus||'unknown'),
    conditionCoverage:sig?.conditionCoverage&&typeof sig.conditionCoverage==='object'?sig.conditionCoverage:{status:'unknown',scope:'unknown',missing:[]},
    evidenceMissingReasons:Array.isArray(sig?.evidenceMissingReasons)?sig.evidenceMissingReasons.map(text):[],
    riskLevel:row?.bad===true?'high':'unknown',
    stopLossRule:text(sig?.stopLoss||'待验证'),
    invalidationRule:text(sig?.invalidWhen||'待验证'),
    signalValidity,
    signalHistory,
    duplicateSignalCount:grouped.length-new Set(grouped.map(entry=>text(entry?.type))).size,
    pushHistory:historyByCode.get(code)||[],
   conditions,
   conditionsSummary:conditionSummary(conditions),
   factorValues:row?.factorValues&&typeof row.factorValues==='object'?row.factorValues:{},
   factorEvidence:row?.factorEvidence&&typeof row.factorEvidence==='object'?row.factorEvidence:{},
   playbookAnalysis:row?.playbookAnalysis&&typeof row.playbookAnalysis==='object'?row.playbookAnalysis:null,
   focused:row?.focused===true
  });
 }

 // Historical stocks remain inspectable after leaving the current pools.
 const historyRows=[...historyByCode.keys()].filter(code=>!poolByCode.has(code)&&!seenSignalCode.has(code))
  .map(code=>({code,historyOnly:true}));
 for(const row of [...rows,...historyRows]){
  if(!isCode(row.code)||seenSignalCode.has(row.code))continue;
  const values=row.factorValues&&typeof row.factorValues==='object'?row.factorValues:{};
  const candidateConditions=row.historyOnly?[]:row.conditionEvidence;
  const stageInfo=stageMeta(row.historyOnly?'history':'candidate');
  items.push({
   id:(row.historyOnly?'history-':'candidate-')+row.code,
   scope:signalScopeOfCode(row.code),
   source:row.historyOnly?'pushlog':'candidate_pool',
   stage:row.historyOnly?'history':'candidate',
   stageLabel:stageInfo.label,
   stageReason:row.historyOnly?'仅有历史日志，缺少对应的触发和行情快照':'仅进入候选池，尚未触发推送信号',
   stageOrder:stageInfo.order,
   code:text(row.code),
   name:text(row.name||row.code),
   sector:text(row.sector||''),
   price:number(row.price),
   pct:number(row.pct),
   quoteAt:number(row.quoteAt),
   quoteSource:text(row.quoteSource||''),
   triggerStrategy:row.historyOnly?'历史推送（策略待核验）':'候选观察',
   triggerAt:null,
   pushAt:null,
   pushStatus:'',
   pushChannel:'',
   pushNote:'',
   rawMessage:'',
   ...quoteMeasureFields(row),
   volume:number(row?.volume),
   amount:number(row?.amount),
   turnover:number(row?.turnover),
   mainInflow:number(row?.mainInflow),
   mainPct:number(row?.mainPct),
   dataSource:text(row?.quoteSource||(row.historyOnly?'pushlog':'candidate_pool')),
   strategyVersion:text(row?.strategyVersion||''),
   riskLevel:row?.bad===true?'high':'unknown',
   stopLossRule:'待验证',
   invalidationRule:'待验证',
   signalValidity:'unknown',
   signalHistory:[],
   duplicateSignalCount:0,
   pushHistory:historyByCode.get(row.code)||[],
   conditions:candidateConditions,
   conditionsSummary:conditionSummary(candidateConditions),
   factorValues:values,
   factorEvidence:row.factorEvidence&&typeof row.factorEvidence==='object'?row.factorEvidence:{},
   playbookAnalysis:row.playbookAnalysis&&typeof row.playbookAnalysis==='object'?row.playbookAnalysis:null,
   focused:row.focused===true
  });
 }

 items.sort((a,b)=>(a.stageOrder-b.stageOrder)||((b.triggerAt||0)-(a.triggerAt||0))||((b.quoteAt||0)-(a.quoteAt||0))||String(a.code).localeCompare(String(b.code)));
 const counts={candidate:0,triggered:0,pending:0,sent:0,failed:0,expired:0,history:0,total:items.length};
 for(const x of items){
  if(Object.prototype.hasOwnProperty.call(counts,x.stage))counts[x.stage]++;
 }
 const emptyReason=!items.length?'当前未收录候选/触发信号，无法生成系统推送股票卡片':'';
 return {
  asOf:now,
  source:'state.signals + pushlog',
  channels:{
   stageNote:'候选池、信号触发、站内展示与外发送达状态分开记录',
   lastDispatch:pushLast&&typeof pushLast==='object'?{ret:pushLast.ret===true,sent:typeof pushLast.sent==='boolean'?pushLast.sent:null,t:number(pushLast.t),why:text(pushLast.why)}:null
  },
  throttle:pushGov&&typeof pushGov==='object'?{
   quota:number(pushGov.quota),used:number(pushGov.used),left:number(pushGov.left),
   dropped:number(pushGov.dropped),lowProb:number(pushGov.lowProb),throttled:number(pushGov.throttled)
  }:null,
  counts,
  emptyReason,
   appVersion:text(pushMeta?.appVersion||''),
   items
 };
}

// Display-only current observations from the existing original market feed.
const publishedAtFor=(state,now)=>Number.isSafeInteger(state?.stocksAt)&&state.stocksAt>0&&state.stocksAt<=now?state.stocksAt:null;
const snapshotVersionFor=state=>typeof state?.stocksVersion==='string'&&/^[a-f0-9]{64}$/.test(state.stocksVersion)?state.stocksVersion:null;
const emptyCardQuotes=Object.freeze({currentQuote:null,baseQuote:null});
function cardQuoteFields(row,q,publishedAt){
 // Keep the supplier's original bound across the display projection. No
 // provider payload, new quote timestamp or new permission leaves here.
 const {validUntil}=quoteConstraints(row);
 return {code:row.code,price:row.price,pct:quoteChangePercent(row),quoteAt:q.quoteAt,receivedAt:q.receivedAt,
   tradeDate:q.tradeDate,quoteSource:q.quoteSource,priceBasis:row.priceBasis??null,publishedAt,
   ...(validUntil!=null?{validUntil}:{}),
   canTrade:false,canNotify:false,verifiedLive:false};
}
function originalCardQuote(row,publishedAt,now){
 const q=quoteUseEligibility(row,now);
 if(q.missingReason!==null||q.quoteStatus!=='recent-unverified'||!q.canTrade&&!q.canNotify||
   !Number.isSafeInteger(q.receivedAt)||q.receivedAt>publishedAt||quoteConstraints(row).quoteAvailableAt>publishedAt||
   row.vendorQuoteAt!=null&&row.vendorQuoteAt!==row.quoteAt||row.quoteTimestamp!=null&&row.quoteTimestamp!==row.quoteAt||
   row.priceBasis!=null&&row.priceBasis!=='unadjusted')return null;
 return {...cardQuoteFields(row,q,publishedAt),quoteStatus:'recent-unverified'};
}
function baseCardQuote(row,publishedAt,now,session){
 const q=baseQuoteEligibility(row,now,publishedAt);
 if(!q.eligible||q.receivedAt>publishedAt||session&&session(q.tradeDate)!==true)return null;
 return {...cardQuoteFields(row,q,publishedAt),quoteStatus:'base-observation',quoteUse:'display-only',quoteAgeMs:q.ageMs};
}
function selectCardQuote(rows,project){
 let selected=null,until=Infinity;
 for(const row of rows){
  const q=project(row);
  if(!q)return null;
  if(q.validUntil!=null)until=Math.min(until,q.validUntil);
  if(!selected||q.receivedAt>selected.q.receivedAt||q.receivedAt===selected.q.receivedAt&&selected.q.pct===null&&q.pct!==null)
   selected={row,q};
 }
 if(selected&&until!==Infinity)selected.q.validUntil=until;
 return selected;
}
function currentCardQuotes(state,items,now,session=state.measureSession,priceOnly=false){
 const wanted=new Set(items.map(r=>r?.code).filter(isCode)),latest=new Map(),result=new Map();
 const publishedAt=publishedAtFor(state,now);
 // A current display quote belongs to the last published market batch, not
 // a future receipt already staged in memory during an asynchronous refresh.
 if(!publishedAt||!wanted.size)return result;
 for(const row of Array.isArray(state.stocks)?state.stocks:[]){
  if(!wanted.has(row?.code)||!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>publishedAt)continue;
  const old=latest.get(row.code);
  if(old&&row.quoteAt<old.at)continue;
  if(!old||row.quoteAt>old.at){latest.set(row.code,{at:row.quoteAt,rows:[row]});continue;}
  old.rows.push(row);
 }
 for(const [code,{rows}] of latest){
  if(rows.length>1&&rows.slice(1).some(comparisonWitnesses(rows[0],publishedAt)))continue;
  const current=selectCardQuote(rows,row=>originalCardQuote(row,publishedAt,now));
  const base=selectCardQuote(rows,row=>baseCardQuote(row,publishedAt,now,session));
  if(!current&&!base)continue;
  const baseQuote=base?{...quoteNumbers(base.row),...base.q,quoteRecordId:quoteRecordId(base.row)}:null;
  // A price lookup has no daily chart to measure. Preserve the same
  // provider percentage and receipt ID without deriving unused indicators.
  const fields=!current?null:priceOnly?
   {quoteRecordId:current.row===base?.row?baseQuote.quoteRecordId:quoteRecordId(current.row)}:
   stockMeasurements(current.row,state.klines?.get?.(code),{now,session});
  result.set(code,{currentQuote:current?{...current.q,...fields}:null,baseQuote});
 }
 return result;
}
// The owner's focus clock is independent of the 10-minute batch. Only
// decorate stocks already present in this publication. An explicit veto
// quarantines the older live price instead of reviving it as a fallback.
function withoutWithdrawnQuote(card,blocked){
 const base=card.baseQuote??card.currentQuote,stop=base&&blocked.get(base.code);
 if(!stop||stop.quoteAt!==base.quoteAt||stop.source!==base.quoteSource)return card;
 if(stop.validUntil!=null){
  const cap=q=>!q||q.quoteAt!==stop.quoteAt||q.quoteSource!==stop.source?q:
    stop.expired?null:{...q,validUntil:Math.min(q.validUntil??Infinity,stop.validUntil)};
  return {...card,baseQuote:cap(card.baseQuote),currentQuote:cap(card.currentQuote)};
 }
 const current=card.currentQuote;
 if(current&&(current.quoteAt>stop.through||current.quoteSource!==stop.source))return {...card,baseQuote:null};
 return {...card,...emptyCardQuotes,quoteReview:{code:base.code,status:'conflict',quoteAt:stop.through}};
}
// The public research projection may use a correction to retire a price.
// Only the authenticated dashboard may return the newer focus observation.
function applyDisplayTick(card,state,now,session,day,ownerFocus){
  // Outside continuous trading a current-only quote still obeys a veto.
  const code=card.code,base=card.baseQuote??card.currentQuote,tick=state.lastPx?.get?.(code),at=tick?.quoteAt;
  if(!isCode(code)||!base||base.code!==code||base.tradeDate!==day||card.tradeDate!==day||
     !Number.isSafeInteger(at)||at<base.quoteAt||at<card.quoteAt||at>now||
     !Number.isSafeInteger(tick.t)||tick.t<at||tick.t>now)return card;
  const veto=()=>({...card,...emptyCardQuotes,quoteReview:{code,status:'conflict',quoteAt:at}});
  if(tick.priceConflict||tick.incompleteWire)return veto();
  const wire=tick.wireQuote;
  if(!wire||wire.code!==code||wire.price!==tick.p||wire.quoteAt!==at||wire.receivedAt!==tick.receivedAt||
     wire.quoteSource!==tick.quoteSource||wire.currentPrice!=null&&wire.currentPrice!==wire.price||
     [wire.sourceAt,wire.currentQuoteAt].some(t=>t!=null&&t!==at))return veto();
  const row={...tick.display,...wire};
  if([row,tick].some(r=>negativeQuoteDeclaration(r)||declaredDelayedQuote(r)||snapshotSourceConflict(r))||
     at===card.quoteAt&&(card.price!=null&&row.price!==card.price||
       card.pct!=null&&quoteChangePercent(row)!=null&&card.pct!==row.pct))return veto();
  const limits=quoteConstraints(row);
  if(limits.evidenceStatus==='invalidated'||limits.quoteAvailableAt>tick.t)return veto();
  if(at===base.quoteAt){
   if(comparisonWitnesses(base,now)(row))return veto();
   if(limits.validUntil==null)return card;
   // A repeated print can shorten a publication, never renew it. Keep
   // the selected record and its measurements detached from this read.
   const bounded=q=>{
    if(!q)return null;
    const validUntil=Math.min(q.validUntil??Infinity,limits.validUntil);
    return validUntil<now?null:{...q,validUntil};
   };
   return {...card,baseQuote:bounded(card.baseQuote),currentQuote:bounded(card.currentQuote)};
  }
  // Once the newer print expires, the independent base may still be
  // shown as a ten-minute observation. It is no longer the newest tick.
  if(!ownerFocus||!card.baseQuote||limits.validUntil<now)return {...card,currentQuote:null};
  const q=originalCardQuote(row,tick.t,now);
  if(!q||card.currentSourceConfirmed===false||wire.priceBasis!=='unadjusted'||wire.canTrade!==true||
     !baseQuoteEligibility(row,now).eligible||!quoteUseEligibility({...row,...tick},now).canNotify)return card;
  return {...card,currentQuote:{...q,...stockMeasurements(row,state.klines?.get?.(code),{now,session}),quoteUse:'display-only',focus:true}};
}
function projectDashboardFocus(dashboard,state,now,session,edit=false){
 // Never carry the editor-only withdrawal list across reads or snapshots.
 if(dashboard&&Object.hasOwn(dashboard,'withdrawnQuoteRecordIds')){
  dashboard={...dashboard};
  delete dashboard.withdrawnQuoteRecordIds;
 }
 const day=aShareCalendarDate(now);
 if(!dashboard||dashboard.trading!==true||dashboard.marketFrozen||dashboard.isSnapshot||dashboard.snapshotRetained||
    !Array.isArray(dashboard.rows)||!dashboard.snapshotVersion||dashboard.snapshotVersion!==snapshotVersionFor(state)||
    !dashboard.observedAt||dashboard.observedAt!==publishedAtFor(state,now)||aShareCalendarDate(dashboard.observedAt)!==day||
    session?.(day)!==true)return dashboard;
 const rows=dashboard.rows.map(card=>applyDisplayTick(card,state,now,session,day,true));
 const blocked=publicationDenials(state,now,true);
 if(!blocked.size)return {...dashboard,rows};
 const result={...dashboard,rows:rows.map(r=>withoutWithdrawnQuote(r,blocked))};
 if(edit!==true||dashboard.locked||dashboard.needAuth||dashboard.ok===false||dashboard.error)return result;
 // A pool may contain stocks outside this dashboard. Retire only the
 // existing public receipt for an exact same-source, same-tick withdrawal.
 const outside=new Set();
 for(const [code,stop] of blocked)if(stop.expired!==false)outside.add(code);
 for(const row of rows)outside.delete(row.code);
 if(!outside.size)return result;
 const ids=[];
 for(const [code,pair] of currentCardQuotes(state,Array.from(outside,code=>({code})),now,session)){
  const q=pair.currentQuote??pair.baseQuote,stop=blocked.get(code);
  if(q?.quoteRecordId&&q.quoteSource===stop.source&&q.quoteAt===stop.quoteAt&&q.quoteAt===stop.through)
   ids.push(q.quoteRecordId);
 }
 if(ids.length)result.withdrawnQuoteRecordIds=ids;
 return result;
}
function candidatePrice(c,now,currentQuotes){
   const observation=quoteObservationView(c,now);
   // Keep the original row available for inspection, but do not count a
   // withdrawn observation as an active watch. A risk veto alone is not a withdrawal.
   const invalid=c.currentSourceConfirmed===false||observation.quoteStatus==='future'||
     ['conflicting-quote-evidence','observation-only-source','future-original-time','invalid-reception-time'].includes(observation.missingReason);
   return {...observation,...(invalid?{currentSourceConfirmed:false}:{}),priceBasis:recordedPriceBasis(c),...(currentQuotes.get(c.code)||emptyCardQuotes),code:text(c.code),name:text(c.name),price:number(c.price),pct:quoteChangePercent(c)};
}
// Share the C03 veto and exact wire with owner-only current security reads.
// Limit this lookup to a single already-published candidate.
function detailFocusRow(state,display,code,now,session){
 const pool=display.state?.candidatePool?.filter(row=>row?.code===code);
 if(pool?.length!==1)return null;
 const prices=currentCardQuotes(display.state,pool,now,session);
 const dashboard={...display.meta,snapshotVersion:snapshotVersionFor(display.state),
   observedAt:publishedAtFor(display.state,now),rows:[candidatePrice(pool[0],now,prices)]};
 const card=projectDashboardFocus(dashboard,state,now,session).rows[0];
 if(card.quoteReview?.status==='conflict')return {code,quoteAt:card.quoteReview.quoteAt,sourceConflict:true};
 if(!card.currentQuote?.focus)return null;
 const tick=state.lastPx.get(code);
 return {...tick.display,...tick.wireQuote};
}
// Reuse the dashboard's same-tick vetoes and independent base/focus
// lifetimes. Never project a provider payload, history or private watch.
function ownerDisplayPair(rows,publishedAt,lastPx,now,day){
 const code=rows[0].code,session=value=>value===day;
 const state={stocks:rows,stocksAt:publishedAt,lastPx};
 const pair=currentCardQuotes(state,[{code}],now,session,true).get(code);
 if(!pair)return emptyCardQuotes;
 // Only the monitor's exact public receipts enter rows. lastPx can veto
 // them, but an unrelated holding-only tick cannot supply a new price.
 const card=applyDisplayTick({code,tradeDate:day,...pair},state,now,session,day,false);
 return withoutWithdrawnQuote(card,publicationDenials(state,now,true));
}
// Decorate only already-returned public research rows. Scan output, archives,
// policy use, private cards and the complete market universe are untouched.
function projectMarketCardQuotes(kind,value,state,now=Date.now()){
 const items=value?.items,publishedAt=publishedAtFor(state,now),snapshotVersion=snapshotVersionFor(state);
 if(!['quant','auction','intraday'].includes(kind)||!publishedAt||!snapshotVersion||!Array.isArray(items)||!items.length||items.length>50||
    value.locked||value.needAuth||value.ok===false||value.error||value.marketFrozen||value.snapshotRetained||
    value.status!=null&&value.status!=='ready')return value;
 const quotes=currentCardQuotes(state,items,now),blocked=publicationDenials(state,now,true),day=aShareCalendarDate(now);
 return {...value,items:items.map(row=>{
  if(!isCode(row?.code))return row;
  const published=quotes.get(row.code)||emptyCardQuotes;
  const limited=applyDisplayTick({code:row.code,tradeDate:day,...published},state,now,state.measureSession,day,false);
  const {currentQuote,baseQuote}=withoutWithdrawnQuote(limited,blocked);
  return {...row,currentCardObservation:{publishedAt,snapshotVersion,quote:currentQuote,baseQuote}};
 })};
}
function recordedPriceBasis(row){
 const declared=['priceBasis','adjust','adjustment'].filter(k=>row?.[k]!=null).map(k=>row[k]);
 if(row?.priceAdjustment!=null)declared.push(typeof row.priceAdjustment==='object'?row.priceAdjustment.mode:row.priceAdjustment);
 if(!declared.length)return null;
 return declared.every(v=>['unadjusted','qfq','hfq'].includes(v)&&v===declared[0])?declared[0]:'unknown';
}
// A restored snapshot can bypass the session feed's per-code book.
// Check the entire batch before limiting the display to four cells.
function dashboardIndices(rows){
 const unique=new Map();
 for(const row of rows||[]){
  if(!row)continue;
  const prior=unique.get(row.code);
  if(prior===null)continue;
  if(prior&&['name','price','pct','quoteAt','quoteSource','tradeDate'].some(k=>prior[k]!==row[k])){
   unique.set(row.code,null);
  }else unique.set(row.code,prior?boundedIndexObservation(prior,row):row);
 }
 return [...unique.values()].filter(Boolean).slice(0,4);
}
function dashboardView(state,mood=null,now=Date.now(),meta={}){
 const riskEvidence=require('./risk-evidence-view').riskEvidenceView(state,now);
 const pending=state.candidateDisplay?.pending===true;
 // These rows also carry independent current quotes and rule membership.
 // Pending selection invalidates the counts, never the underlying observations.
 const pool=Array.isArray(state.candidatePool)?state.candidatePool.filter(Boolean):[];
 const observed=Number.isSafeInteger(state.stocksAt)&&state.stocksAt>0&&state.stocksAt<=now;
 const selected=observed&&!pending;
 const fourteenCodes=new Set((state.myrules?.items||[]).filter(Boolean).map(x=>x.code));
 const sectorCounts=new Map(Object.entries(state.ztBySector||{}).map(([name,list])=>[name,Array.isArray(list)?list.length:0]));
 const currentQuotes=currentCardQuotes(state,pool,now,meta.measureSession);
 const rows=pool.map(c=>{
   const card=candidatePrice(c,now,currentQuotes);
   const invalid=card.currentSourceConfirmed===false;
   return {...card,score:number(c.score),
   ...quoteMeasureFields(c),
   // Retain the snapshot's own validated total valuation on the candidate.
   // currentQuotes may be newer and is not the source of this evidence.
   ...(!invalid&&c.mktcapUnit==='CNY'&&number(c.mktcap)>0&&c.mktcapConflict!==true&&
     !(c.floatCap>c.mktcap)&&(c.totalCap==null||c.totalCap===c.mktcap)&&baseQuoteEligibility(c,now).eligible?
     {mktcap:c.mktcap,mktcapUnit:'CNY'}:{}),
   volume:number(c.volume),amount:number(c.amount),turnover:number(c.turnover),mainInflow:number(c.mainInflow),mainPct:number(c.mainPct),
   blocked:['excluded','blocked','riskBlocked','riskWarning','isST','halt','suspended','synthetic','simulated','fixture','mock','blacklisted','buyHeld','bad'].some(key=>c[key]===true)||
     !!c.heldRecord||c.tradable===false||c.selectionEvidenceStatus==='incomplete'||c.canOpen===false||c.cap==='空仓'||c.currentSourceConfirmed===false||c.decisionReview?.action==='sell',
   strategyVersion:text(c.strategyVersion||''),
   conditionEvidence:observedConditions(c,now,[['candidate_score','候选评分',c.score,c.quoteAt]],'candidate_pool'),
   sector:text(c.sector||c.industry||''),
   fourteen:fourteenCodes.has(c.code),focused:!invalid&&(c.focused===true||c.focused===1),signals:Array.isArray(c.paths)?c.paths.filter(x=>typeof x==='string').slice(0,5):[],
   explanation:Array.isArray(c.pathWhy)?c.pathWhy.filter(x=>typeof x==='string').slice(0,5):typeof c.pathWhy==='string'?[c.pathWhy]:(c.paths||[]).map(name=>c.pathWhy?.[name]).filter(x=>typeof x==='string').slice(0,5),
   news:riskEvidence.news.filter(n=>n.codes.includes(c.code)).slice(0,6),
   issuerEvidence:linkIssuerEvents({symbol:c.code,now,announcements:riskEvidence.news.filter(n=>n.codes.includes(c.code))}),
   probabilityLabel:riskEvidence.probabilityLabel,bad:!!state.news?.badCodes?.has?.(c.code),bazi:c.bazi?{score:number(c.bazi.total),verdict:text(c.bazi.verdict),line:text(c.bazi.line)}:null,
   factorValues:factorValuesOf(c),factorEvidence:c.factorEvidence&&typeof c.factorEvidence==='object'?c.factorEvidence:{},
   playbookAnalysis:c.playbookAnalysis&&Array.isArray(c.playbookAnalysis.playbooks)?c.playbookAnalysis:evaluatePlaybooks(c)};
 });
 // Preserve every candidate and its independent quote for audit. Only count a
 // code once, and never let a later copy repair an ambiguous membership.
 const focusRows=new Map(),disputedFocus=new Set();
 for(const row of rows){
  const first=focusRows.get(row.code);
  if(!first)focusRows.set(row.code,row);
  else if((first.focused||row.focused)&&!isDeepStrictEqual(first,row))disputedFocus.add(row.code);
 }
 for(const row of rows)if(row.focused&&(!isCode(row.code)||disputedFocus.has(row.code)))row.focused=false;
 const focused=[...focusRows.values()].filter(row=>row.focused).length;
 const knownNoFocus=pool.length>0&&focusRows.size===pool.length&&pool.every((candidate,i)=>
   isCode(candidate.code)&&rows[i].currentSourceConfirmed!==false&&(candidate.focused===false||candidate.focused===0));
 const poolByCode=new Map(rows.filter(x=>isCode(x.code)).map(x=>[x.code,x]));
 const pushes=pushProjection(state,rows,poolByCode,meta,now);
 const up=number(mood?.upN),down=number(mood?.downN),flat=number(mood?.flatN);
 const total=publishedBreadthCount(mood,observed?state.stocksAt:null,snapshotVersionFor(state));
 const rules=state.myrules;
 return {sixPhotoBackups:require('./six-photo-backups').readSixPhotoBank(process.env.V6_SIX_PHOTO_FILE),publicQuoteProbe:require('./public-quote-probe').readPublicQuoteProbe(process.env.V6_PUBLIC_QUOTE_PROBE_FILE),parallelMarket:require('./parallel-market').readParallelMarket(process.env.V6_PARALLEL_MARKET_FILE),riskEvidence,schemaVersion:1,observedAt:observed?state.stocksAt:null,indexObservedAt:number(state.idxRt?.at),
   snapshotVersion:snapshotVersionFor(state),
   source:'现有行情快照 · 未完成供应商认证',verifiedLive:false,
   // Legacy receipts without a constituent list retain only their own verified counts.
   ...(Array.isArray(state.stocks)?{baseBreadth:displayBreadth(state,now,meta.measureSession)}:{}),
   indices:dashboardIndices(state.idxRt?.items).map(x=>({...quoteObservationView(x,now),validUntil:quoteConstraints(x).validUntil,code:text(x.code),name:text(x.name),price:number(x.price),pct:number(x.pct),
     turnoverAmountYuan:Number.isSafeInteger(x.turnoverAmountYuan)&&x.turnoverAmountYuan>0?x.turnoverAmountYuan:null})),
   mood:{turnoverSample:observed&&mood?.turnoverSample?{...mood.turnoverSample,observedAt:number(mood?.snapAt)||number(state.stocksAt)}:null,label:text(mood?.mood),advice:text(mood?.advice),note:text(mood?.why||mood?.note),verdict:text(mood?.verdict),why:text(mood?.why),avgPct:number(mood?.avgPct),medPct:number(mood?.medPct),mktFlow:number(mood?.mktFlow),dtSrc:text(mood?.dtSrc||''),upN:up,downN:down,flatN:flat,ztN:number(mood?.ztN),dtN:number(mood?.dtN),upRatio:total?100*up/total:null,
    scope:{market:'已采集有效报价样本',sample:total||null,snapAt:number(mood?.snapAt),method:'已核验国内输入，原涨跌比/资金相对权重',quality:mood?.breadthQuality||null,dtSource:text(mood?.dtSrc||''),idxAt:number(mood?.idxAt)||number(state?.idxRt?.at)}},
   sectors:(Array.isArray(state.sectors)?state.sectors:[]).slice(0,40).map(s=>({name:text(s?.name),pct:number(s?.pct),mainInflow:number(s?.mainInflow),fundsQuality:fundsObservationView(s,now),ztCount:sectorCounts.has(s?.name)?sectorCounts.get(s?.name):null})),
   ...(state.candidateDisplay?{candidateDisplay:state.candidateDisplay}:{}),
   counts:{candidates:selected?pool.length:null,focused:selected&&(focused||knownNoFocus)?focused:null,signals:observed&&Array.isArray(state.signals)?state.signals.length:null,risk:selected?rows.filter(x=>x.bad).length:null},
   strategies:[{id:'fourteen',label:'十四条选股',count:rules?.date?number(rules.count):null,note:rules?.date?text(rules.date):'尚无独立证据'},
    {id:'bazi',label:'八字口诀',count:selected?rows.filter(x=>x.bazi).length:null,note:'候选池已评估数'},
    {id:'gpt',label:'GPT 五策略',count:null,note:'请在研究台独立验证'},
    {id:'python',label:'Python 三轮',count:null,note:'需原生执行证据'}],
   factorCatalog:FACTOR_CATALOG,
   pushes,
   rows};
}
module.exports={dashboardView,projectMarketCardQuotes,projectDashboardFocus,detailFocusRow,ownerDisplayPair};
