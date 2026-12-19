// 自算涨速与个股异动引擎（离线合成序列，非真实回包验收）
import test from 'node:test';
import assert from 'node:assert/strict';
import {calcSpeedWindows, calcVolumeSurge, detectShortBreakout,
  evaluateSpeedAnomaly, confirmSpeedAnomaly, normalizeSpeedSeries,
  assessPointFreshness, SPEED_WINDOWS_MS}
  from '../public/nova/muse-source-speed-anomaly.mjs';

// 上海时间 2026-12-18 hh:mm:ss -> epoch ms
const T = (h, m, s = 0) => Date.UTC(2026, 11, 18, h - 8, m, s);
const minute = (h, m, price, vol, over = {}) => ({code: '600000', price,
  at: T(h, m), vol, source: 'tencent', granularity: 'minute', ...over});
// 09:55-10:00 逐分钟拉升
const RISING = () => [minute(9, 55, 10.00, 1000), minute(9, 56, 10.05, 1100),
  minute(9, 57, 10.10, 1200), minute(9, 58, 10.15, 1300),
  minute(9, 59, 10.20, 1400), minute(10, 0, 10.30, 1700)];

test('1/3/5分钟涨速自算：值、实际窗口与自算标注齐全', () => {
  const r = calcSpeedWindows(RISING(), {now: T(10, 0, 20)});
  assert.equal(r.status, 'ok');
  assert.equal(r.tradeDay, '2026-12-18');
  assert.equal(r.freshness.tier, 'minute-fresh'); // 分钟点20秒不冒充15秒新鲜
  assert.equal(r.freshness.usableForConfirmation, false);
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} != ${b}`);
  near(r.windows['1m'].value, (10.30 / 10.20 - 1) * 100);
  near(r.windows['3m'].value, (10.30 / 10.10 - 1) * 100);
  near(r.windows['5m'].value, 3);
  for (const [name, ms] of Object.entries(SPEED_WINDOWS_MS)) {
    assert.equal(r.windows[name].kind, 'calculated');
    assert.equal(r.windows[name].requestedWindowMs, ms);
    assert.equal(r.windows[name].actualWindowMs, ms);
    assert.match(r.windows[name].label, /自算.*涨速.*非原生指标/);
  }
});

test('放量倍数：近1分钟每分钟量 ÷ 此前5分钟，基线零不报无穷', () => {
  const pts = [];
  let cum = 0;
  for (let m = 50; m <= 59; m++) { cum += 100; pts.push(minute(9, m, 10, cum)); }
  pts.push(minute(10, 0, 10.1, cum + 400)); // 近1分钟400手，基线100手/分
  const r = calcVolumeSurge(pts, {now: T(10, 0, 10)});
  assert.equal(r.kind, 'calculated');
  assert.equal(r.value, 4);
  assert.match(r.label, /自算放量倍数/);
  const flatBase = pts.map((p, i) => ({...p, vol: i < 10 ? 1000 : 1500}));
  const z = calcVolumeSurge(flatBase, {now: T(10, 0, 10)});
  assert.equal(z.value, null);
  assert.equal(z.reason, 'base-volume-zero');
  const noVol = calcVolumeSurge(pts.map(({vol, ...p}) => p), {now: T(10, 0, 10)});
  assert.equal(noVol.reason, 'cum-vol-missing'); // 单位不明/缺量不猜
});

test('短时突破：破此前5分钟高点，贴高不算，覆盖不足缺失', () => {
  const pts = [minute(9, 55, 10.0, 1), minute(9, 56, 10.1, 2),
    minute(9, 57, 10.05, 3), minute(9, 58, 10.1, 4),
    minute(9, 59, 10.08, 5), minute(10, 0, 10.2, 6)];
  const up = detectShortBreakout(pts, {now: T(10, 0, 5)});
  assert.equal(up.state, 'breakout-up');
  assert.equal(up.priorHigh, 10.1);
  assert.ok(Math.abs(up.value - (10.2 / 10.1 - 1) * 100) < 1e-9);
  const touch = detectShortBreakout(
    [...pts.slice(0, 5), minute(10, 0, 10.1, 6)], {now: T(10, 0, 5)});
  assert.equal(touch.state, 'inside');
  const short = detectShortBreakout(pts.slice(3), {now: T(10, 0, 5)});
  assert.equal(short.state, 'missing');
  assert.equal(short.reason, 'insufficient-history');
});

test('缺口/历史不足：不拿短窗冒充长窗，缺口窗如实 missing', () => {
  const gapped = [minute(9, 55, 10, 1), minute(9, 56, 10.05, 2),
    minute(9, 59, 10.2, 3), minute(10, 0, 10.3, 4)];
  const r = calcSpeedWindows(gapped, {now: T(10, 0, 5)});
  assert.equal(r.windows['1m'].kind, 'calculated');
  assert.equal(r.windows['3m'].reason, 'anchor-missing');
  assert.equal(r.windows['5m'].reason, 'series-gap');
  assert.equal(r.windows['5m'].value, null);
  const short = calcSpeedWindows(RISING().slice(4), {now: T(10, 0, 5)});
  assert.equal(short.windows['5m'].reason, 'insufficient-history');
});

test('跨日截断/午休断窗/停牌：不跨段拼涨速，停牌不填零', () => {
  const priorDay = {...minute(9, 59, 9.9, 900),
    at: Date.UTC(2026, 11, 17, 1, 59)};
  const r = calcSpeedWindows([priorDay, ...RISING()], {now: T(10, 0, 5)});
  assert.equal(r.droppedPriorDay, 1);
  assert.equal(r.windows['5m'].fromPrice, 10); // 锚点只用当日
  const staleDay = calcSpeedWindows(RISING(),
    {now: T(10, 0, 5), expectedTradeDay: '2026-12-19'});
  assert.equal(staleDay.status, 'stale');
  assert.equal(staleDay.windows['1m'].value, null);
  const lunch = [minute(11, 28, 10, 1), minute(11, 29, 10.1, 2),
    minute(11, 30, 10.2, 3), minute(13, 0, 10.3, 4), minute(13, 1, 10.4, 5)];
  const lr = calcSpeedWindows(lunch, {now: T(13, 1, 5)});
  assert.equal(lr.windows['1m'].kind, 'calculated');
  assert.equal(lr.windows['3m'].value, null); // 不跨午休
  assert.equal(lr.windows['5m'].value, null);
  const suspended = evaluateSpeedAnomaly([...RISING(),
    {code: '600000', price: null, at: T(10, 1), suspended: true,
      source: 'sina'}], {now: T(10, 1, 5)});
  assert.equal(suspended.status, 'suspended');
  assert.equal(suspended.isAnomaly, false);
  assert.equal(suspended.windows['1m'].reason, 'suspended');
});

test('串股/模拟/累计量回退/同刻冲突整组 invalid', () => {
  const now = {now: T(10, 0, 5)};
  assert.equal(normalizeSpeedSeries(
    [...RISING(), minute(10, 1, 11, 1800, {code: '000001'})], now).status,
    'invalid');
  assert.equal(normalizeSpeedSeries(
    RISING().map(p => ({...p, simulated: true})), now).status, 'invalid');
  const dec = RISING(); dec[5] = {...dec[5], vol: 100};
  assert.deepEqual(normalizeSpeedSeries(dec, now).issues, ['cum-vol-decrease']);
  const conflict = [...RISING(),
    {code: '600000', price: 10.6, at: T(10, 0), source: 'sina',
      granularity: 'quote'}];
  assert.deepEqual(normalizeSpeedSeries(conflict, now).issues,
    ['duplicate-conflict']);
});

test('发现：信号汇总但 confirmed=false；过期只留证据不判异动', () => {
  const d = evaluateSpeedAnomaly(RISING(), {now: T(10, 0, 5)});
  assert.equal(d.status, 'anomaly');
  assert.equal(d.phase, 'discovery');
  assert.equal(d.confirmed, false);
  assert.equal(d.requiresConfirmation, true);
  assert.equal(d.confirmation.status, 'pending');
  assert.equal(d.confirmation.confirmByAt, T(10, 0, 15));
  assert.ok(d.signals.some(s => s.type === 'speed-up-1m'));
  assert.ok(d.signals.every(s => s.kind === 'calculated' && /自算/.test(s.label)));
  const stale = evaluateSpeedAnomaly(RISING(), {now: T(10, 3)});
  assert.equal(stale.status, 'stale');
  assert.equal(stale.isAnomaly, false);
  assert.ok(stale.signals.length > 0); // 证据保留但不可用
  const flat = evaluateSpeedAnomaly(
    RISING().map(p => ({...p, price: 10})), {now: T(10, 0, 5)});
  assert.equal(flat.status, 'normal');
  const single = evaluateSpeedAnomaly([minute(10, 0, 10, 1)], {now: T(10, 0, 5)});
  assert.equal(single.status, 'insufficient'); // 不冒充 normal
  assert.equal(assessPointFreshness(T(10, 0), T(9, 59)).tier, 'future');
});

test('15秒确认分离：新报价点延续才确认，旧点/超期/消失分别判定', () => {
  const d = evaluateSpeedAnomaly(RISING(), {now: T(10, 0, 5)});
  const quote = (s, price) => ({code: '600000', price, at: T(10, 0, s),
    cumVolHands: 1750, source: 'sina', granularity: 'quote'});
  // 无新点：重复提交发现序列不能确认
  assert.equal(confirmSpeedAnomaly(d, RISING(), {now: T(10, 0, 8)}).status,
    'pending');
  // 期限内新报价点且异动延续 -> confirmed
  const ok = confirmSpeedAnomaly(d, [...RISING(), quote(10, 10.32)],
    {now: T(10, 0, 12)});
  assert.equal(ok.status, 'confirmed');
  assert.equal(ok.confirmed, true);
  assert.ok(ok.matchedTypes.length > 0);
  // 超过确认期限的新点 -> expired，须重新发现
  assert.equal(confirmSpeedAnomaly(d, [...RISING(), quote(20, 10.32)],
    {now: T(10, 0, 22)}).status, 'expired');
  // 期限内但价格塌回、异动消失 -> rejected
  assert.equal(confirmSpeedAnomaly(d, [...RISING(), quote(10, 10.0)],
    {now: T(10, 0, 12)}).status, 'rejected');
  // 确认点本身已过期（now 距确认点 >15秒）-> stale
  assert.equal(confirmSpeedAnomaly(d, [...RISING(), quote(10, 10.32)],
    {now: T(10, 0, 40)}).status, 'stale');
  // 非异动发现不可确认
  const flat = evaluateSpeedAnomaly(
    RISING().map(p => ({...p, price: 10})), {now: T(10, 0, 5)});
  assert.equal(confirmSpeedAnomaly(flat, RISING(), {now: T(10, 0, 8)}).status,
    'invalid');
});

test('报价序列涨速与分钟点不能冒充15秒确认', () => {
  const pts = [];
  for (let s = 0; s <= 60; s += 10)
    pts.push({code: '600000', price: 10 + s * 0.002, at: T(9, 59) + s * 1000,
      cumVolHands: 1000 + s * 10, source: 'sina', granularity: 'quote'});
  const r = calcSpeedWindows(pts, {now: T(10, 0, 5)});
  assert.equal(r.granularity, 'quote');
  assert.equal(r.freshness.tier, 'decision-fresh');
  assert.ok(Math.abs(r.windows['1m'].value - 1.2) < 1e-9);
  const d = evaluateSpeedAnomaly(pts, {now: T(10, 0, 5)});
  assert.equal(d.isAnomaly, true);
  const minutePoint = {code: '600000', price: 10.13, at: T(10, 0, 10),
    vol: 1700, source: 'tencent', granularity: 'minute'};
  const c = confirmSpeedAnomaly(d, [...pts, minutePoint], {now: T(10, 0, 12)});
  assert.equal(c.status, 'pending');
  assert.equal(c.reason, 'minute-point-cannot-confirm-15s');
});
