'use strict';
/** Point-in-time checks for existing read-only market research. Declared
 * timestamps can establish consistency, never provider authenticity. */
const {aShareCalendarDate}=require('./a-share-calendar');
const {negativeQuoteDeclaration,declaredDelayedQuote,QUOTE_NOTIFY_MAX_AGE_MS}=require('./quote-observation-view');
const MIN=Date.UTC(1990,0,1),MAX=Date.UTC(2100,0,1);
function researchInstant(value){
 let t=value;
 if(value instanceof Date)t=value.getTime();
 else if(typeof value==='string'){
  const m=/^(\d{4}-\d{2}-\d{2})T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.exec(value);
  if(!m)return null;
  const day=Date.parse(m[1]+'T00:00:00Z');
  if(!Number.isFinite(day)||new Date(day).toISOString().slice(0,10)!==m[1])return null;
  t=Date.parse(value);
 }
 return Number.isSafeInteger(t)&&t>=MIN&&t<MAX?t:null;
}
const declared=(x,k)=>x?.[k]!==undefined&&x[k]!==null;
// Check only declared identifiers of the same kind. A strategy revision,
// source name or candidate ID is not a market batch identifier. Missing IDs
// remain unverified and cannot override another row's explicit contradiction.
const dayFields=['day','date','tradeDate','sourceTradeDate','poolDay','snapshotDay','scoreDate','quoteDate'];
const batchFields=[['batchId'],['snapshotId'],['snapshotVersion','stockSnapshotVersion','stocksVersion'],['rosterHash','rosterSha256']];
function sameResearchDay(row,day){
 return dayFields.every(k=>!declared(row,k)||row[k]===day||
  typeof row[k]==='string'&&typeof day==='string'&&row[k]===day.replaceAll('-',''));
}
function researchBatch(){
 const ids=new Map();
 const accept=row=>{
  for(const group of batchFields)for(const key of group){
   if(!declared(row,key))continue;
   const value=row[key];
   if(!(typeof value==='string'&&value.trim()||Number.isSafeInteger(value))||
      ids.has(group)&&ids.get(group)!==value)return false;
   ids.set(group,value);
  }
  return true;
 };
 return row=>accept(row)&&(!row?.quality||accept(row.quality))&&(!row?.feed||accept(row.feed));
}
const sameResearchBatch=(...rows)=>rows.every(researchBatch());
function invalidResearchDeclaration(row,cutoff){
 if(negativeQuoteDeclaration(row)||declaredDelayedQuote(row)||
    ['withdrawn','retracted','revoked','expired','invalidated','superseded','conflict','sourceConflict',
     'quoteSourceConflict','quoteConflict','readOnlyBackup','imported'].some(k=>declared(row,k)&&row[k]!==false))return true;
 for(const key of ['validUntil','expiresAt'])if(declared(row,key)){
  const t=researchInstant(row[key]);
  if(t===null||t<cutoff)return true;
 }
 return false;
}
// Supplementary quality and feed receipts are vetoes, never a substitute
// for a missing primary fact. Check them before projecting the source row.
function validResearchContext(row,day,cutoff,{primary=true}={}){
 const code=row?.code??row?.symbol;
 for(const record of [row,row?.quality,row?.feed]){
  if(record==null||typeof record!=='object')continue;
  if(!sameResearchDay(record,day)||
     (primary||record!==row)&&invalidResearchDeclaration(record,cutoff))return false;
  if(code!=null&&['code','symbol'].some(k=>declared(record,k)&&String(record[k])!==String(code)))return false;
  // The market capture has its own inter-field chronology below. Candidate
  // facts and scan evidence must already be known when originally published.
  const keys=primary||record!==row?
   ['asOf','observedAt','receivedAt','firstKnownAt','knownAt','availableAt','recordedAt','retrievedAt']:
   ['firstKnownAt','availableAt','recordedAt'];
  for(const key of keys){
   if(!declared(record,key))continue;
   const t=researchInstant(record[key]);
   if(t===null||t>cutoff||aShareCalendarDate(t)!==day)return false;
  }
  if(declared(record,'firstKnownAt')&&declared(record,'knownAt')&&
     researchInstant(record.firstKnownAt)>researchInstant(record.knownAt))return false;
 }
 return true;
}
function researchCandidateAligned(row,stock,snapshot,cutoff,{scores,publication}={}){
 const day=snapshot?.date;
 if(!row||publication&&publication.status!=='matched'||publication?.invalidCodes?.has(String(row.code??row.symbol??''))||
    !validResearchContext(row,day,publication?.finishedAt??cutoff)||
    !sameResearchDay(stock,day)||!sameResearchDay(snapshot,day)||!sameResearchDay(publication,day)||
    !sameResearchBatch(row,stock,snapshot,scores,publication)||invalidResearchDeclaration(row,cutoff))return false;
 // A new public-market fetch can be later than the scan. Its receipt cannot
 // replace a declared old or future candidate clock, or repair crossed clocks.
 const limit=publication?.finishedAt??cutoff;
 let previous,quote;
 for(const key of ['quoteAt','vendorQuoteAt','quoteTimestamp','asOf','observedAt','receivedAt','knownAt','availableAt']){
  if(!declared(row,key))continue;
  const t=researchInstant(row[key]);
  if(t===null||researchInstant(limit)===null||t>limit||aShareCalendarDate(t)!==day||t<previous)return false;
  if(key==='quoteAt'||key==='vendorQuoteAt'||key==='quoteTimestamp'){
   if(quote!==undefined&&quote!==t||cutoff-t>QUOTE_NOTIFY_MAX_AGE_MS)return false;
   quote=t;
  }
  previous=t;
 }
 if(declared(row,'asOf')&&declared(snapshot,'asOf')&&researchInstant(row.asOf)!==researchInstant(snapshot.asOf))return false;
 if(quote!==undefined&&declared(stock,'vendorQuoteAt')&&
    (quote!==stock.vendorQuoteAt||declared(stock,'latestPrice')&&declared(row,'price')&&row.price!==stock.latestPrice||
     declared(row,'pct')&&declared(stock,'pctChange')&&row.pct!==stock.pctChange))return false;
 return true;
}
function assessObservedTiming(snapshot,scores,cutoff){
 const base={status:'unknown',decisionAt:cutoff,marketAsOf:null,scoreAsOf:null,
  providerTimeCount:0,providerTimeCoverage:null,certified:false,canTrade:false};
 const fail=reason=>({...base,status:'blocked',reason});
 if(researchInstant(cutoff)===null)return fail('研究决策时钟无效');
 const day=snapshot.date;
 const parse=(record,keys,label)=>{
  const out={};
  for(const key of keys){
   if(!declared(record,key))continue;
   const t=researchInstant(record[key]);
   if(t===null||t>cutoff)throw Error(label+'.'+key+' 无效或晚于决策截点');
   out[key]=t;
  }
  return out;
 };
 const ordered=(a,b,label)=>{
  if(a!==undefined&&b!==undefined&&a>b)throw Error(label+' 时序倒置');
 };
 const onDay=(t,label)=>{
  if(t!==undefined&&aShareCalendarDate(t)!==day)throw Error(label+' 与市场日期不一致');
 };
 const observed=['asOf','observedAt','receivedAt','knownAt'];
 const chronology=(v,label)=>{
  // A missing intermediate stamp does not excuse a reversed known pair.
  for(let i=0;i<observed.length;i++)for(let j=i+1;j<observed.length;j++)
   ordered(v[observed[i]],v[observed[j]],label);
  onDay(v.asOf,label+'.asOf');
  for(const k of observed.slice(1))if(v[k]!==undefined&&aShareCalendarDate(v[k])<day)
   throw Error(label+'.'+k+' 早于市场日期');
 };
 try{
  const inBatch=researchBatch();
  if(!validResearchContext(snapshot,day,cutoff,{primary:false})||!inBatch(snapshot))throw Error('快照内部交易日、批次或来源声明不一致');
  if(!sameResearchDay(scores,day)||!inBatch(scores))throw Error('独立评分内部日期或批次与市场快照不一致');
  if(!validResearchContext(scores,day,cutoff))throw Error('独立评分已失效或存在冲突');
  const m=parse(snapshot,[...observed,'startedAt','retrievedAt'],'snapshot');
  const s=parse(scores,[...observed,'retrievedAt','availableAt'],'scores');
  onDay(s.retrievedAt,'评分接收');onDay(s.availableAt,'评分可用');
  ordered(s.observedAt,s.retrievedAt,'评分观察与接收');
  ordered(s.asOf,s.retrievedAt,'评分数据与接收');
  ordered(s.retrievedAt,s.receivedAt,'评分接收');
  ordered(s.retrievedAt,s.knownAt,'评分可知');
  chronology(m,'snapshot');chronology(s,'scores');
  onDay(m.startedAt,'snapshot.startedAt');
  if(m.startedAt!==undefined)onDay(m.retrievedAt,'snapshot.retrievedAt');
  if(m.retrievedAt!==undefined&&aShareCalendarDate(m.retrievedAt)<day)throw Error('快照接收早于市场日期');
  ordered(m.startedAt,m.retrievedAt,'快照采样');
  if(m.startedAt!==undefined&&m.retrievedAt!==undefined&&m.retrievedAt-m.startedAt>120000)
   throw Error('快照采样超过原两分钟上限');
  if(declared(snapshot,'samplingDurationMs')){
   const duration=snapshot.samplingDurationMs;
   if(!Number.isSafeInteger(duration)||duration<0||duration>120000||
    (m.startedAt!==undefined&&m.retrievedAt!==undefined&&duration!==m.retrievedAt-m.startedAt))
    throw Error('声明采样跨度与原时点不一致');
  }
  ordered(m.asOf,m.retrievedAt,'快照数据与接收');
  ordered(m.observedAt,m.retrievedAt,'快照观察与接收');
  ordered(m.retrievedAt,m.receivedAt,'快照接收');
  ordered(m.retrievedAt,m.knownAt,'快照可知');
  if(m.asOf!==undefined&&s.asOf!==undefined&&m.asOf!==s.asOf)
   throw Error('市场快照与独立评分的数据截点不一致');
  if(m.asOf===undefined&&s.asOf!==undefined){
   ordered(m.startedAt,s.asOf,'评分与快照采样');
   ordered(s.asOf,m.observedAt,'评分与快照观察');
   ordered(s.asOf,m.retrievedAt,'评分与快照采样');
  }
  const sourceCutoff=m.asOf??m.observedAt??m.retrievedAt??cutoff;
  let count=0;
  for(const row of snapshot.stocks){
   if(!validResearchContext(row,day,cutoff,{primary:false})||!inBatch(row))throw Error('逐股报价交易日、批次或来源声明与市场快照不一致');
   // f124 was normalized upstream to epoch milliseconds. Other timestamp
   // representations are not legal for this provider-specific field.
   if(declared(row,'vendorQuoteAt')&&(!Number.isSafeInteger(row.vendorQuoteAt)||row.vendorQuoteAt<946684800000))
    throw Error('原始供应商报价时点不是合法毫秒值');
   const r=parse(row,[...observed,'vendorQuoteAt'],'stock');
   chronology(r,'stock');
   onDay(r.vendorQuoteAt,'原始报价');
   ordered(r.vendorQuoteAt,r.asOf,'原始报价与逐股截点');
   ordered(r.vendorQuoteAt,r.observedAt,'原始报价与观察');
   ordered(r.vendorQuoteAt,r.receivedAt,'原始报价与接收');
   ordered(r.vendorQuoteAt,r.knownAt,'原始报价与可知');
   ordered(r.vendorQuoteAt,sourceCutoff,'原始报价与市场截点');
   ordered(r.asOf,sourceCutoff,'逐股与市场截点');
   ordered(r.observedAt,m.retrievedAt,'逐股观察与快照接收');
   ordered(r.receivedAt,m.retrievedAt,'逐股接收与快照接收');
   ordered(r.knownAt,m.knownAt??m.retrievedAt,'逐股可知与快照可知');
   if(r.vendorQuoteAt!==undefined&&row?.suspended!==true&&typeof row?.pctChange==='number'&&Number.isFinite(row.pctChange)&&row.pctChange>=-100&&row.pctChange<=100&&/^\d{6}$/.test(String(row.code??row.symbol??'')))count++;
  }
  const aligned=m.asOf!==undefined&&m.asOf===s.asOf&&m.observedAt!==undefined&&
   (m.knownAt!==undefined||m.retrievedAt!==undefined)&&s.observedAt!==undefined&&s.knownAt!==undefined;
  return {...base,status:aligned?'declared-aligned':'unknown',marketAsOf:m.asOf??null,
   scoreAsOf:s.asOf??null,providerTimeCount:count,providerTimeCoverage:count/snapshot.universeSize,
   reason:aligned?'声明的截点一致，仍未经数据来源认证':'缺少完整的观察、可知或统一截点；仅保留旧研究分类'};
 }catch(e){return fail(e.message);}
}

