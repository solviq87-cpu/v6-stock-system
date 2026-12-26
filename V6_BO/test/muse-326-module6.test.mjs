// 326 模块6（B4 后端类字段供数）：真实路由形状回包翻译。
// 路由回包只有 boundPhone/masked/devices{items}/quantity 别名时，
// 此前供数入口误判缺供数；现推导/归一后深消费 consumed。
// 候选≠转完整：后端真值待登录真实回包+中央裁决。
import test from 'node:test';
import assert from 'node:assert/strict';
import { feedP2A52FromProducers }
  from '../public/nova/muse-p2a-producer-feed.mjs';
import { lockStatus, lockPhone }
  from '../public/nova/muse-backend-producers.mjs';

const now = Date.now();
const sources = () => ({ tradeDay: '2026-12-18', now, backend: {
  lockStatus: { role: 'edit', hasPassword: true, hasViewPassword: false,
    boundPhone: '138****0000', appVer: '1.0' },
  lockPhone: { masked: '138****0000', ownershipVerified: false },
  devices: { items: [{ id: 'd1', role: 'edit', ts: now - 3600000,
    idleLeftHours: 23 }], viewIdleHours: 24 },
  config: { revision: 3, writable: true, cfgSet: { a: 1 },
    cfgRange: { a: { min: 0, max: 2 } },
    investmentAssistant: { enabled: false, mode: 'off',
      riskProfile: null, watchCodes: [], notify: false } },
}, archive: { holdings: { items: [{ code: '600000', name: 'x',
  quantity: 100, price: 10.41, marketValue: 1041 }], summary: {} } } });

test('模块6 路由形状供数：lock/devices/config/holdings 全候选', () => {
  const r = feedP2A52FromProducers(sources(),
    { now, tradeDay: '2026-12-18' });
  const ids = ['FD048','FD049','FD050','FD051','FD052','FD053',
    'FD077','FD078','FD079','FD080','FD081','FD082','FD083','FD084',
    'FD259','FD260','FD261','FD262','FD263','FD101','FD105'];
  for (const id of ids) {
    const row = r.rows.find(x => x.id === id);
    if (['FD050','FD083','FD084'].includes(id)) {
      assert.equal(row.supplied, false, id);
      assert.equal(row.deepState, 'retired', id);
      assert.equal(row.convertibleCandidate, false, id);
      continue;
    }
    assert.equal(row.supplied, true, `${id} supplied`);
    assert.equal(row.deepState, 'consumed', `${id} consumed`);
    assert.equal(row.convertibleCandidate, true, `${id} candidate`);
    assert.equal(row.success, false, `${id} 不冒充成功/转完整`);
  }
});

test('模块6 反例：标志与掩码冲突如实报，不洗成已绑', () => {
  const a = lockStatus({ role: 'edit', hasBoundPhone: false,
    boundPhone: '138****0000', appVer: '1' });
  assert.equal(a.state, 'undetermined');
  assert.ok(a.missing.some(m => m.includes('冲突') || m.includes('有值')));
  const b = lockPhone({ bound: false, masked: '138****0000' });
  assert.equal(b.state, 'undetermined');
  const c = lockStatus({ role: 'view', boundPhone: null, appVer: '1' });
  assert.equal(c.value.hasBoundPhone, false);
  assert.equal(c.value.boundPhone, null);
});
