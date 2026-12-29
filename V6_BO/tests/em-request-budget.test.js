'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {EventEmitter} = require('node:events');
const {createMarketRequestGovernor, isMarketRestrictionError} = require('../src/core/market-request-governor');
const {dailyKlineCoversMore,poolDailySnapshot} = require('../src/core/kline-source-continuity');
const source = fs.readFileSync(require.resolve('../em'), 'utf8');
const epoch = Date.parse('2026-11-13T10:00:00+08:00');
const flush = async () => { for (let n = 0; n < 40; n++) await Promise.resolve(); };
function clock() {
  let at = epoch, id = 0;
  const timers = new Map();
  return {
    now: () => at,
    stall(ms) { at += ms; },
    setTimeout(fn, ms) { const key = ++id; timers.set(key, {fn, at: at + ms}); return key; },
    clearTimeout(key) { timers.delete(key); },
    async advance(ms) {
      const end = at + ms;
      for (;;) {
        await flush();
        const next = [...timers].filter(([, value]) => value.at <= end).sort((a, b) => a[1].at - b[1].at)[0];
        if (!next) break;
        at = Math.max(at, next[1].at); timers.delete(next[0]); next[1].fn();
      }
      at = end; await flush();
    }
  };
}
function fixture({respond = () => ({body: '{}'}), curlResponse, cleanupFails = false, prepDelayMs = 0} = {}) {
  const time = clock(), starts = [], temporary = [];
  let prepared = 0;
  const governor = createMarketRequestGovernor({now: time.now, setTimeout: time.setTimeout, clearTimeout: time.clearTimeout});
  class Clock extends Date { constructor(...args) { super(...(args.length ? args : [time.now()])); } static now() { return time.now(); } }
  const https = {Agent: class {}, get(url, options, callback) {
    starts.push({transport: 'node', url, at: time.now() - epoch});
    const req = new EventEmitter(); req.destroy = error => { if (error) queueMicrotask(() => req.emit('error', error)); };
    queueMicrotask(() => {
      const input = respond(url, starts.length, options);
      if (input.error) { req.emit('error', input.error); return; }
      const response = new EventEmitter(); response.statusCode = input.status || 200; response.headers = input.headers || {}; response.resume = () => {};
      callback(response); response.emit('data', Buffer.from(input.body || '{}')); response.emit('end');
    });
    return req;
  }};
  const context = vm.createContext({AbortSignal:{timeout(ms){
    const controller=new AbortController();
    time.setTimeout(()=>controller.abort(),ms);
    return controller.signal;
  }},module: {exports: {}}, Buffer, TextDecoder, URL, Date: Clock,
    Math: Object.assign(Object.create(Math), {random: () => 0}),
    __dirname: '/nonexistent/v6-offline-fixture', console: {log() {}, warn() {}, error() {}},
    setTimeout: time.setTimeout, clearTimeout: time.clearTimeout,
    require(name) {
      if (name === 'https') return https;
      if (name === './src/core/market-request-governor') return {marketRequests: governor, isMarketRestrictionError};
      if (name === 'child_process') return {execFile(command, args, options, callback) {
        assert.equal(command, 'curl'); assert.ok(curlResponse, 'unexpected subprocess in offline fixture');
        const url = args.at(-1), headers = args[args.indexOf('--dump-header') + 1], body = args[args.indexOf('--output') + 1];
        temporary.push(path.dirname(headers)); starts.push({transport: 'curl', url, at: time.now() - epoch});
        const response = curlResponse(url);
        fs.writeFileSync(headers, response.rawHeaders || `HTTP/1.1 ${response.status}\r\nRetry-After: ${response.retryAfter || '0'}\r\n\r\n`);
        fs.writeFileSync(body, response.body || '{}');
        queueMicrotask(() => callback(response.error || null, String(response.status), 'private upstream detail'));
      }};
      if (name === 'fs' && (cleanupFails || prepDelayMs)) return {...fs,
        mkdtempSync(...args) { if (!prepared++) time.stall(prepDelayMs); return fs.mkdtempSync(...args); },
        rmSync(...args) { fs.rmSync(...args); if (cleanupFails) throw Error('mock cleanup failed'); }};
      if (['fs', 'path', 'os'].includes(name)) return require(name);
      if (name === './src/core/market-snapshot-quote-time') return require('../src/core/market-snapshot-quote-time');
      if (name === './src/core/refresh-cadence') return require('../src/core/refresh-cadence');
      if (name === './src/core/a-share-calendar') return require('../src/core/a-share-calendar');
      if (name === './src/core/quote-observation-view') return require('../src/core/quote-observation-view');
      if (name === './src/core/fund-batch-coverage') return require('../src/core/fund-batch-coverage');
      if (name === './src/core/monitor-capacity') return require('../src/core/monitor-capacity');
      if (name === './src/core/stock-measurements') return require('../src/core/stock-measurements');
      if (name === './src/core/public-market') return require('../src/core/public-market');
      if (name === './src/core/kline-source-continuity') return require('../src/core/kline-source-continuity');
      throw Error('unexpected fixture require: ' + name);
    }});
  vm.runInContext(source + '\nmodule.exports.fixture = {fetchBatchSnapshotEM,requestQuoteBytes,getPaged, curlGet, txGet, thsGet, markEmKlineFailure: _emKlineBad};', context);
  context.module.exports.setProviderCalendar(day=>day!=='2026-10-01');
  return {api: context.module.exports, governor, starts, temporary, ...time,
    inject(start){context.start=start;vm.runInContext("getPaged=start;fetchKline=start",context);},
    marketRound(readSpare,options){
      context.readSpare=readSpare;
      const codes=vm.runInContext("fetchBatchSnapshotTx=readSpare;new Set(Array.from({length:4000},(_,i)=>String(i+1).padStart(6,'0')))",context);
      return context.module.exports.fetchAllStocks({roster:{codes,receivedAt:epoch,day:'2026-11-13'},incremental:true,...options});
    },
    setClosingSnapshot(ref) {
      context.ref=ref;
      vm.runInContext(`_snapRefMap=()=>new Map([['000001',ref]]);
        Date.prototype.getHours=function(){return new Date(this.getTime()+28800000).getUTCHours();};`,context);
    }};
}
const rejected = promise => promise.then(() => assert.fail('expected request failure'), error => error);

test('real EM transport reserves concurrent starts atomically across history and numbered aliases', async () => {
  const h = fixture();
  const tasks = Array.from({length: 6}, (_, n) => h.api.get(`https://${n % 2 ? '72.push2' : 'push2his'}.eastmoney.com/fixture/${n}`));
  await h.advance(6000); await Promise.all(tasks);
  assert.deepEqual(h.starts.map(row => row.at), [0, 1000, 2000, 3000, 4000, 5000]);
});

for (const status of [429, 403]) test(`HTTP ${status} stops retries, aliases and curl within the restricted family; independent sources keep their own budget`, async () => {
  const h = fixture({respond: () => ({status, headers: {'retry-after': '120'}, body: '{}'})});
  const result = rejected(h.api.fetchBatchSnapshot(['000001']));
  await h.advance(10000); const error = await result;
  assert.equal(error.code, 'MARKET_RESTRICTED'); assert.equal(error.status, status);
  assert.equal(error.resumeAt, epoch + (status === 429 ? 120000 : 900000));
  assert.equal(h.starts.length, 2);
  const queued = await rejected(h.api.get('https://82.push2.eastmoney.com/fixture'));
  assert.equal(queued.code, 'MARKET_RESTRICTED'); assert.equal(h.starts.length, 2);
});

test('ordinary network retries each consume the same provider budget and stop after three attempts', async () => {
  const h = fixture({respond: () => ({error: Object.assign(Error('socket hang up'), {code: 'ECONNRESET'})})});
  const result = rejected(h.api.get('https://push2.eastmoney.com/fixture'));
  await h.advance(10000); await result;
  assert.deepEqual(h.starts.map(row => row.at), [0, 1000, 2000]);
  assert.ok(h.starts.every(row => new URL(row.url).hostname === 'push2.eastmoney.com'));
});

test('paged requests and Tencent/THS transports also use provider start budgets', async () => {
  const h = fixture();
  const tasks = [h.api.fixture.getPaged('https://push2.eastmoney.com/page'), h.api.get('https://push2his.eastmoney.com/history'),
    h.api.fixture.txGet('https://qt.gtimg.cn/q=sh600000'), h.api.fixture.txGet('https://web.ifzq.gtimg.cn/history'),
    h.api.fixture.thsGet('https://d.10jqka.com.cn/a'), h.api.fixture.thsGet('https://data.10jqka.com.cn/b')];
  await h.advance(2000); await Promise.all(tasks);
  for (const domain of ['eastmoney.com', 'gtimg.cn', '10jqka.com.cn']) {
    assert.deepEqual(h.starts.filter(row => new URL(row.url).hostname.endsWith(domain)).map(row => row.at), [0, 1000]);
  }
});

test('curl observes a restriction even when the transfer fails and always removes private temporary files', async () => {
  const h = fixture({curlResponse: () => ({status: 429, retryAfter: '180', error: Error('transfer failed')})});
  const result = rejected(h.api.fetchBatchSnapshot(['000001']));
  await h.advance(2000); const error = await result;
  assert.equal(error.code, 'MARKET_RESTRICTED'); assert.equal(error.resumeAt, epoch + 181000);
  assert.deepEqual(h.starts.filter(row=>row.url.includes('eastmoney.com')).map(row => row.transport), ['node', 'curl']);
  assert.ok(h.temporary.every(dir => !fs.existsSync(dir)));
});

test('curl rejects an incomplete HTTP 200 transfer even when a partial body happens to be valid JSON', async () => {
  const h = fixture({curlResponse: () => ({status: 200, body: '{}', error: Error('timeout')})});
  const result = rejected(h.api.fixture.curlGet('https://push2.eastmoney.com/fixture'));
  await h.advance(1); assert.match((await result).message, /transport failed/);
  assert.ok(h.temporary.every(dir => !fs.existsSync(dir)));
});

