'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const root = path.resolve(__dirname, '..');
// The same cases can be run against an immutable baseline without replacing product files.
const source = process.env.V6_A2_BASELINE_REF
  ? execFileSync('git', ['show', process.env.V6_A2_BASELINE_REF + ':V6_BO/em.js'], {cwd: path.dirname(root), encoding: 'utf8'})
  : fs.readFileSync(path.join(root, 'em.js'), 'utf8');
const start = Date.parse('2026-11-13T10:00:00+08:00');
const codes = count => Array.from({length: count}, (_, i) => String(i + 1).padStart(6, '0'));
const plain = value => JSON.parse(JSON.stringify(value));
function quote(code, at = start, extra = {}) {
  return {code, price: 10, pct: 0, quoteSource: 'eastmoney', quoteAt: at,
    receivedAt: at, quoteFreshness: 'recent-unverified', canTrade: true, ...extra};
}
function timestamp(ms) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 19).replace(/[-:T]/g, '');
}
function wire(code, at, extra = {}) {
  const fields = Array(60).fill('0');
  Object.assign(fields, {1: 'fixture', 2: code, 3: '10', 4: '9', 6: '100', 30: timestamp(at),
    32: '1', 33: '11', 34: '9', 37: '100', 38: '1', 44: '1', 45: '1'}, extra);
  return `v_sz${code}="${fields.join('~')}";`;
}
function harness({now = start, primary = async () => [], secondary, backup = () => [], rawTx, rawEM} = {}) {
  let time = now;
  const primaryCalls = [], secondaryCalls = [], wireCalls = [], backupCalls = [], warnings = [];
  class Clock extends Date { static now() { return time; } }
  const denied = () => assert.fail('fixture must never use network, subprocesses or timers');
  const c = vm.createContext({Date: Clock, Buffer, TextDecoder, URL, __dirname: root,
    process: {env: {}}, module: {exports: {}}, console: {log() {}, error() {}, warn: (...args) => warnings.push(args)},
    setTimeout: denied,
    require: name => {
      if (name === 'https') return {Agent: class {}, get: denied};
      if (name === 'fs') return fs;
      if (name === 'path') return path;
      if (name === './src/core/market-request-governor') return require('../src/core/market-request-governor');
      if (name === 'child_process') return {execFile: denied};
      if (name === './src/core/public-market') return require('../src/core/public-market');
      if (['./src/core/a-share-calendar','./src/core/market-snapshot-quote-time',
        './src/core/quote-observation-view','./src/core/monitor-capacity'].includes(name)) return require('.'+name);
      if (name === './src/core/six-photo-backups') return {photoQuoteFallback: requested => {
        backupCalls.push(Array.from(requested)); return backup(requested, control);
      }};
      throw Error('unexpected fixture require: ' + name);
    }});
  const control = {now: () => time, set: value => { time = value; }, advance: value => { time += value; }};
  vm.runInContext(source, c);
  c.fixturePrimary = async requested => {
    primaryCalls.push(Array.from(requested)); return primary(requested, control);
  };
  c.fixtureSecondary = secondary && (async requested => {
    secondaryCalls.push(Array.from(requested)); return secondary(requested, control);
  });
  c.fixtureTx = async url => {
    const requested = new URL(url).pathname.slice('/q='.length).split(',').map(code => code.slice(2));
    wireCalls.push(requested);
    return rawTx ? rawTx(requested, control, wireCalls.length - 1) : Buffer.from(requested.map(code => wire(code, time)).join('\n'));
  };
  c.fixtureWarn = (...args) => warnings.push(args);
  c.fixtureRawEM=rawEM;
  vm.runInContext((rawEM?'get = fixtureRawEM;':'fetchBatchSnapshotEM = fixturePrimary;')+' txGet = fixtureTx; _srcWarn = fixtureWarn;' +
    (secondary ? 'fetchBatchSnapshotTx = fixtureSecondary;' : ''), c);
  return {full:vm.runInContext('fetchAllStocksTx',c),api: c.module.exports, primaryCalls, secondaryCalls, wireCalls, backupCalls, warnings, ...control};
}

test('final batch publication uses original 15-second boundary rather than freshness labels', async () => {
  const input = [quote('000001', start - 15000), quote('000002', start - 15001),
    quote('000003', start + 1), quote('000004', null), quote('000005', NaN)];
  for (const row of input) row.receivedAt = start;
  const h = harness({primary: async () => input, secondary: async () => []});
  const rows = await h.api.fetchBatchSnapshot(input.map(row => row.code));
  assert.deepEqual(Array.from(rows, row => row.code), ['000001']);
  assert.equal(rows[0].quoteAt, start - 15000);
  assert.equal(rows[0].receivedAt, start);
});

test('a recent label cannot authorize missing source, invalid price or invalid reception evidence', async () => {
  for (const patch of [{quoteSource: ''}, {quoteSource: null}, {price: null}, {price: 0}, {price: Infinity},
    {receivedAt: null}, {receivedAt: start + 1}]) {
    const h = harness({primary: async () => [quote('000001', start, patch)], secondary: async () => []});
    assert.equal((await h.api.fetchBatchSnapshot(['000001'])).length, 0, JSON.stringify(patch));
  }
});

test('final publication preserves each source row and reception time without mutating its input', async () => {
  const row = Object.freeze(quote('000001', start - 1000, {receivedAt: start - 100, mainInflow: 0, mainPct: 0}));
  const before = plain(row);
  const h = harness({primary: async () => [row]});
  const result = await h.api.fetchBatchSnapshot(['000001']);
  assert.equal(result.length, 1);
  assert.deepEqual(plain(row), before);
  for (const field of ['quoteAt', 'receivedAt', 'quoteSource', 'price', 'mainInflow', 'mainPct']) assert.equal(result[0][field], before[field]);
  assert.ok(Array.isArray(result));
  assert.ok(Reflect.ownKeys(result).every(key => typeof key === 'string' && (key === 'length' || /^\d+$/.test(key))),
    'results remain ordinary arrays without hidden failure metadata');
});

test('a quote that was future at reception cannot become usable just because publication waited', async () => {
  const h = harness({primary: async () => [quote('000001', start - 100, {receivedAt: start - 1000})], secondary: async () => []});
  assert.equal((await h.api.fetchBatchSnapshot(['000001'])).length, 0);
});

test('live batch publication does not cross the Beijing trading date even inside 15 seconds', async () => {
  const now = Date.parse('2026-11-13T00:00:01+08:00');
  const h = harness({now, primary: async () => [quote('000001', now - 2000, {receivedAt: now})], secondary: async () => []});
  assert.equal((await h.api.fetchBatchSnapshot(['000001'])).length, 0);
});

test('duplicate and unexpected provider rows keep one latest complete row per requested stock', async () => {
  const h = harness({primary: async () => [quote('000001', start - 1000, {price: 11, receivedAt: start}),
    quote('999999'), quote('000001', start - 500, {price: 12, receivedAt: start})]});
  const rows = await h.api.fetchBatchSnapshot(['000001', '000001']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].price, 12);
  assert.equal(rows[0].quoteAt, start - 500);
  assert.deepEqual(h.primaryCalls, [['000001']]);
});

test('a stale successful primary cannot occupy the symbol and block a fresh secondary', async () => {
  const h = harness({primary: async () => [quote('000001', start - 16000, {receivedAt: start}), quote('000002')],
    secondary: async requested => requested.map(code => quote(code, start, {quoteSource: 'tencent', price: 12}))});
  const rows = await h.api.fetchBatchSnapshot(['000001', '000002']);
  assert.deepEqual(h.secondaryCalls, [['000001']]);
  assert.deepEqual(Array.from(rows, row => [row.code, row.price]), [['000001', 12], ['000002', 10]]);
});

