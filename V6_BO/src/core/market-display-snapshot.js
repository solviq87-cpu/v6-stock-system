'use strict';
// Display recovery is deliberately separate from S and every execution/price store.
const fs = require('node:fs');
const path = require('node:path');
const MARKET_FIELDS = ['stocksAt','idxRt','candidatePool','sectors','sectorsAt','sectorsDay','sectorsInd',
  'ztPool','ztReviewPool','ztReviewPoolMeta','ztDay','ztDayProbed','ztBySector','ztTopics','ztTopicSrc','ztNameClans','ztReasonHit','auction',
  'preselect','poolBasis','mainline','bigMoney','abMove','extLink','global','external','ztPre','ztPreBasis',
  'trendScan','trendScanBasis','steadyUp','steadyUpBasis','trendPool','trendRej','smallyang','myrules','buzhang','pre',
  'nextplan','idxDisc','ztNameClanScans','ztExcluded'];
const ARRAY_FIELDS=new Set(['candidatePool','sectors','sectorsInd','ztPool','ztReviewPool','ztTopics','ztNameClans','global','ztPre','trendScan','steadyUp','trendPool']);
const dense=value=>Array.isArray(value)&&Array.from(value,(v,i)=>Object.hasOwn(value,i)).every(Boolean);
const validField=(key,value)=>ARRAY_FIELDS.has(key)?dense(value):key==='stocksAt'||key==='sectorsAt'?typeof value==='number'&&Number.isFinite(value)&&value>0:key==='idxRt'?!!value&&dense(value.items):true;
const forbidden = /secret|token|password|credential|cookie|account|cash|balance|holding|webhook|private/i;
const denied=new Set(['canTrade','canNotify','verifiedLive','certifiedLive','canExecute','canTrain','autoPromotion']);
const {snapshotSourceConflict,baseQuoteEligibility,quoteObservationView}=require('./quote-observation-view');
const {chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const validTime=at=>Number.isSafeInteger(at)&&at>0&&at<=8e15;
// Display-only identity, inherited from the original durable universe publisher.
// Never attach an unrelated in-memory generation to a restored receipt time.
const publicationVersion=(at,version,cutoff)=>validTime(at)&&at<=cutoff&&typeof version==='string'&&/^[a-f0-9]{64}$/.test(version)?version:null;
function savedPublication(receipt,fields,cutoff){
 const version=receipt&&receipt.at===fields.stocksAt?publicationVersion(receipt.at,receipt.version,cutoff):null;
 return version?{at:receipt.at,version}:null;
}
const dayOf = at => validTime(at)
  ? new Date(at + 8 * 3600000).toISOString().slice(0,10).replaceAll('-','') : '';
const validDay = day => typeof day === 'string' && /^\d{8}$/.test(day) &&
  dayOf(Date.parse(day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6,8)+'T04:00:00Z')) === day;