test('slow local curl preparation does not consume the interval between actual wire starts', async () => {
  const h = fixture({prepDelayMs: 2000, curlResponse: () => ({status: 200})});
  const first = h.api.fixture.curlGet('https://push2.eastmoney.com/first');
  const second = h.api.fixture.curlGet('https://push2his.eastmoney.com/second');
  await h.advance(2000); await Promise.all([first, second]);
  assert.deepEqual(h.starts.map(row => row.at), [2000, 3000]);
  assert.ok(h.temporary.every(dir => !fs.existsSync(dir)));
});

test('curl header and cleanup errors cannot hide a restriction or activate another transport', async () => {
  const h = fixture({cleanupFails: true, curlResponse: () => ({status: 403,
    rawHeaders: 'HTTP/1.1 403 Forbidden\r\nX-Large: ' + 'x'.repeat(65536) + '\r\n\r\n'})});
  const result = rejected(h.api.fetchBatchSnapshot(['000001']));
  await h.advance(2000); const error = await result;
  assert.equal(error.code, 'MARKET_RESTRICTED'); assert.equal(error.status, 403);
  assert.deepEqual(h.starts.filter(row=>row.url.includes('eastmoney.com')).map(row => row.transport), ['node', 'curl']);
  assert.ok(h.temporary.every(dir => !fs.existsSync(dir)));
});

test('healthy 60-page full-market retrieval remains possible under the shared one-second budget', async () => {
  const h = fixture({respond: url => {
    const page = Number(new URL(url).searchParams.get('pn'));
    return {body: JSON.stringify({data: {total: 6000, diff: Array.from({length: 100}, (_, i) => ({
      f12: String((page - 1) * 100 + i + 1).padStart(6, '0'), f14: 'fixture', f2: 10, f124: epoch / 1000
    }))}})};
  }});
  const result = h.api.fetchAllStocksEM();
  await h.advance(65000); const rows = await result;
  assert.equal(rows.length, 6000); assert.equal(h.starts.length, 60);
  assert.deepEqual(h.starts.map(row => row.at), Array.from({length: 60}, (_, i) => i * 1000));
});

test('a sustained full-market 503 stops the sweep before reopening all missing pages', async () => {
  const h = fixture({respond: () => ({status:503})});
  const result = h.api.fetchAllStocksEM();
  await h.advance(20000);
  assert.equal((await result).length,0);
  assert.ok(h.starts.length<=16,'bounded already-queued requests may finish');
  assert.ok(h.starts.every(row=>Number(new URL(row.url).searchParams.get('pn'))<=8));
});

test('automatic and concurrent full-market callers share one supplier round', async () => {
  const h = fixture({respond: () => ({status:429})});
  const primary = h.api.fetchAllStocks(), concurrent = h.api.fetchAllStocks();
  assert.equal(primary,concurrent);
  const outcome = rejected(primary);
  await h.advance(1000);
  assert.equal((await outcome).status,429);
  assert.equal(h.starts.length,2);
  assert.equal(h.starts.filter(row=>row.url.includes('sina.com.cn')).length,1);
  assert.equal(h.starts.filter(row=>row.url.includes('eastmoney.com')).length,1);
  assert.match(h.starts[0].url,/sina\.com\.cn/);
});

test('bulk and individual Kline requests share the canonical in-flight entry', async () => {
  const rows = [4,5,6,9,10,11,12].map(n => `2026-11-${String(n).padStart(2, '0')},10,10,11,9,100,100000,2,0,0,1`);
  const h = fixture({respond: () => ({body: JSON.stringify({data: {name:'fixture',klines:rows}})})});
  const bulk = h.api.fetchKlineBulk(['000001'], 7), single = h.api.fetchKline('000001', 7);
  await h.advance(1); const [batch, item] = await Promise.all([bulk, single]);
  assert.equal(h.starts.length, 1); assert.equal(batch.map.get('000001'), item);
  assert.equal(item.src, 'em'); assert.equal(item.fallback, undefined); assert.equal(item.amountMethod,'reported'); assert.equal(item.rows[0].turnover,1); assert.equal(item.rows[0].close, 10);
  assert.equal(item.receivedAt,epoch); assert.equal(item.frequency,'1d');
});

test('waiting for the budget preserves source quote time and records the actual later reception', async () => {
  const h = fixture({respond: () => ({body: JSON.stringify({data: {diff: [{f12: '000001', f2: 10, f124: epoch / 1000}]}})})});
  await h.api.get('https://push2.eastmoney.com/first');
  const pending = h.api.fetchBatchSnapshot(['000001']);
  await h.advance(1000); const [row] = await pending;
  assert.equal(row.quoteAt, epoch); assert.equal(row.receivedAt, epoch + 1000);
  assert.equal(row.price, 10); assert.equal(row.quoteSource, 'eastmoney');
});

// Source selection must exercise the actual canonical entry, never a separate
// fake routing implementation. No upstream network or credentials are used.
function openEmCircuit(h) {
  for (let i = 0; i < 3; i++) h.api.fixture.markEmKlineFailure();
  assert.equal(h.api.emKlineDown(), true);
}
const txBars = {data:{sz000001:{qfqday:[['2026-11-11','10','10','11','9','100'],['2026-11-12','10','10.2','11','9','110']]}}};
const thsBars = 'quotebridge_v6_line_hs_000001_01_last(' + JSON.stringify({data:'20261111,10,11,9,10,10000,100000,1;20261112,10,11,9,10.2,11000,112200,1'}) + ')';
const emStarts = h => h.starts.filter(row => row.url.includes('push2his.eastmoney.com'));
function historyResponse(url, bars = ['2026-11-12,10,10,11,9,100,100000,2,0,0,1']) {
  const params = new URL(url).searchParams;
  if (params.has('secid')) return {body:JSON.stringify({data:{code:params.get('secid').slice(2),klines:bars}})};
  const key = params.get('param').split(',')[0];
  return {body:JSON.stringify({data:{[key]:txBars.data.sz000001}})};
}
test('daily EM half-open rejects a broken HTTP 200 once across concurrent symbols and retains fallback coverage', async t => {
  const h = fixture({respond:url => historyResponse(url, [])});
  // Trip the business breaker via actual parsing. The transport remains healthy.
  for (let i = 0; i < 3; i++) {
    const read = h.api.fetchKline('000001', 2);
    await h.advance(1100);
    assert.equal((await read).src, 'tx');
  }
  assert.equal(h.api.emKlineDown(), true);
  const before = h.starts.length;
  await h.advance(300000);
  assert.equal(h.starts.length, before, 'no speculative traffic');
  const codes = Array.from({length:8}, (_, n) => String(n + 1).padStart(6,'0'));
  const flights = codes.map(code => h.api.fetchKline(code, 2));
  flights.push(h.api.fetchKline(codes[0], 2));
  await h.advance(18000);
  const rows = await Promise.all(flights);
  assert.equal(rows.pop(),rows[0]);
  assert.deepEqual(rows.map(row => row.code),codes);
  assert.ok(rows.every(row => row.src === 'tx' && row.coverage.complete));
  const starts = h.starts.slice(before);
  const probes = emStarts(h).length - 3;
  t.diagnostic(`8 symbols, EM starts=${probes}, all starts=${starts.length}, last start after ${starts.at(-1).at - starts[0].at}ms (fixture)`);
  assert.equal(probes,1);
  assert.equal(starts.length,9);
  assert.equal(h.api.emKlineDown(),true);
  assert.equal(h.api.inflightSize(),0);
});

test('daily EM half-open admits the next batch on validated recovery without sharing bars between symbols', async () => {
  const h = fixture({respond:url => historyResponse(url)});
  openEmCircuit(h);
  await h.advance(300000);
  const reads = ['000001','000002','000003'].map(code => h.api.fetchKline(code,1));
  assert.equal(h.api.backoffStats().emKlineProbing,true);
  await h.advance(4000);
  const rows = await Promise.all(reads);
  assert.deepEqual(rows.map(row => row.code),['000001','000002','000003']);
  assert.ok(rows.every(row => row.src === 'em' && row.coverage.complete));
  assert.equal(h.starts.length,3);
  assert.equal(h.api.backoffStats().emKlineProbing,false);
  assert.equal(h.api.emKlineDown(),false);
});

test('daily EM half-open calendar gap releases the probe without certifying the source or tripping a fresh outage', async () => {
  let gap = true;
  const h = fixture({respond:url => historyResponse(url,gap ? ['2026-11-11,10,10,11,9,100,100000,2,0,0,1'] : undefined)});
  openEmCircuit(h);
  await h.advance(300000);
  const reads = ['000001','000002'].map(code => h.api.fetchKline(code,1));
  await h.advance(4000);
  assert.ok((await Promise.all(reads)).every(row => row.src === 'tx'));
  assert.equal(emStarts(h).length,1);
  gap = false;
  const next = h.api.fetchKline('000003',1);
  assert.equal(h.api.backoffStats().emKlineProbing,true);
  await h.advance(1500);
  assert.equal((await next).src,'em');
});

test('a code-less legacy chart remains visible but cannot establish daily EM recovery', async () => {
  let legacy = true;
  const h = fixture({respond:url => legacy && url.includes('eastmoney.com')
    ? {body:JSON.stringify({data:{klines:['2026-11-12,10,10,11,9,100,100000,2,0,0,1']}})}
    : historyResponse(url)});
  openEmCircuit(h);
  await h.advance(300000);
  const first = h.api.fetchKline('000001',1);
  const concurrent = h.api.fetchKline('000002',1);
  await h.advance(4000);
  const chart = await first;
  assert.equal(chart.src,'em');
  assert.equal(chart.code,undefined);
  assert.equal(chart.rows.length,1);
  assert.equal((await concurrent).src,'tx');
  assert.equal(emStarts(h).length,1);
  legacy = false;
  const verified = h.api.fetchKline('000003',1);
  assert.equal(h.api.backoffStats().emKlineProbing,true);
  await h.advance(2000);
  assert.equal((await verified).code,'000003');
  const after = h.api.fetchKline('000004',1);
  assert.equal(h.api.backoffStats().emKlineProbing,false);
  await h.advance(2000);
  assert.equal((await after).src,'em');
});

