import { test } from 'node:test';
import assert from 'node:assert/strict';
import { guardOfficialDaily } from '../public/nova/muse-source-official-daily.mjs';
const base = { dataset: 'dragonTiger', tradeDate: '2026-12-18',
  disclosureTs: '2026-12-18T17:00:00+08:00',
  availableTs: '2026-12-18T17:05:00+08:00' };
test('盘后可用后 ok', () => {
  const r = guardOfficialDaily(base,
    { decisionTs: '2026-12-19T09:30:00+08:00' });
  assert.equal(r.status, 'ok'); assert.equal(r.usable, true);
});
test('决策早于可用时刻防未来函数', () => {
  const r = guardOfficialDaily(base,
    { decisionTs: '2026-12-18T15:00:00+08:00' });
  assert.equal(r.status, 'undetermined'); assert.equal(r.usable, false);
});
test('缺公布时刻未判定不填零', () => {
  const r = guardOfficialDaily({ ...base, disclosureTs: null });
  assert.equal(r.status, 'undetermined');
});
test('北向实时净流入拒绝', () => {
  const r = guardOfficialDaily({ ...base, dataset: 'stockConnect',
    northboundRealtimeNet: 123 });
  assert.equal(r.status, 'invalid');
});
test('未知数据集未判定', () => {
  assert.equal(guardOfficialDaily({ ...base, dataset: 'foo' }).status,
    'undetermined');
});
