'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const { createRequire } = require('node:module');
const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');
const productionRequire = createRequire(require.resolve('../server.js'));
const now = Date.parse('2026-11-13T10:00:00+08:00');
const codes = n => Array.from({ length: n }, (_, i) => String(600000 + i));
const positions = n => Object.fromEntries(codes(n).map(code => [code, { shares: 100 }]));

// Execute the real tick prefix through collection/coverage, without signals,
// account writes, network or notifications. Preserve state between invocations.
function monitor(n, respond = requested => requested.map(code => ({ code, price: 10,
  quoteAt: now - 1000, receivedAt: now, quoteSource: 'tencent', canTrade: true }))) {
  const requests = [], ingested = [], watch = [];
  const c = vm.createContext({ require: productionRequire, Date: { now: () => now },
    S: { loop: { running: false }, candidatePool: [{ code: '000001' }], sectors: [], inflowHistory: new Map() },
    PAPER: { pool: { positions: positions(n) }, pre: { positions: {} } }, monitorCodes: [],
    fastStockWatch: { read: () => watch.map(code => ({ code })) },
    ingestPx(rows) { ingested.push(Array.from(rows, row => row.code)); },
    em: { async fetchBatchSnapshot(requested, options) {
      requests.push(Array.from(requested));
      return respond(requested, options);
    } }
  });
  const a = source.indexOf('const observeFastStockMoves =');
  const b = source.indexOf('    const alerts = [];', a);
  assert.ok(a >= 0 && b > a);
  // Close the original try block and tracing callback without executing the
  // later signal/account/notification code; keep the real collection prefix.
  vm.runInContext(source.slice(a, b) + '\n} finally { strategies.end(); S.loop.running = false; } }); }', c);
  return { c, requests, ingested, watch, observations: vm.runInContext('_radarPublicObservations', c), run: () => c.tick() };
}

test('normal monitoring keeps pool-external holdings before candidates and deduplicates across accounts', async () => {
  const h = monitor(1);
  h.c.PAPER.pre.positions = positions(1);
  await h.run();
  assert.deepEqual(h.requests[0], ['600000', '000001']);
  assert.equal(h.c.S.fastStockMoves.observed, 2);
  assert.equal(h.c.S.marketFastStockMoves.observed, 1);
  h.c.S.candidatePool.push({code:'600000'});
  await h.run();
  assert.deepEqual(h.requests[1], ['600000', '000001']);
  assert.equal(h.c.S.marketFastStockMoves.observed, 2, 'both stocks are now nominated independently of the holdings');
});

test('221 holdings rotate within the unchanged 220-symbol budget instead of starving the last stock', async () => {
  const h = monitor(221);
  h.watch.push('300001');
  await h.run(); await h.run();
  assert.ok(h.requests.every(request => request.length === 220));
  assert.equal(new Set(h.requests.flat()).size, 221);
  assert.ok(h.requests.every(request => !request.includes('000001')), 'holdings retain priority');
  assert.ok(h.requests.every(request => !request.includes('300001')));
});

test('private watch uses spare capacity without entering strategy prices or public coverage', async () => {
  const h = monitor(1);
  h.watch.push('300001');
  await h.run();
  assert.deepEqual(h.requests[0], ['600000', '000001', '300001']);
  assert.deepEqual(h.ingested[0], ['600000', '000001']);
  assert.equal(h.c.S.fastStockMoves.watchRequested, 1);
  assert.equal(h.c.S.fastStockMoves.observed, 3);
  assert.equal(h.c.S.marketFastStockMoves.observed, 1);
  assert.equal(h.c.S.marketFastStockMoves.watchRequested, undefined);
});

