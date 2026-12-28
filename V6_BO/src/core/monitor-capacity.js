'use strict';
const {isPublicDiscovery}=require('./intraday-discoveries');
const { quoteMeasureFields,amountReadout,quoteTurnoverPercent,quoteFloatCapCny,baseQuoteEligibility,baseProviderQuoteEvidence,quoteUseEligibility,nativeSpeedEvidence,quoteRecordId,QUOTE_NOTIFY_MAX_AGE_MS } = require('./quote-observation-view');
const { aShareCalendarDate, MAX_MARKET_INSTANT } = require('./a-share-calendar');
const { intradayDiscoveries } = require('./intraday-discoveries');
const { isWatchCode } = require('./fast-stock-watch');
const { chinaMarketWindowHint } = require('./market-snapshot-quote-time');
const { focus,allMarket } = require('./refresh-cadence').REFRESH_LAYERS;
const { isJunkName } = require('../../analysis');
const { createHash } = require('node:crypto');
const { isProxy } = require('node:util').types;
const HELD_SCOPE='original-monitor-held-symbols-v1';
// Keep individual quote times inside the issuing process; the normal monitor
// status and runtime journal expose counts, never the extra symbol list.
const receipts=new WeakMap();
const heldPopulationHash=codes=>createHash('sha256').update(JSON.stringify([...new Set(codes)].sort())).digest('hex');
const MONITOR_CAPACITY = 220;
// This is the nomination lifetime. The full-market producer has its own cadence.
const NOMINATION_MAX_AGE_MS = 90000;
const FIVE_MINUTES_MS = 300000;
function heldCodes(accounts) {
  return [...new Set(Object.values(accounts || {}).flatMap(account =>
    Object.keys(account?.positions || {}).filter(code => /^\d{6}$/.test(code))))];
}
const batchCache=new WeakMap();
// Keep the original five inputs. Older in-process nominations omitted
// amount metadata. Do not infer an amount from volume or a market value.
function discoveryMeasures(row){
  if(!Number.isFinite(row?.amount)||row.amount<0||quoteTurnoverPercent(row)===null||quoteFloatCapCny(row)===null)return false;
  const {volumeShares,amountUnit,amountMethod}=quoteMeasureFields(row);
  if(row.amountUnit==null||row.amountMethod==null){
    // A legacy internal nomination may omit one or both declarations.
    // Preserve compatibility for that path only, never in reported coverage.
    return (row.amountUnit==null||amountUnit==='CNY')&&(row.amountMethod==null||amountMethod==='reported')&&
      (row.amountStatus==null||row.amountStatus==='reported')&&(row.amountConflict===undefined||row.amountConflict===false)&&
      (row.amountYuan==null||row.amountYuan===row.amount)&&(volumeShares==null||(volumeShares===0)===(row.amount===0));
  }
  return amountReadout(row,volumeShares,amountUnit,amountMethod).amountStatus==='reported';
}
function discoveryInputs(row){
  return typeof row?.code==='string'&&/^(?:00|30|60)\d{4}$/.test(row.code)&&
    typeof row.name==='string'&&row.name.trim()&&!isJunkName(row.name)&&
    Number.isFinite(row.pct)&&discoveryMeasures(row)&&
    row.pct>=2&&row.pct<8&&row.turnover>=2&&row.turnover<=15&&row.amount>=2e8&&row.floatCap>=35e8;
}
const missingSpeed=row=>row.speed==null&&!row.fieldIssues?.f22&&row.priceBasis==='unadjusted';
function discoverySpeedReceipt(row,now){
  if(!Number.isFinite(row?.pct)||!Number.isFinite(row.speed)||!discoveryMeasures(row))return null;
  return baseProviderQuoteEvidence(row,'speed',now);
}
function completeDiscoveryFields(row,now=row?.receivedAt){
  return !!discoverySpeedReceipt(row,now);
}
function stablePublicationSlots(rows){
  if(!Array.isArray(rows)||isProxy(rows))return false;
  // Frozen arrays may still contain accessors with changing row identities.
  // Reject sparse/accessor slots before iteration or cache lookup.
  for(let i=0;i<rows.length;i++){
    const d=Object.getOwnPropertyDescriptor(rows,String(i));
    if(!d||!Object.hasOwn(d,'value'))return false;
  }
  return true;
}
function discoveryGroups(batch){
  if(!Number.isSafeInteger(batch?.receivedAt)||batch.receivedAt<=0||
    !Number.isSafeInteger(batch.now)||batch.now>MAX_MARKET_INSTANT||batch.now<batch.receivedAt||
    batch.now-batch.receivedAt>NOMINATION_MAX_AGE_MS||!stablePublicationSlots(batch.rows))return null;
  // Cached ordering is a property of the publication. Its rows must still
  // be within their original price window and trading session at this read.
  const cached=batchCache.get(batch.rows);
  if(cached?.at===batch.receivedAt)return cached;
  // Only a frozen, plain, primitive-row publication has a stable identity.
  // A mutable provider array may be corrected in place without changing its receipt.
  const cacheable=Object.isFrozen(batch.rows)&&batch.rows.every(row=>row&&Object.isFrozen(row)&&
    (Object.getPrototypeOf(row)===Object.prototype||Object.getPrototypeOf(row)===null)&&
    Object.values(Object.getOwnPropertyDescriptors(row)).every(d=>Object.hasOwn(d,'value')&&(d.value===null||!['object','function'].includes(typeof d.value))));
  const seen=new Set(),duplicates=new Set();
  for(const row of batch.rows){if(seen.has(row?.code))duplicates.add(row?.code);seen.add(row?.code);}
  const base=batch.rows.filter(row=>discoveryInputs(row)&&!duplicates.has(row.code)&&
    baseQuoteEligibility(row,batch.receivedAt).screeningEligible);
  const ranked=base.filter(row=>completeDiscoveryFields(row,batch.receivedAt)&&row.speed>0)
    .sort((a,b)=>b.speed-a.speed||a.code.localeCompare(b.code));
  // These are transport nominations only. An absent field never satisfies
  // the speed rule or grants a strategy, signal or notification permission.
  const probes=base.filter(missingSpeed)
    .sort((a,b)=>a.code.localeCompare(b.code));
  const groups={at:batch.receivedAt,ranked,probes};
  if(cacheable)batchCache.set(batch.rows,groups);
  return groups;
}
function currentDiscoveryCodes(batch,groups,needSpeed){
  if(!groups)return [];
  const rows=needSpeed?groups.probes:groups.ranked;
  return rows.filter(row=>baseQuoteEligibility(row,batch.now).screeningEligible).map(row=>row.code);
}
function batchDiscoveryCodes(batch,needSpeed=false){
  return currentDiscoveryCodes(batch,discoveryGroups(batch),needSpeed);
}
const continuationPlanners=new WeakMap();
const validTime=at=>Number.isSafeInteger(at)&&at>0&&at<=MAX_MARKET_INSTANT;
function focusSession(at){
  if(!validTime(at))return null;
  const hint=chinaMarketWindowHint(at);
  return hint.continuousTradingWindowHint?aShareCalendarDate(at)+'/'+hint.window:null;
}
function speedPublicationCurrent(batch,now){
  const session=focusSession(now);
  return !!session&&focusSession(batch?.receivedAt)===session&&batch.receivedAt<=now&&
    focusSession(batch.publicationStartedAt)===session&&batch.publicationStartedAt<=batch.receivedAt&&
    Array.isArray(batch.rows)&&!isProxy(batch.rows)&&batch.enableSpeedObservation===true&&typeof batch.publicationVersion==='string'&&
    /^[a-f0-9]{64}$/.test(batch.publicationVersion)&&typeof batch.isSpeedPublicationCurrent==='function'&&
    batch.isSpeedPublicationCurrent(now)===true;
}
function uniqueRows(rows,wanted){
  const found=new Map();
  for(const row of rows)if(wanted.has(row?.code))found.set(row.code,found.has(row.code)?null:row);
  return found;
}
function eligibleProbeRecord(row,batch,now){
  return discoveryInputs(row)&&missingSpeed(row)&&batch.rosterCodes?.has(row.code)&&
    row.receivedAt>=batch.publicationStartedAt&&
    baseQuoteEligibility(row,batch.receivedAt).screeningEligible&&baseQuoteEligibility(row,now).screeningEligible
    ?quoteRecordId(row):null;
}
function createSpeedObservationContinuation(){
  // The previous round owns this state. A missed round or a population
  // change can drop an entry without retaining its prices or any callback.
  let active=new Map(),publication=null,plannedAt=null,round=null;
  const api={observe(plan,rows,now,{startedAt=plannedAt,failed=false,rejected,conflictTicks=[]}={}){
    const result={codes:[],endpoints:new Map()};
    if(!round||round.plan!==plan)return result;
    const {batch,baseRecords,continued}=round;
    round=null;
    const previous=active;
    active=new Map();
    if(failed||!Array.isArray(rows)||!validTime(startedAt)||startedAt<plannedAt||
      now-startedAt>focus.maxGapMs||startedAt>now||!speedPublicationCurrent(batch,now))return result;
    const conflicts=new Set(conflictTicks.map(row=>row?.code));
    const nominated=new Set(plan.speedCodes);
    for(const code of plan.withdrawnNominations||[])nominated.delete(code);
    if(!nominated.size&&!continued.size)return result;
    const members=batch.currentRosterCodes?batch.currentRosterCodes(now):batch.rosterCodes;
    const baseRows=uniqueRows(batch.rows,baseRecords);
    for(const [code,row] of uniqueRows(rows,baseRecords)){
      const continuing=continued.has(code);
      if(!row||!members?.has(code)||!continuing&&!nominated.has(code)||eligibleProbeRecord(baseRows.get(code),batch,now)!==baseRecords.get(code)||
        rejected?.has(code)||conflicts.has(code)||!quoteUseEligibility(row,now).canNotify||
        row.receivedAt<startedAt||focusSession(row.quoteAt)!==focusSession(now))continue;
      const recordId=quoteRecordId(row);
      if(!recordId)continue;
      const prior=previous.get(code);
      if(prior&&(row.quoteSource!==prior.source||row.quoteAt<=prior.quoteAt||row.receivedAt<=prior.receivedAt||
        row.quoteAt-prior.quoteAt>focus.maxGapMs||row.receivedAt-prior.receivedAt>focus.maxGapMs))continue;
      const baseRecordId=baseRecords.get(code);
      const anchor=prior??{baseAt:row.quoteAt,baseRecordId:recordId,source:row.quoteSource};
      const duration=row.quoteAt-anchor.baseAt;
      // The source interval ends at exactly 300 seconds. The existing
      // receipt TTL only allows that final source second to arrive.
      if(continuing&&(!prior||duration>FIVE_MINUTES_MS||now-anchor.baseAt>FIVE_MINUTES_MS+QUOTE_NOTIFY_MAX_AGE_MS))continue;
      if(continuing){
        result.codes.push(code);
        if(duration===FIVE_MINUTES_MS)result.endpoints.set(code,{baseAt:anchor.baseAt,baseRecordId:anchor.baseRecordId,recordId});
      }
      if(duration<FIVE_MINUTES_MS)active.set(code,{...anchor,
        publicationRecordId:baseRecordId,quoteAt:row.quoteAt,receivedAt:row.receivedAt});
    }
    return result;
  }};
  continuationPlanners.set(api,(batch,requested,seats,speedCodes)=>{
    const current=speedPublicationCurrent(batch,batch?.now);
    if(round||!current||publication?.rows!==batch.rows||publication.receivedAt!==batch.receivedAt||
      publication.startedAt!==batch.publicationStartedAt||publication.version!==batch.publicationVersion||
      batch.now<=plannedAt||batch.now-plannedAt>focus.maxGapMs)active.clear();
    round=null;
    publication=current?{rows:batch.rows,receivedAt:batch.receivedAt,startedAt:batch.publicationStartedAt,
      version:batch.publicationVersion}:null;
    plannedAt=current?batch.now:null;
    const codes=[],baseRecords=new Map();
    if(current&&(active.size||speedCodes.length)){
      const baseRows=uniqueRows(batch.rows,new Set([...active.keys(),...speedCodes]));
      const nominated=new Set(speedCodes);
      const expired=batch.now-batch.receivedAt>NOMINATION_MAX_AGE_MS;
      for(const [code,row] of baseRows){
        const prior=active.get(code);
        const baseRecordId=eligibleProbeRecord(row,batch,batch.now);
        if(prior?.publicationRecordId!==baseRecordId)active.delete(code);
        if(!baseRecordId)continue;
        if(nominated.has(code))baseRecords.set(code,baseRecordId);
        else if(expired&&prior?.publicationRecordId===baseRecordId&&!requested.has(code)&&codes.length<seats&&
          batch.now-prior.baseAt<=FIVE_MINUTES_MS+QUOTE_NOTIFY_MAX_AGE_MS){
          codes.push(code);
          baseRecords.set(code,baseRecordId);
        }
      }
    }
    return {codes,register(plan){
      if(current&&baseRecords.size)round={plan,batch,baseRecords,continued:new Set(codes)};
      else active.clear();
    }};
  });
  return api;
}
function publicFollowCodes(batch) {
  const now = batch?.now;
  if (!Number.isSafeInteger(now) || now <= 0 || now > MAX_MARKET_INSTANT) return [];
  const day = aShareCalendarDate(now);
  const observations = batch.observations;
  const withdrawn = row => isPublicDiscovery(row) &&
    (row.retracted === true || row.status === 'withdrawn') && Number.isSafeInteger(row.ts) && row.ts <= now;
  const signals = intradayDiscoveries(batch.signals?.filter(row => !row?.watchCondition && !withdrawn(row)), day, now).items.filter(row => {
    const current = observations?.get(row.code);
    return !withdrawn(current) || current.ts < row.discoveredAt;
  });
  const tracking = [];
  for (const row of observations?.values() ?? []) {
    if (!isPublicDiscovery(row) || !isWatchCode(row.code) || withdrawn(row) || !row.matchedStrategies?.length ||
        !Number.isSafeInteger(row.ts) || row.ts > now || now - row.ts > NOMINATION_MAX_AGE_MS) continue;
    const proof = quoteUseEligibility(row, row.ts);
    if (proof.canNotify && proof.tradeDate === day) tracking.push(row);
  }
  tracking.sort((a, b) => b.ts - a.ts || a.code.localeCompare(b.code));
  return [...signals, ...tracking].map(row => row.code).filter(isWatchCode);
}
function monitorPlan(accounts, candidates, sectors, offset = 0, watch = [], batch = null) {
  const held = heldCodes(accounts);
  // Normal-sized portfolios retain their existing request order. Oversized
  // portfolios rotate a stable order, without increasing the provider budget.
  let ordered = held;
  let nextOffset = 0;
  if (held.length > MONITOR_CAPACITY) {
    const sorted = [...held].sort();
    const start = Number.isSafeInteger(offset) && offset >= 0 ? offset % sorted.length : 0;
    ordered = [...sorted.slice(start), ...sorted.slice(0, start)];
    nextOffset = (start + MONITOR_CAPACITY) % sorted.length;
  }
  const requested = new Set(ordered.slice(0, MONITOR_CAPACITY));
  const optional = new Set([
    ...(candidates || []).slice(0, 100).map(row => row?.code),
    ...(sectors || []).slice(0, 20).map(row => row?.leaderCode)
  ].filter(code => typeof code === 'string' && /^\d{6}$/.test(code)));
  const heldSet = new Set(held);
  for (const code of optional) if (requested.size < MONITOR_CAPACITY) requested.add(code);
  const strategyCodes = [...requested];
  // An optional watch may fill spare places once the existing strategy and
  // holding plan has been allocated. Its quotes are for observation only.
  // A27 defense in depth: an injected/legacy reader cannot exhaust quote slots
  // with invalid or repeated codes; the original private watch cap stays 20.
  // Filter and de-duplicate before taking the 20 identities. Otherwise
  // repeated/invalid prefix entries can silently starve later valid watches.
  const privateWatch = [], seenWatch = new Set();
  if (Array.isArray(watch)) for (let i=0; i<Math.min(watch.length,256)&&privateWatch.length<20; i++) {
    const code=watch[i];
    if(!isWatchCode(code)||seenWatch.has(code)) continue;
    seenWatch.add(code); privateWatch.push(code);
  }
  for (const code of privateWatch) if (requested.size < MONITOR_CAPACITY) requested.add(code);
  // Follow publicly evidenced matches and active observations alongside new discoveries.
  // The rotating half continues to cover candidates outside the priority group.
  const follow = publicFollowCodes(batch);
  // Reserve only spare transport places. Do not include personal holdings
  // in any of the original portfolio, watch or public reporting populations.
  const available = MONITOR_CAPACITY - requested.size;
  const privateCount = batch?.reserveFocus?.(new Set(requested),available);
  const seats = available - (Number.isInteger(privateCount)&&privateCount>=0&&privateCount<=available?privateCount:0);
  // Scan a mutable publication once per synchronous plan. The private
  // reservation callback has completed, and this partition never survives
  // to another plan unless it already qualified for the frozen cache.
  const groups = discoveryGroups(batch);
  const discoveries = currentDiscoveryCodes(batch,groups,false);
  const publicQueue = [];
  for (let i = 0; i < Math.max(follow.length, discoveries.length); i++) {
    if (i < follow.length) publicQueue.push(follow[i]);
    if (i < discoveries.length) publicQueue.push(discoveries[i]);
  }
  const publicCandidates = [...new Set(publicQueue)].filter(code => !requested.has(code));
  let cursor=batch?.afterCode||'';
  let selected=publicCandidates;
  if(publicCandidates.length>seats){
    // Reserve half for current priorities and rotate the rest by identity
    // across the full public queue.
    const leaders=publicCandidates.slice(0,Math.floor(seats/2));
    const tail=publicCandidates.slice(leaders.length).sort();
    const after=tail.findIndex(code=>code>cursor);
    const circulating=after>0?[...tail.slice(after),...tail.slice(0,after)]:tail;
    const rotated=circulating.slice(0,seats-leaders.length);
    if(rotated.length)cursor=rotated[rotated.length-1];
    selected=[...leaders,...rotated];
  }
  for(const code of selected){requested.add(code);strategyCodes.push(code);optional.add(code);}
  // Use spare places only. Hold the same set throughout this nomination so
  // a real 60-second pair can mature, and rotate across base publications.
  const speedCodes=[];
  const free=seats-selected.length;
  if(free>0&&batch?.enableSpeedObservation===true){
    const probes=currentDiscoveryCodes(batch,groups,true).filter(code=>!requested.has(code)&&batch.rosterCodes?.has(code));
    if(probes.length){
      const start=(Math.floor(batch.receivedAt/allMarket.producerMs)*free)%probes.length;
      for(const code of [...probes.slice(start),...probes.slice(0,start)].slice(0,free)){
        requested.add(code);speedCodes.push(code);
      }
    }
  }
  const continuation=continuationPlanners.get(batch?.speedContinuation)?.(batch,requested,free-speedCodes.length,speedCodes);
  const speedContinuationCodes=continuation?.codes??[];
  for(const code of speedContinuationCodes)requested.add(code);
  // Capture only seats whose sole authority was this publication. Positions,
  // pool, sector, private watches and independent public follows keep their
  // original paths. The tick-local map is never part of a coverage receipt.
  const followed=new Set(follow);
  const nominated=new Set([...selected.filter(code=>!followed.has(code)),...speedCodes]);
  const immutableDiscovery=nominated.size>0&&batchCache.get(batch.rows)?.at===batch.receivedAt;
  const discoveryNominations=new Map();
  if(nominated.size){
    const base=uniqueRows(batch.rows,nominated);
    for(const code of nominated)discoveryNominations.set(code,discoveryIdentity(base.get(code)));
  }
  const plan={ codes: [...requested], speedCodes, speedContinuationCodes, discoveryNominations, immutableDiscovery,
    strategyCodes, held, nextOffset, nextDiscoveryCode:cursor,
    watchRequested: privateWatch.filter(code => requested.has(code)).length, watchTotal: privateWatch.length,
    marketCodes: strategyCodes.filter(code => optional.has(code)),
    optional: [...optional].filter(code => !heldSet.has(code)) };
  continuation?.register(plan);
  return plan;
}
function discoveryIdentity(row){
  const id=quoteRecordId(row);
  if(!id||!discoveryInputs(row))return null;
  return JSON.stringify([id,row.name,row.pct,row.turnover,row.amount,row.floatCap,
    row.speed??null,row.speed==null?null:row.speedEvidence?.recordId]);
}
// A new receipt can describe an old source tick. Recheck the exact public
// nomination after transport and compare source clocks before any promotion.
// No replacement price, additional request, or extension of either deadline.
function reviewDiscoveryNominations(plan,rows,{publication,startedAt,now,rejected,dispatches,conflictTicks=[]}){
  const wanted=plan.discoveryNominations,withdrawn=[],unconfirmed=[];
  let missingDispatch=0;
  if(!stablePublicationSlots(publication?.rows)||!validTime(startedAt)||startedAt<publication.receivedAt||
     !validTime(now)||startedAt>now)return {withdrawn:[...wanted.keys()],unconfirmed,missingDispatch};
  const probes=new Set(plan.speedCodes);
  const base=uniqueRows(publication.rows,wanted);
  // The existing cache is restricted to immutable, primitive publications.
  // Re-age those exact rows directly. Recheck mutable inputs against all
  // original discovery rules, once per nominated row and its original role.
  const eligible=new Set();
  if(plan.immutableDiscovery&&batchCache.get(publication.rows)?.at===publication.receivedAt){
    if(now-publication.receivedAt<=NOMINATION_MAX_AGE_MS)for(const [code,row] of base)
      if(baseQuoteEligibility(row,now).screeningEligible)eligible.add(code);
  }else{
    const selected=[...base.values()].filter(Boolean);
    for(const probe of [false,true]){
      const subset=selected.filter(row=>probes.has(row.code)===probe);
      for(const code of batchDiscoveryCodes({rows:subset,receivedAt:publication.receivedAt,now},probe))eligible.add(code);
    }
  }
  const quotes=uniqueRows(rows,wanted);
  for(const [code,original] of wanted){
    const prior=base.get(code),row=quotes.get(code),probe=probes.has(code);
    if(!eligible.has(code)||!original||original!==discoveryIdentity(prior)||
      publication.originalMembers&&(!publication.originalMembers.has(code)||!publication.rosterCodes?.has(code))||
      probe&&(!publication.speedCurrent||!publication.rosterCodes?.has(code))){
      withdrawn.push(code);
      continue;
    }
    const dispatched=row&&dispatches?.get(row);
    const verified=row&&validTime(dispatched)&&dispatched>=startedAt&&validTime(row.receivedAt)&&
      dispatched<=row.receivedAt&&row.receivedAt<=now;
    if(row&&!verified)missingDispatch++;
    if(!verified||rejected?.has(code)||conflictTicks.some(t=>t?.code===code&&(!validTime(t.quoteAt)||t.quoteAt>=row.quoteAt))||
      row.quoteAt<=prior.quoteAt||
      !probe&&(row.priceBasis!=='unadjusted'||!quoteUseEligibility(row,now).canNotify))unconfirmed.push(code);
  }
  return {withdrawn,unconfirmed,missingDispatch};
}
// A four-input observation remains transport-only. Only a new, valid f22
// and ALL the original discovery conditions can restore the ordinary path.
function recoveredSpeedCodes(plan,rows,now,startedAt=0){
 if(!plan?.speedCodes?.length||!Array.isArray(rows))return [];
 const wanted=new Set(plan.speedCodes);
 const subset=rows.filter(q=>wanted.has(q?.code));
 const qualified=new Set(batchDiscoveryCodes({rows:subset,receivedAt:now,now}));
 return subset.filter(q=>qualified.has(q.code)&&nativeSpeedEvidence(q,now)?.receivedAt>=startedAt).map(q=>q.code);
}
function monitorCoverage(plan, rows, now, status = 'observed', accounts = null, rejected = null) {
  const requested = new Set(plan.codes), held = new Set(accounts === null ? plan.held : heldCodes(accounts));
  const plannedHeld = new Set(plan.held);
  const heldChanged = held.size !== plannedHeld.size || [...held].some(code => !plannedHeld.has(code));
  const observed = new Map(), fresh = new Map(), conflicts=new Set();
  // The provider withholds disputed rows and clears resolved rejections before returning.
  if (status === 'observed' && rejected) {
    for (const code of requested) {
      if (held.has(code) && rejected.get(code) === 'conflict') conflicts.add(code);
    }
  }
  for (const row of rows || []) {
    if (!requested.has(row?.code) || !held.has(row.code)) continue;
    const use = quoteUseEligibility(row, now);
    const conflict=row.sourceConflict===true||row.conflict===true||row.evidenceStatus==='conflict'||row.quoteStatus==='conflict'||
      (row.source!=null&&row.quoteSource!=null&&row.source!==row.quoteSource)||
      (row.tradeDate!=null&&row.tradeDate!==use.tradeDate);
    const identity=JSON.stringify([row.price,use.quoteAt,use.receivedAt,use.quoteSource,use.mode,use.canTrade,conflict]);
    const prior=observed.get(row.code);
    if(conflict||prior&&prior.identity!==identity)conflicts.add(row.code);
    if(!prior)observed.set(row.code,{identity,use});
  }
  for(const [code,{use}] of observed)if(!conflicts.has(code)&&use.canTrade)fresh.set(code,use.quoteAgeMs);
  const heldRequested = plan.codes.filter(code => held.has(code)).length;
  const receipt={ basis: 'tick-return-snapshot', status, checkedAt: now, capacity: MONITOR_CAPACITY,
    requested: plan.codes.length, heldTotal: held.size, heldRequested,
    plannedHeldTotal: plannedHeld.size, heldChanged,
    heldDeferred: held.size - heldRequested, heldFresh: fresh.size, heldConflicting:conflicts.size,
    heldUncovered: held.size - fresh.size,
    heldCoveragePct: held.size ? +(fresh.size / held.size * 100).toFixed(2) : null,
    maxHeldQuoteAgeMs: fresh.size ? Math.max(...fresh.values()) : null,
    optionalTotal: plan.optional.length, optionalRequested: plan.optional.filter(code => requested.has(code)).length,
    optionalDeferred: plan.optional.filter(code => !requested.has(code)).length,
    capacityExceeded: held.size > MONITOR_CAPACITY,
    complete: status === 'observed' && !heldChanged && fresh.size === held.size };
  if(Number.isSafeInteger(now)&&now>0&&!heldChanged&&['observed','fetch-failed'].includes(status)){
    receipts.set(receipt,{status,checkedAt:now,populationHash:heldPopulationHash(held),expectedSymbols:held.size,
      requestedSymbols:heldRequested,conflictingSymbols:conflicts.size,quoteTimes:[...fresh.values()].map(age=>now-age)});
  }
  return receipt;
}
// A newly sampled minute must use an original in-process monitor receipt for
// the exact current holding population, not a reconstructed or stale result.
function monitorEvidenceForRuntime(receipt,accounts,now){
  const data=receipt&&receipts.get(receipt);
  if(!data||!Number.isSafeInteger(now)||now<data.checkedAt||now-data.checkedAt>15000||
      Math.floor((now+28800000)/86400000)!==Math.floor((data.checkedAt+28800000)/86400000))return null;
  const codes=heldCodes(accounts);
  if(data.expectedSymbols!==codes.length||data.populationHash!==heldPopulationHash(codes))return null;
  const freshSymbols=data.status==='observed'?data.quoteTimes.filter(at=>at<=now&&now-at<=15000).length:0;
  return {scope:HELD_SCOPE,status:data.status,checkedAt:data.checkedAt,observedAt:now,populationHash:data.populationHash,
    expectedSymbols:data.expectedSymbols,requestedSymbols:data.requestedSymbols,freshSymbols,conflictingSymbols:data.conflictingSymbols,verifiedExternal:false};
}
module.exports = { discoveryMeasures, discoverySpeedReceipt, recoveredSpeedCodes, createSpeedObservationContinuation, completeDiscoveryFields, batchDiscoveryCodes, MONITOR_CAPACITY, heldCodes, monitorPlan, monitorCoverage, monitorEvidenceForRuntime, reviewDiscoveryNominations, HELD_SCOPE, heldPopulationHash };
