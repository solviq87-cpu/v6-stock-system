// 06再下一波:持仓/自选重点名单真源核对+重点扫描接线回归。
// 夹具为构造回包形状,不冒充真实回包验收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { deriveFocusRoster }
  from '../public/nova/muse-focus-roster.mjs';
import { createScanCoreBridge }
  from '../public/nova/muse-scan-core-bridge.mjs';

const holdings = { account: 'a1', brokerVerified: false,
  valuationStatus: 'ok',
  items: [{ code: '600000', qty: 100, price: 10, accountId: 'a1' },
    { code: '000001', qty: 0, price: 11, accountId: 'a1' },
    { code: '300750', price: 200, accountId: 'a1' }] };
const paperFixture = () => {
  const ce = { status: 'reconciled', accountId: 'pool',
    day: '2026-12-19', checkedAt: 1766000000000, revision: 3,
    fingerprint: 'a'.repeat(64), canTrade: false };
  const acct = () => ({ name: 'A', accountId: 'pool', equity: 100,
    marketValue: 95, initial: 100,
    accounting: { status: 'reconciled', availableCash: 5,
      reservedCash: 0, cash: 5,
      positions: [{ code: '600000', shares: 100, cost: 0.95 },
        { code: '688981', shares: 0, cost: 1 }],
      cashEvidence: { ...ce } } });
  return [{ paper: { pool: acct(), pre: null } },
    { paper: { pool: acct(), pre: null } }];
};

test('真源派生:申报+模拟+选中去重带来源,零量/量缺失排除,自选无真源', () => {
  const [p, l] = paperFixture();
  const r = deriveFocusRoster({ holdingsPayload: holdings,
    paperPayload: p, ledgerPayload: l, selectedCode: '002594',
    role: 'edit' });
  assert.deepEqual(r.codes, ['002594', '600000']);
  assert.deepEqual(r.entries.find(e => e.code === '600000').sources,
    ['holdings', 'paper']);
  assert.equal(r.sources.holdings.state, 'ready');
  assert.equal(r.sources.holdings.brokerVerified, false);
  assert.match(r.sources.holdings.note, /申报持仓.*未经券商核验/);
  assert.equal(r.sources.holdings.excludedZeroQty, 1);
  assert.equal(r.sources.holdings.excludedQtyUnknown, 1);
  assert.equal(r.sources.paper.state, 'ready');
  assert.equal(r.sources.paper.excludedZeroQty, 1);
  assert.equal(r.sources.watchlist.state, 'no-route');
  assert.deepEqual(r.sources.watchlist.codes, []);
  assert.equal(r.complete, false); // 自选无真源永不称全集
  assert.match(r.label, /重点名单=2只\[申报持仓1只·模拟持仓1只·自选无真源未判定·选中股1只\]\(非重点全集\)/);
});

test('无真源不造名单:查看角色/未取数/模拟源/串账户/双账未ready/误传自选', () => {
  const [p, l] = paperFixture();
  const view = deriveFocusRoster({ holdingsPayload: holdings,
    paperPayload: p, ledgerPayload: l, selectedCode: '600000',
    role: 'view' });
  assert.equal(view.sources.holdings.state, 'role-required');
  assert.equal(view.sources.paper.state, 'role-required');
  assert.deepEqual(view.codes, ['600000']); // 只剩选中股,不冒充持仓
  const none = deriveFocusRoster({ role: 'edit' });
  assert.deepEqual(none.codes, []);
  assert.equal(none.sources.holdings.state, 'unqueried');
  assert.equal(none.sources.paper.state, 'unqueried');
  const sim = deriveFocusRoster({ role: 'edit',
    holdingsPayload: { ...holdings, source: 'mock' } });
  assert.equal(sim.sources.holdings.state, 'rejected');
  assert.deepEqual(sim.codes, []);
  const cross = deriveFocusRoster({ role: 'edit',
    holdingsPayload: { ...holdings, account: 'other' } });
  assert.equal(cross.sources.holdings.state, 'account-cross');
  const [p2, l2] = paperFixture();
  l2.paper.pool.accounting.cashEvidence.revision = 4;
  const badPaper = deriveFocusRoster({ role: 'edit',
    paperPayload: p2, ledgerPayload: l2 });
  assert.equal(badPaper.sources.paper.state, 'not-ready');
  assert.deepEqual(badPaper.codes, []); // 不单边取模拟持仓
  const wl = deriveFocusRoster({ role: 'edit',
    watchlistPayload: { items: [{ code: '600000' }] } });
  assert.equal(wl.sources.watchlist.state, 'no-route');
  assert.deepEqual(wl.codes, []); // 无契约误传不认
});

test('重点扫描接线:派生名单真进startFocusRound,标签逐来源', async () => {
  const DAY = '2026-12-18';
  const AT = Date.parse(`${DAY}T15:00:00+08:00`);
  const tRef = { t: AT };
  const bridge = createScanCoreBridge({
    supply: { quoteBatch: async codes => ({ status: 'ok',
      rows: codes.map(code => ({ code, price: 10, date: DAY,
        time: '15:00:00', at: AT, source: 'tencent' })) }) },
    fetchImpl: async () => { throw new Error('sina-not-expected'); },
    targetDayFn: () => DAY, nowFn: () => tRef.t,
    sleepFn: async ms => { tRef.t += ms; } });
  const [p, l] = paperFixture();
  const roster = deriveFocusRoster({ holdingsPayload: holdings,
    paperPayload: p, ledgerPayload: l, selectedCode: '002594',
    role: 'edit' });
  const r = bridge.startFocusRound(roster.codes,
    { rosterLabel: roster.label });
  assert.equal(r.started, true);
  assert.equal(r.rosterSize, 2);
  const round = await bridge.focusInFlight;
  assert.equal(round.rows.length, 2);
  assert.match(bridge.wiredLine({ code: '600000', now: AT }),
    /重点轮\[重点名单=2只.*自选无真源未判定.*\] kind=focus 应扫2 实收2/);
});

test('正式入口:重点按钮新鲜取真源+代际守卫+自选未判定标注', () => {
  const live = readFileSync(new URL('../public/nova/muse-live.html',
    import.meta.url), 'utf8');
  assert.match(live, /deriveFocusRoster/);
  assert.match(live, /触发重点扫描轮（持仓\/模拟\/选中股）/);
  assert.match(live, /自选无真源路由，未判定不造名单/);
  assert.match(live, /grab\('\/api\/holdings'\)/);
  assert.match(live, /grab\('\/api\/paper'\)/);
  assert.match(live, /startFocusRound\(roster\.codes/);
  assert.match(live, /手动触发不冒充异动插队/);
  assert.doesNotMatch(live, /重点名单当前仅上方选中股/);
});