test('an EM quote expiring while Tencent serves other stocks gets one bounded recovery attempt', async () => {
  const h = harness({primary: async () => [quote('000001')], secondary: async (requested, clock) => {
    if (requested.includes('000002')) clock.advance(16000);
    return requested.map(code => quote(code, clock.now(), {quoteSource: 'tencent', price: 12}));
  }});
  const rows = await h.api.fetchBatchSnapshot(['000001', '000002']);
  assert.deepEqual(h.secondaryCalls, [['000002'], ['000001']]);
  assert.deepEqual(Array.from(rows, row => row.code), ['000001', '000002']);
  assert.ok(rows.every(row => h.now() - row.quoteAt <= 15000));
});

test('recovery cannot loop or request a Tencent stock twice when waiting expires another result', async () => {
  const h = harness({primary: async () => [quote('000001')], secondary: async (requested, clock) => {
    clock.advance(16000);
    return requested.map(code => quote(code, clock.now(), {quoteSource: 'tencent'}));
  }});
  const rows = await h.api.fetchBatchSnapshot(['000001', '000002']);
  assert.deepEqual(h.secondaryCalls, [['000002'], ['000001']]);
  assert.deepEqual(Array.from(rows, row => row.code), ['000001']);
  const called = h.secondaryCalls.flat();
  assert.equal(new Set(called).size, called.length);
});

for (const size of [61, 121, 220]) {
  test(`Tencent ${size}-stock serial batches reclassify early rows at the final clock`, async () => {
    const h = harness({rawTx: async (requested, clock, index) => {
      if (index > 0) clock.advance(16000);
      return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
    }});
    const rows = await h.api.fetchBatchSnapshotTx(codes(size));
    assert.equal(rows.length, size, 'direct Tencent history/display callers retain old rows');
    assert.equal(h.wireCalls.length, Math.ceil(size / 60));
    assert.equal(rows[0].quoteAt, start);
    assert.equal(rows[0].receivedAt, start);
    assert.equal(rows[0].quoteFreshness, 'stale');
    assert.equal(rows[0].canTrade, false);
    assert.equal(rows[0].canNotify, false);
    assert.equal(rows.at(-1).quoteFreshness, 'recent-unverified');
    assert.equal(rows.at(-1).canNotify, true);
  });
}

test('a later Tencent batch failure preserves previous valid rows and continues after the failed batch', async () => {
  const h = harness({rawTx: async (requested, clock, index) => {
    if (index === 1) throw Error('fixture timeout');
    return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
  }});
  const rows = await h.api.fetchBatchSnapshotTx(codes(121));
  assert.equal(h.wireCalls.length, 3);
  assert.equal(rows.length, 61);
  assert.equal(rows[0].code, '000001');
  assert.equal(rows.at(-1).code, '000121');
  assert.ok(rows.every(row => row.quoteFreshness === 'recent-unverified'));
  assert.ok(h.warnings.length > 0, 'partial failures remain diagnosable');
});

test('a first Tencent batch failure does not prevent later stocks from succeeding', async () => {
  const h = harness({rawTx: async (requested, clock, index) => {
    if (index === 0) throw Error('fixture first failure');
    return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
  }});
  const rows = await h.api.fetchBatchSnapshotTx(codes(61));
  assert.equal(h.wireCalls.length, 2);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, '000061');
});

test('Tencent all-batch failure remains an error after all bounded batches have been attempted', async () => {
  const h = harness({rawTx: async () => { throw Error('fixture outage'); }});
  await assert.rejects(h.api.fetchBatchSnapshotTx(codes(220)), /fixture outage/);
  assert.equal(h.wireCalls.length, 4);
});

test('a 6000-stock Tencent outage stops after four consecutive request failures', async () => {
  const h = harness({rawTx: async () => { throw Error('fixture broad outage'); }});
  await assert.rejects(h.api.fetchBatchSnapshotTx(codes(6000)), /fixture broad outage/);
  assert.equal(h.wireCalls.length, 4);
  assert.equal(h.wireCalls.flat().length, 240);
});

test('Tencent preserves an earlier successful batch when four later failures stop a large request', async () => {
  const h = harness({rawTx: async (requested, clock, index) => {
    if (index > 0) { clock.advance(8000); throw Error('fixture later outage'); }
    return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
  }});
  const rows = await h.api.fetchBatchSnapshotTx(codes(6000));
  assert.equal(h.wireCalls.length, 5);
  assert.equal(h.wireCalls.at(-1).at(-1), '000300');
  assert.equal(rows.length, 60);
  assert.deepEqual(Array.from(rows, row => row.code), codes(60));
  assert.ok(rows.every(row => row.quoteAt === start && row.receivedAt === start));
  assert.ok(rows.every(row => row.quoteFreshness === 'stale' && row.canTrade === false));
  assert.match(JSON.stringify(h.warnings), /consecutive-failures/);
  assert.doesNotMatch(JSON.stringify(h.warnings), /fixture later outage/);
});

test('HTTP success resets the consecutive failure budget and healthy 100-batch requests stay complete', async () => {
  const healthy = harness();
  const complete = await healthy.api.fetchBatchSnapshotTx(codes(6000));
  assert.equal(healthy.wireCalls.length, 100);
  assert.equal(complete.length, 6000);
  assert.equal(complete.at(-1).code, '006000');
  const h = harness({rawTx: async (requested, clock, index) => {
    if ([0, 1, 2, 4, 5, 6].includes(index)) throw Error('fixture intermittent failure');
    if (index === 3) return Buffer.from(''); // HTTP succeeded without usable rows.
    return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
  }});
  const rows = await h.api.fetchBatchSnapshotTx(codes(6000));
  assert.equal(h.wireCalls.length, 100);
  assert.equal(rows.length, 6000 - 7 * 60);
  assert.equal(rows[0].code, '000421');
  assert.equal(rows.at(-1).code, '006000');
});

test('Tencent direct history rows preserve unknown and original future times without execution permission', async () => {
  const h = harness({rawTx: async requested => Buffer.from(requested.map((code, index) =>
    wire(code, start, {30: index === 0 ? 'invalid' : timestamp(start + 1000)})).join('\n'))});
  const rows = await h.api.fetchBatchSnapshotTx(['000001', '000002']);
  assert.equal(rows[0].quoteAt, null);
  assert.equal(rows[0].quoteFreshness, 'unknown');
  assert.equal(rows[0].receivedAt, start);
  assert.equal(rows[1].quoteAt, start + 1000);
  assert.equal(rows[1].quoteFreshness, 'future');
  assert.ok(rows.every(row => row.canTrade === false));
});

test('Tencent direct input duplicates do not consume another batch or repeat an already requested stock', async () => {
  const h = harness();
  const requested = [...codes(60), '000001', '000061', '000061'];
  const rows = await h.api.fetchBatchSnapshotTx(requested);
  assert.equal(h.wireCalls.length, 2);
  assert.deepEqual(h.wireCalls[1], ['000061']);
  const all = h.wireCalls.flat();
  assert.equal(all.length, 61);
  assert.equal(new Set(all).size, all.length);
  assert.equal(rows.length, 61);
  assert.deepEqual(Array.from(rows, row => row.code), codes(61));
});

test('Tencent direct duplicate responses choose the latest valid complete row without mixing fields', async () => {
  const h = harness({rawTx: async () => Buffer.from([
    wire('000001', start - 2000, {3: '11', 4: '10'}),
    wire('000001', start - 1000, {3: '12', 4: '11'}),
    wire('999999', start, {3: '99'}),
    wire('000001', start + 1000, {3: '30', 4: '29'}),
    wire('000001', start, {3: '40', 4: '39', 30: 'invalid'})
  ].join('\n'))});
  const rows = await h.api.fetchBatchSnapshotTx(['000001']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, '000001');
  assert.equal(rows[0].price, 12);
  assert.equal(rows[0].preClose, 11);
  assert.equal(rows[0].quoteAt, start - 1000);
  assert.equal(rows[0].quoteFreshness, 'recent-unverified');
  assert.equal(rows[0].canTrade, true);
});