test('daily EM half-open propagates restrictions, releases waiters and respects the governor cooldown', async () => {
  let denied = true;
  const h = fixture({respond:url => denied ? {status:429,headers:{'retry-after':'120'}} : historyResponse(url)});
  openEmCircuit(h);
  await h.advance(300000);
  const reads = ['000001','000002'].map(code => rejected(h.api.fetchKline(code,1)));
  await h.advance(4000);
  assert.ok((await Promise.all(reads)).every(error => error.code === 'MARKET_RESTRICTED'));
  assert.equal(h.api.backoffStats().emKlineProbing,false);
  denied = false;
  const blocked = rejected(h.api.fetchKline('000003',1));
  await h.advance(2000);
  assert.equal((await blocked).code,'MARKET_RESTRICTED');
  assert.equal(emStarts(h).length,1);
  await h.advance(120000);
  const read = h.api.fetchKline('000003',1);
  await h.advance(2000);
  assert.equal((await read).src,'em');
  assert.equal(emStarts(h).length,2);
});

test('late pre-trip failures cannot extend the daily EM cooldown', async () => {
  const h = fixture({respond:url => historyResponse(url,[])});
  const reads = Array.from({length:6},(_,i)=>h.api.fetchKline(String(i+1).padStart(6,'0'),2));
  await h.advance(8000);
  await Promise.all(reads);
  assert.equal(emStarts(h).length,6);
  assert.equal(h.api.backoffStats().emKlineDownLeft,294000); // opened at t+2s
});

for (const [reason, pressure, wait] of [['full',101,1],['expired',30,30001]]) {
  test(`daily EM half-open stays inconclusive when its local queue is ${reason} before dispatch`, async () => {
    const h = fixture({respond:url => historyResponse(url)});
    openEmCircuit(h);
    await h.advance(300000);
    // Occupy this supplier's real governor with unrelated local work.
    const target = 'https://push2.eastmoney.com/other';
    const busy = Promise.allSettled(Array.from({length:pressure}, () => h.governor.run(target, async () => {})));
    const reads = ['000001','000002'].map(code => h.api.fetchKline(code,1));
    await h.advance(wait);
    assert.equal(h.governor.measure(target).queueRejected,1);
    assert.equal(emStarts(h).length,0);
    assert.equal(h.api.backoffStats().emKlineDownLeft,0);
    assert.equal(h.api.backoffStats().emKlineProbing,false);
    await h.advance(32000);
    await busy;
    assert.deepEqual((await Promise.all(reads)).map(row => [row.src,row.code]),[['tx','000001'],['tx','000002']]);
    const next = h.api.fetchKline('000003',1);
    assert.equal(h.api.backoffStats().emKlineProbing,true);
    await h.advance(1000);
    assert.equal((await next).src,'em');
    assert.equal(emStarts(h).length,1);
    assert.equal(h.api.inflightSize(),0);
  });
}

test('daily EM half-open counts a real transport failure even when a local queue then rejects the retry', async () => {
  const h = fixture({respond:url => url.includes('eastmoney.com') ? {error:Error('socket hang up')} : historyResponse(url)});
  openEmCircuit(h);
  await h.advance(300000);
  const read = h.api.fetchKline('000001',1);
  await h.advance(1);
  const target = 'https://push2.eastmoney.com/other';
  const busy = Promise.allSettled(Array.from({length:100}, () => h.governor.run(target, async () => {})));
  await h.advance(300);
  assert.equal((await read).src,'tx');
  assert.equal(emStarts(h).length,1);
  assert.equal(h.governor.measure(target).queueRejected,1);
  assert.equal(h.api.backoffStats().emKlineDownLeft,299999);
  await h.advance(30000);
  await busy;
});

test('daily adapters retain only verified provider stock identities and preserve code-less legacy bars',async()=>{
 const klines=['2026-11-11,10,10,11,9,100,100000,2,0,0,1','2026-11-12,10,10.2,11,9,110,112200,2,2,0.2,1.1'];
 const read=async({em,tx,ths},code='000001')=>{
  const h=fixture({respond:url=>({body:url.includes('eastmoney.com')?JSON.stringify({data:em}):
    url.includes('gtimg.cn')?JSON.stringify(tx||{}):ths||'{}'})});
  const p=h.api.fetchKline(code,2);await h.advance(4000);return p;
 };
 for(const [src,input] of [['em',{em:{code:'000001',market:0,klines}}],['tx',{tx:txBars}],['ths',{ths:thsBars}]]){
  const result=await read(input);
  assert.equal(result.src,src);assert.equal(result.code,'000001',src);
  assert.equal(result.rows.length,2);assert.equal(result.rows[1].close,10.2);
 }
 const legacy=await read({em:{klines}});
 assert.equal(legacy.src,'em');assert.equal(legacy.code,undefined);
 const index=await read({em:{code:'000001',market:1,klines}},'1.000001');
 assert.equal(index.src,'em');assert.equal(index.code,undefined);
 const txIndex=await read({tx:{data:{sh000001:{day:txBars.data.sz000001.qfqday}}}},'1.000001');
 assert.equal(txIndex.src,'tx');assert.equal(txIndex.code,undefined);assert.equal(txIndex.adjust,'unadjusted');
 for(const patch of [{code:'600001'},{code:['000001']},{code:'000001',market:1}]){
  const fallback=await read({em:{klines,...patch},tx:txBars});
  assert.equal(fallback.src,'tx');assert.equal(fallback.code,'000001');
 }
 for(const tx of [{data:{sh000001:txBars.data.sz000001}},
  {data:{sz000001:{...txBars.data.sz000001,code:'000002'}}},
  {data:{sz000001:{...txBars.data.sz000001,qt:{sz000001:['','name','000002']}}}}]){
  assert.equal((await read({tx,ths:thsBars})).src,'ths');
 }
 for(const ths of [thsBars.replace('000001','000002'),thsBars.replace('_01_','_11_'),
   thsBars.replace('{"data"', '{"code":"hs_000002","data"')]){
  assert.equal(await read({ths}),null);
 }
});
test('ordinary Eastmoney Kline circuit selects Tencent without an Eastmoney wire start', async () => {
  const h = fixture({respond: url => ({body:JSON.stringify(txBars)})});
  openEmCircuit(h);
  const p = h.api.fetchKline('000001', 2); await h.advance(1000);
  const r = await p; assert.equal(r.src,'tx'); assert.equal(r.fallback,true);
  assert.equal(h.starts.length,1); assert.equal(new URL(h.starts[0].url).hostname,'web.ifzq.gtimg.cn');
});
test('empty Tencent response during ordinary Eastmoney circuit selects independent THS', async () => {
  const h = fixture({respond:url => ({body:url.includes('10jqka.com.cn')?thsBars:'{}'})});
  openEmCircuit(h);
  const p=h.api.fetchKline('000001',2); await h.advance(2000);
  const r=await p; assert.equal(r.src,'ths'); assert.equal(r.fallback,true); assert.equal(r.rows.length,2);
  assert.equal(h.starts.length,2); assert.equal(new URL(h.starts[0].url).hostname,'web.ifzq.gtimg.cn'); assert.equal(new URL(h.starts[1].url).hostname,'d.10jqka.com.cn');
});
test('both fallback sources empty: active EM circuit never reopens or duplicates requests', async () => {
  const h=fixture(); openEmCircuit(h);
  const p=h.api.fetchKline('000001',2); await h.advance(2000); assert.equal(await p,null);
  assert.equal(h.starts.length,2); assert.ok(h.starts.every(x=>!x.url.includes('eastmoney.com')));
  assert.equal(h.api.emKlineDown(),true);
});
test('all independently restricted Kline sources stop the batch without bypassing either cooldown', async () => {
  const h=fixture({respond:()=>({status:429})}); openEmCircuit(h);
  const p=rejected(h.api.fetchKline('000001',2)); await h.advance(2000);
  assert.equal((await p).code,'MARKET_RESTRICTED'); assert.equal(h.starts.length,2);
  assert.equal(new URL(h.starts[0].url).hostname,'web.ifzq.gtimg.cn');
});

test('the original single flight releases synchronous failures and same-turn observers use one producer', async () => {
 const h=fixture();let calls=0;
 const first=h.api.dedup('sync-failure',()=>{calls++;throw Error('fixture sync failure');});
 const second=h.api.dedup('sync-failure',()=>{calls++;return 2;});
 assert.equal(first,second);await assert.rejects(first,/sync failure/);
 assert.equal(h.api.inflightSize(),0);
 assert.equal(await h.api.dedup('sync-failure',()=>{calls++;return 3;}),3);
 assert.equal(calls,2);assert.equal(h.api.inflightSize(),0);
});
test('concurrent original EM snapshot consumers share physical fetch and retain independent rows', async () => {
 const h=fixture({respond:()=>({body:JSON.stringify({data:{diff:[{f12:'000001',f2:10,f124:epoch/1000}]}})})});
 const a=h.api.fetchBatchSnapshot(['000001']),b=h.api.fetchBatchSnapshot(['000001']);
 await h.advance(2000);const [x,y]=await Promise.all([a,b]);
 assert.equal(h.starts.length,1);assert.equal(x[0].receivedAt,epoch);assert.equal(y[0].receivedAt,epoch);
 assert.notEqual(x[0],y[0]);x[0].price=99;assert.equal(y[0].price,10);
});
test('identical EM funds inputs share one request, distinct scopes do not merge', async () => {
 const h=fixture({respond:()=>({body:JSON.stringify({data:{diff:[{f12:'000001',f62:0},{f12:'000002',f62:1}]}})})});
 const a=h.api.fetchBatchFlowEM(['000001']),b=h.api.fetchBatchFlowEM(['000001']),c=h.api.fetchBatchFlowEM(['000002']);
 await h.advance(2000);const [x,y,z]=await Promise.all([a,b,c]);
 assert.equal(h.starts.length,2);assert.equal(x[0].today,0);assert.equal(y[0].today,0);assert.equal(z[0].today,1);
 assert.equal(x[0].retrievedAt,y[0].retrievedAt);assert.notEqual(x[0],y[0]);
});