test('real tick requests evidenced public matches and active observations and stops on withdrawal', async () => {
  const h = monitor(1);
  h.watch.push('300005');
  const quote = { price: 10, quoteSource: 'tencent', quoteAt: now - 1000, receivedAt: now, canTrade: true, canNotify: true };
  const signal = { ...quote, code: '600010', publicMarketDiscovery: true, evidenceArchiveStatus: 'archived',
    signalId: 'fixture', type: '趋势票', ts: now, qualityEvidence: { canNotify: true } };
  const observation = { ...quote, code: '600020', publicMarketDiscovery: true, ts: now, matchedStrategies: [{ id: 'trend' }] };
  h.c.S.signals = [signal, { ...signal, code: '600011', publicMarketDiscovery: false },
    { ...signal, code: '600012', ts: now + 1 },
    { ...signal, code: '600013', quoteAt: now - 86401000, receivedAt: now - 86400000, ts: now - 86400000 },
    { ...signal, code: '600014', watchCondition: { price: 10 } }];
  const observations = [[observation.code, observation],
    ['600021', { ...observation, code: '600021', status: 'withdrawn' }],
    ['600022', { ...observation, code: '600022', quoteAt: now - 15001 }],
    ['600023', { ...observation, code: '600023', publicMarketDiscovery: false }],
    ['600024', { ...observation, code: '600024', quoteAt: now - 91001, receivedAt: now - 91000, ts: now - 91000 }]];
  for (const [code, row] of observations) h.observations.set(code, row);
  await h.run();
  assert.deepEqual(h.requests[0], ['600000', '000001', '300005', '600010', '600020']);
  assert.deepEqual(h.ingested[0], ['600000', '000001', '600010', '600020']);
  assert.equal(h.c.S.marketFastStockMoves.observed, 3);
  h.observations.set(signal.code, { ...observation, code: signal.code, retracted: true });
  await h.run();
  assert.deepEqual(h.requests[1], ['600000', '000001', '300005', '600020']);
});

test('the original rotation covers new market candidates and tracked matches under pressure', () => {
  const { monitorPlan } = require('../src/core/monitor-capacity');
  const held = { pool: { positions: positions(216) } };
  const quote = { name: '公开样本', price: 10, quoteSource: 'tencent', quoteAt: now - 1000,
    receivedAt: now, canTrade: true, canNotify: true };
  const rows = Array.from({ length: 12 }, (_, i) => ({ ...quote, code: String(601000 + i),
    pct: 4, speed: 12 - i, turnover: 3, amount: 3e8, floatCap: 40e8 }));
  const observations = new Map(Array.from({ length: 12 }, (_, i) => {
    const code = String(602000 + i);
    return [code, { ...quote, code, publicMarketDiscovery: true, ts: now, matchedStrategies: [{ id: 'trend' }] }];
  }));
  let afterCode;
  const seen = new Set();
  for (let round = 0; round < 12; round++) {
    const plan = monitorPlan(held, [], [], 0, [], { rows, now, receivedAt: now, observations, afterCode });
    assert.equal(plan.codes.length, 220);
    assert.deepEqual(plan.marketCodes.slice(0, 2), ['602000', '601000']);
    for (const code of plan.marketCodes) seen.add(code);
    afterCode = plan.nextDiscoveryCode;
  }
  assert.deepEqual([...seen].sort(), [...rows.map(row => row.code), ...observations.keys()]);
});

test('overflow records an explicit incomplete snapshot and retains original quote ages', async () => {
  const h = monitor(221);
  await h.run();
  const status = h.c.S.loop.monitor;
  assert.equal(status.heldTotal, 221);
  assert.equal(status.heldRequested, 220);
  assert.equal(status.heldDeferred, 1);
  assert.equal(status.heldFresh, 220);
  assert.equal(status.heldUncovered, 1);
  assert.equal(status.capacityExceeded, true);
  assert.equal(status.complete, false);
  assert.equal(status.maxHeldQuoteAgeMs, 1000);
  assert.equal(status.checkedAt, now);
  assert.ok(status.heldCoveragePct < 100);
});

