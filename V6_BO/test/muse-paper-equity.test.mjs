import test from 'node:test';
import assert from 'node:assert/strict';
import {derivePaperPeakEquity} from '../public/nova/muse-paper-equity.mjs';

const hist = rows => rows.map(([date, equity]) => ({date, equity}));
const side = rows => ({accountId: 'paper-pool', equityHistory: hist(rows)});
const good = [['2026-12-15', 100000], ['2026-12-16', 110000],
  ['2026-12-17', 99000], ['2026-12-18', 104500]];

test('paper-equity: 双侧一致派生峰值/回撤, 并列峰值取首次', () => {
  const r = derivePaperPeakEquity(side(good), side(good), '2026-12-19');
  assert.equal(r.status, 'ok'); assert.equal(r.kind, 'calculated');
  assert.equal(r.peakEquity, 110000); assert.equal(r.peakDate, '2026-12-16');
  assert.equal(r.currentEquity, 104500); assert.equal(r.currentDate, '2026-12-18');
  assert.ok(Math.abs(r.drawdownPct - -5) < 1e-9);
  assert.ok(Math.abs(r.maxDrawdownPct - -10) < 1e-9);
  assert.equal(r.points, 4);
  const tie = [['2026-12-15', 110000], ['2026-12-16', 110000]];
  assert.equal(derivePaperPeakEquity(side(tie), side(tie), '2026-12-19').peakDate,
    '2026-12-15');
});

test('paper-equity: 冲突停显/单侧缺日missing/串户conflict', () => {
  const conflict = good.map((x, i) => i === 2 ? [x[0], 98000] : x);
  const c = derivePaperPeakEquity(side(good), side(conflict), '2026-12-19');
  assert.equal(c.status, 'conflict'); assert.equal(c.peakEquity, null);
  const short = good.slice(0, 3);
  assert.equal(derivePaperPeakEquity(side(good), side(short), '2026-12-19').status,
    'missing');
  const cross = {accountId: 'paper-pre', equityHistory: hist(good)};
  assert.equal(derivePaperPeakEquity(side(good), cross, '2026-12-19').status,
    'conflict');
  assert.equal(derivePaperPeakEquity(side(good), null, '2026-12-19').status,
    'missing');
  assert.equal(derivePaperPeakEquity(side([]), side([]), '2026-12-19').status,
    'missing');
});

test('paper-equity: 未来日/乱序/重复/非正/模拟整组invalid', () => {
  const future = [...good, ['2026-12-20', 120000]];
  assert.equal(derivePaperPeakEquity(side(future), side(future), '2026-12-19').status,
    'invalid');
  const dup = [['2026-12-15', 100000], ['2026-12-15', 100000]];
  assert.equal(derivePaperPeakEquity(side(dup), side(dup), '2026-12-19').status,
    'invalid');
  const neg = [['2026-12-15', 0]];
  assert.equal(derivePaperPeakEquity(side(neg), side(neg), '2026-12-19').status,
    'invalid');
  const sim = {accountId: 'paper-pool', simulated: true, equityHistory: hist(good)};
  assert.equal(derivePaperPeakEquity(sim, side(good), '2026-12-19').status,
    'invalid');
  assert.equal(derivePaperPeakEquity(side(good), side(good), 'bad').status,
    'invalid');
});