test('Eastmoney restriction does not prevent a valid independent Tencent Kline', async () => {
 const h=fixture({respond:url=>url.includes('eastmoney.com')?{status:429}:{body:JSON.stringify(txBars)}});
 const p=h.api.fetchKline('000001',2);await h.advance(4000);
 const r=await p;assert.equal(r.src,'tx');assert.equal(r.fallback,true);
 assert.equal(h.starts.filter(x=>x.url.includes('eastmoney.com')).length,1);
 assert.ok(h.starts.some(x=>x.url.includes('gtimg.cn')));
});
test('Tencent restriction during EM circuit still permits independent THS, without retrying Tencent',async()=>{
 const h=fixture({respond:url=>url.includes('10jqka.com.cn')?{body:thsBars}:{status:429}});openEmCircuit(h);
 const p=h.api.fetchKline('000001',2);await h.advance(4000);
 assert.equal((await p).src,'ths');assert.equal(h.starts.length,2);
 assert.equal(h.starts.filter(x=>x.url.includes('gtimg.cn')).length,1);
});

test('Eastmoney primary keeps reported amount without querying a backup', async () => {
 const rows=['2026-11-11,10,10,11,9,100,100000,2,0,0,1','2026-11-12,10,10.2,11,9,110,112200,2,2,0.2,1.1'];
 const h=fixture({respond:url=>url.includes('eastmoney.com')?{body:JSON.stringify({data:{name:'fixture',code:'000001',klines:rows}})}:{body:'{}'}});
 const p=h.api.fetchKline('000001',2);await h.advance(4000);
 const r=await p;assert.equal(r.src,'em');assert.equal(r.fallback,undefined);assert.equal(r.amountMethod,'reported');
 assert.equal(h.starts.length,1);assert.equal(r.rows.at(-1).amount,112200);
});

test('closed, stale or gapped Tencent dates cannot hide a current reported fallback',async()=>{
 for(const dates of [['2026-11-01'],['2026-11-06'],['2026-11-10','2026-11-12'],['2026-10-01','2026-11-12'],
                     ['2025-12-02'],['2025-12-02','2026-11-12']]){
  const qfqday=dates.map(date=>[date,'10','10','11','9','100']);
  const h=fixture({respond:url=>({body:url.includes('10jqka.com.cn')?thsBars:
    url.includes('gtimg.cn')?JSON.stringify({data:{sz000001:{qfqday}}}):'{}'})});
  h.api.setProviderCalendar(day=>day<'2026-01-01'?null:day!=='2026-10-01');
  const p=h.api.fetchKline('000001',2);await h.advance(4000);
  const r=await p;assert.equal(r.src,'ths');assert.equal(r.coverage.complete,true);
  assert.equal(h.starts.length,3);assert.equal(r.amountMethod,'reported');
 }
});
test('recent short Tencent history retains prices, separates estimates and makes no full coverage claim',async()=>{
 const qfqday=[['2026-11-12','10','10','11','9','100']];
 const h=fixture({respond:url=>({body:JSON.stringify(url.includes('gtimg.cn')?{data:{sz000001:{qfqday}}}:{})})});
 const p=h.api.fetchKline('000001',95);await h.advance(4000);const r=await p;
 assert.equal(r.src,'tx');assert.equal(r.rows[0].close,10);assert.equal(r.rows[0].turnover,null);
 assert.equal(r.rows[0].amountMethod,'close-times-volume-estimate');
 assert.equal(r.coverage.requested,95);assert.equal(r.coverage.observed,1);assert.equal(r.coverage.complete,false);
});
test('canonical auction wrapper preserves Tencent quote, prior and receipt clocks on fallback',async()=>{
 const qt=Object.assign(['x','样本','600000','10.10','10.00'],{30:'20261113092503'});
 const packet={code:0,data:{sh600000:{qt:{sh600000:qt},data:{date:'20261113',data:['0925 10.10 100 100000','0930 10.30 50 50000']}}}};
 const h=fixture({respond:url=>({body:JSON.stringify(url.includes('gtimg.cn')?packet:{data:null})})});
 const p=h.api.fetchAuctionTicks('600000','2026-11-13');await h.advance(1000);const result=await p;
 assert.equal(h.starts.length,2);assert.equal(result.quoteSource,'tencent-auction');
 assert.equal(result.bars[0].quoteAt,epoch-35*60000);assert.equal(result.preCloseQuoteAt,epoch-35*60000+3000);
 assert.equal(result.receivedAt,epoch+h.starts[1].at);assert.equal(result.bars.length,1);
});
test('a current Tencent price before daily finality retains STAR share conversion and partial status',async()=>{
 const qfqday=[['2026-11-13','10','10','11','9','10000']];
 const h=fixture({respond:()=>({body:JSON.stringify({data:{sh688001:{qfqday}}})})});
 const p=h.api.fetchKline('688001',1);await h.advance(1000);const result=await p;
 assert.equal(result.rows[0].volume,100);assert.equal(result.volumeUnit,'lots');
 assert.equal(result.rows[0].amount,100000);assert.equal(result.coverage.complete,false);
});
test('partial Eastmoney window tries a fuller fallback, without splicing prices or amounts',async()=>{
 const h=fixture({respond:url=>({body:JSON.stringify(url.includes('eastmoney.com')?
   {data:{code:'000001',klines:['2026-11-12,10,10.2,11,9,110,182000,2,2,0.2,1.1']}}:txBars)})});
 const p=h.api.fetchKline('000001',2);await h.advance(4000);
 const r=await p;assert.equal(r.src,'tx');assert.equal(r.fallback,true);assert.equal(h.starts.length,2);
 assert.equal(r.rows.length,2);assert.equal(r.coverage.complete,true);
 assert.equal(r.rows.at(-1).amountMethod,'close-times-volume-estimate');
 assert.equal(r.rows.at(-1).turnover,null);assert.notEqual(r.rows.at(-1).amount,182000);
});
test('day guard runs once before coverage and uses the independent source after dropping a bar',async()=>{
 const qfqday=['2026-11-12','2026-11-13'].map(day=>[day,'10','10','11','9','100']);
 const ref={price:10.3,preClose:10,open:10,high:10,low:9,volume:100,amount:100000,volumeUnit:'lots',tradeDate:'2026-11-13'};
 const ths='quotebridge_v6_line_hs_000001_01_last('+JSON.stringify({data:'20261112,10,11,9,10,10000,100000,1;20261113,10,11,9,10.3,10000,100000,1'})+')';
 const h=fixture({respond:url=>({body:url.includes('10jqka.com.cn')?ths:
   url.includes('gtimg.cn')?JSON.stringify({data:{sz000001:{qfqday}}}):'{}'})});
 h.stall(6*3600000);h.setClosingSnapshot(ref);
 const a=h.api.fetchKline('000001',2),b=h.api.fetchKline('000001',2);
 await h.advance(4500);
 const r=await a;assert.equal(r,await b);assert.equal(h.starts.length,3);
 assert.equal(r.src,'ths');assert.equal(r.coverage.last,r.rows.at(-1).date);
 assert.equal(r.coverage.observed,r.rows.length);assert.equal(r.coverage.complete,true);
 assert.equal(h.api.dayGuardStats().dropped,1);
 const old={src:'tx',rows:[{date:'2026-11-12',close:10},{date:'2026-11-13',close:10}],
  coverage:{last:'2026-11-13',observed:2,complete:true,requested:2}};
 h.api.guardDayRow('000001',old);
 assert.equal(old.coverage.complete,false);assert.equal(old.coverage.observed,1);assert.equal(old.coverage.last,'2026-11-12');
});
test('rebuild and append retain reported zero turnover and preserve missing turnover as unknown',()=>{
 const h=fixture();
 for(const turnover of [undefined,null,'',0,'0',1.25]){
  const ref={price:10.3,preClose:10,open:10,high:11,low:9,volume:100,amount:100000,volumeUnit:'lots',tradeDate:'2026-11-13',turnover};
  const rows=['2026-11-12','2026-11-13'].map(date=>({date,open:10,close:10,high:11,low:9,volume:100,amount:100000,turnover:null}));
  const expected=turnover==null||turnover===''?null:Number(turnover);
  assert.equal(h.api.rebuildDayRow(rows,ref).turnover,expected);
  const k={src:'tx',rows:rows.slice(0,1),coverage:{requested:2,observed:1,complete:false,last:'2026-11-12'}};
  h.api.appendDayRow('000001',k,new Date(2026,10,13,16),new Map([['000001',ref]]));
  assert.equal(k.rows.length,2);assert.equal(k.rows[1].turnover,expected);
  assert.equal(k.coverage.last,'2026-11-13');assert.equal(k.coverage.observed,2);
 }
});
test('a truncated, older or malformed response cannot evict retained pool history from memory or disk',async()=>{
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const start=server.indexOf('    if (!scanIsCurrent() || Date.now() - _poolT0 > _poolBudget) return null;');
 const end=server.indexOf('  }, 20);',start);assert.ok(start>0&&end>start);
 const block=server.slice(start,end);
 const code='000001',tradeKey='2026-11-13',now=Date.parse(tradeKey+'T16:00:00+08:00');
 const bar=date=>({date,open:10,close:10,high:11,low:9,volume:100});
 class Clock extends Date {static now(){return now;}}
 const old={code,src:'em',adjust:'qfq',frequency:'1d',receivedAt:now-86400000,
  rows:[bar('2026-11-11'),bar('2026-11-12')]};
 const responses=[
  {rows:[bar(tradeKey)],coverage:{observed:1,requested:2,complete:false}},
  {rows:[bar('2025-12-01'),bar('2025-12-02')]},
  {rows:'invalid'},
  ...[{code:'600000'},{adjust:'unadjusted'},{receivedAt:now+1},{withdrawn:true},{src:null},
      {rows:[bar('2026-11-12'),{...bar(tradeKey),mock:true}]}].map(patch=>({rows:[bar('2026-11-12'),bar(tradeKey)],...patch})),
  {rows:[bar('2026-11-12'),{...bar(tradeKey),high:8}]},
  {rows:[bar('2026-11-12'),{close:10}]}
 ];
 for(const [index,input] of responses.entries()){
  const response={code,src:'tx',adjust:'qfq',frequency:'1d',receivedAt:now,...input};
  for(const layer of ['memory','disk']){
   const S={klines:new Map(layer==='memory'?[[code,old]]:[])};
   const writes=[],sets=[];
   const ctx={scanIsCurrent:()=>true,S,code,tradeKey,todayDash:tradeKey,path,KLINE_CACHE:'/fixture',_poolT0:now,_poolBudget:60000,
    Date:Clock,JSON,dailyKlineCoversMore,poolDailySnapshot,kdone:0,kHit:0,kStale:0,em:{fetchKline:async()=>response},
    klineSet:(_code,value)=>sets.push(value),
    fs:{existsSync:()=>layer==='disk',readFileSync:()=>{
     if(layer!=='disk')throw Error('no disk fixture');
     return JSON.stringify(old);
    },statSync:()=>({mtime:new Date(epoch)}),writeFileSync:(_file,value)=>writes.push(value)}};
   const result=await vm.runInNewContext('(async()=>{'+block+'})()',ctx);
   assert.deepEqual(writes,[],`response ${index}, ${layer}`);
   assert.deepEqual(sets,layer==='memory'?[]:[old]);
   assert.deepEqual(result,old);
  }
 }
});

