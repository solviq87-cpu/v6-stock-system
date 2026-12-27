import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createServerAuth } from '../server/muse-server-auth.mjs';
import { createWriteExecutor } from '../server/muse-server-write.mjs';
import { createServerHandler } from '../server/muse-server-handler.mjs';
import { createModule11ReadHandlers, maskPhone, MODULE11_326_IDS,
  MODULE11_READ_IDS } from '../server/muse-server-module11.mjs';
import { consumeComplex52 } from '../public/nova/muse-p2a-complex52.mjs';

const NOW = 1766100000000;
const secret = 'module11-test-secret-0123456789abcdef-XYZ!';
function setup(role = 'edit', overrides = {}) {
  const auth = createServerAuth({ ownerSubject: 'u1', secret, now: () => NOW });
  const { token } = auth.createSession({ sub: 'u1', role });
  const readHandlers = createModule11ReadHandlers({
    appVer: 'test-1', now: () => NOW,
    loadSecurity: async () => ({
      hasPassword: true, hasViewPassword: false,
      phone: { bound: true, number: '13812345678' },
      devices: [
        { id: 'd1', role: 'edit', ts: NOW - 3600000 },
        { id: 'd2', role: 'view', ts: NOW - 12 * 3600000 },
      ],
      ...overrides.security,
    }),
    loadConfig: async () => ({
      revision: 7, writable: true,
      investmentAssistant: { enabled: true },
      cfgSet: { maxPositions: 10 },
      cfgRange: { maxPositions: { min: 1, max: 20 } },
      ...overrides.config,
    }),
  });
  const handler = createServerHandler({ auth,
    writeExecutor: createWriteExecutor({}), readHandlers });
  const get = (url, headers = {}) => handler.handle({
    method: 'GET', url,
    headers: { authorization: `Bearer ${token}`, ...headers } });
  return { get, token };
}

test('模块11保留19项编号，退役3项，设备和配置由本人会话读取', async () => {
  const { get } = setup('edit');
  const payloadByRoute = {};
  for (const route of ['/api/lock/status', '/api/lock/phone',
      '/api/lock/devices', '/api/config']) {
    const r = await get(route);
    assert.equal(r.status, 200, route);
    payloadByRoute[route] = r.body;
  }
  assert.equal(payloadByRoute['/api/lock/status'].boundPhone, '138****5678');
  assert.ok(!JSON.stringify(payloadByRoute).includes('13812345678'));
  assert.equal(payloadByRoute['/api/lock/phone'].ownershipVerified, false);
  assert.equal(payloadByRoute['/api/lock/devices'].items.length, 1);
  assert.equal(payloadByRoute['/api/lock/devices'].items[0].role, 'edit');
  assert.doesNotMatch(JSON.stringify(payloadByRoute), /hasViewPassword|viewIdleHours|idleLeftHours/);
  const rows = consumeComplex52(payloadByRoute, { now: NOW }).rows
    .filter(r => MODULE11_READ_IDS.includes(r.id));
  assert.equal(rows.length, 19);
  assert.deepEqual(rows.filter(r => r.state === 'retired').map(r => r.id).sort(), ['FD050','FD083','FD084']);
  const bad = rows.filter(r => !['consumed', 'needs-backend', 'retired'].includes(r.state));
  assert.deepEqual(bad.map(r => [r.id, r.state]), []);
  // FD261-263 对象内键真值仍待后端样本裁决，如实 needs-backend 不冒充
  assert.ok(rows.filter(r => r.state === 'consumed').length >= 13);
});

test('旧身份无法签发，旧凭据自报 edit 无效', async () => {
  assert.throws(() => setup('view'), /role/);
  const { get } = setup();
  for (const route of ['/api/lock/status','/api/lock/phone','/api/lock/devices','/api/config'])
    assert.equal((await get(route, { authorization:'Bearer retired-view', 'x-role':'edit' })).status, 401, route);
});

test('反例：bound/masked 不一致、cfgSet 越界、设备重复 id 均拒绝不造假', async () => {
  const a = setup('edit', { security: { phone: { bound: true, masked: null } } });
  assert.equal((await a.get('/api/lock/status')).status, 500);
  const b = setup('edit', { config: { cfgSet: { maxPositions: 99 } } });
  assert.equal((await b.get('/api/config')).status, 500);
  const c = setup('edit', { security: { devices: [
    { id: 'd1', role: 'edit', ts: NOW }, { id: 'd1', role: 'edit', ts: NOW }] } });
  assert.equal((await c.get('/api/lock/devices')).status, 500);
});

test('maskPhone 与 40 项台账', () => {
  assert.equal(maskPhone('13812345678'), '138****5678');
  assert.equal(maskPhone('138****5678'), '138****5678');
  assert.equal(maskPhone(null), null);
  assert.equal(maskPhone('12345'), undefined);
  assert.equal(MODULE11_326_IDS.length, 40);
  assert.equal(new Set(MODULE11_326_IDS).size, 40);
});