test('Tencent dated history beats unknown or future duplicates and preserves requested output order', async () => {
  const h = harness({rawTx: async () => Buffer.from([
    wire('000001', start, {3: '40', 30: 'invalid'}),
    wire('000001', start + 1000, {3: '30'}),
    wire('000001', start - 60000, {3: '15', 4: '14'}),
    wire('000002', start, {3: '20', 4: '19'}),
    wire('000001', start - 61000, {3: '10', 4: '9'})
  ].join('\n'))});
  const rows = await h.api.fetchBatchSnapshotTx(['000002', '000001']);
  assert.deepEqual(Array.from(rows, row => row.code), ['000002', '000001']);
  assert.equal(rows[0].price, 20);
  assert.equal(rows[1].price, 15);
  assert.equal(rows[1].preClose, 14);
  assert.equal(rows[1].quoteAt, start - 60000);
  assert.equal(rows[1].quoteFreshness, 'stale');
  assert.equal(rows[1].canTrade, false);
});

test('the real Tencent-to-primary wrapper filters serially expired rows instead of publishing stale labels', async () => {
  const h = harness({rawTx: async (requested, clock, index) => {
    if (index > 0) clock.advance(16000);
    return Buffer.from(requested.map(code => wire(code, clock.now())).join('\n'));
  }});
  const rows = await h.api.fetchBatchSnapshot(codes(121));
  assert.equal(rows.length, 1);
  assert.equal(rows[0].code, '000121');
  assert.equal(rows[0].receivedAt, start + 32000);
  assert.ok(rows.every(row => h.now() - row.quoteAt <= 15000));
});

test('fresh research fallback keeps canTrade false and is rechecked after preceding sources fail', async () => {
  const row = Object.freeze(quote('000001', start - 1000, {quoteSource: 'photo-fixture', receivedAt: start - 500, canTrade: false}));
  const h = harness({primary: async () => { throw Error('fixture primary'); },
    secondary: async () => { throw Error('fixture secondary'); }, backup: () => [row]});
  const rows = await h.api.fetchBatchSnapshot(['000001']);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].canTrade, false);
  assert.equal(rows[0].quoteAt, start - 1000);
  assert.equal(rows[0].receivedAt, start - 500);
  assert.equal(row.canTrade, false);
});

test('stale research fallback cannot bypass the final publication gate', async () => {
  const h = harness({secondary: async () => [], backup: () => [quote('000001', start - 15001,
    {quoteSource: 'photo-fixture', receivedAt: start, canTrade: false})]});
  assert.equal((await h.api.fetchBatchSnapshot(['000001'])).length, 0);
});

test('raw quote and original Tencent batch consumers share the same request without merging different symbols',async()=>{
 const h=harness();
 const [bytes,one,two]=await Promise.all([h.api.requestQuoteBytes('https://qt.gtimg.cn/q=sz000001'),h.api.fetchBatchSnapshotTx(['000001']),h.api.fetchBatchSnapshotTx(['000002'])]);
 assert.ok(Buffer.isBuffer(bytes));assert.equal(one[0].code,'000001');assert.equal(two[0].code,'000002');
 assert.equal(h.wireCalls.length,2);assert.deepEqual(h.wireCalls,[['000001'],['000002']]);
 assert.equal(h.api.inflightSize(),0);
});

test('shared Tencent bytes retain one supplier receipt and detached buffers across consumers',async()=>{
 const h=harness();
 const url='https://qt.gtimg.cn/q=sz000001';
 const [a,b,rows]=await Promise.all([h.api.requestQuoteBytes(url,{withReceipt:true}),h.api.requestQuoteBytes(url,{withReceipt:true}),h.api.fetchBatchSnapshotTx(['000001'])]);
 assert.equal(h.wireCalls.length,1);
 assert.equal(a.receivedAt,b.receivedAt);assert.equal(rows[0].receivedAt,a.receivedAt);
 assert.notEqual(a.bytes,b.bytes);const before=b.bytes[0];a.bytes[0]^=255;assert.equal(b.bytes[0],before);
 assert.equal(h.api.inflightSize(),0);
});

test('a restricted primary cannot veto fresh independent secondary quotes',async()=>{
 const h=harness({primary:async()=>{throw Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});},
 secondary:async requested=>requested.map(code=>quote(code,start,{quoteSource:'tencent'}))});
 const rows=await h.api.fetchBatchSnapshot(['000001']);assert.equal(rows.length,1);assert.equal(rows[0].quoteSource,'tencent');
 assert.equal(h.primaryCalls.length,1);assert.equal(h.secondaryCalls.length,1);
});
test('all-source restriction still rejects rather than returning a clean empty snapshot',async()=>{
 const fail=async()=>{throw Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});};
 const h=harness({primary:fail,secondary:fail});await assert.rejects(h.api.fetchBatchSnapshot(['000001']),{code:'MARKET_RESTRICTED'});
});

test('governed full refresh rotates ordinary blocks, keeps focus late and never renews early grants', async () => {
  const wanted=codes(5581),seen=[];
  const h=harness({rawTx:async (part,clock)=>{
    clock.advance(2000);
    return Buffer.from(part.map(c=>wire(c,clock.now())).join('\n'));
  }});
  const rows=await h.api.fetchBatchSnapshotTx([...wanted,wanted[0]],{
    incremental:true,focus:wanted.slice(0,51),offset:600,
    onBatch:part=>{seen.push(part.length);part[0].price=99;}
  });
  assert.deepEqual(seen,[...Array(9).fill(600),181]);
  assert.equal(h.wireCalls[0][0],wanted[651]);
  assert.ok(wanted.slice(0,51).every(c=>h.wireCalls.at(-1).includes(c)));
  assert.deepEqual(Array.from(rows,r=>r.code),wanted);
  assert.equal(rows[651].price,10);
  assert.equal(rows[651].receivedAt,start+2000);
  assert.equal(rows[651].canNotify,false);
  assert.equal(rows[651].canTrade,false);
  assert.equal(rows[0].canNotify,true);
});

test('incremental collection repairs only missing identities and respects a source restriction', async () => {
  const wanted=codes(140);
  const h=harness({rawTx:async (part,clock,index)=>
    Buffer.from(part.slice(index===0?2:0).map(c=>wire(c,clock.now())).join('\n'))});
  const result=await h.api.fetchBatchSnapshotTx(wanted,{incremental:true});
  assert.equal(result.length,140);
  assert.deepEqual(h.wireCalls,[wanted,wanted.slice(0,2)]);
  const blocked=harness({rawTx:async ()=>{throw Object.assign(Error('cooldown'),{code:'MARKET_RESTRICTED'});}});
  await assert.rejects(blocked.api.fetchBatchSnapshotTx(wanted,{incremental:true}),{code:'MARKET_RESTRICTED'});
  assert.equal(blocked.wireCalls.length,1);
});

test('the priority monitor uses bounded batches independently of the market sweep', async () => {
  const h=harness();
  const rows=await h.api.fetchBatchSnapshot(codes(221),{monitor:true});
  assert.equal(rows.length,221);
  assert.deepEqual(h.wireCalls.map(r=>r.length),[220,1]);
});

test('a full sweep coalesces scattered omissions without re-reading successful symbols',async()=>{
  const wanted=codes(1800);
  const h=harness({rawTx:async(part,clock)=>Buffer.from(
    (part.length===600?part.slice(1):part).map(c=>wire(c,clock.now())).join('\n'))});
  const result=await h.api.fetchBatchSnapshotTx(wanted,{incremental:true});
  assert.deepEqual(h.wireCalls.map(a=>a.length),[600,600,600,3]);
  assert.deepEqual(h.wireCalls.at(-1),[wanted[0],wanted[600],wanted[1200]]);
  assert.deepEqual(Array.from(result,r=>r.code),wanted);
});