test('a nonempty truncated page is repaired without renewing intact pages',async()=>{
 const calls=new Map();
 const h=fixture({respond:url=>{
  const p=Number(new URL(url).searchParams.get('pn'));
  calls.set(p,(calls.get(p)||0)+1);
  const n=p===1&&calls.get(p)===1?99:p===1?100:p===2?1:0;
  return {body:JSON.stringify({data:{total:101,diff:Array.from({length:n},(_,i)=>({
   f12:String((p-1)*100+i+1).padStart(6,'0'),f14:'fixture',f2:11,f124:epoch/1000
  }))}})};
 }});
 const pending=h.api.fetchAllStocksEM({probeFirst:true});await h.advance(30000);
 const rows=await pending;
 assert.equal(rows.length,101);assert.equal(calls.get(1),2);assert.equal(calls.get(2),1);
 assert.equal(rows.find(r=>r.code==='000101').receivedAt,epoch+1000);
 assert.ok(rows.find(r=>r.code==='000100').receivedAt>epoch+1000);
});

test('a repeated page cannot inflate coverage or average two prices for the same tick',async()=>{
 const h=fixture({respond:url=>{
  const page=Number(new URL(url).searchParams.get('pn'));
  return {body:JSON.stringify({data:{total:101,diff:Array.from({length:page===1?100:1},(_,i)=>({
    f12:String(i+1).padStart(6,'0'),f14:'fixture',f2:page===1?10:12,f124:epoch/1000
  }))}})};
 }});
 const pending=h.api.fetchAllStocksEM({probeFirst:true});await h.advance(30000);
 const rows=await pending;
 assert.equal(rows.length,100);assert.equal(new Set(rows.map(r=>r.code)).size,100);
 const conflict=rows.find(r=>r.code==='000001');
 assert.equal(conflict.sourceConflict,true);assert.equal(conflict.canTrade,false);assert.equal(conflict.canNotify,false);
 assert.deepEqual(Array.from(conflict.quoteConflictEvidence,r=>r.price),[10,12]);
 assert.notEqual(conflict.price,11);assert.ok(h.starts.length<=4);
});

test('a local failure breaker retains the completed page while real provider restrictions remain errors',async()=>{
 for(const status of [503,403,429]){
  const h=fixture({respond:url=>Number(new URL(url).searchParams.get('pn'))===1?
   {body:JSON.stringify({data:{total:600,diff:Array.from({length:100},(_,i)=>({
     f12:String(i+1).padStart(6,'0'),f14:'fixture',f2:10,f124:epoch/1000
   }))}})}:{status}});
  const pending=h.api.fetchAllStocksEM({probeFirst:true});
  const result=status===503?pending:rejected(pending);
  await h.advance(30000);
  const value=await result;
  if(status===503){
   assert.equal(value.length,100);assert.equal(h.starts.length,4);
   assert.ok(value.every(r=>r.receivedAt===epoch));
  }else{
   assert.equal(value.status,status);assert.equal(value.code,'MARKET_RESTRICTED');assert.equal(h.starts.length,2);
  }
 }
});

test('a restricted full sweep retains primary observations and disputes from draining pages',async()=>{
 for(const delta of [-1,0,1]){
  const h=fixture(),pages=[],spares=[],primary=[];
  let release;
  const gate=new Promise(resolve=>{release=resolve});
  const row=(f12,f2)=>({f12,f2,f3:0,f124:epoch/1000});
  h.inject(async url=>{
   const pn=Number(new URL(url).searchParams.get('pn'));pages.push(pn);
   if(pn===1)return {data:{total:900,diff:[row('000001',10),row('000002',12)]}};
   if(pn===2)throw Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});
   await gate;
   return {data:{total:900,diff:pn===3?[row('000001',11),row('000003',13)]:[]}};
  });
  const job=h.marketRound(async codes=>{
   spares.push(...codes);
   return ['000001','000004'].map(code=>({code,quoteAt:epoch+delta,receivedAt:h.now(),price:14,pct:1,
     quoteSource:'tencent',priceBasis:'unadjusted',canTrade:true,canNotify:true}));
  },{onPrimary:(rows,roster,start,end,outcome)=>primary.push({rows,outcome,end}),onBatch:()=>{}});
  await flush();
  assert.equal(primary.length,0);assert.equal(spares.length,0);
  h.stall(1000);release();
  const result=await job;
  assert.deepEqual(pages,[1,2,3,4,5,6]);
  assert.equal(primary.length,1);assert.equal(primary[0].outcome,'failed');assert.equal(primary[0].end,epoch+1000);
  assert.deepEqual(Array.from(primary[0].rows,q=>q.code),['000001','000002','000003']);
  assert.equal(primary[0].rows[0].sourceConflict,true);
  assert.equal(spares.includes('000002')||spares.includes('000003'),false);
  assert.deepEqual(Array.from(result,r=>r.code),['000001','000002','000003','000004']);
  assert.equal(result[1].receivedAt,epoch);assert.equal(result[2].receivedAt,epoch+1000);
  assert.equal(result[3].quoteSource,'tencent');
  if(delta>0){assert.equal(result[0].quoteSource,'tencent');assert.equal(result[0].quoteAt,epoch+delta);}
  else{
   assert.equal(result[0].sourceConflict,true);assert.equal(result[0].canTrade,false);assert.equal(result[0].canNotify,false);
   assert.deepEqual(Array.from(result[0].quoteConflictEvidence,q=>q.price),[10,11]);
  }
 }
});
test('a denied repair keeps the first receipt, expires it after waiting and propagates an empty restriction',async()=>{
 const h=fixture(),denied=Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});
 let pages=0;
 h.inject(async()=>{
  if(++pages===1)return {data:{total:2,diff:[{f12:'000001',f2:10,f3:0,f124:epoch/1000}]}};
  h.stall(15001);throw denied;
 });
 let primary;
 const result=await h.marketRound(async()=>[],{onPrimary:rows=>{primary=rows}});
 assert.equal(pages,2);assert.equal(primary[0].receivedAt,epoch);
 assert.equal(primary[0].quoteFreshness,'stale');assert.equal(primary[0].canTrade,false);
 assert.equal(result[0].quoteAt,epoch);assert.equal(result[0].canNotify,false);
 const empty=fixture();
 empty.inject(async()=>{throw denied});
 assert.equal(await rejected(empty.marketRound(async()=>[])),denied);
});

test('roster-scoped primary ticks reach the batch consumer before the second page starts',async()=>{
 const events=[];
 const h=fixture({respond:url=>{
  const p=Number(new URL(url).searchParams.get('pn'));
  events.push('page'+p);
  return {body:JSON.stringify({data:{total:101,diff:Array.from({length:p===1?100:1},(_,i)=>({
   f12:String((p-1)*100+i+1).padStart(6,'0'),f14:'fixture',f2:11,f3:1,f124:epoch/1000
  }))}})};
 }});
 const pending=h.api.fetchAllStocksEM({probeFirst:true,scope:new Set(['000001','000101']),onBatch:(part,m)=>{
  events.push(part.map(r=>r.code).join(',')+'@'+(m.startedAt-epoch));part[0].price=99;
 }});
 await h.advance(30000);const rows=await pending;
 assert.deepEqual(events,['page1','000001@0','page2','000101@0']);
 assert.equal(rows[0].price,11);
});