test('missing, stale, future and observation-only rows cannot inflate held coverage', async () => {
  const h = monitor(5, requested => requested.filter(code => code !== '600004').map((code, i) => ({ code, price: 10,
    quoteSource: 'tencent', quoteAt: [now - 15000, now - 15001, now + 1, now][i] ?? now,
    receivedAt: now, canTrade: i !== 3 })));
  await h.run();
  assert.equal(h.c.S.loop.monitor.heldFresh, 1);
  assert.equal(h.c.S.loop.monitor.heldUncovered, 4);
  assert.equal(h.c.S.loop.monitor.heldCoveragePct, 20);
  assert.equal(h.c.S.loop.monitor.maxHeldQuoteAgeMs, 15000);
});

test('collection failure preserves the failed held receipt and keeps source conflicts in focus diagnostics', async () => {
  const h = monitor(221, (_requested, {rejected}) => {
    rejected.set('600000', 'conflict');
    throw Error('fixture outage');
  });
  await assert.rejects(h.run(), /fixture outage/);
  assert.equal(h.c.S.loop.monitor.status, 'fetch-failed');
  assert.equal(h.c.S.loop.monitor.heldFresh, 0);
  assert.equal(h.c.S.loop.monitor.heldUncovered, 221);
  assert.equal(h.c.S.loop.monitor.heldConflicting, 0);
  assert.equal(h.c.S.fastStockMoves.cadence.conflict, 1);
});

test('a deferred stock loses its old funds baseline, even when it returns in the next tick', async () => {
  const h = monitor(221);
  h.c.S.inflowHistory.set('600220', [{ mainInflow: 100, t: now - 5000 }]);
  await h.run();
  assert.equal(h.c.S.inflowHistory.has('600220'), false);
});

test('large holding sets get bounded, duplicate-free service across consecutive cycles', async () => {
  const h = monitor(661);
  for (let i = 0; i < 4; i++) await h.run();
  assert.ok(h.requests.every(request => request.length === 220 && new Set(request).size === 220));
  assert.equal(new Set(h.requests.flat()).size, 661);
  // A changed portfolio still uses current symbols, and does not retain removed holdings.
  delete h.c.PAPER.pool.positions['600000'];
  h.c.PAPER.pool.positions['601000'] = { shares: 100 };
  const seen = new Set();
  for (let i = 0; i < 4; i++) { await h.run(); h.requests.at(-1).forEach(code => seen.add(code)); }
  assert.equal(seen.has('600000'), false);
  assert.equal(seen.has('601000'), true);
});

test('a holding added during collection cannot produce a falsely complete coverage snapshot', async () => {
  const h = monitor(1, requested => {
    h.c.PAPER.pre.positions['600999'] = { shares: 100 };
    return requested.map(code => ({code, price: 10, quoteSource: 'tencent',
      quoteAt: now, receivedAt: now, canTrade: true}));
  });
  await h.run();
  assert.equal(h.c.S.loop.monitor.heldChanged, true);
  assert.equal(h.c.S.loop.monitor.heldTotal, 2);
  assert.equal(h.c.S.loop.monitor.heldFresh, 1);
  assert.equal(h.c.S.loop.monitor.heldUncovered, 1);
  assert.equal(h.c.S.loop.monitor.complete, false);
});