// Display-only minute window. It grants no execution or trading authority.
function beforeClose(now) {
  const d = new Date(now + 28800000),
    m = d.getUTCHours() * 60 + d.getUTCMinutes();
  return (m >= 555 && m <= 690) || (m >= 780 && m < 900);
}
function normalizedDay(v){
 const raw=typeof v==='string'?v:Number.isSafeInteger(v)&&v>=10000000&&v<=99999999?String(v):'';
 const day=/^\d{4}-\d{2}-\d{2}$/.test(raw)?raw.replaceAll('-',''):raw;
 return validDay(day)?day:null;
}
// The root and its explicit quality/feed declarations describe one observation.
function adverseIdentityDeclaration(row,nested=false){
 if(!row||typeof row!=='object')return false;
 // Historical/stale display data may have a real original time. Explicit
 // invalidation, withdrawal or synthetic evidence is different: it must
 // never establish a session identity, even for display-only recovery.
 const adverseFlags=['sourceConflict','quoteSourceConflict','conflict','simulated','synthetic','fixture','mock','testSample','imported',
  'retracted','withdrawn','revoked','invalidated','superseded','expired'];
 const adverseStatus=/^(?:conflict(?:ing)?|retracted|withdrawn|revoked|invalidated|superseded|expired|simulat(?:ed|ion)|synthetic|fixture|mock|test-sample|import(?:ed)?|future)$/i;
 return adverseFlags.some(k=>row[k]!==undefined&&row[k]!==false)||
  ['retractedAt','revokedAt','invalidatedAt','supersededAt','withdrawnAt','expiredAt',
   'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteSupersededAt','quoteInvalidatedAt','quoteExpiredAt'].some(k=>row[k]!=null)||
  ['evidenceStatus','quoteStatus','quoteFreshness','freshness',...(nested?['status']:[])].some(k=>typeof row[k]==='string'&&adverseStatus.test(row[k].trim()))||
  [row.quoteMode,row.mode].some(mode=>typeof mode==='string'&&/simulat|fixture|mock|synthetic|test-sample|imported/i.test(mode));
}
function adverseEnvelope(row){
 return adverseIdentityDeclaration(row,true)||adverseIdentityDeclaration(row?.quality,true)||adverseIdentityDeclaration(row?.feed,true);
}
function invalidIdentity(row){
 if(!row||typeof row!=='object')return true;
 // A fresh timestamp cannot turn a deliberately artificial source into an original quote.
 const fakeSource=typeof row.quoteSource==='string'&&(/simulat/i.test(row.quoteSource)||
   /(?:^|[-_:/\.\s])(?:import(?:ed)?|fixture|mock|test|synthetic|demo)(?:$|[-_:/\.\s])/i.test(row.quoteSource));
 return adverseIdentityDeclaration(row)||adverseIdentityDeclaration(row.quality,true)||adverseIdentityDeclaration(row.feed,true)||fakeSource||
  snapshotSourceConflict(row)||
  row.quoteAt!=null&&row.vendorQuoteAt!=null&&row.quoteAt!==row.vendorQuoteAt||
  row.tradeDate!=null&&normalizedDay(row.tradeDate)===null;
}
function malformedClocks(row){
 return ['quoteAt','vendorQuoteAt','receivedAt'].some(key=>row[key]!=null&&!validTime(row[key]));
}
function safe(value, depth=0) {
  if (depth > 14 || value == null) return value == null ? null : undefined;
  if (Array.isArray(value)) return value.map(v=>safe(v,depth+1)).filter(v=>v!==undefined);
  if (typeof value === 'object') {
    const out=Object.fromEntries(Object.entries(value)
      .filter(([key])=>!forbidden.test(key)&&!['__proto__','constructor','prototype'].includes(key))
      .map(([key,v])=>[key,denied.has(key)?false:safe(v,depth+1)]).filter(([,v])=>v!==undefined));
    // Preserve invalid clock/identity evidence before JSON sanitation can turn
    // NaN or Infinity into a missing legacy field at the next process start.
    // The containing index/pool receipt may carry a veto even without a
    // quote clock. Keep that veto across JSON serialization and restart.
    if(adverseEnvelope(value)||((Object.hasOwn(value,'quoteAt')||Object.hasOwn(value,'vendorQuoteAt'))&&
       (invalidIdentity(value)||malformedClocks(value))))out.sourceConflict=true;
    return out;
  }
  if (['string','boolean'].includes(typeof value)) return value;
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
// Explicit negative provenance cannot establish a new original quote day.
 // Legacy display-only rows may lack a receipt, but a declared receipt must
 // agree with the original quote and capture cutoff.
function originalTime(row,now){
 if(!row||!validTime(now)||!validTime(row.quoteAt)||row.quoteAt>now||
    row.receivedAt!=null&&(!validTime(row.receivedAt)||row.receivedAt<row.quoteAt||row.receivedAt>now)||
    invalidIdentity(row)||malformedClocks(row)||
    row.tradeDate!=null&&normalizedDay(row.tradeDate)!==dayOf(row.quoteAt))return null;
 return row.quoteAt;
}
const defaultSessionDay=day=>![0,6].includes(new Date(day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6,8)+'T12:00:00Z').getUTCDay());
function sessionDayAllowed(day,isSessionDay){
 try{return validDay(day)&&isSessionDay(day)===true;}catch{return false;}
}
function originalQuoteDay(state, now, isSessionDay=defaultSessionDay) {
  const rows = [...(Array.isArray(state.idxRt?.items)&&!adverseEnvelope(state.idxRt)?state.idxRt.items:[]),
    ...(Array.isArray(state.candidatePool)?state.candidatePool:[]), ...(Array.isArray(state.stocks)?state.stocks:[])];
  // Filter each session before choosing the newest one. A weekend/holiday or
  // an unavailable calendar response must not mask a valid earlier observation.
  const sessions=new Map();let latest=null;
  for(const row of rows){
    const at=originalTime(row,now);
    if(at===null||latest!==null&&at<=latest)continue;
    const day=dayOf(at);
    if(!sessions.has(day))sessions.set(day,sessionDayAllowed(day,isSessionDay));
    if(sessions.get(day))latest=at;
  }
  return latest===null?'':dayOf(latest);
}
function baseStockObservation(state,now){
  // An index or a dated archived pool cannot establish a current stock batch.
  const rows=Array.isArray(state.stocks)?state.stocks:[];
  let latest=null;
  for(const row of rows){
    const at=row?.quoteAt;
    if(!validTime(at)||latest&&at<=latest.quoteAt||originalTime(row,now)===null)continue;
    const quality=baseQuoteEligibility(row,now);
    if(quality.eligible)latest={quoteAt:at,ageMs:quality.ageMs};
  }
  return latest;
}
function hasClosingAuctionQuote(state,now){
  const window='closing-auction-window';
  if(chinaMarketWindowHint(now).window!==window||!Array.isArray(state.stocks))return false;
  const today=dayOf(now);
  return state.stocks.some(row=>{
    const at=originalTime(row,now);
    if(at===null||dayOf(at)!==today||chinaMarketWindowHint(at).window!==window)return false;
    const quote=quoteObservationView(row,now);
    return quote.receivedAt!==null&&quote.quoteStatus==='recent-unverified'&&quote.missingReason===null;
  });
}
function populated(value) {
  if (Array.isArray(value)) return value.length > 0;
  if (value && typeof value==='object') {
    for (const key of ['items','rows','strong']) if (Array.isArray(value[key])) return value[key].length > 0;
    return Object.keys(value).length>0;
  }
  return value !== undefined && value !== null && value !== '' && value !== 0;
}
// Original archives retain 30 evaluations. The current producer keeps 120.
// Accept only a full retained window of either format, not arbitrary prefixes.
function evaluatedRulesZero(r,day,now){
  if(!day||r?.count!==0||!Array.isArray(r.items)||r.items.length||adverseEnvelope(r)||
     r.error||r.pending||r.ok===false||r.retrospective||normalizedDay(r.date)!==day||
     dayOf(r.evaluatedAt)!==day||r.evaluatedAt>now||!Number.isSafeInteger(r.scanned)||
     r.scanned<=0||r.evaluated!==r.scanned||!dense(r.all)||![30,120].some(limit=>r.all.length===Math.min(r.evaluated,limit)))return false;
  if(r.candidates!=null||r.withoutInputs!=null||r.undecided!=null){
    const unknown=r.all.filter(x=>x?.verdict==='unknown').length;
    if(![r.candidates,r.withoutInputs,r.undecided].every(v=>Number.isSafeInteger(v)&&v>=0)||
       r.candidates!==r.evaluated+r.withoutInputs||r.undecided<unknown||
       r.undecided>unknown+r.evaluated-r.all.length)return false;
  }
  const codes=new Set();
  for(const row of r.all){
    if(!row||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||codes.has(row.code)||
       invalidIdentity(row)||row.retrospective||row.pass!==false||!['fail','unknown'].includes(row.verdict)||
       !dense(row.items)||row.items.length!==14||row.items.some((item,i)=>item?.i!==i+1||typeof item.ok!=='boolean')||
       row.sourceTradeDate!=null&&normalizedDay(row.sourceTradeDate)!==day||
       row.evaluatedAt!==r.evaluatedAt||normalizedDay(row.tradeDate)!==day||
       normalizedDay(row.historyThrough)!==day||dayOf(row.historyReceivedAt)!==day||
       row.historyReceivedAt>r.evaluatedAt||row.receivedAt!=null&&(dayOf(row.receivedAt)!==day||row.receivedAt>r.evaluatedAt)||
       row.quoteAt!=null&&dayOf(originalTime(row,r.evaluatedAt))!==day)return false;
    codes.add(row.code);
  }
  return true;
}
function marketFieldDay(key,state,now,isSessionDay=defaultSessionDay) {
  const value=state[key];
  // A dated child cannot certify a withdrawn/expired containing receipt.
  if(adverseEnvelope(value)||key==='ztReviewPool'&&adverseEnvelope(state.ztReviewPoolMeta))return null;
  const declared=key==='sectors'||key==='sectorsInd'?state.sectorsDay:
    key==='ztPool'?state.ztDay:key==='ztReviewPool'?state.ztReviewPoolMeta?.tradeDate:null;
  const rows=Array.isArray(value)?value:value?.items||value?.rows||value?.strong;
  if(declared){
    const day=normalizedDay(declared);
    if(!day||day>dayOf(now)||!sessionDayAllowed(day,isSessionDay))return null;
    // A declared field day is not authority to override contradictory raw dates.
    if(Array.isArray(rows)&&(!dense(rows)||rows.some(row=>{
      if(!row||typeof row!=='object'||invalidIdentity(row)||malformedClocks(row))return true;
      if(row.tradeDate!=null&&normalizedDay(row.tradeDate)!==day)return true;
      const at=row.vendorQuoteAt??row.quoteAt;
      return at!=null&&(originalTime({...row,quoteAt:at},now)===null||dayOf(at)!==day);
    })))return null;
    return day;
  }
  if(!dense(rows)||!rows.length)return null;
  const days=new Set(rows.map(row=>{
    const at=row?.vendorQuoteAt??row?.quoteAt;
    return !invalidIdentity(row)&&!malformedClocks(row)&&originalTime({...row,quoteAt:at},now)!==null?dayOf(at):null;
  }));
  const day=days.size===1?[...days][0]:null;
  return day&&sessionDayAllowed(day,isSessionDay)?day:null;
}
// Only a reconciled publication can explicitly clear the prior pool. This
// describes the scan's own input scope, never full-market certification.
function candidatePublication(receipt,day,now,count=0){
  const r=receipt,e=r?.scanEvidence;
  if(!r||!e||adverseEnvelope(r)||adverseEnvelope(e)||r.ok===false||r.error||r.pending||
     !publicationVersion(r.receivedAt,r.snapshotVersion,now)||normalizedDay(r.day)!==day||
     dayOf(r.receivedAt)!==day||!validTime(r.finishedAt)||dayOf(r.finishedAt)!==day||
     r.finishedAt<r.receivedAt||r.finishedAt>now||r.published!==count||e.published!==count||
     r.observed!==e.uniqueReceived||r.prescreened!==e.prescreened||r.scored!==e.scored||
     !require('./candidate-scan-coverage').validateScanEvidence(e,{day:r.day,requireZero:count===0}).valid)return null;
  const {schemaVersion,expectedListed,uniqueReceived,positivePrices,prescreened,scored,published,
    stageTotal,scope,fullMarketCertified,funnelReconciled}=e;
  return {day:r.day,receivedAt:r.receivedAt,finishedAt:r.finishedAt,snapshotVersion:r.snapshotVersion,
    observed:uniqueReceived,prescreened,scored,published,scanEvidence:{schemaVersion,day:r.day,expectedListed,
    uniqueReceived,positivePrices,prescreened,scored,published,stageTotal,scope,fullMarketCertified,funnelReconciled,
    exclusions:Object.fromEntries(Object.entries(e.exclusions))}};
}
// Current display only. Called after the scan publication and the live stock
// batch have matched. Never enrich the saved archive or S.candidatePool.
function displayCandidateCaps(state,now){
  const pool=state.candidatePool,wanted=new Set(pool.map(row=>row?.code)),byCode=new Map();
  if(wanted.size!==pool.length||wanted.has(undefined))return null;
  for(const q of state.stocks)if(wanted.has(q?.code))byCode.set(q.code,byCode.has(q.code)?null:q);
  const same=['quoteSource','quoteAt','receivedAt','tradeDate','quoteMode','priceBasis','price','pct','floatCap'];
  return pool.map(row=>{
    const q=byCode.get(row?.code);
    if(!row||!q||typeof row.code!=='string'||!/^\d{6}$/.test(row.code)||
       Object.hasOwn(row,'mktcap')||Object.hasOwn(row,'mktcapUnit')||row.totalCap!=null||
       !['eastmoney','tencent'].includes(q.quoteSource)||q.quoteMode!=='public-live-unverified'||
       q.priceBasis!=='unadjusted'||!q.tradeDate||same.some(key=>q[key]!==row[key])||
       !originalTime(q,state.stocksAt)||!originalTime(row,state.stocksAt)||!baseQuoteEligibility(q,now).eligible||
       !Number.isFinite(q.mktcap)||q.mktcap<=0||q.mktcapUnit!=null&&q.mktcapUnit!=='CNY'||
       q.mktcapConflict===true||row.mktcapConflict===true||q.totalCap!=null&&q.totalCap!==q.mktcap||q.floatCap>q.mktcap)return row;
    return {...row,mktcap:q.mktcap,mktcapUnit:'CNY'};
  });
}
function createMarketDisplaySnapshot({file, clock=Date.now, onError=()=>{}, isSessionDay=defaultSessionDay}={}) {
  let saved = null, lastWrite=0, dirty=false,lastClock=null;
  function sample(){
    let at;try{at=clock();}catch{return null;}
    if(!validTime(at)||lastClock!==null&&at<lastClock)return null;
    lastClock=at;return at;
  }
  try {
    if(file){
    const now=sample();
    if(now===null)throw Error('snapshot clock');
    const stat=fs.lstatSync(file);
    if(!stat.isFile()||stat.isSymbolicLink()||stat.size>16*1024*1024)throw Error('snapshot file');
    const fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
    let data;
    try{
      const opened=fs.fstatSync(fd);
      if(!opened.isFile()||opened.dev!==stat.dev||opened.ino!==stat.ino||opened.size>16*1024*1024)throw Error('snapshot identity');
      const raw=fs.readFileSync(fd);
      if(raw.length!==opened.size||raw.length>16*1024*1024)throw Error('snapshot size');
      const text=raw.toString('utf8');if(!Buffer.from(text,'utf8').equals(raw))throw Error('snapshot encoding');
      data=JSON.parse(text);
    }finally{fs.closeSync(fd);}
    if(data?.schemaVersion!==1||!validDay(data.day)||!validTime(data.capturedAt)||data.capturedAt>now||
       data.day>dayOf(data.capturedAt)||!sessionDayAllowed(data.day,isSessionDay)||!data.fields||typeof data.fields!=='object'||Array.isArray(data.fields))
      throw Error('snapshot schema or original capture time');
    {
      const fields=Object.fromEntries(MARKET_FIELDS.filter(k=>k in data.fields&&validField(k,data.fields[k])).map(k=>[k,safe(data.fields[k])]));
      saved={schemaVersion:1,day:data.day,capturedAt:data.capturedAt,fields,
        stockPublication:savedPublication(data.stockPublication,fields,data.capturedAt),
        fieldDays:Object.fromEntries(Object.keys(fields).map(key=>[key,marketFieldDay(key,fields,data.capturedAt,isSessionDay)])),mood:safe(data.mood)};
      if(evaluatedRulesZero(fields.myrules,data.day,data.capturedAt))saved.fieldDays.myrules=data.day;
      if(Array.isArray(fields.candidatePool)){
        saved.candidateProof=candidatePublication(data.candidateProof,data.day,data.capturedAt,fields.candidatePool.length);
        if(saved.candidateProof?.published===0)saved.fieldDays.candidatePool=data.day;
      }
    }
    }
  } catch(error) { if(error.code!=='ENOENT')onError('market-display-snapshot-read'); }
  function select(state, {trading=false, openDay=false, mood=null}={}) {
    const now=sample();
    if(now===null)return {state,mood,meta:{trading:false,isSnapshot:true,snapshotRetained:false,snapshotDay:'',
      snapshotCapturedAt:null,snapshotSource:'unavailable',clockInvalid:true,baseStockObservation:null,canTrade:false}};
    const today=dayOf(now),sourceDay=originalQuoteDay(state,now,isSessionDay);
    // A retained provider quote can seed an old installation, but cannot replace
    // Friday's durable snapshot with a weekend recomputation or a Sunday receipt.
    const liveWindow=beforeClose(now);
    const currentSession=openDay&&liveWindow&&sourceDay===today;
    const baseObservation=currentSession?baseStockObservation(state,now):null;
    // A fresh quote from the closing auction can advance the presentation
    // snapshot. Continuous-session screening still requires a base observation.
    const currentDisplay=!!baseObservation||currentSession&&hasClosingAuctionQuote(state,now);
    const replaceCurrent=currentDisplay&&(!saved||saved.day<=sourceDay);
    const replaceBase=!!baseObservation&&replaceCurrent;
    const priorRules=saved?.day===sourceDay?saved.fields.myrules:null;
    const priorZero=priorRules?.count===0&&priorRules.items?.length===0&&saved.fieldDays.myrules===sourceDay;
    const rules=state.myrules;
    const newerRules=replaceBase&&normalizedDay(rules?.date)===sourceDay&&dayOf(rules.evaluatedAt)===sourceDay&&
      rules.evaluatedAt<=now&&(!validTime(priorRules?.evaluatedAt)||rules.evaluatedAt>priorRules.evaluatedAt);
    const clearRules=newerRules&&evaluatedRulesZero(rules,sourceDay,now);
    // Neither an incomplete empty response nor an older positive result can
    // supersede a confirmed publication. Closed sessions remain frozen.
    const newerHits=newerRules&&Number.isSafeInteger(rules.count)&&rules.count>0&&
      dense(rules.items)&&rules.items.length===Math.min(rules.count,12)&&
      !adverseEnvelope(rules)&&!rules.error&&!rules.pending&&!rules.retrospective&&rules.ok!==false;
    const replaceZero=priorZero&&newerHits;
    const datedPrior=populated(priorRules)&&dayOf(priorRules.evaluatedAt)===sourceDay;
    const keepRules=!clearRules&&(priorZero&&!replaceZero||datedPrior&&!newerHits||
      rules?.count===0&&populated(priorRules));
    const fillClosed=saved?.day===sourceDay&&MARKET_FIELDS.some(key=>!(key==='candidatePool'&&saved.candidateProof?.published===0)&&
      !(key==='myrules'&&priorZero)&&!populated(saved.fields[key])&&populated(state[key]));
    // A newer validated provider session may recover after close or on a non-trading day.
    // Only same-session fields stay frozen; an older session must not block recovery.
    const canCapture=sourceDay && sourceDay<=today && (!saved || saved.day<sourceDay || replaceCurrent || fillClosed&&!openDay);
    let cleared=false,livePool=null,candidateDisplay=null;
    if(canCapture) {
      const previous=saved?.day===sourceDay?saved.fields:{};
      const fields={...previous},fieldDays=saved?.day===sourceDay?{...saved.fieldDays}:{};
      let stockPublication=saved?.day===sourceDay?saved.stockPublication:null;
      let proof=saved?.day===sourceDay?saved.candidateProof:null;
      const receipt=state.candidateScanReceipt;
      const publication=replaceBase&&Array.isArray(state.candidatePool)&&
        Array.isArray(state.stocks)&&state.stocks.length&&receipt?.observed<=state.stocks.length&&
        receipt?.receivedAt===state.stocksAt&&receipt?.snapshotVersion===state.stocksVersion&&
        (!stockPublication||state.stocksAt>=stockPublication.at)&&
        (!proof||receipt.receivedAt>=proof.receivedAt&&(receipt.finishedAt>proof.finishedAt||
          receipt.finishedAt===proof.finishedAt&&receipt.snapshotVersion===proof.snapshotVersion&&receipt.published===proof.published))&&
        candidatePublication(receipt,sourceDay,now,state.candidatePool.length);
      // A base publication can arrive before the selection finishes. Project
      // only this batch's verified receipt, without changing the saved archive.
      if(trading&&replaceBase)candidateDisplay=publication?
        {receivedAt:publication.receivedAt,snapshotVersion:publication.snapshotVersion,finishedAt:publication.finishedAt,
          observed:publication.observed,scored:publication.scored,published:publication.published}:{pending:true};
      if(trading&&publication?.published>0)livePool=displayCandidateCaps(state,now);
      if(publication&&publication.published===0){
        const zero=publication;
        cleared=proof?.published!==0;
        proof=zero;fields.candidatePool=[];fieldDays.candidatePool=sourceDay;
      }
      if(clearRules){
        fields.myrules=safe(rules);fieldDays.myrules=sourceDay;
        // A newer inconclusive zero can have different missing inputs even
        // when the pass count is unchanged. Persist its original clock.
        cleared=true;
      }else if(replaceZero)cleared=true;
      for(const key of MARKET_FIELDS) if((replaceCurrent || !populated(fields[key])) && (populated(state[key]) || !(key in fields))) {
        if(key==='myrules'&&(clearRules||keepRules))continue;
        if(state[key]!==undefined && validField(key,state[key])) {
          if(key==='candidatePool'&&proof?.published===0){
            // Neither a restart nor a late older publication may resurrect
            // rows. Allow a later live pool to replace the empty publication.
            if(!publication||
               marketFieldDay(key,state,now,isSessionDay)!==sourceDay)continue;
            cleared=true;
          }
          if(key==='candidatePool'&&publication)proof=publication;
          fields[key]=safe(state[key]);
          if(key==='stocksAt'){
            const version=Array.isArray(state.stocks)&&state.stocks.length?publicationVersion(state.stocksAt,state.stocksVersion,now):null;
            stockPublication=version?{at:state.stocksAt,version}:null;
          }
          fieldDays[key]=marketFieldDay(key,state,now,isSessionDay);
        }
      }
      const next={schemaVersion:1,day:sourceDay,capturedAt:now,fields,stockPublication,fieldDays,...(proof?{candidateProof:proof}:{}),mood:(!replaceCurrent&&saved?.day===sourceDay&&saved.mood)||safe(mood)||null};
      saved=next;dirty=true;
    }
    // A failed/throttled write still needs to be retried after the market closes,
    // when another capture may never be admitted for this original quote day.
    if(file && dirty && (cleared || !liveWindow || fillClosed || now-lastWrite>=30000)) {
      const temp=file+'.'+require('node:crypto').randomBytes(12).toString('hex')+'.tmp';let fd,owned=false;
      try {
        const raw=JSON.stringify(saved);
        if(Buffer.byteLength(raw)>16*1024*1024)throw Error('snapshot capacity');
        fs.mkdirSync(path.dirname(file),{recursive:true});
        fd=fs.openSync(temp,'wx',0o600);owned=true;
        fs.writeFileSync(fd,raw);fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
        // Recheck the common clock immediately before replacing the durable file.
        if(sample()===null)throw Error('snapshot clock');
        fs.renameSync(temp,file);owned=false;
        lastWrite=now;dirty=false;
      } catch {onError('market-display-snapshot-write');}
      finally {if(fd!==undefined)try{fs.closeSync(fd);}catch{}if(owned)try{fs.unlinkSync(temp);}catch{}}
    }
    if(saved && saved.day<=today) {
      // While open, only recover missing fields from the same provider day.
      // While closed, freeze all market pools; current news/accounts stay current.
      const retained=!trading || !currentDisplay;
      const fields={};
      for(const key of MARKET_FIELDS) if(key in saved.fields &&
          (retained || key==='myrules'&&keepRules || ((!sourceDay || sourceDay===saved.day) && !populated(state[key])))) fields[key]=safe(saved.fields[key]);
      if(saved.candidateProof?.published===0&&saved.day===sourceDay)fields.candidatePool=[];
      // A restored timestamp and its generation are one identity. Do not
      // persist another full universe or overwrite any execution-state rows.
      if(retained||Object.hasOwn(fields,'stocksAt')){
        if(!Object.hasOwn(fields,'stocksAt'))fields.stocksAt=null;
        const receipt=savedPublication(saved.stockPublication,fields,now);
        fields.stocksVersion=receipt?.version??null;
        if(!receipt||state.stocksAt!==receipt.at||state.stocksVersion!==receipt.version)fields.stocks=[];
      }
      if(!retained&&livePool&&!Object.hasOwn(fields,'candidatePool'))fields.candidatePool=livePool;
      if(!retained&&candidateDisplay)fields.candidateDisplay=candidateDisplay;
      return {state:{...state,...fields},mood:retained?safe(saved.mood):mood,
        meta:{trading,isSnapshot:retained,snapshotRetained:retained,snapshotDay:saved.day,
          snapshotCapturedAt:saved.capturedAt,snapshotFieldDays:{...saved.fieldDays},snapshotSource:'last-valid-provider-quotes',
          baseStockObservation:baseObservation,marketFrozen:retained,canTrade:false}};
    }
    return {state,mood,meta:{trading,isSnapshot:!trading||!currentDisplay,snapshotRetained:false,snapshotDay:sourceDay,
      snapshotCapturedAt:null,snapshotSource:sourceDay?'provider-quotes':'unavailable',baseStockObservation:baseObservation,canTrade:false}};
  }
  return {select};
}
module.exports={beforeClose,createMarketDisplaySnapshot,originalQuoteDay,marketFieldDay,candidatePublication};