test('empty, off-roster and failed probe pages leave distinct timing receipts without retries',async()=>{
 for(const [sample,outcome] of [[{data:{diff:[]}},'empty'],[{data:{total:1,diff:[{f12:'600000',f2:8,f124:epoch/1000}]}},'no-winner'],[null,'failed']]){
  const events=[];
  const h=fixture({respond:()=>sample?{body:JSON.stringify(sample)}:{status:503}});
  const pending=h.api.fetchAllStocksEM({probeFirst:true,scope:new Set(['600001']),onBatch:(part,m)=>events.push([part.length,m])}).catch(()=>null);
  await h.advance(30000);await pending;
  assert.equal(h.starts.length,1);assert.equal(events.length,1);
  const [count,m]=events[0];
  assert.equal(count,0);assert.equal(m.page,1);assert.equal(m.startedAt,epoch);
  assert.equal(m.outcome,outcome);assert.ok(m.attemptEndedAt>=epoch);
  if(outcome==='failed')assert.equal(m.receivedAt,null);
 }
});

test('equal-time sparse page cannot erase zero turnover or mask a conflicting measurement',async()=>{
 const h=fixture({respond:url=>{
  const rows=[0,null,2].map(f8=>({f12:'000001',f14:'fixture',f2:10,f8,f124:epoch/1000}));
  return {body:JSON.stringify({data:{total:3,diff:rows}})};
 }});
 const pending=h.api.fetchAllStocksEM({probeFirst:true});await h.advance(30000);
 const [row]=await pending;
 assert.equal(row.sourceConflict,true);assert.equal(row.canNotify,false);
 assert.deepEqual(Array.from(row.quoteConflictEvidence,x=>x.turnover),[0,2]);
});

for (const mode of ['paged','history']) test(mode+' restriction drains in-flight work before returning and stops admission',async()=>{
 const seen=[],denied=Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});
 let release,settled=false;
 const gate=new Promise(resolve=>{release=resolve});
 const start=async key=>{
  seen.push(key);
  if(seen.length===1)throw denied;
  await gate;
  return mode==='paged'?{data:{total:800,diff:[]}}:null;
 };
 const h=fixture();
 h.inject(start);
 const job=mode==='paged'?h.api.fetchAllStocksEM():h.api.fetchKlineBulk(['000001','000002','000003','000004'],7,2);
 const end=job.catch(error=>{settled=true;return error});
 await flush();const early=settled;
 const waiting=h.api.backoffStats().batchWork;
 release();await h.advance(10000);
 assert.equal(await end,denied);
 assert.deepEqual({...waiting},{started:1,active:1,restricted:1,draining:1,historyDuplicates:0});
 assert.deepEqual({...h.api.backoffStats().batchWork},{...waiting,active:0,draining:0});
 assert.deepEqual({early,starts:seen.length},{early:false,starts:mode==='paged'?5:2});
});
test('bulk day history coalesces repeated symbols even after their individual flight has settled',async()=>{
 const h=fixture(),seen=[];
 h.inject(async code=>{seen.push(code);return {rows:Array(7).fill({})};});
 const result=await h.api.fetchKlineBulk(['000001','000002','000001'],7,1);
 assert.deepEqual(seen,['000001','000002']);
 assert.equal(result.n,3);assert.equal(result.added,2);assert.equal(result.duplicates,1);
});

test('an intervening sparse page cannot hide same-provider changes to speed or funds at the same quote clock',async()=>{
 for(const [field,key] of [['f22','speed'],['f62','mainInflow'],['f184','mainPct']]){
  const h=fixture({respond:url=>{
   const pn=Number(new URL(url).searchParams.get('pn'));
   const diff=Array.from({length:pn<3?100:1},(_,i)=>({
    f12:i?String((pn-1)*100+i+1).padStart(6,'0'):'000001',f14:'fixture',f2:10,f124:epoch/1000,
    [field]:pn===1?0:pn===2?null:3
   }));
   return {body:JSON.stringify({data:{total:201,diff}})};
  }});
  const pending=h.api.fetchAllStocksEM({probeFirst:true});await h.advance(30000);
  const row=(await pending).find(r=>r.code==='000001');
  assert.equal(row.sourceConflict,true,key);assert.equal(row.canTrade,false);assert.equal(row.canNotify,false);
  assert.deepEqual(Array.from(row.quoteConflictEvidence,r=>r[key]),[0,3]);
 }
});

test('a blocked first probe does not invent an Eastmoney response or disable the independent batch',async()=>{
 const h=fixture(),outcomes=[],events=[],spares=[];
 h.inject(async()=>{throw Object.assign(Error('blocked'),{code:'MARKET_RESTRICTED',restrictionOrigin:'transport-circuit'});});
 const result=await h.marketRound(async codes=>{
  spares.push(...codes);
  return [{code:'000001',quoteAt:epoch,receivedAt:epoch,price:10,pct:0,quoteSource:'tencent',priceBasis:'unadjusted'}];
 },{onPrimary:(rows,roster,start,end,outcome)=>outcomes.push([outcome,rows.length]),
   onBatch:(_,meta)=>events.push(meta)});
 assert.deepEqual(outcomes,[['circuit-held',0]]);
 assert.equal(events[0].outcome,'circuit-held');
 assert.equal(events[0].receivedAt,null);
 assert.equal(spares.length,4000);
 assert.equal(result[0].quoteSource,'tencent');
});

test('the same 429 means an original refusal on first receipt and a skipped probe during the mandatory pause',async()=>{
 const h=fixture({respond:()=>({status:429})}),outcomes=[],pages=[];
 const options={onPrimary:(rows,roster,start,end,outcome)=>outcomes.push(outcome),
   onBatch:(_,meta)=>{if(meta.provider==='eastmoney')pages.push(meta.outcome);}};
 const backup=async codes=>codes.map(code=>({code,quoteAt:epoch,receivedAt:epoch,price:10,pct:0,quoteSource:'tencent',priceBasis:'unadjusted'}));
 for(let i=0;i<2;i++){
  assert.equal((await h.marketRound(backup,options)).length,4000);
  await h.advance(1000);
 }
 assert.equal(h.starts.length,1);
 assert.deepEqual(pages,['restricted','admission-held']);
 assert.deepEqual(outcomes,['failed','admission-held']);
 assert.equal(h.governor.measure('https://push2.eastmoney.com/').rejectedBeforeStart,1);
});

test('focus reports both original 429 refusals separately from the locally held second batch',async()=>{
 const h=fixture({respond:()=>({status:429})});
 for(let pass=0;pass<2;pass++){
  const job=rejected(h.api.fetchBatchSnapshot(['000001','000002'],{monitor:true}));
  await h.advance(2000);
  assert.equal((await job).status,429);
  assert.equal(h.starts.length,2);
  for(const q of Object.values(h.api.backoffStats().focusQuotes)){
   assert.equal(q.batches,pass+1);
   assert.equal(q.requested,(pass+1)*2);
   assert.equal(q.unavailable,2,'only the first pair reached the supplier');
   assert.equal(q.notDispatched,pass*2);
   assert.equal(q.consecutiveUnavailable,pass+1);assert.equal(q.coveragePct,null);
  }
 }
});
test('a refused curl repair cannot hide the original failed Eastmoney transport',async()=>{
 const h=fixture({respond:()=>({status:503})});
 // Open the breaker on the third supplier error, before the curl repair starts.
 for(let i=0;i<2;i++){
  const job=rejected(h.api.get('https://push2.eastmoney.com/a'));await h.advance(1500);await job;
 }
 const job=rejected(h.api.fetchBatchSnapshot(['000001'],{monitor:true}));await h.advance(3000);
 assert.equal((await job).code,'MARKET_RESTRICTED');
 const q=h.api.backoffStats().focusQuotes.eastmoney;
 assert.equal(h.starts.filter(x=>x.url.includes('eastmoney')).length,3);
 assert.equal(q.unavailable,1);assert.equal(q.notDispatched,0);
});
test('a previous on-wire failure remains unavailable when a node retry sees the new circuit',async()=>{
 const h=fixture({respond:(url,n)=>n===3?{error:Error('ECONNRESET')}:{status:503}});
 for(let i=0;i<2;i++){
  const job=rejected(h.api.get('https://push2.eastmoney.com/a'));await h.advance(1500);await job;
 }
 const job=rejected(h.api.fetchBatchSnapshot(['000001'],{monitor:true}));await h.advance(3000);
 assert.equal((await job).restrictionOrigin,'transport-circuit');
 assert.equal(h.starts.filter(x=>x.url.includes('eastmoney')).length,3);
 const q=h.api.backoffStats().focusQuotes.eastmoney;
 assert.equal(q.unavailable,1);assert.equal(q.notDispatched,0);
});

test('focus reorders already approved transports only during a short streak backed by fresh replacement quotes',()=>{
 const c=vm.createContext({require:require('node:module').createRequire(require.resolve('../em'))});
 const from=source.indexOf('const focusWindows='),to=source.indexOf('function focusQuoteSummary',from);
 vm.runInContext(source.slice(from,to)+'\nthis.samples=focusWindows;',c);
 const {tencent:tx,eastmoney:em}=c.samples;
 const check=at=>c.preferFocusBackup(at);
 for(let i=0;i<3;i++){
  assert.equal(check(epoch+i*5000),false);
  const pairToken=Symbol();
  em.push({pairToken,asOf:epoch+i*5000,counts:{requested:5,inWindow:0,unavailable:5}});
  tx.push({pairToken,asOf:epoch+i*5000,counts:{requested:5,inWindow:5},timing:{eligible:5,counts:{}}});
 }
 assert.equal(check(epoch+15000),false,'rotating symbols lack paired source clocks');
 for(const row of tx)row.timing.counts.advancedReceived5To10=5;
 assert.equal(check(epoch+15000),true);
 const trace={};
 assert.equal(c.preferFocusBackup(epoch+15000,trace),true);
 assert.equal(trace.reason,'three-paired-recoveries');
 const shared=tx[1].pairToken;
 for(const other of [null,Symbol()]){
  tx[1].pairToken=other;
  assert.equal(c.preferFocusBackup(epoch+15000,trace),false,'same time and size cannot certify a shared sample');
  assert.equal(trace.reason,'paired-recovery-unverified');
 }
 tx[1].pairToken=shared;
 assert.equal(check(epoch+30000),false);
 tx[2].timing.counts.sourceRepeated=1;assert.equal(check(epoch+15000),false);
 tx[2].timing.counts.sourceRepeated=0;em[0].counts.conflict=1;assert.equal(check(epoch+15000),false);
 em[0].counts.conflict=0;tx[2].timing.eligible=4;assert.equal(check(epoch+15000),false);
 tx[2].timing.eligible=5;tx.push({...tx[2],asOf:epoch+39000});assert.equal(check(epoch+40000),false);
});