test('监控仅透传最终未救回的拒绝原因，旧价与冲突行不进入发布报价',async()=>{
 const requested=codes(6),rejected=new Map();
 const h=harness({primary:async()=>[
  quote(requested[0],start-15001,{receivedAt:start}),
  quote(requested[1],start-15000,{receivedAt:start}),
  quote(requested[2],start-15001,{receivedAt:start}),
  quote(requested[3],start,{sourceConflict:true}),
  quote(requested[4],start,{quoteAt:null}),
  quote('000099',start-30000,{receivedAt:start})],
  secondary:async(ids,c)=>{c.advance(1);return [quote(requested[2],start,{quoteSource:'tencent'})]}});
 const rows=await h.api.fetchBatchSnapshot(requested,{monitor:true,rejected});
 assert.deepEqual(plain(rows.map(r=>r.code)),[requested[2]]);
 assert.deepEqual([...rejected].sort(),[[requested[0],'staleAtReceipt'],[requested[1],'expiredWaiting'],[requested[3],'conflict'],[requested[4],'invalid']]);
 assert.equal(JSON.stringify(rows).includes('expiredWaiting'),false);
});

test('已有过期证据在备用限频时仍能归因，拒绝不可变成正常空批',async()=>{
 const rejected=new Map();
 const h=harness({primary:async()=>[quote('000001',start-15001,{receivedAt:start})],
  secondary:async()=>{throw Object.assign(Error('restricted'),{code:'MARKET_RESTRICTED'});}});
 await assert.rejects(h.api.fetchBatchSnapshot(['000001'],{monitor:true,rejected}),{code:'MARKET_RESTRICTED'});
 assert.deepEqual([...rejected],[['000001','staleAtReceipt']]);
});
test('未选择监控诊断的调用不写入拒绝归因',async()=>{
 const rejected=new Map(),h=harness({primary:async()=>[quote('000001',start-15001,{receivedAt:start})],secondary:async()=>[]});
 const result=await h.api.fetchBatchSnapshot(['000001'],{rejected});
 assert.equal(result.length,0);
 assert.equal(rejected.size,0);
});

test('重点监控按供应商最终发布时钟计数，备用救回、冲突和过期分列，不泄漏名单',async()=>{
 const requested=codes(5);
 const h=harness({primary:async()=>[
  quote(requested[0],start-15000,{receivedAt:start}),
  quote(requested[1],start-15001,{receivedAt:start}),
  quote(requested[2]),quote(requested[2],start,{price:11}),
  quote(requested[3]),quote('000099')],
  secondary:async(ids,c)=>{c.advance(1);return ids.filter(k=>k===requested[0]||k===requested[1]).map(k=>quote(k,start,{quoteSource:'tencent'}))}});
 const report=()=>h.api.backoffStats().focusQuotes;
 assert.equal(report().eastmoney.coveragePct,null);
 const rows=await h.api.fetchBatchSnapshot(requested,{monitor:true});
 assert.equal(rows.length,3);
 const stats=report(),a=stats.eastmoney,b=stats.tencent;
 assert.deepEqual([a.requested,a.inWindow,a.staleAtReceipt,a.expiredWaiting,a.conflict,a.noRow,a.coveragePct],[5,1,1,1,1,1,20]);
 assert.deepEqual([b.requested,b.inWindow,b.noRow,b.coveragePct,b.batches],[4,2,2,50,1]);
 assert.equal(JSON.stringify(stats).includes('000001'),false);
 assert.equal(a.asOf,start+2);
 await h.api.fetchBatchSnapshot(requested);
 assert.equal(report().eastmoney.batches,1);
});
test('重点监控只保留最近128批且无返回不计成功',async()=>{
 const h=harness({primary:async(ids,c)=>c.now()===start?[quote(ids[0])]:[],secondary:async()=>[]});
 await h.api.fetchBatchSnapshot(['000001'],{monitor:true});h.advance(1);
 for(let i=0;i<128;i++)await h.api.fetchBatchSnapshot(['000001'],{monitor:true});
 const r=h.api.backoffStats().focusQuotes.eastmoney;
 assert.deepEqual([r.batches,r.requested,r.inWindow,r.noRow,r.coveragePct,r.consecutiveEmpty],[128,128,0,128,0,128]);
});

test('重点时效区分实收间隔、重复原时点、复用回执、时间回退和真正零延迟',async()=>{
 const [a,b]=codes(2);
 let rows=[];
 const h=harness({primary:async()=>rows,secondary:async()=>[]});
 h.api.setProviderCalendar(()=>true);
 async function monitor(offset,sourceOffset,receiptOffset=offset){
  h.set(start+offset);
  rows=[quote(a,start+sourceOffset,{receivedAt:start+receiptOffset,price:71.23,name:'private-stock'}),quote(b,start+offset)];
  await h.api.fetchBatchSnapshot([a,b],{monitor:true});
 }
 await monitor(0,0);
 await monitor(5000,4000);
 await monitor(15000,4000);
 await monitor(16000,4000,15000);
 await monitor(17000,3000);
 const receipt=h.api.backoffStats().focusQuotes;
 const t=receipt.eastmoney.timing;
 assert.deepEqual(plain(t),{
  eligible:10,outsideSession:0,unverified:0,reusedReceipt:1,abnormalOrder:1,received5To10:4,receivedOver10:0,sourceRepeated:1,
  advancedReceived5To10:3,receivedGapMs:{count:6,min:1000,max:10000},sourceAdvanceMs:{count:5,min:1000,max:10000},
  receiveDelayMs:{count:5,min:0,max:1000},withoutPrevious:2
 });
 assert.equal(receipt.tencent.timing.receivedGapMs.count,0);
 await monitor(27001,27001);
 const latest=h.api.backoffStats().focusQuotes.eastmoney.timing;
 assert.equal(latest.receivedOver10,1);
 assert.equal(latest.receivedGapMs.max,10001);
 assert.doesNotMatch(JSON.stringify(receipt),/000001|000002|71\.23|private-stock/);
});

test('重点当前时段分别核对读取时效、实收间隔、源时点推进与接收延迟',async()=>{
 const [a,b]=codes(2);
 const h=harness({primary:async(ids,c)=>{
  const now=c.now();
  if(now===start)return [quote(a,start-1000,{receivedAt:now}),quote(b,now)];
  if(now===start+6000)return [quote(a,start-1000,{receivedAt:now}),
   quote(b,start+4500,{receivedAt:now,canTrade:false,canNotify:false})];
  throw new Error('provider unavailable');
 },secondary:async()=>[]});
 h.api.setProviderCalendar(()=>true);
 const report=()=>h.api.backoffStats().focusQuotes.eastmoney;
 await h.api.fetchBatchSnapshot([a,b],{monitor:true});
 h.advance(6000);
 const rows=await h.api.fetchBatchSnapshot([a,b],{monitor:true});
 assert.equal(rows.find(row=>row.code===b).canTrade,false);
 assert.equal(rows.find(row=>row.code===b).canNotify,false);
 let s=report().currentSession;
 assert.deepEqual([s.day,s.window,s.readAt,s.batches,s.requested,s.inWindow],
  ['2026-11-13','morning-continuous-window',start+6000,2,4,4]);
 assert.deepEqual(plain(s.latest),{requested:2,auditable:2,eligible15s:2});
 assert.deepEqual([s.timing.received5To10,s.timing.sourceRepeated,s.timing.advancedReceived5To10],[2,1,1]);
 assert.deepEqual(plain(s.timing.sourceAdvanceMs),{count:1,min:4500,max:4500});
 assert.deepEqual(plain(s.receiptDelayMs),{count:4,min:0,max:7000});
 assert.deepEqual(plain(report().timing.receiveDelayMs),{count:1,min:1500,max:1500});
 h.set(start+14000);
 assert.deepEqual(plain(report().currentSession.latest),{requested:2,auditable:2,eligible15s:2});
 h.advance(1);
 assert.deepEqual(plain(report().currentSession.latest),{requested:2,auditable:2,eligible15s:1});
 h.set(start+19501);
 assert.deepEqual(plain(report().currentSession.latest),{requested:2,auditable:2,eligible15s:0});
 assert.equal(report().currentSession.inWindow,4);
 await assert.rejects(h.api.fetchBatchSnapshot([a],{monitor:true}),/provider unavailable/);
 s=report().currentSession;
 assert.deepEqual(plain(s.latest),{requested:1,auditable:0,eligible15s:0});
 assert.equal(s.unavailable,1);
 assert.equal(s.pairedEmpty,1);
 assert.ok(s.pairedBatches>=1&&s.pairedBatches<=s.batches);
 assert.doesNotMatch(JSON.stringify(s),/000001|000002|expiries/);
});

