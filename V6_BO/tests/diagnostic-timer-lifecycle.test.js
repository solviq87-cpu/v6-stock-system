'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const source = fs.readFileSync(require.resolve('../server.js'), 'utf8');

function between(start, end) {
  const a = source.indexOf(start), b = source.indexOf(end, a + start.length);
  assert.ok(a >= 0 && b > a, `source boundary: ${start}`);
  return source.slice(a, b);
}
function fn(name) { return between(`function ${name}(`, '\n}\n') + '\n}\n'; }
function harness() {
  let day = '20261211', trade = true, hour = 17, minute = 0;
  const logs = [], errors = [], timers = [], saved = [];
  class Clock extends Date {
    getHours() { return hour; }
    getMinutes() { return minute; }
  }
  const c = {
    Date: Clock, Map, S: { stocks: [], ztPool: [], klines: new Map(), ztDay: day }, A: {}, em: {},
    todayStr: () => day, isTradeDay: () => trade, dayKeyOf: () => day,
    _diagSentN: () => 0, BM_HOT_FACTOR_MIN: 3, AUC_FINAL_TITLE_RE: /auction/,
    ztDayTag: () => '', todayBreadth: () => null, evStatsCached: () => null,
    quoteDayOf: () => day,
    pushLog: (...args) => logs.push(args),
    console: { log() {}, error: (...args) => errors.push(args) },
    setInterval: (callback, ms) => { timers.push({ callback, ms }); },
    scanYiEr: () => [], scanLianbanRelay: () => [],
    saveStrategyCards: () => saved.push(true), freezePublishedPickRows() {},
    queuePublishedStockObservations: () => Promise.resolve(),
  };
  vm.createContext(c);
  vm.runInContext([
    "let _modSilenceDiagDay = '', _credDiagDay = '', _dataAccDay = '';",
    fn('modSilenceDiag'), fn('credibilityDiag'), fn('dataStaleItems'),
    fn('expectedReportSeason'), fn('runDataAccuracyMonitor'), fn('refreshStrategyCards'),
    between('  // ⛔ if 轮 D5：每模块每日一行', '  // 主力大单流入识别推送'),
    between('  const _cardMark = { am:', '\n  // 次日作战计划推送'),
  ].join('\n'), c);
  assert.equal(timers.length, 3);
  return { c, logs, errors, timers, saved,
    day: value => { day = value; }, trade: value => { trade = value; },
    time: (h, m) => { hour = h; minute = m; } };
}

for (const [name, dependency] of [
  ['modSilenceDiag', 'silence'], ['credibilityDiag', 'credibility'], ['runDataAccuracyMonitor', 'accuracy'],
]) {
  test(`${name}: a failed computation retries later that day; completion remains once per day`, () => {
    const h = harness(); let attempts = 0;
    if (dependency === 'silence') Object.defineProperty(h.c.S, 'bmScanStat', {
      get() { if (++attempts === 1) throw Error('snapshot unavailable'); return {}; },
    });
    if (dependency === 'credibility') h.c.evStatsCached = () => {
      if (++attempts === 1) throw Error('statistics unavailable'); return null;
    };
    if (dependency === 'accuracy') Object.defineProperty(h.c.S, 'stocks', {
      get() { if (++attempts === 1) throw Error('snapshot unavailable'); return []; },
    });
    assert.throws(() => h.c[name](), /unavailable/);
    assert.equal(h.logs.length, 0);
    assert.equal(h.c[name](), undefined, 'original synchronous contract');
    assert.ok(h.logs.length > 0, 'failed first attempt must not consume today');
    const count = h.logs.length;
    h.c[name](); assert.equal(h.logs.length, count, 'successful day stays idempotent');
    h.day('20261214'); h.c[name](); assert.ok(h.logs.length > count, 'later trading day resumes');
  });
}

test('the actual combined timer isolates credibility failure from accuracy monitoring', () => {
  const h = harness(); let accuracy = 0;
  h.c.credibilityDiag = () => { throw Error('unavailable'); };
  h.c.runDataAccuracyMonitor = () => { accuracy++; };
  h.timers[1].callback();
  assert.equal(accuracy, 1);
  assert.equal(h.errors.length, 1);
  h.timers[1].callback(); assert.equal(accuracy, 2);
});

test('actual diagnostic timers retry a transient failure without leaving an uncaught exception', () => {
  const h = harness(); let reads = 0;
  Object.defineProperty(h.c.S, 'bmScanStat', {
    get() { if (++reads === 1) throw Error('temporarily unavailable'); return {}; },
  });
  assert.doesNotThrow(h.timers[0].callback); assert.equal(h.errors.length, 1);
  assert.doesNotThrow(h.timers[0].callback); assert.ok(h.logs.length > 0);
});

test('original diagnostic trade-day and 16:30 windows remain enforced', () => {
  const h = harness(); let runs = 0;
  h.c.modSilenceDiag = h.c.credibilityDiag = h.c.runDataAccuracyMonitor = () => { runs++; };
  h.time(16, 29); h.timers[0].callback(); h.timers[1].callback(); assert.equal(runs, 0);
  h.time(16, 30); h.trade(false); h.timers[0].callback(); h.timers[1].callback(); assert.equal(runs, 0);
  h.trade(true); h.timers[0].callback(); h.timers[1].callback(); assert.equal(runs, 3);
  assert.ok(h.timers.every(t => t.ms === 60000));
});

test('strategy-card timer retains synchronous results and handles optional observation rejection', async () => {
  const h = harness(); let scans = 0, reject;
  const pending = new Promise((_, fail) => { reject = fail; });
  h.c.queuePublishedStockObservations = () => pending;
  h.c.scanYiEr = () => { scans++; return [{ code: '600000', price: 10 }]; };
  h.c.scanLianbanRelay = () => [];
  h.time(9, 24); h.timers[2].callback(); assert.equal(scans, 0);
  h.time(9, 25); h.timers[2].callback();
  assert.equal(scans, 1); assert.equal(h.c.S.yierAsOf, '20261211'); assert.equal(h.saved.length, 1);
  h.timers[2].callback(); assert.equal(scans, 1, 'pending optional observer does not change completed card identity');
  reject(Error('observer unavailable')); await Promise.resolve(); await Promise.resolve();
  assert.equal(h.errors.length, 1, 'original observer rejection is already handled');
  h.time(15, 30); h.timers[2].callback(); assert.equal(scans, 2, 'closing refresh remains independent');
});
