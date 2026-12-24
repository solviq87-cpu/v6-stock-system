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
      const sent=c.Date.now();
      const rows=await respond(requested, options);
      if(Array.isArray(rows))for(const row of rows)if(row&&typeof row==='object'&&!options.dispatches.has(row))options.dispatches.set(row,sent);
      return rows;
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

test('normal monitor and both reads expose native ticks only to the original role and outside closing storage',async()=>{
 const h=monitor(1,requested=>requested.map(code=>({code,price:10,priceBasis:'unadjusted',quoteAt:now-1000,
  receivedAt:now,quoteSource:'eastmoney',speed:0,fiveMinuteChangePct:-1.2,canTrade:true})));
 h.watch.push('300001');
 await h.run();
 let trading=true,edit=false,asOf=now;
 const persisted=[];
 const marketCard=source.slice(source.indexOf('function marketCardState('),source.indexOf('function marketCardResponse('));
 const from=source.indexOf("  if (p === '/api/fast-stock-moves' && req.method === 'GET')");
 const route=source.slice(from,source.indexOf("  if (p === '/api/fast-stock-moves/watch'",from));
 Object.assign(h.c,{marketCardContext:()=>({session:{trading}}),marketDisplaySession:()=>({trading}),
  closingCardSnapshots:{project(_kind,value){persisted.push(JSON.stringify(value));return value},read(){return null}},
  extData:{prepareExternalSnapshot:()=>null,displayExternalSnapshot:()=>null},isEditorReq:()=>edit,
  json:(_res,body)=>body});
 h.c.em.backoffStats=()=>({marketRequests:null});
 h.c.Date.now=()=>asOf;
 vm.runInContext(marketCard+`\nfunction readMoves(p,req,res){${route}}`,h.c);
 const read=[()=>h.c.marketCardState('state',{marketFastStockMoves:h.c.S.marketFastStockMoves,
  ...(edit?{privateFastStockMoves:h.c.S.fastStockMoves}:{})}).fastStockMoves,
 ()=>h.c.readMoves('/api/fast-stock-moves',{method:'GET'},{setHeader(){}}).fastStockMoves];
 for(const get of read){
  edit=false;
  assert.deepEqual(Array.from(get().nativeTicks,r=>r.code),['000001']);
  edit=true;
  assert.deepEqual(Array.from(get().nativeTicks,r=>r.code),['600000','000001','300001']);
  assert.equal(get().nativeTicks[0].sourceFields.speed.value,0);
 }
 assert(persisted.every(saved=>!saved.includes('nativeTicks')&&!saved.includes('privateFastStockMoves')&&!saved.includes('300001')));
 trading=false;
 for(const get of read)assert.equal(get().nativeTicks,undefined);
 trading=true;asOf=now+14001;
 for(const get of read)assert.equal(get().nativeTicks,undefined);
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
  const quote = { name: '公开样本', price: 10, quoteSource: 'eastmoney', priceBasis:'unadjusted', quoteAt: now - 1000,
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

function speedObservation(now, overrides={}) {
 const {monitorPlan,createSpeedObservationContinuation}=require('../src/core/monitor-capacity');
 const code='600030',price={code,priceBasis:'unadjusted',quoteSource:'tencent',name:'观察票',price:10,
  pct:3,turnover:4,amount:3e8,floatCap:6e9,quoteAt:now-2000,receivedAt:now-1000,canTrade:true,speed:null};
 const recorder=createSpeedObservationContinuation();
 const batch={rows:[price],receivedAt:now,enableSpeedObservation:true,rosterCodes:new Set([code]),
  publicationStartedAt:now-2000,publicationVersion:'a'.repeat(64),isSpeedPublicationCurrent:()=>true,speedContinuation:recorder,...overrides};
 const plan=(at,accounts={},settings={})=>monitorPlan(accounts,[],[],0,[],{...batch,now:at,...settings});
 const receipt=(at,fields={})=>({...price,price:10+(at-now)/1000000,quoteAt:at-1000,receivedAt:at,...fields});
 return {code,batch,plan,receipt,observe:recorder.observe};
}

test('the same spare-seat focus request reaches an exact 300-second receipt after the 90-second nomination expires',()=>{
 const {createFastStockMoves}=require('../src/core/fast-stock-moves');
 const {quoteRecordId}=require('../src/core/quote-observation-view');
 const {batchDiscoveryCodes,recoveredSpeedCodes}=require('../src/core/monitor-capacity');
 const focus=createFastStockMoves(), h=speedObservation(now);
 let exact;
 for(let offset=0;offset<=300000;offset+=5000){
  const at=now+offset,plan=h.plan(at),row=h.receipt(at);
  const afterNomination=offset>90000;
  assert.deepEqual(plan.codes,[h.code]);
  assert.deepEqual(plan.speedCodes,afterNomination?[]:[h.code]);
  assert.deepEqual(plan.speedContinuationCodes,afterNomination?[h.code]:[]);
  assert.deepEqual(plan.strategyCodes,[]);
  assert.deepEqual(plan.marketCodes,[]);
  if(afterNomination){
   assert.deepEqual(batchDiscoveryCodes({...h.batch,now:at},true),[]);
   assert.deepEqual(recoveredSpeedCodes(plan,[{...row,quoteSource:'eastmoney',speed:2}],at),[]);
  }
  const sampled=h.observe(plan,[row],at);
  assert.deepEqual(sampled.codes,afterNomination?[h.code]:[]);
  const result=focus([...plan.marketCodes,...plan.speedCodes,...sampled.codes],[row],at);
  assert.equal(result.fiveMinuteReturns.length,Number(offset===300000));
  assert.equal(sampled.endpoints.size,Number(offset===300000));
  if(offset===300000)exact=result.fiveMinuteReturns[0];
 }
 const first=h.receipt(now),last=h.receipt(now+300000);
 assert.equal(exact.quoteAt-exact.baseAt,300000);
 assert.equal(exact.baseRecordId,quoteRecordId(first));
 assert.equal(exact.recordId,quoteRecordId(last));
 assert.deepEqual([exact.canTrade,exact.canNotify],[false,false]);
 assert.deepEqual(h.plan(now+305000).codes,[]);
});

test('a continuation needs a measured uninterrupted seed in the same current publication and actual spare seats',()=>{
 const failures=[
  ['failed request',(_h,at)=>({timing:{failed:true},rows:[]})],
  ['no quote',()=>({rows:[]})],
  ['halted quote',(h,at)=>({rows:[h.receipt(at,{suspended:true})]})],
  ['conflict',(h,at)=>({timing:{conflictTicks:[h.receipt(at)]}})],
  ['upstream rejection',(h)=>({timing:{rejected:new Map([[h.code,'conflict']])}})],
  ['repeated source time',(h,at)=>({rows:[h.receipt(at,{quoteAt:at-6000})]})],
  ['source switch',(h,at)=>({rows:[h.receipt(at,{quoteSource:'eastmoney'})]})],
  ['prior response reused',(h,at)=>({rows:[h.receipt(at-5000)]})],
  ['duplicate evidence',(h,at)=>({rows:[h.receipt(at),h.receipt(at)]})],
  ['base identity changed',(h)=>({edit:()=>{h.batch.rows[0].price++;}})],
  ['await crossed publication',()=>({settings:{isSpeedPublicationCurrent:()=>live},edit:()=>{live=false;}})],
 ];
 let live;
 for(const [label,fail] of failures){
  live=true;
  const h=speedObservation(now),at=now+95000;
  for(let t=now;t<at;t+=5000)h.observe(h.plan(t),[h.receipt(t)],t);
  const {rows=[h.receipt(at)],timing,edit,settings}=fail(h,at);
  const planned=h.plan(at,{},settings);
  assert.deepEqual(planned.speedContinuationCodes,[h.code],label);
  edit?.();
  assert.deepEqual(h.observe(planned,rows,at,timing).codes,[],label);
  assert.deepEqual(h.plan(at+5000).speedContinuationCodes,[],label);
 }
 for(const [label,settings,accounts,gap] of [
  ['all seats held',{}, {pool:{positions:positions(220)}},5000],
  ['market publication replaced',{publicationVersion:'b'.repeat(64)},{},5000],
  ['roster membership lost',{rosterCodes:new Set()},{},5000],
  ['detached publication',{isSpeedPublicationCurrent:()=>false},{},5000],
  ['skipped focus round',{}, {},11000],
 ]){
  const h=speedObservation(now),at=now+90000;
  for(let t=now;t<=at;t+=5000)h.observe(h.plan(t),[h.receipt(t)],t);
  const planned=h.plan(at+gap,accounts,settings);
  assert.deepEqual(planned.speedContinuationCodes,[],label);
  h.observe(planned,[h.receipt(at+gap)],at+gap);
  assert.deepEqual(h.plan(at+gap+5000).speedContinuationCodes,[],label);
 }
 const h=speedObservation(now);
 assert.deepEqual(h.plan(now+95000).codes,[],'an expired nomination has no seed');
 const previous=speedObservation(now,{publicationStartedAt:now-500});
 for(let t=now;t<=now+90000;t+=5000){
  const planned=previous.plan(t);
  assert.deepEqual(planned.speedCodes,[previous.code]);
  previous.observe(planned,[previous.receipt(t)],t);
 }
 assert.deepEqual(previous.plan(now+95000).codes,[],'a prior-round base receipt cannot seed continuation');
});

test('the continuation preserves original base expiry and the continuous trading window',()=>{
 for(const h of [
  speedObservation(now,{rows:speedObservation(now-505000).batch.rows,publicationStartedAt:now-506000}),
  speedObservation(Date.parse('2026-11-13T11:28:25+08:00')),
 ]){
  const first=h.batch.receivedAt;
  for(let t=first;t<=first+90000;t+=5000)h.observe(h.plan(t),[h.receipt(t)],t);
  assert.deepEqual(h.plan(first+95000).speedContinuationCodes,[]);
 }
});

test('production tick keeps observation continuity only in spare places without restoring strategy or private inputs',async()=>{
 let at=now,flip=false;
 const {code,batch,receipt}=speedObservation(now);
 const h=monitor(0,requested=>{
  if(flip)h.c.S.stocksVersion='b'.repeat(64);
  return requested.includes(code)?[receipt(at)]:[];
 });
 const roster={identity:{verifiedMembership:true},codes:batch.rosterCodes,sha256:'c'.repeat(64),receivedAt:now-10000};
 Object.assign(h.c,{aShareCalendarDate:()=> '2026-11-13',isContinuousTrading:()=>true,isReplica:()=>false,exchangeRoster:{forDay:()=>roster}});
 h.c.Date.now=()=>at;
 Object.assign(h.c.S,{candidatePool:[],stocks:batch.rows,stocksAt:now,stocksVersion:batch.publicationVersion,
  marketAcquisition:{captureSession:{status:'continuous',endWindow:'morning-continuous-window'},
   startedAt:batch.publicationStartedAt,snapshotVersion:batch.publicationVersion,rosterSha256:roster.sha256,
   listings:{day:'2026-11-13',expected:1}}});
 for(;at<=now+300000;at+=5000){
  await h.run();
  assert.deepEqual(h.requests.at(-1),[code],String(at-now));
  assert.equal(h.ingested.at(-1).length,0);assert.equal(h.c.monitorCodes.length,0);
  const moves=h.c.S.marketFastStockMoves;
  assert.equal(moves.speedRecovered,0);
  assert.equal(moves.fiveMinuteReturns.length,Number(at===now+300000));
  if(at===now+300000)assert.equal(moves.fiveMinuteReturns[0].canNotify,false);
 }
 await h.run();assert.deepEqual(h.requests.at(-1),[],'no rolling extension past the five-minute endpoint');
 // A change while a continuation is in flight cancels the publication.
 h.c.S.stocksAt=at;h.c.S.marketAcquisition.startedAt=at-5000;
 h.c.S.stocks=[receipt(at)];
 for(let i=0;i<=18;i++){await h.run();at+=5000;}
 flip=true;await h.run();assert.deepEqual(h.requests.at(-1),[code]);
 assert.equal(h.c.S.marketFastStockMoves.observed,0);
 assert.equal(h.c.S.fastStockMoves.observed,0);
});

test('a returning f22 cannot promote a superseded public probe into strategies or marks',async()=>{
 for(const scenario of ['same','replacement','late','roster','withdrawn']){
  const {code,batch,receipt}=speedObservation(now);
  let at=now;
  const roster={identity:{verifiedMembership:true},codes:batch.rosterCodes,sha256:'c'.repeat(64),receivedAt:now-10000};
  const h=monitor(0,()=>{
   if(scenario==='replacement'){h.c.S.stocks=[...batch.rows];h.c.S.stocksAt=now+1;}
   if(scenario==='roster')roster.identity.verifiedMembership=false;
   if(scenario==='late')at+=90001;
   if(scenario==='withdrawn')batch.rows[0].withdrawn=true;
   return [receipt(at,{quoteSource:'eastmoney',speed:1.5,speedStatus:'reported'})];
  });
  Object.assign(h.c,{aShareCalendarDate:()=> '2026-11-13',isContinuousTrading:()=>true,isReplica:()=>false,exchangeRoster:{forDay:()=>roster}});
  h.c.Date.now=()=>at;
  Object.assign(h.c.S,{candidatePool:[],stocks:batch.rows,stocksAt:now,stocksVersion:batch.publicationVersion,
   marketAcquisition:{captureSession:{status:'continuous',endWindow:'morning-continuous-window'},
    startedAt:batch.publicationStartedAt,snapshotVersion:batch.publicationVersion,rosterSha256:roster.sha256,
    listings:{day:'2026-11-13',expected:1}}});
  await h.run();assert.deepEqual(h.requests[0],[code]);
  const expected=scenario==='same'?[code]:[];
  assert.deepEqual(h.ingested[0],expected,scenario);
  assert.deepEqual(Array.from(h.c.monitorCodes),expected,scenario);
  assert.equal(h.c.S.marketFastStockMoves.speedRecovered,expected.length,scenario);
 }
});

test('public-only nominations need a distinct later source tick from the planned read before strategy admission',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 for(const probe of [false,true])for(const scenario of ['new','same-price','same-time','older','prior-receipt','replay',
   'duplicate','conflict','rejected','resolved','wrong-code','missing','expired','exact-limit','previous-f22','before','after','absent','expired-nomination','membership','lost-roster','roster-version','unverified']){
  if(!probe&&scenario==='previous-f22')continue;
  const {code,batch,receipt}=speedObservation(now);
  const native={speed:1.5,speedStatus:'reported',quoteSource:'eastmoney'};
  if(!probe)Object.assign(batch.rows[0],native);
  if(['same-price','older','exact-limit','expired','expired-nomination'].includes(scenario))
   batch.rows=Object.freeze(batch.rows.map(row=>Object.freeze(row)));
  let at=now;
  const h=monitor(0,(requested,options)=>{
   assert.equal(options.monitor,true);
   at+=scenario==='expired'?15001:scenario==='expired-nomination'?90001:scenario==='exact-limit'?15000:3000;
   const row=receipt(at,native);
   if(scenario==='before')options.dispatches.set(row,now-1);
   if(scenario==='after')options.dispatches.set(row,at+1);
   if(scenario==='absent')options.dispatches.set(row,null);
   if(scenario==='same-price')row.price=batch.rows[0].price;
   if(scenario==='same-time')row.quoteAt=now-2000;
   if(scenario==='older')row.quoteAt=now-5000;
   if(scenario==='prior-receipt')Object.assign(row,{receivedAt:now-1,quoteAt:now-500});
   if(scenario==='previous-f22'){
    const quoted=receipt(at,{quoteAt:now-500});
    const joined=supplementQuoteFields(quoted,{...quoted,...native,receivedAt:now-1},at);
    assert.equal(joined.speedEvidence.receivedAt,now-1);
    return [joined];
   }
   if(scenario==='replay')row.mode='replay';
   if(scenario==='duplicate')return [row,{...row}];
   if(scenario==='conflict'||scenario==='resolved')options.conflictTicks.push({code,quoteSource:'eastmoney',
     quoteAt:row.quoteAt-(scenario==='resolved'?1000:0)});
   if(scenario==='rejected')options.rejected.set(code,'conflict');
   if(scenario==='membership')h.c.exchangeRoster.forDay=()=>({...roster,codes:new Set(['600031'])});
   if(scenario==='lost-roster')h.c.exchangeRoster.forDay=()=>null;
   if(scenario==='roster-version')h.c.exchangeRoster.forDay=()=>({...roster,sha256:'d'.repeat(64)});
   if(scenario==='unverified')h.c.exchangeRoster.forDay=()=>({...roster,identity:{verifiedMembership:false}});
   if(scenario==='wrong-code')row.code='600031';
   if(scenario==='missing')return [];
   if(scenario==='expired'||scenario==='exact-limit')row.quoteAt=now;
   return [row];
  });
  const roster={identity:{verifiedMembership:true},codes:batch.rosterCodes,sha256:'c'.repeat(64),receivedAt:now-10000};
  Object.assign(h.c,{aShareCalendarDate:()=> '2026-11-13',isContinuousTrading:()=>true,isReplica:()=>false,exchangeRoster:{forDay:()=>roster}});
  h.c.Date.now=()=>at;
  Object.assign(h.c.S,{candidatePool:[],stocks:batch.rows,stocksAt:now,stocksVersion:batch.publicationVersion,
   marketAcquisition:{captureSession:{status:'continuous',endWindow:'morning-continuous-window'},
    startedAt:batch.publicationStartedAt,snapshotVersion:batch.publicationVersion,rosterSha256:roster.sha256,
    listings:{day:'2026-11-13',expected:1}}});
  h.c.S.inflowHistory.set(code,[{t:at-5000}]);
  await h.run();
  const label=(probe?'f22 ':'ordinary ')+scenario;
  const accepted=['new','same-price','exact-limit','resolved'].includes(scenario),expected=accepted?[code]:[];
  assert.deepEqual(h.requests,[[code]],label);
  assert.deepEqual(h.ingested,[expected],label);
  assert.deepEqual(Array.from(h.c.monitorCodes),expected,label);
  const review=h.c.S.marketFastStockMoves.confirmation;
  assert.equal(review.admitted,Number(accepted),label);
  assert.equal(review.admitted+review.pending+review.withdrawn,1,label);
  if(['before','after','absent'].includes(scenario))assert.equal(review.missingDispatch,1,label);
  assert.equal(h.c.S.marketFastStockMoves.speedRecovered,Number(probe&&accepted),label);
  assert.equal(h.c.S.marketFastStockMoves.requested,1,label);
  if(['membership','lost-roster','roster-version','unverified','rejected'].includes(scenario))
    assert.equal(h.c.S.marketFastStockMoves.observed,0,label);
  if(!accepted)assert.equal(h.c.S.inflowHistory.has(code),false,label);
 }
});

test('public discovery is withdrawn in flight without consuming independent follow or private seats',async()=>{
 for(const scenario of ['replaced','version','withdrawn','price','factor','expired','duplicate','accessor']){
  const {code,batch,receipt}=speedObservation(now);
  const identities=['600000','000001','600040','600050','600060',code];
  const rows=identities.map(code=>({...batch.rows[0],code,speed:1.5,quoteSource:'eastmoney'}));
  let at=now;
  const h=monitor(1,requested=>{
   at+=scenario==='expired'?90001:3000;
   if(scenario==='replaced')h.c.S.stocks=rows.slice();
   if(scenario==='version')h.c.S.stocksVersion='b'.repeat(64);
   if(scenario==='withdrawn')for(const row of rows)row.withdrawn=true;
   if(scenario==='price')rows.at(-1).price+=1;
   if(scenario==='factor')rows.at(-1).turnover+=1;
   if(scenario==='duplicate')rows.push({...rows.at(-1)});
   if(scenario==='accessor')Object.defineProperty(rows,rows.length-1,{get(){throw Error('changed publication must not be read');}});
   return requested.map(code=>receipt(at,{code}));
  });
  h.c.Date.now=()=>at;
  Object.assign(h.c.S,{sectors:[{leaderCode:'600040'}],stocks:rows,stocksAt:now,stocksVersion:batch.publicationVersion});
  h.observations.set('600050',receipt(now,{code:'600050',ts:now,publicMarketDiscovery:true,matchedStrategies:[{id:'trend'}]}));
  h.watch.push('600060');
  await h.run();
  assert.equal(h.requests.length,1,scenario);
  assert.deepEqual(h.requests[0].slice().sort(),identities.slice().sort(),scenario);
  const independent=identities.slice(0,4);
  assert.deepEqual(h.ingested,[independent],scenario);
  assert.deepEqual(Array.from(h.c.monitorCodes),independent,scenario);
  assert.equal(h.c.S.fastStockMoves.observed,5,scenario);
  assert.equal(h.c.S.marketFastStockMoves.observed,3,scenario);
  assert.equal(h.c.S.marketFastStockMoves.requested,4,scenario);
  assert.equal(h.c.S.loop.monitor.heldFresh,1,scenario);
  assert.doesNotMatch(JSON.stringify(h.c.S.loop.monitor),/600060|600030|discoveryNominations/);
 }
});

test('a withdrawn continuation still quarantines its original conflict when the same code becomes watched',async()=>{
 const {code,batch,receipt}=speedObservation(now);
 let at=now,replayed;
 const dispute=receipt(now+95000);
 const h=monitor(0,(_requested,options)=>{
  if(at===now+95000){
   options.conflictTicks.push({code,quoteSource:dispute.quoteSource,quoteAt:dispute.quoteAt});
   options.rejected.set(code,'conflict');return [];
  }
  if(at===now+100000){
   replayed=options.disputesEndpoint({...dispute,receivedAt:at});
   return replayed?[]:[dispute];
  }
  return [receipt(at)];
 });
 const roster={identity:{verifiedMembership:true},codes:batch.rosterCodes,sha256:'c'.repeat(64),receivedAt:now-10000};
 Object.assign(h.c,{aShareCalendarDate:()=> '2026-11-13',isContinuousTrading:()=>true,isReplica:()=>false,exchangeRoster:{forDay:()=>roster}});
 h.c.Date.now=()=>at;
 Object.assign(h.c.S,{candidatePool:[],stocks:batch.rows,stocksAt:now,stocksVersion:batch.publicationVersion,
  marketAcquisition:{captureSession:{status:'continuous',endWindow:'morning-continuous-window'},
   startedAt:batch.publicationStartedAt,snapshotVersion:batch.publicationVersion,rosterSha256:roster.sha256,
   listings:{day:'2026-11-13',expected:1}}});
 for(;at<=now+95000;at+=5000)await h.run();
 assert.equal(h.c.S.marketFastStockMoves.cadence.conflict,1);assert.equal(h.c.S.marketFastStockMoves.observed,0);
 h.watch.push(code);await h.run();
 assert.equal(replayed,true);assert.equal(h.c.S.fastStockMoves.observed,0);
 assert.equal(h.c.S.marketFastStockMoves.requested,0);
});

test('continued observation rechecks actual roster membership after the request',()=>{
 let members=new Set(['600030']);
 const h=speedObservation(now,{currentRosterCodes:()=>members});
 for(let at=now;at<=now+100000;at+=5000){
  const plan=h.plan(at);
  assert.deepEqual(plan.codes,[h.code]);
  if(at===now+100000){
   assert.deepEqual(plan.speedContinuationCodes,[h.code]);
   members=new Set(['600031']);
  }
  const out=h.observe(plan,[h.receipt(at)],at,{startedAt:at});
  assert.deepEqual(out.codes,at===now+95000?[h.code]:[]);
 }
});

test('MD07/12 focus publication cannot reverse a later price or silently replace a same-time conflict',async()=>{
 const h=monitor(1);
 h.c.S.lastPx=new Map([
  ['600000',{quoteAt:now-500,p:11,quoteSource:'eastmoney'}],
  ['000001',{quoteAt:now-1000,p:11,quoteSource:'eastmoney'}]
 ]);
 await h.run();
 assert.deepEqual(h.ingested[0],[]);
 assert.equal(h.c.S.fastStockMoves.observed,0);
 assert.equal(h.c.S.marketFastStockMoves.observed,0);
 assert.equal(h.c.S.lastPx.get('600000').p,11);
 assert.equal(h.c.S.lastPx.get('000001').priceConflict,true);
 await h.run();
 assert.deepEqual(h.ingested[1],[]);
});

test('MD07/12 a disputed endpoint fences cold and older caches across supplier retry until source time advances',async()=>{
 const code='000001',quoteAt=now-1000;
 for(const previous of [null,quoteAt-1000,quoteAt,quoteAt+500]){
  let round=0;
  const h=monitor(0,(_,options)=>{
   if(++round===1){
    options.conflictTicks.push({code,quoteAt,quoteSource:'eastmoney'});
    return [];
   }
   return [{code,quoteAt:round===2?quoteAt:now,receivedAt:now,price:10,quoteSource:'tencent',canTrade:true}];
  });
  const cache=h.c.S.lastPx=new Map();
  if(previous)cache.set(code,{quoteAt:previous,p:10,quoteSource:'tencent'});
  await h.run();
  if(previous>quoteAt)assert.equal(cache.get(code).p,10);
  else assert.equal(cache.get(code)?.priceConflict,true);
  await h.run();
  assert.deepEqual(h.ingested.at(-1),[]);
  await h.run();
  assert.deepEqual(h.ingested.at(-1),[code]);
 }
});

test('MD12 only fresh valid conflict clocks can create a new block, late evidence can retract the identical endpoint',()=>{
 const {guardFocus}=require('../src/core/quote-publication-order');
 const cache=new Map(),code='600519',quoteSource='eastmoney';
 const guard=quoteAt=>guardFocus(cache,[],now,new Map(),[{code,quoteSource,quoteAt}]);
 for(const at of [null,NaN,now+1,now-15001])guard(at);
 assert.equal(cache.size,0);
 cache.set(code,{quoteSource:'tencent',quoteAt:now-15001,p:10});
 guard(now-15001);
 assert.deepEqual(cache.get(code).sources,['tencent','eastmoney']);
 guard(now-15000);
 assert.equal(cache.get(code).quoteAt,now-15000);
 assert.deepEqual(cache.get(code).sources,['eastmoney']);
});