test('重点当前时段随官方交易日和连续时段切换，历史批次仍保留',async()=>{
 const h=harness({primary:async(ids,c)=>[quote(ids[0],c.now())]});
 const at=time=>Date.parse(time+'+08:00');
 const report=()=>h.api.backoffStats().focusQuotes.eastmoney;
 const record=async time=>{
  h.set(at(time));
  await h.api.fetchBatchSnapshot(['000001'],{monitor:true});
 };
 assert.equal(report().currentSession,null);
 h.api.setProviderCalendar(day=>day==='2026-11-13'||day==='2026-11-16');
 await record('2026-11-13T11:29:55');
 assert.equal(report().currentSession.batches,1);
 h.set(at('2026-11-13T11:30:00'));
 assert.equal(report().currentSession,null);
 h.set(at('2026-11-13T13:00:00'));
 assert.deepEqual([report().currentSession.batches,report().currentSession.latest],[0,null]);
 await record('2026-11-13T13:00:01');
 await record('2026-11-13T13:00:08');
 assert.equal(report().currentSession.window,'afternoon-continuous-window');
 assert.deepEqual([report().batches,report().currentSession.batches,report().currentSession.timing.received5To10],[3,2,1]);
 h.set(at('2026-11-13T13:00:05'));
 assert.deepEqual([report().currentSession.batches,report().currentSession.latest],[1,null]);
 h.set(at('2026-11-13T14:57:00'));
 assert.equal(report().currentSession,null);
 h.set(at('2026-11-14T10:00:00'));
 assert.equal(report().currentSession,null);
 await record('2026-11-16T13:00:01');
 assert.deepEqual([report().batches,report().currentSession.batches,report().currentSession.timing.received5To10],[4,1,0]);
 h.set(at('2026-11-17T13:00:01'));
 assert.equal(report().currentSession,null);
 h.api.setProviderCalendar(()=>{throw Error('calendar unavailable');});
 assert.equal(report().currentSession,null);
 assert.equal(report().batches,4);
});

test('重点时效不会跨无样本批、源切换、午休、交易日或未知日历配对',async()=>{
 const [a]=codes(1), morning=Date.parse('2026-11-13T11:29:58+08:00'), afternoon=Date.parse('2026-11-13T13:00:02+08:00');
 let route='eastmoney';
 const h=harness({now:morning,primary:async(ids,c)=>route==='eastmoney'?[quote(a,c.now())]:[],
  secondary:async(ids,c)=>route==='tencent'?[quote(a,c.now(),{quoteSource:'tencent'})]:[]});
 h.api.setProviderCalendar(day=>day==='2026-11-13'||day==='2026-11-16');
 async function monitor(at,provider='eastmoney',ids=[a]){
  route=provider;h.set(at);
  await h.api.fetchBatchSnapshot(ids,{monitor:true});
 }
 await monitor(morning);await monitor(afternoon);
 await monitor(afternoon+5000,'tencent');await monitor(afternoon+10000);
 await monitor(afternoon+15000,'unavailable');await monitor(afternoon+20000);
 await monitor(afternoon+25000,'eastmoney',[]);await monitor(afternoon+30000);
 await monitor(Date.parse('2026-11-16T13:00:02+08:00'));
 await monitor(Date.parse('2026-11-17T13:00:02+08:00'));
 await monitor(Date.parse('2026-11-17T13:00:07+08:00'));
 const report=h.api.backoffStats().focusQuotes;
 assert.equal(report.eastmoney.timing.receivedGapMs.count,0);
 assert.equal(report.eastmoney.timing.withoutPrevious,6);
 assert.equal(report.eastmoney.timing.outsideSession,2);
 assert.equal(report.tencent.timing.withoutPrevious,1);
});

test('重点时效排除矛盾、未核、撤下、过期、未来时点和拒发，保留原各批结果',async()=>{
 const [a,b,c,d,e,f]=codes(6);
 const h=harness({primary:async(ids,clock)=>{
  const now=clock.now();
  if(now!==start)throw Object.assign(Error('refused'),{code:'MARKET_RESTRICTED',rejectedBeforeStart:true});
  return [quote(a,now,{quoteStatus:'unknown'}),quote(b,now,{retracted:true}),quote(c,now-15001,{receivedAt:now}),
   quote(d,now+1,{receivedAt:now}),quote(e,now),quote(e,now,{price:11}),quote(f,now)];
 },secondary:async()=>[]});
 h.api.setProviderCalendar(()=>true);
 await h.api.fetchBatchSnapshot([a,b,c,d,e,f],{monitor:true});
 h.advance(5000);
 await assert.rejects(h.api.fetchBatchSnapshot([a,b,c,d,e,f],{monitor:true}),{code:'MARKET_RESTRICTED'});
 const q=h.api.backoffStats().focusQuotes.eastmoney;
 assert.deepEqual([q.notDispatched,q.conflict,q.staleAtReceipt,q.invalid],[6,1,1,1]);
 assert.deepEqual([q.timing.unverified,q.timing.eligible,q.timing.withoutPrevious,q.timing.receivedGapMs.count],[2,1,1,0]);
 assert.deepEqual(plain(q.timing.receiveDelayMs),{count:0,min:null,max:null});
});

test('重点时效的成对样本两端都须位于 128 批窗口内',async()=>{
 const [a]=codes(1);
 const h=harness({primary:async(ids,c)=>[quote(a,c.now())]});
 h.api.setProviderCalendar(()=>true);
 for(let i=0;i<129;i++){
  h.set(start+5000*i);
  await h.api.fetchBatchSnapshot([a],{monitor:true});
 }
 const q=h.api.backoffStats().focusQuotes.eastmoney;
 assert.deepEqual([q.batches,q.timing.receivedGapMs.count,q.timing.advancedReceived5To10,q.timing.withoutPrevious],[128,127,127,1]);
 assert.deepEqual(plain(q.timing.receiveDelayMs),{count:127,min:0,max:0});
 const s=q.currentSession;
 assert.deepEqual([s.batches,s.timing.receivedGapMs.count,s.timing.withoutPrevious],[128,127,1]);
 assert.deepEqual(plain(s.receiptDelayMs),{count:128,min:0,max:0});
});

test('an unresolved primary conflict blocks older and equal backup ticks including research fallback',async()=>{
 for(const monitor of [true,false]){
  const [a,b,c,d]=codes(4),rejected=new Map();
  const h=harness({primary:async()=>[
   quote(a),quote(a,start,{price:11}),quote(b,start,{sourceConflict:true}),
   quote(c,start,{quoteSourceConflict:true}),quote(d,start,{quoteMissingReason:'conflicting-quote-evidence'})],
   secondary:async(ids,clock)=>{clock.advance(1);return ids.map(code=>quote(code,start+(code===b?-1:code===c?1:0),{quoteSource:'tencent'}));},
   backup:ids=>ids.map(code=>quote(code,start+1,{quoteSource:'research'}))});
  const rows=await h.api.fetchBatchSnapshot([a,b,c,d],{monitor,rejected});
  assert.deepEqual(h.backupCalls,[]);
  assert.deepEqual(plain(rows.filter(r=>r.canTrade).map(r=>r.code)),[c]);
  assert.deepEqual(plain(rows.map(r=>r.code)),monitor?[c]:[a,c,d]);
  if(!monitor){
   assert.deepEqual(plain(rows[0].quoteConflictEvidence.map(r=>r.price)),[10,11]);
   assert.equal(rows[0].sourceConflict,true);assert.equal(rows[0].canNotify,false);
   for(const witness of rows[0].quoteConflictEvidence){
    const checked=require('../src/core/quote-observation-view').quoteUseEligibility(witness,start+1);
    assert.equal(checked.canTrade,false);assert.equal(checked.canNotify,false);
    assert.equal(witness.reportedCanTrade,true);
   }
  }
  if(monitor){
   assert.deepEqual([...rejected.keys()].sort(),[a,b,d]);
   assert.ok([...rejected.values()].every(v=>v==='conflict'));
   const stats=h.api.backoffStats().focusQuotes;
   assert.equal(stats.tencent.inWindow,1);assert.equal(stats.tencent.conflict,3);assert.equal(stats.tencent.blockedByDispute,3);
  }
 }
});

