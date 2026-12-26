'use strict';
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {createFixture} = require('./helpers/v6-studio-fixture');

async function harness(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-offline-fills-'));
  const clockFile = path.join(tmp, 'clock'), accounts = path.join(tmp, 'accounts');
  let day = '2026-11-16';
  const now = () => Date.parse(day + 'T10:00:00+08:00');
  fs.writeFileSync(clockFile, String(now()));
  const previous = process.env.V6_ORDER_ACCOUNTS_DIR;
  let f;
  t.after(async () => { await f?.close(); fs.rmSync(tmp, {recursive:true, force:true}); });
  try {
    process.env.V6_ORDER_ACCOUNTS_DIR = accounts;
    f = await createFixture({count: 1, clockFile});
  } finally {
    if (previous === undefined) delete process.env.V6_ORDER_ACCOUNTS_DIR;
    else process.env.V6_ORDER_ACCOUNTS_DIR = previous;
  }
  async function next() {
    day = '2026-11-17';
    fs.writeFileSync(clockFile, String(now()));
    const login = await f.request('/api/lock/unlock', 'POST',
      {role:'edit', password:f.password, fp:'studio-fixture-admin', name:'fixture-admin'}, '');
    assert.equal(login.status, 200);
    f.token = login.body.token;
  }
  function account(accountId) {
    const file = path.join(accounts, accountId + '.json');
    const readBytes = () => fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
    const invoke = (action, payload) => f.request('/api/research/order-account', 'POST',
      {accountId, action, ...payload}, f.token);
    async function ok(action, payload) {
      const r = await invoke(action, payload);
      assert.equal(r.status, 200, r.body?.error);
      assert.equal(r.body.paperOnly, true);
      assert.equal(r.body.brokerConnected, false);
      return r.body.result;
    }
    const order = (orderId, side, quantity) => ({order: {
      orderId, side, symbol:'600000', quantity, limitPrice:10, tradeDate:day}});
    const fill = (orderId, eventId, volume, patch = {}) => ({orderId, eventId, quote: {
      symbol:'600000', tradeDate:day, timestamp:now(), source:'simulated',
      suspended:false, tradable:true, volumeUnit:'shares', volume,
      price:10, lowerLimit:9, upperLimit:11, ...patch}});
    return {accountId, invoke, ok, order, fill, readBytes};
  }
  return {account, next};
}

test('纸面入账不能省略明确的封板、停牌、过期和冲突证据', {timeout:45000}, async t => {
  const h = await harness(t), results = [];
  const cases = [
    {atUpperLimit:true}, {atLowerLimit:true}, {limitUpPrice:10}, {limitDownPrice:10},
    {stale:true}, {complete:false}, {quoteFreshness:'stale'}, {status:'suspended'},
    {price:11}, {price:9}, {suspended:true}
  ];
  for (const [i, patch] of cases.entries()) {
    const a = h.account('blocked' + i);
    await a.ok('initialize', {initialCash:2005});
    await a.ok('submit', a.order('entry', 'buy', 100));
    const before = a.readBytes();
    const r = await a.invoke('fill', a.fill('entry', 'e', 10000, patch));
    const book = await a.ok('read');
    results.push({patch, status:r.status, cash:book.account.cash, events:book.account.events.length,
      unchanged:a.readBytes() === before});
  }
  t.diagnostic(JSON.stringify(results));
  for (const r of results) {
    assert.equal(r.status, 400, JSON.stringify(r.patch));
    assert.equal(r.cash, 2005);
    assert.equal(r.events, 0);
    assert.ok(r.unchanged);
  }
  const a = h.account('retry');
  await a.ok('initialize', {initialCash:2005});
  await a.ok('submit', a.order('entry', 'buy', 100));
  const q = a.fill('entry', 'posted', 10000, {atUpperLimit:false, atLowerLimit:false,
    limitUpPrice:11, limitDownPrice:9, stale:false, complete:true});
  const [one,two] = await Promise.all([a.ok('fill', q),a.ok('fill', q)]);
  assert.equal(one.revision, two.revision);
  assert.equal(one.account.cash, 1000);
  assert.equal(two.account.events.length, 1);
  const before = a.readBytes();
  assert.equal((await a.invoke('submit', a.order('same', 'sell', 100))).status, 400);
  assert.equal(a.readBytes(), before);
  await h.next();
  await a.ok('submit', a.order('exit', 'sell', 100));
  const held = a.readBytes();
  assert.equal((await a.invoke('fill', a.fill('exit', 'blocked', 10000, {atLowerLimit:true}))).status, 400);
  assert.equal(a.readBytes(), held);
  const sold = await a.ok('fill', a.fill('exit', 'done', 10000));
  assert.equal(sold.account.cash, 1994.5);
  assert.equal(sold.account.events.at(-1).realizedPnl, -10.5);
});

