// 02闭环A组：FD024/FD138/REPORT03/FD048 组装裁决回归。
// 供数=已归档 2026-12-18 真实收盘样本（batch71-line08，
// 新浪/腾讯双源），经正式入口 injectRealPayloads→dispatchLive。
// 口径：consumed/partial ≠ 转完整；ok 恒 false、responseVerified
// 恒 false、签收新增 0。转完整须中央裁决+后端真值（见凭据
// fayo-02-a-group-closeout-20261219.md 逐号最后一步）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createLiveEntryMount } from '../public/nova/muse-live-entry.mjs';

const sample = JSON.parse(readFileSync(new URL(
  '../../docs/validation/batch71-line08-sample-20261219.json',
  import.meta.url), 'utf8'));
// 归档实际采集于次日休市期，不能以收盘当天已取得该包作验证。
const AT = Date.parse(sample.meta.fetchedAt.split(' ')[0]);
const indices = sample.indices_FD138.map((i) => ({
  key: i.key, code: i.key.slice(2), name: i.name, priceType: 'close',
  price: i.price, open: i.open, high: i.high, low: i.low,
  prevClose: i.prevClose,
  changePct: +(((i.price - i.prevClose) / i.prevClose) * 100).toFixed(4),
  volume: i.sinaVolume_f8_shares ?? i.sinaVolume_f8,
  // 同批新浪 f8 上证以手计，深证和创业板以股计。沿用原始单位，
  // 由正式适配器执行归一，不能把上证手数当股数。
  volumeUnit: i.sinaVolume_f8_shares != null ? 'shares' : 'hands',
  amount: i.amountYuan, amountUnit: 'CNY',
  at: Date.parse(i.date + 'T' + i.sinaTime + '+08:00'), receivedAt: AT,
  tradeDay: i.date, date: i.date, source: 'sina/tencent-free recorded 2026-12-18',
}));
const k = sample.kline_600000_FD024_FD025;
const rows = k.tencentDaily.map((r, ix) => ({
  code: '600000', date: r[0], open: r[1], close: r[2], high: r[3],
  low: r[4], volume: k.sinaDailyVolumeShares[ix], volumeUnit: 'shares',
  amount: r[0] === '2026-12-18' ? k.amountNativeYuan_20261218 : null,
  amountUnit: 'CNY',
  amountMethod: r[0] === '2026-12-18' ? 'reported' : null,
}));
const mount = (role) => createLiveEntryMount({
  getSessionRole: () => role,
  getCtx: () => ({ tradeDay: '2026-12-18', now: AT,
    roster: { 600000: '浦发银行' } }),
});
const injected = (role = 'view') => {
  const m = mount(role);
  const inj = m.injectRealPayloads({
    '/api/state': { dashboard: { indices },
      marketClock: { day: '2026-12-18', trading: false },
      snapshotDay: '20261218' },
    '/api/kline': { code: '600000', rows, n: rows.length },
  }, { source: 'recorded batch71', tradeDay: '2026-12-18' });
  assert.equal(inj.accepted, true);
  return m;
};

test('A组组装：FD024/FD138 真实样本 consumed，REPORT03 本地复算 partial 不被整表覆盖', () => {
  const m = injected();
  const fd024 = m.dispatchLive('FD024');
  assert.equal(fd024.countingVerdict, 'consumed');
  assert.equal(fd024.ok, false);
  assert.equal(fd024.ownerResult.responseVerified, false);
  assert.match(fd024.ownerResult.producer.stillNeeds, /后端供量额/);
  const fd138 = m.dispatchLive('FD138');
  assert.equal(fd138.countingVerdict, 'consumed');
  assert.equal(fd138.ok, false);
  assert.match(fd138.ownerResult.producer.stillNeeds, /后端供指数原始行/);
  // 注入整表后 REPORT03 仍走本地注册表复算（34/40，未查6），
  // 不再 missing/rejected；未查满如实 partial，不冒充完整。
  const report03 = m.dispatchLive('REPORT03');
  assert.equal(report03.countingVerdict, 'partial');
  assert.equal(report03.ok, false);
});

test('A组反例：空供数 FD024/FD138 missing；FD048 无后端回包 missing，未知角色不冒充', () => {
  const empty = mount('view');
  assert.equal(empty.dispatchLive('FD024').countingVerdict, 'missing');
  assert.equal(empty.dispatchLive('FD138').countingVerdict, 'missing');
  // 注入行情路由后 FD048 仍缺 /api/lock/status 后端 role 真值，
  // 会话 view 投影不得冒充后端回包转完整。
  const m = injected();
  const fd048 = m.dispatchLive('FD048');
  assert.equal(fd048.countingVerdict, 'missing');
  assert.match(fd048.ownerResult.issues.join(' '), /lock\/status 无回包/);
  assert.match(fd048.ownerResult.producer.stillNeeds, /后端供 role 真值/);
  const unknown = mount('unknown');
  assert.notEqual(unknown.dispatchLive('FD048').countingVerdict,
    'consumed');
});

test('REPORT03 显式自报计数仍按载荷判定，拒绝信封不走本地复算绕过', () => {
  const m = mount('view');
  const selfReport = m.dispatchLive('REPORT03',
    { manualText: JSON.stringify(
      { cardsTotal: 40, cardsChecked: 40, unchecked: 0 }) });
  // 自报查满不等于转完整（ok 恒 false，待真实逐卡证据+中央裁决）
  assert.equal(selfReport.ok, false);
  const rejected = m.dispatchLive('REPORT03',
    { manualText: JSON.stringify({ ok: false, error: 'denied' }) });
  assert.notEqual(rejected.countingVerdict, 'partial');
  assert.equal(rejected.ok, false);
});

import {validateEnvelope} from '../public/nova/muse-wiring-envelope.mjs';
import {adaptWire08} from '../public/nova/muse-batch72-wire08.mjs';

test('FD138 归档逐行复核新浪原时刻与沪深股数，不接受错日、秒值或倒挂回执', () => {
  const check = row => validateEnvelope({dashboard:{indices:[row]}});
  const [sh, sz] = indices;
  assert.equal(check(sh).ok, true);
  assert.equal(check(sz).ok, true);
  assert.equal(sz.at,Date.parse('2026-12-18T15:00:03+08:00'));
  assert.equal(sh.at,Date.parse('2026-12-18T15:43:57+08:00'));
  for (const patch of [{at:sh.at/1000}, {date:'2026-12-17'}, {tradeDay:'2026-12-17'},
      {receivedAt:sh.at-1}, {receivedAt:undefined}, {priceType:'latest'}, {at:'invalid'}]) {
    assert.equal(check({...sh,...patch}).ok, false,JSON.stringify(patch));
  }
  assert.equal(validateEnvelope({at:sh.at}).ok,false);
  assert.equal(validateEnvelope({items:[sh]}).ok,false);
  assert.equal(validateEnvelope({indices:[sh]}).ok,false);
  const result=adaptWire08({indices},{now:AT,tradeDay:sh.date});
  const fd138=result.find(row=>row.id==='FD138');
  assert.deepEqual(fd138.evidence.rows.map(row=>row.volume.normalized),
    [42300935000,52137751434,14750071103]);
});