test('same-clock turnover, capitalization, speed and funds disagreements never enter monitor output',async()=>{
 for(const key of ['turnover','mktcap','floatCap','speed','mainPct','mainInflow']){
  const h=harness({primary:async()=>[quote('000001',start,{[key]:0}),quote('000001',start,{[key]:2})]});
  assert.equal((await h.api.fetchBatchSnapshot(['000001'],{monitor:true})).length,0,key);
  assert.equal(h.api.backoffStats().focusQuotes.eastmoney.conflict,1);
 }
});

test('observation-only conflict witnesses expire during the remaining fallback reads',async()=>{
 const h=harness({primary:async()=>[quote('000001',start,{sourceConflict:true})],
  secondary:async(ids,c)=>{c.advance(15000);return [quote('000001',start,{quoteSource:'tencent'})]},
  backup:()=>{h.advance(1);return []}});
 assert.equal((await h.api.fetchBatchSnapshot(['000001','000002'])).length,0);
 assert.deepEqual(h.backupCalls,[['000002']]);
});

test('monitor forwards disputed source endpoints even on failure or successful repair without leaking prices',async()=>{
 const {createFastStockMoves}=require('../src/core/fast-stock-moves');
 const code='000001',codes=[code];
 for(const scenario of ['base','end','repair','failure','different-time','different-provider']){
  const observe=createFastStockMoves(),source=scenario==='different-provider'?'tencent':'eastmoney';
  observe(codes,[quote(code,start-5000,{quoteSource:source})],start-5000);
  assert.equal(observe(codes,[quote(code,start,{quoteSource:source,price:11})],start).count,1);
  const disputed=scenario==='base'?start-5000:scenario==='different-time'?start-2000:start;
  const h=harness({now:start+1000,primary:async()=>[quote(code,disputed),quote(code,disputed,{price:12})],
   secondary:async()=>{
    if(scenario==='failure')throw Error('fixture unavailable');
    return scenario==='repair'?[quote(code,start+1000,{quoteSource:'tencent'})]:[];
   }});
  const timing={monitor:true,rejected:new Map(),conflictTicks:[]};
  let rows=[];
  if(scenario==='failure')await assert.rejects(h.api.fetchBatchSnapshot(codes,timing));
  else rows=await h.api.fetchBatchSnapshot(codes,timing);
  const result=observe(codes,rows,start+1000,{...timing,failed:scenario==='failure'});
  assert.equal(result.recentItems.length,scenario.startsWith('different-')?1:0,scenario);
  assert.equal(result.observed,scenario==='repair'?1:0);
  assert.deepEqual(plain(timing.conflictTicks),[{code,quoteAt:disputed,quoteSource:'eastmoney'}]);
  assert.equal(JSON.stringify(result).includes('conflictTicks'),false);
 }
});

test('source correction survives latest-per-code reduction and expiration on both monitor suppliers',async()=>{
 const code='000001',codes=[code],base=start-5000;
 for(const quoteSource of ['eastmoney','tencent'])for(const elapsed of [1000,11000]){
  const now=start+elapsed,conflictTicks=[];
  const h=harness({now,primary:async()=>quoteSource==='tencent'?[]:[
   quote(code,now),quote(code,base,{receivedAt:now}),quote(code,base,{receivedAt:now,price:12})],
   rawTx:()=>Buffer.from([wire(code,now),wire(code,base),wire(code,base,{3:12})].join('\n'))});
  const rows=await h.api.fetchBatchSnapshot(codes,{monitor:true,conflictTicks});
  assert.equal(rows[0].quoteAt,now);
  assert.deepEqual(plain(conflictTicks),[{code,quoteAt:base,quoteSource}]);
 }
});

test('expiry while waiting for another Tencent block is not a source correction',async()=>{
 const requested=codes(221),conflictTicks=[];
 const h=harness({rawTx:(part,clock,index)=>{
  if(index===1)clock.advance(16000);
  return Buffer.from(part.map(code=>wire(code,clock.now())).join('\n'));
 }});
 const rows=await h.api.fetchBatchSnapshot(requested,{monitor:true,conflictTicks});
 assert.equal(rows.length,1);assert.equal(conflictTicks.length,0);
});

test('focused receipt separates unavailable, skipped, withheld and omitted symbols without granting a partial restricted batch',async()=>{
 const fail=()=>{throw Object.assign(Error('limited'),{code:'MARKET_RESTRICTED'})};
 for(const restricted of [false,true]){
  const h=harness({rawTx:async(part,c,i)=>{
   if(i===0)return Buffer.from(part.map(k=>wire(k,c.now())).join('\n'));
   if(restricted)return fail();
   throw Error('transport');
  }});
  const run=h.api.fetchBatchSnapshot(codes(221),{monitor:true});
  if(restricted)await assert.rejects(run,{code:'MARKET_RESTRICTED'});
  else assert.equal((await run).length,220);
  const q=h.api.backoffStats().focusQuotes.tencent;
  assert.equal(q.requested,221);assert.equal(q.unavailable,1);assert.equal(q.noRow,0);
  assert.equal(q.notDispatched,0);assert.equal(q.withheld,restricted?220:0);
  assert.equal(q.consecutiveUnavailable,restricted?1:0);
  assert.equal(q.coveragePct,restricted?null:99.55);
  assert.equal(h.wireCalls.length,2);
 }
 const h=harness({rawTx:async()=>{throw Error('down')}});
 await assert.rejects(h.api.fetchBatchSnapshot(codes(441),{monitor:true}),/down/);
 const q=h.api.backoffStats().focusQuotes.tencent;
 assert.equal(q.unavailable,220);assert.equal(q.notDispatched,221);
 assert.equal(q.noRow,0);assert.equal(q.coveragePct,null);
 assert.equal(h.wireCalls.length,4);
});
test('a newly expired primary cannot reopen a restricted spare during the same acquisition',async()=>{
 const [a,b]=codes(2),h=harness({primary:async()=>[quote(a,start-15000,{receivedAt:start})],
   rawTx:async(part,c)=>{c.advance(1);throw Object.assign(Error('stop'),{code:'MARKET_RESTRICTED'})}});
 await assert.rejects(h.api.fetchBatchSnapshot([a,b],{monitor:true}),{code:'MARKET_RESTRICTED'});
 assert.deepEqual(h.wireCalls,[[b]]);
 const q=h.api.backoffStats().focusQuotes;
 assert.equal(q.eastmoney.expiredWaiting,1);assert.equal(q.tencent.notDispatched,1);
 assert.equal(q.tencent.unavailable,1);assert.equal(q.tencent.coveragePct,null);
});
test('same-tick contradiction remains a conflict even after waiting past the time limit',async()=>{
 const [a]=codes(1),h=harness({primary:async(ids,c)=>{c.advance(1);
  return [10,11].map(price=>quote(a,start-15000,{receivedAt:start,price}));},secondary:async()=>[]});
 const conflictTicks=[];
 assert.equal((await h.api.fetchBatchSnapshot([a],{monitor:true,conflictTicks})).length,0);
 assert.equal(conflictTicks.length,1);
 const q=h.api.backoffStats().focusQuotes.eastmoney;
 assert.equal(q.conflict,1);assert.equal(q.expiredWaiting,0);assert.equal(q.blockedByDispute,0);
});
test('a restricted spare retains independently completed full-market blocks and rechecks their publication time',async()=>{
 for(const delay of [15000,15001]){
  const wanted=codes(5000),events=[],denied=[];
  const h=harness({rawTx:async(part,c,i)=>{
   if(i===0)return Buffer.from(part.map(k=>wire(k,c.now())).join('\n'));
   c.advance(delay);throw Object.assign(Error('limited'),{code:'MARKET_RESTRICTED'});
  }});
  const rows=await h.full([],[],{incremental:true,onBatch:async(part,meta)=>events.push([part.length,meta.outcome])},wanted,e=>denied.push(e.code));
  assert.equal(rows.length,600);assert.equal(h.wireCalls.length,2);
  assert.deepEqual(events,[[600,'returned'],[0,'restricted']]);assert.deepEqual(denied,['MARKET_RESTRICTED']);
  assert(rows.every(r=>r.receivedAt===start&&r.quoteAt===start&&r.canTrade===(delay===15000)&&r.canNotify===(delay===15000)));
 }
});
test('a primary trading flag cannot create a missing or malformed notification flag during full assembly',async()=>{
 const wanted=codes(5000),h=harness();
 const input=wanted.map((k,i)=>quote(k,start,{canNotify:[undefined,null,1,true,false][i%5]}));
 const rows=await h.full(input,[],{},wanted);
 assert.equal(rows.length,wanted.length);assert.equal(h.wireCalls.length,0);
 assert.deepEqual(Array.from(rows.slice(0,5),r=>r.canNotify),[false,false,false,true,false]);
});