test('部分买入的剩余冻结款必须含真实费用，限价全成和同单当日佣金可用', {timeout:45000}, async t => {
  const h = await harness(t);
  const rows = [];
  for (const [id, cash, volume, sameDay] of [
    ['short', 2005, 10000, false], ['exact', 2010, 10000, false],
    ['entire', 2005, 20000, false], ['daily', 2005, 10000, true]
  ]) {
    const a = h.account(id);
    await a.ok('initialize', {initialCash: cash});
    if (sameDay) await a.ok('configure', {configuration:{expectedRevision:1, feeSchedules:[
      {version:'isolated-daily', effectiveFrom:'2026-01-01', feeBps:3, minFee:5,
        sellTaxBps:5, commissionScope:'order-day'}
    ]}});
    await a.ok('submit', a.order('entry', 'buy', 200));
    const before = a.readBytes();
    const r = await a.invoke('fill', a.fill('entry', 'first', volume));
    const b = await a.ok('read'), check = await a.ok('reconcile');
    rows.push({id, status:r.status, unchanged:a.readBytes() === before, cash:b.account.cash,
      remaining:b.orders.entry.state.remainingQuantity, reserved:check.reservedCash, reasons:check.reasonCodes});
    if ((id === 'exact' || id === 'daily') && r.status === 200) {
      const final = await a.ok('fill', a.fill('entry', 'second', 20000));
      assert.equal(final.account.cash, 0);
      assert.deepEqual(final.account.events.map(e => e.fee), [5, sameDay ? 0 : 5]);
    }
  }
  t.diagnostic(JSON.stringify(rows));
  assert.deepEqual(rows.map(r => [r.id, r.status, r.unchanged, r.cash, r.remaining]), [
    ['short', 400, true, 2005, 200], ['exact', 200, false, 1005, 100],
    ['entire', 200, false, 0, 0], ['daily', 200, false, 1000, 100]
  ]);
  for (const row of rows) assert.ok(!row.reasons.includes('PENDING_CASH_RESERVATION_MISMATCH'));
});

test('连续分笔按股数增量收费，既不重复冻结本单也不占用另一单的余额', {timeout:45000}, async t => {
  const h = await harness(t);
  async function prepare(id, initialCash) {
    const a = h.account(id);
    await a.ok('initialize', {initialCash});
    await a.ok('submit', a.order('a', 'buy', 300));
    await a.ok('submit', a.order('b', 'buy', 100));
    const before = await a.ok('reconcile');
    assert.equal(before.reservedCash, 4010);
    return a;
  }
  const a = await prepare('multi', 4015);
  const one = await a.ok('fill', a.fill('a', 'part1', 10000));
  assert.equal(one.account.cash, 3010);
  assert.equal((await a.ok('reconcile')).reservedCash, 3010);
  const before = a.readBytes();
  const r = await a.invoke('fill', a.fill('a', 'part2', 20000));
  const check = await a.ok('reconcile');
  t.diagnostic(JSON.stringify({second:r.status, unchanged:before===a.readBytes(),
    cash:(await a.ok('read')).account.cash, reserved:check.reservedCash, reasons:check.reasonCodes}));
  assert.equal(r.status, 400);
  assert.equal(a.readBytes(), before);
  // Five yuan price improvement covers exactly the extra minimum commission.
  const two = await a.ok('fill', a.fill('a', 'part2', 20000, {price:9.95}));
  assert.equal(two.account.cash, 2010);
  assert.equal((await a.ok('reconcile')).reservedCash, 2010);
  const three = await a.ok('fill', a.fill('a', 'part3', 30000));
  assert.equal(three.account.cash, 1005);
  assert.equal((await a.ok('reconcile')).reservedCash, 1005);
  const b = await a.ok('fill', a.fill('b', 'last', 40000));
  assert.equal(b.account.cash, 0);
  assert.deepEqual(b.account.events.map(e => [e.quantity, e.gross, e.fee]),
    [[100,1000,5],[100,995,5],[100,1000,5],[100,1000,5]]);
  assert.equal((await a.ok('reconcile')).reservedCash, 0);
  // One cent below the initial partial-fill requirement cannot be rounded up.
  const short = await prepare('oneCentBelow', 4014.99);
  const saved = short.readBytes();
  assert.equal((await short.invoke('fill', short.fill('a', 'partial', 10000))).status, 400);
  assert.equal(short.readBytes(), saved);
});