test('after a verified switch, a quote that ages during fallback uses only the untried secondary',async()=>{
 const a=source.indexOf('async function fetchBatchSnapshot(codes)'),b=source.indexOf('async function fetchBatchSnapshotEM',a);
 let at=epoch;
 class Clock extends Date{static now(){return at;}}
 const calls=[],r=(code,quoteSource,age=0)=>({code,quoteSource,price:15,quoteAt:at-age,receivedAt:at,canTrade:true,canNotify:true,priceBasis:'unadjusted'});
 const c=vm.createContext({Date:Clock,_srcWarn(){},require:require('node:module').createRequire(require.resolve('../em')),
  fetchBatchSnapshotTx:async codes=>{calls.push(['tx',...codes]);return [r(codes[0],'tencent',14000)];},
  fetchBatchSnapshotEM:async codes=>{calls.push(['em',...codes]);at+=1200;return [r(codes[0],'eastmoney')];}});
 vm.runInContext(source.slice(a,b)+'\npreferFocusBackup=()=>true;recordFocusQuotes=()=>{};',c);
 const rows=await c.fetchBatchSnapshot(['600001','600002'],{monitor:true});
 assert.deepEqual(calls,[['tx','600001','600002'],['em','600002'],['em','600001']]);
 assert.equal(rows.length,2);
 assert(rows.every(x=>x.quoteSource==='eastmoney'&&x.canNotify));
});

test('Tencent wire money units compare exactly with Eastmoney in yuan',async()=>{
 const {supplementQuoteFields}=require('../src/core/quote-observation-view');
 const code='600001';
 const fields=Array(46).fill('');
 Object.assign(fields,{2:code,3:'10',6:'100',30:'20261113100000',37:'100.04',44:'1.10e0',45:'1.09'});
 const h=fixture({respond:()=>({body:`v_sh${code}="${fields.join('~')}";`})});
 const job=h.api.fetchBatchSnapshotTx([code]);
 await h.advance(1000);
 const [tx]=await job;
 assert.deepEqual([tx.amount,tx.floatCap,tx.mktcap],[1000400,110000000,109000000]);
 const em={...tx,quoteSource:'eastmoney',speed:0.3,speedStatus:'reported',volumeRatio:1.1,fiveMinuteChangePct:0};
 const same=supplementQuoteFields(tx,em,epoch+1000);
 assert.deepEqual([same.speed,same.volumeRatio,same.fiveMinuteChangePct],[0.3,1.1,0]);
 assert.equal(supplementQuoteFields(tx,{...em,amount:1000400.01},epoch+1000),tx);
});

test('Eastmoney focused input rejects a same-code wrong market without losing the right stock',async()=>{
 const raw=(code,f13,f11)=>({f12:code,f13,f2:10,f3:0,f11,f124:epoch/1000});
 const h=fixture({respond:()=>({body:JSON.stringify({data:{diff:[
  raw('000001',1,9),raw('000001','0',0),raw('600001',1,-0.1),
  raw('920001',0,0.2),raw('000002',undefined,0.3),raw('000003',0,0.4)
 ]}})})});
 const job=h.api.fetchBatchSnapshot(['000001','600001','920001','000002']);
 await h.advance(1000);
 const rows=await job;
 const request=new URL(h.starts[0].url).searchParams;
 assert.ok(request.get('fields').split(',').includes('f13'));
 assert.deepEqual(request.get('secids').split(','),['0.000001','0.000002','1.600001','0.920001']);
 assert.deepEqual(Array.from(rows,r=>[r.code,r.eastmoneyMarketId,r.fiveMinuteChangePct]),[
  ['000001',0,0],['600001',1,-0.1],['920001',0,0.2],['000002',null,0.3]
 ]);
});

test('Eastmoney market pages isolate a contradictory market before field supplementation',async()=>{
 const h=fixture(),events=[];
 const base={f12:'000001',f2:10,f3:0,f124:epoch/1000};
 h.inject(async()=>({data:{total:1,diff:[{...base,f13:1,f11:9},{...base,f13:0,f11:0}]}}));
 const job=h.api.fetchAllStocksEM({probeFirst:true,scope:new Set(['000001']),onBatch:rows=>events.push(...rows)});
 await h.advance(30000);
 const rows=await job;
 assert.deepEqual(Array.from(rows,r=>[r.code,r.eastmoneyMarketId,r.fiveMinuteChangePct]),[['000001',0,0]]);
 assert.deepEqual(events.map(r=>r.fiveMinuteChangePct),[0]);
});

test('paged EM scan rejects unsuccessful or simulated envelopes before normalization and keeps independent rows',async()=>{
 for(const level of ['root','data','row']){
  const packet={rc:0,data:{total:2,diff:['000001','000002'].map(f12=>({f12,f2:10,f124:epoch/1000}))}};
  Object.assign(level==='row'?packet.data.diff[0]:level==='data'?packet.data:packet,level==='root'?{ok:false}:{simulated:true});
  const h=fixture({respond:()=>({body:JSON.stringify(packet)})}),events=[];
  const job=h.api.fetchAllStocksEM({probeFirst:true,scope:new Set(['000001','000002']),
    onBatch:(rows,meta)=>events.push([Array.from(rows,row=>row.code),meta.outcome])});
  await h.advance(30000);
  const rows=await job;
  assert.deepEqual(Array.from(rows,row=>row.code),level==='row'?['000002']:[]);
  assert.deepEqual(events[0],level==='row'?[['000002'],'returned']:[[],'invalid']);
 }
});

test('focus cannot confirm with an already dispatched shared request even within the same millisecond',async()=>{
 const a=new WeakMap(),b=new WeakMap();
 let joined;
 const read=dispatches=>h.api.fetchBatchSnapshot(['000001'],{monitor:true,dispatches});
 const h=fixture({respond:()=>{
   if(!joined)joined=read(b);
   return {body:JSON.stringify({data:{diff:[{f12:'000001',f2:10,f124:epoch/1000,wire:{startedAt:epoch}}]}})};
 }});
 const [first]=await read(a),[second]=await joined;
 assert.equal(h.starts.length,1);
 assert.equal(a.get(first),epoch);
 assert.equal(second.receivedAt,first.receivedAt);
 assert.equal(b.has(second),false);
 const fresh=read(b);
 await h.advance(1000);
 const [later]=await fresh;
 assert.equal(b.get(later),epoch+1000);
 assert.equal(b.has(JSON.parse(JSON.stringify(later))),false);
});

test('MD36 pace only a new verified public monitor response in the current continuous window',async()=>{
 const stamp=v=>Date.parse('2026-11-13T'+v+'+08:00');
 for(const [at,kind,expected] of [
  ['10:00:00','scheduled',[0]],['10:00:00','private',[]],['10:00:00','no-wire',[]],
  ['11:29:54','scheduled',[0]],['11:29:55','scheduled',[]],['13:00:00','scheduled',[0]],
  ['14:56:54','scheduled',[0]],['14:56:55','scheduled',[]],['14:57:01','scheduled',[]]
 ]){
  const seen=[];
  const h=fixture({respond:()=>({body:JSON.stringify({data:{diff:[
   {f12:'000001',f2:10,f3:0,f5:10,f6:10000,f124:stamp(at)/1000}]}})})});
  h.stall(stamp(at)-epoch);
  const rows=await h.api.fetchBatchSnapshot(['000001'],{monitor:true,
   dispatches:kind==='no-wire'?undefined:new WeakMap(),noteReceipt:value=>seen.push(value),
   privateOnly:kind==='private'?['000001']:[]});
  assert.equal(h.starts.length,1);
  assert.equal(rows[0].receivedAt,stamp(at));
  assert.deepEqual(seen,expected,at+' '+kind);
 }
});

test('MD36 a joined wire cannot set a second monitor deadline',async()=>{
 let joined;
 const callers=[];
 const read=caller=>h.api.fetchBatchSnapshot(['000001'],{monitor:true,dispatches:new WeakMap(),noteReceipt:age=>callers.push([caller,age])});
 const h=fixture({respond:()=>{
  if(!joined)joined=read('joined');
  return {body:JSON.stringify({data:{diff:[{f12:'000001',f2:10,f3:0,f124:epoch/1000}]}})};
 }});
 const first=await read('actual'),next=await joined;
 assert.equal(h.starts.length,1);
 assert.equal(first[0].receivedAt,next[0].receivedAt);
 assert.deepEqual(callers,[['actual',0]]);
});