test('focus retry refused locally cannot erase a completed block, a real missing row or an earlier transport failure',async()=>{
 for(const first of ['sparse','failed']){
  const h=harness({rawTx:async(part,c,i)=>{
   if(i===0){
    if(first==='failed')throw Error('wire failed');
    return Buffer.from(part.slice(1).map(k=>wire(k,c.now())).join('\n'));
   }
   throw Object.assign(Error('held'),{code:'MARKET_RESTRICTED',rejectedBeforeStart:true});
  }});
  await assert.rejects(h.api.fetchBatchSnapshot(codes(221),{monitor:true}),{code:'MARKET_RESTRICTED'});
  const q=h.api.backoffStats().focusQuotes.tencent;
  assert.equal(q.requested,221);assert.equal(q.notDispatched,1);
  assert.equal(q.noRow,first==='sparse'?1:0);assert.equal(q.withheld,first==='sparse'?219:0);
  assert.equal(q.unavailable,first==='failed'?220:0);
 }
});

test('a held full-market spare still vetoes the supplement but cannot claim a new upstream denial',async()=>{
 const h=harness({rawTx:async()=>{throw Object.assign(Error('budget hold'),{code:'MARKET_RESTRICTED',rejectedBeforeStart:true})}});
 const events=[];
 await assert.rejects(h.api.fetchBatchSnapshotTx(codes(250),{incremental:true,onBatch:(_,m)=>events.push(m)}),{code:'MARKET_RESTRICTED'});
 assert.equal(events.length,1);
 assert.equal(events[0].outcome,'restricted');
 assert.equal(events[0].notDispatched,true);
});

test('source warnings preserve failure class and size without disclosing watched identities',async()=>{
 const outage=async()=>{throw Error('ECONNRESET private-transport-detail')};
 const h=harness({primary:outage,rawTx:outage});
 await assert.rejects(h.api.fetchBatchSnapshot(['000005','000006'],{monitor:true}),/ECONNRESET/);
 const log=JSON.stringify(h.warnings);
 assert.doesNotMatch(log,/000005|000006|private-transport-detail/);
 assert.match(log,/egress/);assert.match(log,/本批2只/);
});

test('private-only quotes are not counted in the shared focus diagnostics',async()=>{
 const [a,b]=codes(2),h=harness({primary:async ids=>ids.map(c=>quote(c,start)),secondary:async()=>[]});
 const rows=await h.api.fetchBatchSnapshot([a,b],{monitor:true,privateOnly:[b]});
 assert.equal(rows.length,2);
 const q=h.api.backoffStats().focusQuotes;
 assert.equal(q.eastmoney.requested,1);assert.equal(q.eastmoney.inWindow,1);
 assert.equal(JSON.stringify(q).includes(b),false);
});

test('sparse repeated monitor receipts recover only verified native observations, in either order',async()=>{
 const {providerQuoteEvidence}=require('../src/core/quote-observation-view');
 const code='000001';
 const empty=quote(code,start,{priceBasis:'unadjusted',speed:null,speedStatus:'missing',volumeRatio:null,fiveMinuteChangePct:null});
 const fields={...empty,receivedAt:start+20,speed:0,speedStatus:'reported',volumeRatio:1.2,fiveMinuteChangePct:-0.3};
 for(const rows of [[empty,fields,empty],[fields,empty],[empty,{...empty,speed:0,speedStatus:'reported'},fields]]){
  const h=harness({now:start+30,primary:async()=>rows});
  const conflictTicks=[],rejected=new Map();
  const got=await h.api.fetchBatchSnapshot([code],{monitor:true,rejected,conflictTicks});
  assert.equal(got.length,1);assert.equal(rejected.size,0);assert.deepEqual(conflictTicks,[]);
  assert.equal(h.secondaryCalls.length,0);assert.equal(got[0].receivedAt,rows[0].receivedAt);
  for(const [k,v] of [['speed',0],['volumeRatio',1.2],['fiveMinuteChangePct',-0.3]]){
    const proof=providerQuoteEvidence(got[0],k,start+30);
    assert.equal(proof.value,v);assert.equal(proof.source,'eastmoney');
    assert.equal(proof.supplemented,rows[0]===empty);
  }
 }
 for(const last of [{...fields,speed:0.01},{...fields,volumeRatio:0},{...fields,fiveMinuteChangePct:0}]){
  const h=harness({now:start+30,primary:async()=>[empty,fields,empty,last],secondary:async()=>[]});
  const conflictTicks=[],rejected=new Map();
  assert.equal((await h.api.fetchBatchSnapshot([code],{monitor:true,rejected,conflictTicks})).length,0);
  assert.equal(rejected.get(code),'conflict');assert.equal(conflictTicks.length,1);
 }
 for(const fault of [{fieldIssues:{f11:'string'}},{canTrade:false},{receivedAt:start+31,quoteAt:start+32},{priceBasis:'adjusted'}]){
  const h=harness({now:start+30,primary:async()=>[{...empty,...fault},fields],secondary:async()=>[]});
  const got=await h.api.fetchBatchSnapshot([code],{monitor:true});
  assert(!got[0]?.fieldEvidence?.fiveMinuteChangePct);
 }
});

test('a single late supplier correction can retract a retained endpoint but never enters observations',async()=>{
 const code='000001',codes=[code],priceBasis='unadjusted';
 for(const quoteSource of ['eastmoney','tencent'])for(const elapsed of [60000,300000])for(const contradicts of [true,false]){
  const now=start+elapsed,conflictTicks=[];
  const observe=require('../src/core/fast-stock-moves').createFastStockMoves();
  observe(codes,[quote(code,start,{quoteSource,priceBasis})],start+100);
  const correction=contradicts?12:10;
  const h=harness({now,primary:async()=>quoteSource==='tencent'?[]:[
    quote(code,now,{price:11,priceBasis}),quote(code,start,{receivedAt:now,price:correction,priceBasis})],
   rawTx:()=>Buffer.from([wire(code,now,{3:11}),wire(code,start,{3:correction})].join('\n'))});
  const rows=await h.api.fetchBatchSnapshot(codes,{monitor:true,conflictTicks,disputesEndpoint:observe.disputesEndpoint});
  assert.equal(rows.length,1);assert.equal(rows[0].quoteAt,now);
  assert.deepEqual(plain(conflictTicks),contradicts?[{code,quoteAt:start,quoteSource}]:[]);
  const result=observe(codes,rows,now,{conflictTicks});
  assert.equal(result.observed,1);
  const values=elapsed===60000?result.minuteSpeeds:result.fiveMinuteReturns;
  assert.equal(values.length,contradicts?0:1,quoteSource+' '+elapsed);
  assert.equal(JSON.stringify(result).includes('disputesEndpoint'),false);
 }
});