/**
 * Intraday response-chain projection (15.a/15.b/18.a). Each event carries
 * the actual clocks of risk detection, data update, strategy response and
 * notification; segment delays are reported only where both endpoints are
 * present and ordered. A missing segment is unknown, never zero, and a
 * reversed clock invalidates that event instead of producing a negative
 * delay. State sequences are counted for rapid changes/reversals
 * descriptively; no latency budget is invented here (budgets belong to the
 * owning C/A contract).
 */
const CHAIN_STAGES=['eventAt','detectedAt','dataUpdatedAt','strategyRespondedAt','notifiedAt'];
function projectIntradayResponseChain(events,{asOf=null}={}){
 const base={mode:'intraday-response-chain-v1',status:'unknown',events:[],
  segmentSummary:{},stateChanges:null,acceptanceClaimed:false,canTrade:false,
  canNotify:false,reason:null};
 if(!Array.isArray(events)||!events.length||events.length>10000)
  return {...base,reason:'events-required'};
 const cutoff=asOf===null?null:researchInstant(asOf);
 if(asOf!==null&&cutoff===null)return {...base,reason:'invalid-asof'};
 const out=[],segments={};
 for(let i=1;i<CHAIN_STAGES.length;i++)
  segments[CHAIN_STAGES[i-1]+'->'+CHAIN_STAGES[i]]=[];
 const seen=new Set();let stateChanges=0,reversals=0,stateKnown=0;
 for(const e of events){
  if(!e||typeof e.eventId!=='string'||!e.eventId||e.eventId.length>128||seen.has(e.eventId))
   return {...base,reason:'invalid-or-duplicate-event-id'};
  seen.add(e.eventId);
  const stamps={};let invalid=false;
  for(const k of CHAIN_STAGES){
   if(e[k]===undefined||e[k]===null){stamps[k]=null;continue;}
   const t=researchInstant(e[k]);
   if(t===null||(cutoff!==null&&t>cutoff))invalid=true;else stamps[k]=t;
  }
  const present=CHAIN_STAGES.filter(k=>stamps[k]!==null);
  for(let i=1;i<present.length;i++)
   if(stamps[present[i]]<stamps[present[i-1]])invalid=true;
  const delays={};
  for(let i=1;i<CHAIN_STAGES.length;i++){
   const a=stamps[CHAIN_STAGES[i-1]],b=stamps[CHAIN_STAGES[i]],key=CHAIN_STAGES[i-1]+'->'+CHAIN_STAGES[i];
   delays[key]=!invalid&&a!==null&&b!==null?b-a:null;
   if(delays[key]!==null)segments[key].push(delays[key]);
  }
  let changes=null,rev=null;
  if(!invalid&&Array.isArray(e.stateSequence)&&e.stateSequence.length&&e.stateSequence.length<=1000&&
     e.stateSequence.every(s=>typeof s==='string'&&s.length>0&&s.length<=64)){
   changes=0;rev=0;stateKnown++;
   for(let i=1;i<e.stateSequence.length;i++)
    if(e.stateSequence[i]!==e.stateSequence[i-1])changes++;
   for(let i=2;i<e.stateSequence.length;i++)
    if(e.stateSequence[i]===e.stateSequence[i-2]&&e.stateSequence[i]!==e.stateSequence[i-1])rev++;
   stateChanges+=changes;reversals+=rev;
  }
  out.push({eventId:e.eventId,stamps,delaysMs:delays,
   complete:!invalid&&present.length===CHAIN_STAGES.length,
   status:invalid?'invalid-clock-order-or-future':
    present.length===CHAIN_STAGES.length?'complete-chain':'partial-chain-unknown-segments',
   stateChanges:changes,stateReversals:rev});
 }
 const segmentSummary=Object.fromEntries(Object.entries(segments).map(([k,xs])=>{
  if(!xs.length)return[k,{count:0,medianMs:null,maxMs:null}];
  const sorted=[...xs].sort((a,b)=>a-b);
  return[k,{count:xs.length,
   medianMs:sorted[Math.floor((sorted.length-1)/2)],maxMs:sorted.at(-1)}];
 }));
 return {...base,status:out.some(e=>e.status!=='invalid-clock-order-or-future')?
   'descriptive-unverified':'unknown',
  events:out,segmentSummary,
  stateChanges:stateKnown?{eventsWithState:stateKnown,totalChanges:stateChanges,
   totalReversals:reversals}:null,
  note:'分段延迟仅在两端时钟齐全且有序时报告；缺段为未知不补零，延迟预算归C/A合同'};
}
module.exports={researchInstant,sameResearchDay,sameResearchBatch,validResearchContext,invalidResearchDeclaration,researchCandidateAligned,assessObservedTiming,projectIntradayResponseChain};