test('capacity reached during one automatic buy batch commits only the first allowed purchase', () => {
  const skipped = []; let saves = 0;
  const account = { enabled: true, cash: 100000, positions: {}, trades: [] };
  const c = vm.createContext({ require: productionRequire, Date, S: {ztCodes: new Set()},
    isReplica: () => false, isContinuousTrading: () => true, skipAdd: reason => skipped.push(reason),
    PAPER_CFG: {pool: {maxPos: 5, name: 'fixture'}}, PAPER: {pool: account, pre: {positions: positions(219)}},
    paperAuthorityQuotes: () => ({'000001': {price: 10}, '000002': {price: 10}}),
    paperEquity: () => 100000, paperFeeAmount: () => 5, paperLotOf: () => 100,
    A: {isLimitUp: () => false}, numNeutral: () => 0, dataCapOf: () => 100,
    savePaper: () => { saves++; return true; }, pushPaperDigest() {} });
  const a = source.indexOf('function paperBuy('), b = source.indexOf('\n}\n', a);
  vm.runInContext(source.slice(a, b + 2), c);
  c.paperBuy('pool', [{code: '000001'}, {code: '000002'}], new Map(), () => 'fixture');
  assert.deepEqual(Object.keys(account.positions), ['000001']);
  assert.equal(account.trades.length, 1);
  assert.equal(saves, 1);
  assert.deepEqual(skipped, ['buyMonitorCapacity']);
});

for (const n of [219, 220, 221]) {
  test(`real automatic buy checks monitor capacity for ${n} distinct existing holdings`, () => {
    const skipped = []; let quoteReads = 0;
    const c = vm.createContext({ require: productionRequire, isReplica: () => false,
      isContinuousTrading: () => true, skipAdd: reason => skipped.push(reason),
      PAPER_CFG: { pool: { maxPos: 5 } },
      PAPER: { pool: { enabled: true, positions: {} }, pre: { positions: positions(n) } },
      paperAuthorityQuotes() { quoteReads++; return {}; } });
    const a = source.indexOf('function paperBuy('), b = source.indexOf('\n}\n', a);
    vm.runInContext(source.slice(a, b + 2), c);
    c.paperBuy('pool', [{ code: '000001' }], new Map(), () => 'fixture');
    assert.equal(skipped.includes('buyMonitorCapacity'), n >= 220);
    assert.equal(quoteReads, n >= 220 ? 0 : 1);
  });
}

test('contradictory held quote duplicates cannot inflate original monitor coverage', async () => {
  const h = monitor(3, requested => {
    const rows=requested.map(code=>({code,price:10,quoteAt:now-1000,receivedAt:now,quoteSource:'tencent',canTrade:true}));
    return [...rows.map(row=>row.code==='600001'?{...row,sourceConflict:true}:row),
      {...rows[0],price:11}, {...rows[2]}];
  });
  await h.run();const r=h.c.S.loop.monitor;
  assert.equal(r.heldConflicting,2);assert.equal(r.heldFresh,1);assert.equal(r.heldUncovered,2);assert.equal(r.complete,false);
});

test('held coverage counts withheld source conflicts once and a newer recovered quote clears them', async () => {
  const {monitorEvidenceForRuntime} = require('../src/core/monitor-capacity');
  let recovered = false;
  const h = monitor(5, (requested, {rejected}) => {
    const rows = requested.map(code => ({code, price: 10, quoteAt: now - (recovered ? 500 : 1000),
      receivedAt: now, quoteSource: 'tencent', canTrade: true}));
    if (recovered) return rows;
    rejected.set('600000', 'conflict');
    rejected.set('600001', 'conflict');
    rejected.set('600002', 'expiredWaiting');
    rejected.set('000001', 'conflict');
    rejected.set('000002', 'conflict');
    return rows.filter(row => ['600001', '600004'].includes(row.code))
      .map(row => row.code === '600001' ? {...row, sourceConflict: true} : row);
  });
  h.c.HD = {
    reserveFocus: () => ['000002'],
    async collectFocus(publicCodes, extra, load) {
      return (await load([...publicCodes, ...extra], extra)).filter(row => publicCodes.includes(row.code));
    }
  };
  await h.run();
  const first = h.c.S.loop.monitor;
  assert.equal(first.heldConflicting, 2);
  assert.equal(first.heldFresh, 1);
  assert.equal(first.heldUncovered, 4);
  assert.equal(first.complete, false);
  const receipt = monitorEvidenceForRuntime(first, h.c.PAPER, now);
  assert.equal(receipt.conflictingSymbols, 2);
  assert.equal(receipt.freshSymbols, 1);
  assert.doesNotMatch(JSON.stringify(receipt), /"000002"|"600000"/);

  recovered = true;
  await h.run();
  const next = h.c.S.loop.monitor;
  assert.equal(next.heldConflicting, 0);
  assert.equal(next.heldFresh, 5);
  assert.equal(next.complete, true);
});