test('a conflicting retained tick cannot be re-admitted by another supplier at that same time',async()=>{
 const code='000001',codes=[code],priceBasis='unadjusted';
 for(const advances of [false,true]){
  const observe=require('../src/core/fast-stock-moves').createFastStockMoves();
  observe(codes,[quote(code,start,{priceBasis})],start+100);
  const h=harness({now:start+2000,primary:async()=>[quote(code,start,{price:11,priceBasis})],
    secondary:async()=>[quote(code,start+(advances?1000:0),{price:11,quoteSource:'tencent',priceBasis})]});
  const conflictTicks=[];
  const rows=await h.api.fetchBatchSnapshot(codes,{monitor:true,conflictTicks,disputesEndpoint:observe.disputesEndpoint});
  assert.equal(rows.length,advances?1:0);
  assert.deepEqual(plain(conflictTicks),[{code,quoteAt:start,quoteSource:'eastmoney'}]);
 }
});

test('monitor batches keep a disputed original tick out until its source clock advances',async()=>{
 const createFastStockMoves=require('../src/core/fast-stock-moves').createFastStockMoves;
 const code='000001',codes=[code],priceBasis='unadjusted';
 for(const quoteSource of ['eastmoney','tencent']){
  const observe=createFastStockMoves();
  async function run(at,receivedAt,price){
   const row=quote(code,at,{quoteSource,receivedAt,price,priceBasis});
   const h=harness({now:receivedAt,primary:async()=>quoteSource==='eastmoney'?[row]:[],
    secondary:async()=>quoteSource==='tencent'?[row]:[]});
   const conflictTicks=[];
   const rows=await h.api.fetchBatchSnapshot(codes,{monitor:true,conflictTicks,disputesEndpoint:observe.disputesEndpoint});
   return observe(codes,rows,receivedAt,{conflictTicks});
  }
  assert.equal((await run(start,start+100,10)).observed,1);
  assert.equal((await run(start,start+5000,11)).observed,0);
  assert.equal((await run(start,start+10000,10)).observed,0);
  assert.equal((await run(start,start+15000,11)).observed,0);
  assert.equal((await run(start+20000,start+20100,12)).observed,1);
  assert.deepEqual((await run(start+60000,start+60100,13)).minuteSpeeds,[]);
  const minute=await run(start+80000,start+80100,14);
  assert.equal(minute.minuteSpeeds[0]?.baseAt,start+20000);
  assert.deepEqual((await run(start+300000,start+300100,15)).fiveMinuteReturns,[]);
  const five=await run(start+320000,start+320100,16);
  assert.equal(five.fiveMinuteReturns[0]?.baseAt,start+20000);
 }
});

test('raw quote envelopes, diff rows and normalized monitor rows cannot launder simulated prices',async()=>{
 const wireRow=f12=>({f12,f13:0,f14:'sample',f2:10,f3:0,f5:200,f6:200000,f124:start/1000});
 const list=['000001','000002'];
 for(const patch of [{simulated:true},{fixture:true},{testSample:true},{isSimulated:true},{replay:true},
    {demo:true},{real:false},{status:'mock'},{state:'Replay'},{quoteMode:'replay'},
    {ok:false},{success:false},{rc:1},{delayed:true},{canNotify:false},{canTrade:'true'},
    {source:'mock'},{status:'error'},{isMock:true},{isReplay:true},{env:'test'}]){
  for(const level of ['root','data','row']){
   const packet={rc:0,data:{diff:list.map(wireRow)}};
   Object.assign(level==='root'?packet:level==='data'?packet.data:packet.data.diff[0],patch);
   const h=harness({rawEM:async()=>packet,secondary:async()=>[]});
   const job=h.api.fetchBatchSnapshot(list,{monitor:true});
   if(level!=='row')await assert.rejects(job,/Eastmoney quote rejected/,level+JSON.stringify(patch));
   else assert.deepEqual(Array.from(await job,row=>row.code),[list[1]],JSON.stringify(patch));
  }
 }
 for(const patch of [{isSimulated:true},{testSample:true},{status:'mock'},{state:'demo'},{replay:true},{real:false}]){
  const h=harness({primary:async()=>[quote(list[0],start,patch)],secondary:async()=>[]});
  const rows=await h.api.fetchBatchSnapshot([list[0]],{monitor:true});
  assert.equal(rows.length,0,JSON.stringify(patch));
 }
 const rescue=harness({rawEM:async()=>({ok:false,data:{diff:list.map(wireRow)}}),
   secondary:async()=>[quote(list[1],start,{quoteSource:'tencent'})]});
 const rows=await rescue.api.fetchBatchSnapshot(list,{monitor:true});
 assert.deepEqual(Array.from(rows,r=>[r.code,r.quoteSource]),[[list[1],'tencent']]);
});

test('route evidence is pinned before acquisition, stripped of private symbols and never inferred from an equal size',async()=>{
 const h=harness({primary:async ids=>[],secondary:async(ids,c)=>{c.advance(5);return []}});
 const ids=['600519','000001'];
 await h.api.fetchBatchSnapshot(ids,{monitor:true,privateOnly:['000001']});
 const q=h.api.backoffStats().focusQuotes;
 assert.equal(q.eastmoney.requested,1);
 const route=q.tencent.lastRoute;
 assert.equal(route.selectedAt,start);
 assert.equal(route.publishedAt,q.tencent.asOf);
 assert.equal(route.samePublicSample,true);
 assert.equal(route.reason,'insufficient-history');
 assert.equal(route.first,'eastmoney');
 assert.deepEqual(q.eastmoney.lastRoute,route);
 route.first='tencent';
 assert.equal(h.api.backoffStats().focusQuotes.tencent.lastRoute.first,'eastmoney');
 assert.doesNotMatch(JSON.stringify(q),/600519|000001|pairToken/);
 await h.api.fetchBatchSnapshot(ids,{monitor:true,privateOnly:ids});
 assert.equal(h.api.backoffStats().focusQuotes.tencent.batches,1);
});

test('a partial sweep gives missing roster members the next spare blocks without reusing a quote',async()=>{
 const wanted=codes(5582),priorCovered=new Set(wanted.slice(600,3000));
 const focus=[wanted[24],wanted[1111]];
 const h=harness();
 const output=await h.api.fetchBatchSnapshotTx(wanted,{incremental:true,offset:1200,focus,priorCovered});
 assert.deepEqual(Array.from(output,q=>q.code),wanted);
 const wire=h.wireCalls.flat();
 assert.equal(new Set(wire).size,5582);
 assert.equal(wire.length,5582);
 assert.equal(h.wireCalls.length,10);
 assert.ok(wire.slice(0,3181).every(c=>!priorCovered.has(c)));
 assert.ok(focus.every(c=>h.wireCalls.at(-1).includes(c)));
 const m=harness();
 await m.api.fetchBatchSnapshotTx(wanted.slice(500,940),{monitor:true,priorCovered,offset:100});
 assert.equal(m.wireCalls.length,2);
 assert.deepEqual(m.wireCalls[0],wanted.slice(600,820));
});

test('C03 spare sweep positions preserve watch suffix, original roster and ten requests',async()=>{
 const wanted=codes(5582),focus=wanted.slice(0,120),poolFocus=wanted.slice(120,270);
 const h=harness();
 const result=await h.api.fetchBatchSnapshotTx(wanted,{incremental:true,offset:1200,focus,poolFocus});
 const wire=h.wireCalls.flat();
 assert.equal(h.wireCalls.length,10);
 assert.equal(wire.length,5582);
 assert.ok(focus.every(code=>h.wireCalls.at(-1).includes(code)));
 assert.ok(poolFocus.slice(0,100).every(code=>h.wireCalls.slice(-2).flat().includes(code)));
 assert.equal(new Set(wire).size,wanted.length);
 assert.deepEqual(Array.from(result,r=>r.code),wanted);
 const m=harness();
 await m.api.fetchBatchSnapshotTx(wanted.slice(0,440),{monitor:true,poolFocus});
 assert.deepEqual(m.wireCalls.flat(),wanted.slice(0,440));
 const repair=harness();
 await repair.api.fetchBatchSnapshotTx(wanted,{incremental:true,priorCovered:new Set(wanted.slice(220)),poolFocus});
 assert.deepEqual(repair.wireCalls.flat(),wanted);
});
