'use strict';
const { quoteUseEligibility } = require('./quote-observation-view');
const { MAX_MARKET_INSTANT } = require('./a-share-calendar');
const { createHash } = require('node:crypto');
const { isProxy } = require('node:util').types;
const HELD_SCOPE='original-monitor-held-symbols-v1';
// Keep individual quote times inside the issuing process; the normal monitor
// status and runtime journal expose counts, never the extra symbol list.
const receipts=new WeakMap();
const heldPopulationHash=codes=>createHash('sha256').update(JSON.stringify([...new Set(codes)].sort())).digest('hex');
const MONITOR_CAPACITY = 220;
function heldCodes(accounts) {
  return [...new Set(Object.values(accounts || {}).flatMap(account =>
    Object.keys(account?.positions || {}).filter(code => /^\d{6}$/.test(code))))];
}
const batchCache=new WeakMap();
function batchDiscoveryCodes(batch){
  if(!Array.isArray(batch?.rows)||isProxy(batch.rows)||!Number.isSafeInteger(batch.receivedAt)||batch.receivedAt<=0||
    !Number.isSafeInteger(batch.now)||batch.now>MAX_MARKET_INSTANT||batch.now<batch.receivedAt||batch.now-batch.receivedAt>90000)return [];
  // Frozen arrays may still contain accessors with changing row identities.
  // Reject sparse/accessor slots before iteration or cache lookup.
  for(let i=0;i<batch.rows.length;i++){
    const d=Object.getOwnPropertyDescriptor(batch.rows,String(i));
    if(!d||!Object.hasOwn(d,'value'))return [];
  }
  const cached=batchCache.get(batch.rows);
  if(cached?.at===batch.receivedAt)return [...cached.codes];
  // Only a frozen, plain, primitive-row publication has a stable identity.
  // A mutable provider array may be corrected in place without changing its receipt.
  const cacheable=Object.isFrozen(batch.rows)&&batch.rows.every(row=>row&&Object.isFrozen(row)&&
    (Object.getPrototypeOf(row)===Object.prototype||Object.getPrototypeOf(row)===null)&&
    Object.values(Object.getOwnPropertyDescriptors(row)).every(d=>Object.hasOwn(d,'value')&&(d.value===null||!['object','function'].includes(typeof d.value))));
  const seen=new Set(),duplicates=new Set();
  for(const row of batch.rows){if(seen.has(row?.code))duplicates.add(row?.code);seen.add(row?.code);}
  const {isJunkName}=require('../../analysis');
  const codes=batch.rows.filter(row=>row&&typeof row.code==='string'&&/^(?:00|30|60)\d{4}$/.test(row.code)&&
    !duplicates.has(row.code)&&typeof row.name==='string'&&row.name.trim()&&!isJunkName(row.name)&&
    quoteUseEligibility(row,batch.receivedAt).canNotify&&
    [row.pct,row.speed,row.turnover,row.amount,row.floatCap].every(Number.isFinite)&&
    row.pct>=2&&row.pct<8&&row.speed>0&&row.turnover>=2&&row.turnover<=15&&row.amount>=2e8&&row.floatCap>=35e8)
    .sort((a,b)=>b.speed-a.speed||a.code.localeCompare(b.code)).map(row=>row.code);
  if(cacheable)batchCache.set(batch.rows,{at:batch.receivedAt,codes:Object.freeze([...codes])});
  return codes;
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
    if(typeof code!=='string'||!/^(?:00|30|60|68|43|83|87|88|92)\d{4}$/.test(code)||seenWatch.has(code)) continue;
    seenWatch.add(code); privateWatch.push(code);
  }
  for (const code of privateWatch) if (requested.size < MONITOR_CAPACITY) requested.add(code);
  // Discoveries are public-market inputs. A watch-only code retains its read-only role.
  const candidatesBySpeed=batchDiscoveryCodes(batch).filter(code=>!requested.has(code));
  const seats=MONITOR_CAPACITY-requested.size;
  let cursor=batch?.afterCode||'';
  let selected=candidatesBySpeed;
  if(candidatesBySpeed.length>seats){
    // Keep half of spare places for newly accelerating symbols. Rotate the rest
    // by identity so a stable high-speed group cannot starve the same tail.
    const leaders=candidatesBySpeed.slice(0,Math.floor(seats/2));
    const tail=candidatesBySpeed.slice(leaders.length).sort();
    const after=tail.findIndex(code=>code>cursor);
    const circulating=after>0?[...tail.slice(after),...tail.slice(0,after)]:tail;
    const rotated=circulating.slice(0,seats-leaders.length);
    if(rotated.length)cursor=rotated[rotated.length-1];
    selected=[...leaders,...rotated];
  }
  for(const code of selected){requested.add(code);strategyCodes.push(code);optional.add(code);}
  return { codes: [...requested], strategyCodes, held, nextOffset, nextDiscoveryCode:cursor,
    watchRequested: privateWatch.filter(code => requested.has(code)).length, watchTotal: privateWatch.length,
    marketCodes: strategyCodes.filter(code => optional.has(code)),
    optional: [...optional].filter(code => !heldSet.has(code)) };
}
function monitorCoverage(plan, rows, now, status = 'observed', accounts = null) {
  const requested = new Set(plan.codes), held = new Set(accounts === null ? plan.held : heldCodes(accounts));
  const plannedHeld = new Set(plan.held);
  const heldChanged = held.size !== plannedHeld.size || [...held].some(code => !plannedHeld.has(code));
  const observed = new Map(), fresh = new Map(), conflicts=new Set();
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
module.exports = { batchDiscoveryCodes, MONITOR_CAPACITY, heldCodes, monitorPlan, monitorCoverage, monitorEvidenceForRuntime, HELD_SCOPE, heldPopulationHash };
