// 悟道/歪枣厂商涨速适配离线测试（任务16）：合成行按 wave5 登记字段
// （悟道 speed_5m / 歪枣股池 zs）构造，非真实 Token 实收验收；
// 两家锚点/单位/覆盖/额度仍待本人 Token 后盘中对账。
import test from 'node:test';
import assert from 'node:assert/strict';
import {VENDOR_SPEED_SOURCES, assessVendorSpeedAvailability,
  normalizeVendorSpeedRow, normalizeVendorSpeedRows, annotateSelfCalcSpeed,
  compareVendorVsSelfCalc, summarizeCalibrationEvidence}
  from '../public/nova/muse-source-wudao-waizao-speed.mjs';
import {calcSpeedWindows} from '../public/nova/muse-source-speed-anomaly.mjs';

// 上海时间 2026-12-18 hh:mm:ss -> epoch ms
const T = (h, m, s = 0) => Date.UTC(2026, 11, 18, h - 8, m, s);
const NOW = T(10, 35, 10);

test('注册表: 名义窗口/未标定/待实收标注不冒充', () => {
  const w = VENDOR_SPEED_SOURCES.wudao, z = VENDOR_SPEED_SOURCES.waizao;
  assert.equal(w.field, 'speed_5m'); assert.equal(w.nominalWindowMs, 300000);
  assert.equal(z.field, 'zs'); assert.equal(z.nominalWindowMs, 180000);
  for (const s of [w, z]) {
    assert.equal(s.kind, 'vendor-calculated');
    assert.equal(s.windowCalibrated, false);
    assert.equal(s.unit, 'unproven');
    assert.equal(s.independence, 'unproven');
    assert.equal(s.readiness, 'pending-owner-intraday');
    assert.equal(s.coverageProven, false);
  }
  assert.equal(w.freeQuotaPerDay, 50);
  assert.equal(z.poolOnly, true);
});

test('可用性: 悟道早盘暂停/额度/无Token，歪枣股池警告，Token字符串不接收', () => {
  const paused = assessVendorSpeedAvailability('wudao',
    {at: T(9, 30), hasOwnerToken: true, quotaUsedToday: 0});
  assert.equal(paused.available, false);
  assert.ok(paused.reasons.includes('wudao-free-morning-pause-0915-1030'));
  const after = assessVendorSpeedAvailability('wudao',
    {at: T(10, 30), hasOwnerToken: true, quotaUsedToday: 49});
  assert.equal(after.available, true);
  assert.equal(after.status, 'available-pending-verification');
  const exhausted = assessVendorSpeedAvailability('wudao',
    {at: T(13, 0), hasOwnerToken: true, quotaUsedToday: 50});
  assert.ok(exhausted.reasons.includes('wudao-free-daily-quota-exhausted'));
  const noToken = assessVendorSpeedAvailability('waizao', {at: NOW});
  assert.equal(noToken.available, false);
  assert.ok(noToken.reasons.includes('owner-token-not-provided'));
  const withTokenStr = assessVendorSpeedAvailability('waizao',
    {at: NOW, hasOwnerToken: true, token: 'SECRET-TEST'});
  assert.ok(withTokenStr.warnings.some(x => x.includes('token-string-not-accepted')));
  assert.ok(!JSON.stringify(withTokenStr).includes('SECRET-TEST'));
  assert.ok(withTokenStr.warnings.some(x => x.includes('coverage-unproven')));
});

test('归一: 单位未证不猜百分数；明示/已对账才可用且恒非决策', () => {
  const row = {code: '600000', speed_5m: 1.8, at: T(10, 35)};
  const und = normalizeVendorSpeedRow('wudao', row, {now: NOW});
  assert.equal(und.status, 'undetermined');
  assert.equal(und.reason, 'unit-unproven-percent-or-fraction');
  assert.equal(und.valuePct, null); assert.equal(und.rawValue, 1.8);
  assert.equal(und.usableForCrosscheck, false);
  const ok = normalizeVendorSpeedRow('wudao', {...row, unit: '%'}, {now: NOW});
  assert.equal(ok.status, 'ok'); assert.equal(ok.valuePct, 1.8);
  assert.equal(ok.kind, 'vendor-calculated');
  assert.equal(ok.windowCalibrated, false);
  assert.match(ok.windowLabel, /厂商5分钟涨速.*名义窗口.*未标定.*非自算/);
  assert.equal(ok.usableForCrosscheck, true);
  assert.equal(ok.usableForDecision, false);
  const frac = normalizeVendorSpeedRow('waizao',
    {code: 'SZ000001', zs: 0.012, at: T(10, 35)},
    {now: NOW, unitVerified: 'fraction'});
  assert.equal(frac.status, 'ok'); assert.equal(frac.code, '000001');
  assert.ok(Math.abs(frac.valuePct - 1.2) < 1e-9);
  assert.ok(frac.warnings.includes('unit-fraction-converted-to-percent'));
  assert.match(frac.windowLabel, /厂商3分钟涨速/);
});

