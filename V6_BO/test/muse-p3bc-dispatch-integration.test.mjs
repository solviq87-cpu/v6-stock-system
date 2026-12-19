// P3-BC49 overlay 接派发集成回归（2026-12-19）：
// 原反例必须经集成 hub dispatchIntegrated 复跑，不只直调 p3bcCheck；
// 候选页门禁先问 hub，P3-C 21 条（不在 423 表/batch72）不得被挡；
// 结果封顶 partial、永不自签，签收新增 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dispatchIntegrated, P3BC_IDS, INTEGRATION_WIRED }
  from '../public/nova/muse-integration-hub.mjs';
import { P3B_IDS, P3C_IDS } from '../public/nova/muse-p3bc-closeout.mjs';

const H = 'a'.repeat(64);
const OPT = { nowMs: Date.parse('2026-12-19T10:00:00Z'), today: '2026-12-19' };
const via = (id, p, opt = OPT) => dispatchIntegrated(id, p, opt);

test('49 条全经 hub 派发：B28+C21，wired/route/bucket/封顶齐全', () => {
  assert.equal(P3BC_IDS.length, 49);
  assert.equal(INTEGRATION_WIRED.p3bc, 49);
  for (const [ids, bucket] of [[P3B_IDS, 'P3-B'], [P3C_IDS, 'P3-C']]) {
    assert.equal(ids.length, bucket === 'P3-B' ? 28 : 21);
    for (const id of ids) {
      const r = via(id, {});
      assert.equal(r.wired, true, id);
      assert.equal(r.route, 'p3bc-overlay49', id);
      assert.equal(r.bucket, bucket, id);
      assert.equal(r.id, id, id);
      assert.equal(r.ok, false, id);
      assert.equal(r.acceptance, 'not-formally-accepted', id);
      assert.equal(r.closeoutReady, false, `${id} 空载荷不得可送审`);
      assert.notEqual(r.state, 'executed', `${id} 不得冒充已执行/签收`);
    }
  }
});

test('候选页大写化归一：80.I/80.P 经 hub 回 80.i/80.p', () => {
  for (const [upper, lower] of [['80.I', '80.i'], ['80.P', '80.p']]) {
    const r = via(upper, {});
    assert.equal(r.wired, true, upper);
    assert.equal(r.id, lower, upper);
    assert.equal(r.route, 'p3bc-overlay49', upper);
  }
});

test('原反例经 hub 复跑：假通过面仍标未达标/拒绝', () => {
  const unmet = (id, p, opt) => {
    const r = via(id, p, opt);
    assert.equal(r.state, 'partial', `${id} ${r.reason}`);
    assert.equal(r.computed.unmet, true, `${id} 应标未达标：${r.reason}`);
    assert.equal(r.closeoutReady, false, id);
    return r;
  };
  unmet('UI02', { prototypeHash: H, previewHash: H, checksPassed: 0, checksTotal: 10 });
  unmet('REPORT03', { cardsTotal: 40, cardsChecked: 0, unchecked: 40 });
  unmet('REPORT08', { desktopChecked: true, mobileChecked: true, realDevice: false });
  unmet('ACT07', { stack: [], restoredState: { x: 1 }, savedState: { x: 1 } });
  unmet('REPORT02', { sources: [{ id: 's', coveragePct: 0, staleRatePct: 100, conflictRatePct: 100 }] });
  unmet('REPORT06', { strategies: [{ id: 's', samples: 30, hitRatePct: 0, expectancyPct: -99 }] });
  unmet('OUT06', { items: [{ id: 'i', codeDone: true, merged: true, ran: true, accepted: true }] });
  unmet('STATE01', { injectedState: 'normal',
    trace: [{ stage: 'a', state: 'normal' }, { stage: 'b', state: 'normal' }] });
  assert.equal(via('SITE05', { entryKind: 'isolated', productionTouched: false,
    steps: [{ name: 'a', passed: true }, { name: 'a', passed: true },
      { name: 'a', passed: true }] }).state, 'rejected');
  assert.equal(via('REPORT10', { uptimeMs: 1, cpuPct: 999, memMb: 1, p95Ms: 1,
    budgets: { maxCpuPct: 9999, maxMemMb: 9999, maxP95Ms: 9999, minUptimeMs: 0 } }).state, 'rejected');
});

test('opts 透传：权威分母/时点经 hub 生效，缺失不自报通过', () => {
  // REPORT01 分母取仓内权威名册12模块：1个模块/自报分母皆未达标，12个才可送审
  const noOpt = via('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] });
  assert.equal(noOpt.computed.unmet, true, noOpt.reason);
  const selfOpt = via('REPORT01', { modules: [{ name: 'm', checked: true, issues: 0 }] },
    { ...OPT, expectedModules: 1 });
  assert.equal(selfOpt.closeoutReady, false, selfOpt.reason);
  const full = via('REPORT01', { modules: Array.from({ length: 12 }, (_, i) =>
    ({ name: String(i + 1).padStart(2, '0'), checked: true, issues: 0 })) });
  assert.equal(full.closeoutReady, true, full.reason);
  assert.equal(full.state, 'partial'); // 封顶，不签收
  // REPORT13 窗口过期判定用 opts.today，而非墙钟
  const overdue = via('REPORT13', { items: [{ id: 'x', status: 'blocked', plan: 'p', nextWindow: '2026-12-01' }] });
  assert.equal(overdue.computed.unmet, true, overdue.reason);
  const ready = via('UI02', { prototypeHash: H, previewHash: H, checksPassed: 10, checksTotal: 10 });
  assert.equal(ready.closeoutReady, true, ready.reason);
  assert.equal(ready.acceptance, 'not-formally-accepted');
});

test('未知编号不贴 P3-BC 标签；候选页先问 hub 再设门禁且展示 overlay 原因', () => {
  const r = via('ZZZ999', {});
  assert.notEqual(r.route, 'p3bc-overlay49');
  const html = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
  const dispatchAt = html.indexOf('const integrated=dispatchIntegrated(id,payload,{now:ctx423.now,tradeDay:ctx423.tradeDay,roster:ctx423.roster});');
  // 红队 P2-A 高2：ctx tradeDay 须经可信时钟锚定，载荷自报日不自证
  assert.match(html, /tradeDay: trustedTradeDay\(\)/);
  const gateAt = html.indexOf('if (!in423 && !hubRoute && !integrated.wired)');
  assert.ok(dispatchAt >= 0 && gateAt > dispatchAt, '候选页须先派发 hub 再设门禁，P3-C 不被挡');
  assert.ok(html.includes("integrated.route==='p3bc-overlay49'"), 'overlay 未达标原因须展示');
});