test('runtime uses only original monitor receipts for unchanged holdings and re-ages each original quote', async () => {
  const {monitorEvidenceForRuntime,heldPopulationHash}=require('../src/core/monitor-capacity');
  const h=monitor(3,requested=>requested.map((code,i)=>({code,price:10,quoteAt:now-([1000,14999,15000][i]??1000),receivedAt:now,quoteSource:'tencent',canTrade:true})));
  h.watch.push('300001');await h.run();const r=h.c.S.loop.monitor;
  const first=monitorEvidenceForRuntime(r,h.c.PAPER,now),later=monitorEvidenceForRuntime(r,h.c.PAPER,now+2);
  assert.equal(first.expectedSymbols,3);assert.equal(first.requestedSymbols,3);assert.equal(first.freshSymbols,3);
  assert.equal(first.populationHash,heldPopulationHash(['600000','600001','600002']));assert.equal(later.freshSymbols,1);
  assert.equal(monitorEvidenceForRuntime({...r},h.c.PAPER,now),null);
  assert.equal(monitorEvidenceForRuntime(r,h.c.PAPER,now-1),null);assert.equal(monitorEvidenceForRuntime(r,h.c.PAPER,now+15001),null);
  assert.equal(first.verifiedExternal,false);assert.doesNotMatch(JSON.stringify(first),/"600000"|"300001"|quoteTimes/);
  delete h.c.PAPER.pool.positions['600002'];h.c.PAPER.pool.positions['600099']={shares:100};
  assert.equal(monitorEvidenceForRuntime(r,h.c.PAPER,now),null,'equal count is not the same population');
});

test('failed and capacity-deferred monitor observations preserve the complete holding denominator', async () => {
  const {monitorEvidenceForRuntime}=require('../src/core/monitor-capacity');
  const overflow=monitor(221);await overflow.run();const receipt=monitorEvidenceForRuntime(overflow.c.S.loop.monitor,overflow.c.PAPER,now);
  assert.deepEqual([receipt.expectedSymbols,receipt.requestedSymbols,receipt.freshSymbols],[221,220,220]);
  const failed=monitor(3,()=>{throw Error('source outage');});await assert.rejects(failed.run(),/source outage/);
  const bad=monitorEvidenceForRuntime(failed.c.S.loop.monitor,failed.c.PAPER,now);
  assert.deepEqual([bad.status,bad.expectedSymbols,bad.freshSymbols],['fetch-failed',3,0]);
  const empty=monitor(0);await empty.run();assert.equal(monitorEvidenceForRuntime(empty.c.S.loop.monitor,empty.c.PAPER,now).expectedSymbols,0);
});