test('归一守卫: 缺失不填零/真零保留/过期/未来/串股/窗口冒充/模拟拒绝', () => {
  const miss = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: '--', at: T(10, 35), unit: '%'}, {now: NOW});
  assert.equal(miss.status, 'missing'); assert.equal(miss.valuePct, null);
  const zero = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 0, at: T(10, 35), unit: '%'}, {now: NOW});
  assert.equal(zero.status, 'ok'); assert.equal(zero.valuePct, 0);
  const stale = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, at: T(10, 30), unit: '%'}, {now: NOW});
  assert.equal(stale.status, 'stale'); assert.equal(stale.usableForCrosscheck, false);
  const future = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, at: T(10, 36), unit: '%'}, {now: NOW});
  assert.equal(future.reason, 'vendor-timestamp-future');
  const cross = normalizeVendorSpeedRow('wudao',
    {code: '000001', speed_5m: 1, at: T(10, 35), unit: '%'},
    {now: NOW, expectedCode: '600000'});
  assert.equal(cross.reason, 'cross-stock');
  const relabel = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, windowMinutes: 1, at: T(10, 35), unit: '%'},
    {now: NOW});
  assert.equal(relabel.reason, 'window-mismatch-not-relabelled');
  const sim = normalizeVendorSpeedRow('waizao',
    {code: '600000', zs: 1, at: T(10, 35), unit: '%', simulated: true},
    {now: NOW});
  assert.equal(sim.status, 'invalid');
  const noTs = normalizeVendorSpeedRow('waizao',
    {code: '600000', zs: 1, unit: '%'}, {now: NOW});
  assert.equal(noTs.reason, 'vendor-timestamp-missing');
});

test('批量: 重复冲突不平均、相同重复去重、股池不自证全市场', () => {
  const r = normalizeVendorSpeedRows('waizao', [
    {code: '600000', zs: 1.0, at: T(10, 35), unit: '%'},
    {code: '600000', zs: 1.0, at: T(10, 35), unit: '%'},
    {code: '000001', zs: 0.5, at: T(10, 35), unit: '%'},
    {code: '000001', zs: 0.9, at: T(10, 35), unit: '%'},
    {code: '300001', zs: null, at: T(10, 35), unit: '%'},
  ], {now: NOW, expectedUniverseCount: 5582});
  assert.equal(r.counts.duplicatesDropped, 1);
  assert.equal(r.counts.ok, 1);
  assert.equal(r.counts.invalid, 2);
  assert.equal(r.counts.missing, 1);
  assert.equal(r.coverage.fullMarketProven, false);
  assert.ok(r.coverage.observedRatio < 0.01);
});

const minute = (h, m, price) => ({code: '600000', price, at: T(h, m),
  vol: 1000, source: 'tencent', granularity: 'minute'});
// 10:30-10:35 逐分钟：5分钟自算 (10.30/10.00-1)*100=3%，3分钟 (10.30/10.10-1)*100
const SERIES = () => [minute(10, 30, 10.00), minute(10, 31, 10.05),
  minute(10, 32, 10.10), minute(10, 33, 10.15), minute(10, 34, 10.20),
  minute(10, 35, 10.30)];

test('自算标注: 真实引擎窗口合格；缺标注/厂商kind/缺实际窗口拒绝不补写', () => {
  const speed = calcSpeedWindows(SERIES(), {now: NOW});
  const ann = annotateSelfCalcSpeed(speed.windows['5m'], {code: '600000'});
  assert.equal(ann.status, 'ok'); assert.equal(ann.usableAsPrimary, true);
  assert.ok(Math.abs(ann.valuePct - 3) < 1e-9);
  assert.equal(ann.actualWindowMs, 300000);
  assert.match(ann.windowLabel, /自算.*实际窗口300秒/);
  const noLabel = annotateSelfCalcSpeed(
    {...speed.windows['5m'], label: '5分钟涨速'}, {code: '600000'});
  assert.equal(noLabel.reason, 'self-calc-window-label-missing');
  const vendorKind = annotateSelfCalcSpeed(
    {...speed.windows['5m'], kind: 'vendor-calculated'}, {code: '600000'});
  assert.equal(vendorKind.reason, 'self-calc-kind-not-calculated');
  const noActual = annotateSelfCalcSpeed(
    {...speed.windows['5m'], actualWindowMs: null}, {code: '600000'});
  assert.equal(noActual.reason, 'self-calc-actual-window-missing');
  const inconsistent = annotateSelfCalcSpeed(
    {...speed.windows['5m'], actualWindowMs: 240000}, {code: '600000'});
  assert.equal(inconsistent.reason, 'self-calc-actual-window-inconsistent');
});