test('focus dispatch witness follows the selected Tencent or curl response after budget admission',async()=>{
 for(const backup of ['tencent','curl']){
  const fields=Object.assign(Array(50).fill(''),{1:'stock',2:'000001',3:'10',30:'20261113100000'});
  const h=fixture({respond:url=>url.includes('gtimg')?{body:'v_sz000001="'+fields.join('~')+'";'}:
    {body:backup==='curl'?'{}':'{"data":{"diff":[]}}'},
    curlResponse:()=>({status:200,body:JSON.stringify({data:{diff:[{f12:'000001',f2:10,f124:epoch/1000}]}})})});
  const dispatches=new WeakMap();
  const read=h.api.fetchBatchSnapshot(['000001'],{monitor:true,dispatches});
  await h.advance(3000);
  const [row]=await read;
  assert.equal(row.quoteSource,backup==='curl'?'eastmoney':'tencent');
  assert.equal(h.starts.length,2);
  assert.equal(dispatches.get(row),epoch+h.starts[1].at);
 }
});

test('a drifting repair window preserves displaced quotes and never reopens the intact tail',async()=>{
 for(const variant of ['shift','shorter','conflict']){
  const requests=[];
  const h=fixture({respond:url=>{
   const page=Number(new URL(url).searchParams.get('pn'));
   requests.push(page);
   const repair=page===1&&requests.length>1;
   const start=page===2?101:repair?(variant==='shorter'?99:2):1;
   const end=page===2?101:repair?(variant==='shorter'?100:101):99;
   const diff=Array.from({length:end-start+1},(_,i)=>({
    f12:String(start+i).padStart(6,'0'),f14:'fixture',f124:epoch/1000,
    f2:variant==='conflict'&&repair&&start+i===2?12:10
   }));
   return {body:JSON.stringify({data:{total:101,diff}})};
  }});
  const repairs=[];
  const job=h.api.fetchAllStocksEM({probeFirst:true,scope:new Set(['000001','000002','000100','000101']),
   onBatch:(_,m)=>{if(m.repairRound)repairs.push([m.repairRound,...m.newCodes]);}});
  await h.advance(30000);
  assert.deepEqual(repairs,[[1,'000100']]);
  const rows=await job,byCode=new Map(rows.map(r=>[r.code,r]));
  assert.equal(rows.length,101,variant);
  assert.equal(byCode.size,101);
  assert.deepEqual(requests,[1,2,1]);
  assert.equal(byCode.get('000001').receivedAt,epoch);
  assert.equal(byCode.get('000101').receivedAt,epoch+1000);
  assert.equal(byCode.get('000100').receivedAt,epoch+2000);
  if(variant==='conflict'){
   const disputed=byCode.get('000002');
   assert.equal(disputed.sourceConflict,true);
   assert.equal(disputed.canNotify,false);
   assert.deepEqual(Array.from(disputed.quoteConflictEvidence,r=>r.price),[10,12]);
  }
 }
});

test('a slow focus failure exhausts the primary budget without another transport',async()=>{
  const f=fixture({respond:()=>{f.stall(2500);return {error:Error('ECONNRESET')};}});
  const first=rejected(f.api.fixture.fetchBatchSnapshotEM(['600519'],{monitor:true}));
  await f.advance(10000);
  assert.match((await first).message,/主源时间已用完/);
  assert.deepEqual(f.starts.map(r=>r.transport),['node']);
});

test('focus waits for provider budget only within its queue allowance',async()=>{
  const f=fixture();
  const get=i=>f.api.fixture.requestQuoteBytes('https://qt.gtimg.cn/q=sh60000'+i,{focusWire:true});
  const reads=[get(1),get(2),get(3),rejected(get(4))];
  await f.advance(3500);
  const results=await Promise.all(reads);
  assert.equal(results[3].code,'MARKET_QUEUE_ABORTED');
  assert.equal(results[3].rejectedBeforeStart,true);
  assert.deepEqual(f.starts.map(r=>r.at),[0,1000,2000]);
});

test('focus wire time includes queueing without shortening ordinary quote reads',async()=>{
  const timeouts=[];
  const f=fixture({respond:(_url,_n,options)=>{timeouts.push(options.timeout);return {};}});
  const reads=[1,2,3].map(i=>f.api.fixture.requestQuoteBytes('https://qt.gtimg.cn/q=sh60000'+i,{focusWire:i!==3}));
  await f.advance(3500);
  await Promise.all(reads);
  assert.deepEqual(timeouts,[4000,3000,8000]);
});

test('isolated opening evidence archives primary and only required fallback at receipt',async()=>{
 const {receipt,indicator}=require('../scripts/capture-opening-1228.cjs');
 const qt=Object.assign(['x','样本','600000','10.10','10.00'],{30:'20261113092503'});
 const packet={code:0,data:{sh600000:{qt:{sh600000:qt},data:{date:'20261113',data:['0925 10.10 100 100000']}}}};
 const h=fixture({respond:url=>({body:JSON.stringify(url.includes('gtimg.cn')?packet:{data:null})})});
 const raw=[];
 const p=h.api.fetchAuctionTicks('600000','2026-11-13',(...args)=>raw.push(receipt(...args)));
 await h.advance(1000);
 const result=await p;
 assert.equal(h.starts.length,2);
 assert.deepEqual(raw.map(row=>row.source),['eastmoney','tencent']);
 assert.equal(Buffer.from(raw[1].body,'base64').toString(),JSON.stringify(packet));
 assert.equal(raw[1].receivedAt,result.receivedAt);
 const t=Date.parse('2026-12-28T09:24:00+08:00');
 const q={quoteSource:'eastmoney-auction',code:'600000',tradeDate:'2026-12-28',
   receivedAt:t+100,bars:[{price:10,quoteAt:t}],preClose:9};
 assert.equal(indicator(q,t+200).knownAt,t+200);
 assert.equal(indicator(q,t+60000),null);
 assert.equal(indicator(q,t+50),null);
 assert.equal(indicator({...q,tradeDate:'2026-12-25'},t+200),null);
});

test('MD10 MD13 MD36 22 focus quotes use fair slots while five Eastmoney page workers share the same budget',async()=>{
 const codes=Array.from({length:22},(_,i)=>String(600000+i)),options=[];
 const h=fixture({respond:(url,_n,wire)=>{
  const u=new URL(url),pn=Number(u.searchParams.get('pn'));
  const focus=u.pathname==='/api/qt/ulist.np/get';
  if(focus)options.push(wire.timeout);
  const items=focus?u.searchParams.get('secids').split(',').map(id=>id.slice(2)):
    Array.from({length:100},(_,i)=>String(600000+100*(pn-1)+i));
  const diff=items.map(f12=>({f12,f13:1,f14:'sample',f2:focus?10.1:10,f3:focus?1:0,
   f5:300000,f6:3e8,f18:10,f124:h.now()/1000}));
  return {body:JSON.stringify({rc:0,data:{total:focus?items.length:1000,diff}})};
 }});
 const sweep=h.api.fetchAllStocksEM({probeFirst:true});
 await h.advance(1200);
 const read=()=>h.api.fetchBatchSnapshot(codes,{monitor:true}).catch(e=>({code:e.code}));
 const first=read();await h.advance(5000);
 const next=read();await h.advance(10000);
 // Both calls used the next free slot, still charging their waiting time.
 assert.deepEqual(options,[1700,1700]);
 assert.deepEqual(h.starts.map(x=>x.at),Array.from({length:12},(_,i)=>i*1000));
 assert.deepEqual(h.starts.map(x=>new URL(x.url).searchParams.get('pn')),
  ['1','2',null,'3','4','5','6',null,'7','8','9','10']);
 const base=await sweep;
 assert.equal(base.length,1000);
 for(const [rows,offset] of [[await first,2000],[await next,7000]]){
  assert.deepEqual(Array.from(rows,q=>[q.code,q.quoteSource,q.price,q.receivedAt,q.quoteAt]),
   codes.map(c=>[c,'eastmoney',10.1,epoch+offset,epoch+offset]));
 }
 assert.ok(base.every(q=>q.price===10));
 const m=h.api.backoffStats().focusQuotes.eastmoney.currentSession;
 assert.equal(m.requested,44);
 assert.equal(m.timing.advancedReceived5To10,22);
 assert.equal(m.notDispatched,0);
});

test('MD10 an active focus read yields to queued pages and the next focus still expires after 1500 ms',async()=>{
 const h=fixture({respond:()=>({body:JSON.stringify({data:{diff:[]}})})});
 const read=c=>h.api.fixture.fetchBatchSnapshotEM([c],{monitor:true});
 const initial=read('600001');
 const pages=[1,2].map(n=>h.api.fixture.getPaged('https://push2.eastmoney.com/api/qt/clist/get?pn='+n));
 const expired=rejected(read('600002'));
 await h.advance(1499);
 assert.deepEqual(h.starts.map(x=>x.at),[0,1000]);
 assert.equal(new URL(h.starts[1].url).searchParams.get('pn'),'1');
 await h.advance(1);
 const error=await expired;
 assert.equal(error.code,'MARKET_QUEUE_ABORTED');
 assert.equal(error.rejectedBeforeStart,true);
 await h.advance(2000);
 await Promise.all([initial,...pages]);
 assert.deepEqual(h.starts.map(x=>x.at),[0,1000,2000]);
 assert.equal(new URL(h.starts[2].url).searchParams.get('pn'),'2');
});

for(const status of [429,403])test('MD10 queued Eastmoney focus shares the page restriction '+status,async()=>{
 const h=fixture({respond:()=>({status,headers:{'retry-after':'65'}})});
 const page=rejected(h.api.fixture.getPaged('https://72.push2.eastmoney.com/api/qt/clist/get?pn=1'));
 const read=()=>rejected(h.api.fixture.fetchBatchSnapshotEM(['600001'],{monitor:true}));
 const first=read();
 await h.advance(5000);
 for(const error of await Promise.all([page,first,read()])){
  assert.equal(error.code,'MARKET_RESTRICTED');
  assert.equal(error.status,status);
  assert.equal(error.resumeAt,epoch+(status===429?65000:900000));
 }
 assert.equal((await first).rejectedBeforeStart,true);
 assert.equal(h.starts.length,1);
 assert.equal(h.starts[0].transport,'node');
});