test('A27 watch budget refuses malformed, duplicate and over-cap identities while keeping private quotes out of strategy', () => {
 const {monitorPlan,MONITOR_CAPACITY}=require('../src/core/monitor-capacity');
 const plan=monitorPlan({},[{code:'000001'}],[],0,['300001','300001','999999','../x',null,'920001',{}]);
 assert.deepEqual(plan.codes,['000001','300001','920001']);
 assert.deepEqual(plan.strategyCodes,['000001']);
 assert.equal(plan.watchTotal,2);
 assert.equal(plan.watchRequested,2);
 assert.ok(plan.codes.length<=MONITOR_CAPACITY);
 for(const invalid of [null,undefined,{},'300001']){
  const absent=monitorPlan({},[],[],0,invalid);
  assert.deepEqual(absent.codes,[]);
  assert.equal(absent.watchTotal,0);
 }
 const many=Array.from({length:22},(_,i)=>'600'+String(i).padStart(3,'0'));
 const bounded=monitorPlan({},[],[],0,many);
 assert.equal(bounded.watchTotal,20);
 assert.equal(bounded.watchRequested,20);
 assert.equal(bounded.codes.length,20);
 const duplicatePrefix=monitorPlan({},[],[],0,[...Array(20).fill('300001'),'920001']);
 assert.deepEqual(duplicatePrefix.codes,['300001','920001'],'duplicate entries cannot hide later valid watch IDs');
 assert.equal(duplicatePrefix.watchTotal,2);
 const adversarial=monitorPlan({},[],[],0,[...Array(257).fill('invalid'),'920001']);
 assert.equal(adversarial.watchTotal,0,'untrusted reader scans at most 256 slots');
 const reserved=monitorPlan({pool:{positions:{'600001':{shares:1}}}},[],[],0,['600001','300001']);
 assert.deepEqual(reserved.codes,['600001','300001']);
 assert.deepEqual(reserved.strategyCodes,['600001']);
 assert.equal(reserved.watchTotal,2);
 assert.equal(reserved.watchRequested,2);
});

test('real tick gives manual holdings spare seats without public strategy or radar exposure',async()=>{
 const h=monitor(1);
 h.c.HD={reserveFocus(used,seats){assert.ok(!used.has('000002'));assert.ok(seats>0);return ['000002'];},
  async collectFocus(publicCodes,extra,load){
   const rows=await load([...publicCodes,...extra],extra);
   return rows.filter(row=>publicCodes.includes(row.code));
  }};
 await h.run();
 assert.deepEqual(h.requests[0],['600000','000001','000002']);
 assert.deepEqual(h.ingested[0],['600000','000001']);
 assert.equal(JSON.stringify(h.c.S).includes('"000002"'),false);
});

test('spare places can reobserve a valid roster candidate but cannot waive native speed or displace watches',()=>{
 const {monitorPlan,recoveredSpeedCodes}=require('../src/core/monitor-capacity');
 const quote={code:'600030',priceBasis:'unadjusted',quoteSource:'tencent',name:'观察',price:11,pct:3,turnover:4,
  amount:3e8,floatCap:6e9,quoteAt:now-1000,receivedAt:now,canTrade:true,speed:null};
 const batch={rows:[quote],now,receivedAt:now,enableSpeedObservation:true,rosterCodes:new Set([quote.code])};
 const plan=monitorPlan({},[],[],0,[],batch);
 assert.deepEqual(plan.speedCodes,[quote.code]);assert.deepEqual(plan.strategyCodes,[]);assert.deepEqual(plan.marketCodes,[]);
 for(const override of [{rosterCodes:new Set()},{rows:[quote,quote]},{enableSpeedObservation:false},{now:now+90001}])
  assert.deepEqual(monitorPlan({},[],[],0,[],{...batch,...override}).speedCodes,[]);
 assert.deepEqual(monitorPlan({},[],[],0,[quote.code],batch).speedCodes,[]);
 assert.deepEqual(monitorPlan({},[],[],0,[],{...batch,reserveFocus:()=>220}).speedCodes,[]);
 const raw={...quote,speed:2,quoteSource:'eastmoney'};
 assert.deepEqual(recoveredSpeedCodes(plan,[raw],now),[raw.code]);
 for(const rows of [[quote],[raw,raw],[{...raw,sourceConflict:true}],[{...raw,priceBasis:'qfq'}],
  [{...raw,quoteSource:'tencent'}],[{...raw,speed:0}],[{...raw,pct:1}],[{...raw,quoteAt:now-15001}]])
  assert.deepEqual(recoveredSpeedCodes(plan,rows,now),[]);
});