test('对比: 同窗同股时点对齐才可比，只报百分点差、自算优先、不翻标定', () => {
  const speed = calcSpeedWindows(SERIES(), {now: NOW});
  const vendor5 = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 2.9, at: T(10, 35), unit: '%'}, {now: NOW});
  const cmp = compareVendorVsSelfCalc(vendor5, speed.windows['5m'],
    {code: '600000'});
  assert.equal(cmp.status, 'comparable');
  assert.ok(Math.abs(cmp.diffPctPoints - -0.1) < 1e-9);
  assert.equal(cmp.agreement, true);
  assert.equal(cmp.preferred, 'self-calc');
  assert.equal(cmp.windowCalibrated, false);
  // 歪枣3m 对自算5m：名义窗口不一致不可比
  const vendor3 = normalizeVendorSpeedRow('waizao',
    {code: '600000', zs: 1.9, at: T(10, 35), unit: '%'}, {now: NOW});
  const mismatch = compareVendorVsSelfCalc(vendor3, speed.windows['5m'],
    {code: '600000'});
  assert.equal(mismatch.status, 'incomparable');
  assert.ok(mismatch.reasons.includes('nominal-window-mismatch'));
  assert.equal(mismatch.diffPctPoints, null);
  // 歪枣3m 对自算3m 可比
  const cmp3 = compareVendorVsSelfCalc(vendor3, speed.windows['3m'],
    {code: '600000'});
  assert.equal(cmp3.status, 'comparable');
  // 时点错位/串股/单位未证均不可比，不计吻合
  const late = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 3, at: T(10, 33), unit: '%'},
    {now: NOW, maxAgeMs: 300000});
  assert.ok(compareVendorVsSelfCalc(late, speed.windows['5m'],
    {code: '600000'}).reasons.includes('timestamp-misaligned'));
  const other = normalizeVendorSpeedRow('wudao',
    {code: '000001', speed_5m: 3, at: T(10, 35), unit: '%'}, {now: NOW});
  assert.ok(compareVendorVsSelfCalc(other, speed.windows['5m'],
    {code: '600000'}).reasons.includes('cross-stock'));
  const und = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 3, at: T(10, 35)}, {now: NOW});
  assert.equal(compareVendorVsSelfCalc(und, speed.windows['5m'],
    {code: '600000'}).status, 'incomparable');
});

test('标定证据: 少量吻合不自证标定，足量也只交人工审查', () => {
  const mk = (code, abs) => ({comparable: true, code,
    absDiffPctPoints: abs, agreement: abs <= 0.2});
  const few = summarizeCalibrationEvidence([mk('600000', 0.05)]);
  assert.equal(few.status, 'insufficient-evidence');
  assert.equal(few.windowCalibrated, false);
  assert.ok(few.warnings.some(x => x.includes('below-30')));
  const many = summarizeCalibrationEvidence(
    Array.from({length: 30}, (_, i) =>
      mk(i % 2 ? '600000' : '000001', 0.05 + (i % 3) * 0.05)));
  assert.equal(many.status, 'evidence-ready-for-owner-review');
  assert.equal(many.calibrationDecision, 'pending-owner-review');
  assert.equal(many.windowCalibrated, false);
  assert.equal(many.agreementRate, 1);
  const withBad = summarizeCalibrationEvidence(
    [mk('600000', 0.05), {comparable: false}]);
  assert.equal(withBad.comparableSamples, 1);
  assert.ok(withBad.warnings.some(x => x.includes('incomparable')));
});

test('红队反例: 伪造预标注/伪造厂商行/无时区时间/跨午休窗口', () => {
  const speed = calcSpeedWindows(SERIES(), {now: NOW});
  const vendor5 = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 2.9, at: T(10, 35), unit: '%'}, {now: NOW});
  // 自报 usableAsPrimary 但无自算标注的伪造对象不得绕过复验
  const forgedSelf = {kind: 'calculated', usableAsPrimary: true,
    valuePct: 3, code: '600000', requestedWindowMs: 300000,
    actualWindowMs: 300000, toAt: T(10, 35), label: '5分钟涨速'};
  assert.equal(compareVendorVsSelfCalc(vendor5, forgedSelf,
    {code: '600000'}).status, 'incomparable');
  // 合格的已标注形态复验后仍可比
  const ann = annotateSelfCalcSpeed(speed.windows['5m'], {code: '600000'});
  assert.equal(compareVendorVsSelfCalc(vendor5, ann,
    {code: '600000'}).status, 'comparable');
  // 伪造厂商行（字段/窗口与注册表不符）不可比
  const forgedVendor = {...vendor5, field: 'speed_1m'};
  assert.equal(compareVendorVsSelfCalc(forgedVendor, ann,
    {code: '600000'}).status, 'incomparable');
  // 无时区时间字符串拒绝，不按运行环境时区猜
  const naive = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, at: '2026-12-18 10:35:00', unit: '%'},
    {now: NOW});
  assert.equal(naive.reason, 'vendor-timestamp-missing');
  const zoned = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, at: '2026-12-18T10:35:00+08:00',
      unit: '%'}, {now: NOW});
  assert.equal(zoned.status, 'ok');
  // 13:02 的5分钟名义窗口跨午休，须警告
  const lunch = normalizeVendorSpeedRow('wudao',
    {code: '600000', speed_5m: 1, at: T(13, 2), unit: '%'},
    {now: T(13, 2, 10)});
  assert.ok(lunch.warnings.includes('nominal-window-crosses-session-boundary'));
  assert.equal(normalizeVendorSpeedRows('nope', []).status, 'invalid');
});
