// 15再下一波永久回归(2026-12-19):模拟回放经 hub 命名消费口
// runPaperReplayIsolated + 正式入口 mount.paperReplay 真消费,
// 隔离标注恒定,真实账户类声明 fail-closed 不静默跑。
// 行情唯一来源同 replay 专项:batch71 双源真实日K样本,不抄价。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runPaperReplayIsolated, PAPER_REPLAY_WIRING,
  INTEGRATION_WIRED } from '../public/nova/muse-integration-hub.mjs';
import { createLiveEntryMount }
  from '../public/nova/muse-live-entry.mjs';

const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/batch71-line08-sample-20261219.json',
  import.meta.url), 'utf8'));
const k = sample.kline_600000_FD024_FD025;
const bars = k.tencentDaily.map(
  ([day, open, close, high, low, volumeHands], i) => ({
    code: '600000', day, open, close, high, low, volumeHands,
    volumeShares: k.sinaDailyVolumeShares[i] }));
const input = () => ({ code: '600000', bars, initialCash: 100000,
  barsSource: 'batch71双源样本(腾讯日K+新浪量)',
  intents: [
    { confirmedDay: bars[0].day, side: 'buy', qty: 1000, limitPrice: 10.60 },
    { confirmedDay: bars[1].day, side: 'sell', qty: 1000, limitPrice: 10.00 },
  ] });

test('hub消费口真跑真实K回放:逐笔守恒+隔离标注恒定', () => {
  const r = runPaperReplayIsolated(input());
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.route, 'paper-replay-isolated');
  assert.equal(r.wired, true);
  assert.equal(r.entries.length, 2);
  assert.equal(r.entries[0].fillPrice, bars[1].open);
  assert.equal(r.entries[1].fillPrice, bars[2].open);
  assert.equal(r.finalProjection.cash, r.entries[1].cashAfter);
  assert.equal(r.barsSource, 'batch71双源样本(腾讯日K+新浪量)');
  // 隔离标注:回放跑通不升级真实/成功/签收
  assert.equal(r.countsAsReal, false);
  assert.equal(r.persisted, false);
  assert.equal(r.realAccount, false);
  assert.equal(r.success, false);
  assert.equal(r.responseVerified, false);
  assert.equal(r.execution, 'none-evidence-only');
  assert.equal(r.signoffDelta, 0);
  assert.equal(r.isolation.kind, 'isolated-paper-replay');
  assert.match(r.isolation.account, /非真实账户/);
  // 不进 INTEGRATION_WIRED 计数,防不可加总污染台账
  assert.ok(!Object.keys(INTEGRATION_WIRED)
    .some((key) => /replay|distill/i.test(key)));
  assert.equal(PAPER_REPLAY_WIRING.formalEntryWired, true);
  assert.equal(PAPER_REPLAY_WIRING.pageUiWired, true); // 15再下一波:页面模拟区已接,见 replay-page-ui 专项
});

test('正式入口 mount.paperReplay 真消费:不读注入回包/会话身份', () => {
  const mount = createLiveEntryMount({
    getSessionRole: () => 'edit',
    getCtx: () => ({ accountId: 'HOST-REAL-1', tradeDay: bars[2].day }),
  });
  mount.injectRealPayloads(
    { '/api/paper': { ok: true, cash: 999999 } },
    { source: 'probe', tradeDay: bars[2].day });
  const r = mount.paperReplay(input());
  assert.equal(r.ok, true, r.reason);
  assert.equal(r.sourceKind, 'caller-supplied-isolated');
  assert.match(r.sourceLabel, /非真实账户/);
  // 注入回包现金/宿主 accountId 不进回放账目与结果
  assert.notEqual(r.entries[0].cashBefore, 999999);
  assert.equal(r.entries[0].cashBefore, 100000);
  assert.ok(!JSON.stringify(r).includes('HOST-REAL-1'));
  assert.equal(r.countsAsReal, false);
  assert.equal(r.signoffDelta, 0);
  const s = mount.paperReplaySummary();
  assert.equal(s.route, 'paper-replay-isolated');
  assert.equal(s.formalEntry, 'live-entry.paperReplay');
  assert.equal(s.realAccount, false);
});

test('真实账户类声明/accessor/畸形入参 fail-closed 零回放', () => {
  for (const claim of [{ countsAsReal: true }, { persisted: true },
      { realAccount: true }, { accountId: 'REAL-1' },
      { execution: 'real' }, { responseVerified: true }]) {
    const r = runPaperReplayIsolated({ ...input(), ...claim });
    assert.equal(r.ok, false, JSON.stringify(claim));
    assert.equal(r.verdict, 'rejected');
    assert.match(r.reason, /replay-real-claim-not-allowed/);
    assert.equal(r.entries.length, 0);
    assert.ok(!JSON.stringify(r).includes('REAL-1'));
  }
  let getterCalls = 0;
  const evil = input();
  Object.defineProperty(evil, 'bars', {
    get() { getterCalls++; return bars; } });
  const g = runPaperReplayIsolated(evil);
  assert.equal(g.ok, false);
  assert.match(g.reason, /replay-input-accessor:bars/);
  assert.equal(getterCalls, 0); // 描述符读,不触发 getter
  for (const badInput of [null, [], 'x', 42]) {
    const r = runPaperReplayIsolated(badInput);
    assert.equal(r.ok, false);
    assert.equal(r.verdict, 'undetermined');
    assert.equal(r.countsAsReal, false);
  }
  // 末日确认无次根经 hub 口仍未判定,不虚构下一交易日
  const last = runPaperReplayIsolated({ code: '600000', bars,
    initialCash: 100000,
    intents: [{ confirmedDay: bars[2].day, side: 'buy',
      qty: 100, limitPrice: 99 }] });
  assert.equal(last.ok, false);
  assert.match(last.reason, /no-next-bar-in-sample/);
  assert.equal(last.barsSource, '未申报'); // 来源未申报如实,不升级
});