test('base nominations re-age frozen rows and missing-speed probes without extending their nomination lifetime',()=>{
 const {batchDiscoveryCodes}=require('../src/core/monitor-capacity');
 const {quoteUseEligibility}=require('../src/core/quote-observation-view');
 const quote={code:'600030',priceBasis:'unadjusted',quoteSource:'eastmoney',name:'观察',price:11,
  pct:3,turnover:4,amount:3e8,floatCap:6e9,quoteAt:now-540000,receivedAt:now-539500,canTrade:true,speed:2};
 const probe={...quote,code:'600031',quoteSource:'tencent',speed:null};
 const recent={...quote,code:'600032',quoteAt:now-300000,receivedAt:now-299500,speed:1};
 const rows=Object.freeze([quote,probe,recent].map(row=>Object.freeze(row)));
 const batch={rows,receivedAt:now,now};
 assert.equal(quoteUseEligibility(quote,now).canNotify,false);
 assert.deepEqual(batchDiscoveryCodes(batch),[quote.code,recent.code]);
 assert.deepEqual(batchDiscoveryCodes(batch,true),[probe.code]);
 assert.deepEqual(batchDiscoveryCodes({...batch,now:now+60000}),[quote.code,recent.code]);
 assert.deepEqual(batchDiscoveryCodes({...batch,now:now+60001}),[recent.code]);
 assert.deepEqual(batchDiscoveryCodes({...batch,now:now+60001},true),[]);
 assert.deepEqual(batchDiscoveryCodes({...batch,now:now+90000}),[recent.code]);
 assert.deepEqual(batchDiscoveryCodes({...batch,now:now+90001}),[]);
 const projected={...quote,code:'600033',quoteFreshness:'stale',quoteMissingReason:'stale',baseAnalysisAllowed:true,canTrade:false,canNotify:false};
 const denied={...quote,code:'600034',canNotify:false};
 const unproven={...projected,code:'600035',baseAnalysisAllowed:undefined};
 assert.deepEqual(batchDiscoveryCodes({...batch,rows:[projected,denied,unproven]}),[projected.code]);
 assert.equal(quoteUseEligibility(projected,now).canNotify,false);
});

test('base nominations keep two-receipt speed identity and stop at a trading window boundary',()=>{
 const {batchDiscoveryCodes,completeDiscoveryFields,recoveredSpeedCodes}=require('../src/core/monitor-capacity');
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const quoteAt=Date.parse('2026-11-13T11:29:30+08:00');
 const quote={code:'600030',priceBasis:'unadjusted',quoteSource:'tencent',name:'观察',price:11,
  pct:3,turnover:4,amount:3e8,floatCap:6e9,quoteAt,receivedAt:quoteAt+500,canTrade:true,speed:null};
 const source={...quote,quoteSource:'eastmoney',speedStatus:'reported',speed:2,receivedAt:quoteAt+1000};
 const joined=supplementQuoteFields(quote,source,quoteAt+1000);
 const receivedAt=quoteAt+1500,scanAt=quoteAt+15001;
 assert.equal(completeDiscoveryFields(joined,scanAt),true);
 assert.equal(completeDiscoveryFields({...joined,speedEvidence:{...joined.speedEvidence,priceRecordId:'mismatch'}},scanAt),false);
 assert.equal(completeDiscoveryFields(joined,quoteAt+999),false);
 assert.deepEqual(batchDiscoveryCodes({rows:[joined],receivedAt,now:scanAt}),[quote.code]);
 assert.deepEqual(batchDiscoveryCodes({rows:[joined],receivedAt:quoteAt+999,now:scanAt}),[]);
 assert.deepEqual(batchDiscoveryCodes({rows:[joined],receivedAt,now:quoteAt+30001}),[]);
 assert.deepEqual(recoveredSpeedCodes({speedCodes:[quote.code]},[joined],scanAt),[],
  'the focused strategy recovery still needs its original 15-second authority');
});
