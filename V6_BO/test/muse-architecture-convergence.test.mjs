// 架构根因轮永久回归：单一真源覆盖全模块，禁止各模块自写判定/权限。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { poolState, acceptResponse, combineEvidence } from '../public/nova/takeover-02.mjs';
import { classifyState } from '../public/nova/takeover-01.mjs';
import { radarEvents } from '../public/nova/takeover-03.mjs';
import { canTradeView } from '../public/nova/takeover-04.mjs';
import { reviewEvidence } from '../public/nova/takeover-05.mjs';
import { rolePermission } from '../public/nova/takeover-06.mjs';

const nova = new URL('../public/nova/', import.meta.url);

test('takeover 全模块接判定真源：拒绝回包不报正常', () => {
  assert.equal(poolState({ ok: false, rows: [{ code: '600000' }] }).state, 'rejected');
  assert.equal(poolState({ status: 500, rows: [{ code: '600000' }] }).state, 'rejected');
  assert.equal(poolState({ locked: 'locked', rows: [] }).state, 'locked');
  assert.equal(acceptResponse({ id: 1, code: '600000' }, { id: 1, code: '600000', ok: false }), false);
  assert.equal(combineEvidence([{ ok: false, status: 'hit' }]), 'unknown');
  assert.equal(classifyState({ value: 5, ok: false }), 'failed');
  assert.equal(classifyState({ value: 5, locked: 'locked' }), 'permission');
  assert.deepEqual(radarEvents([{ code: '600000', type: 'x', at: 1000, ok: false }], 1500), []);
  assert.equal(canTradeView({ verified: true, locked: 'locked' }).canTrade, false);
  assert.equal(canTradeView({ verified: true, ok: false }).canTrade, false);
  assert.equal(reviewEvidence({ code: '600000', signalDate: '2026-12-18', window: 5, returnPct: 1, source: 'x', ok: false }).complete, false);
});

test('权限归一真源角色：自报 owner/admin 不提权', () => {
  assert.equal(rolePermission('owner', 'admin').allowed, false);
  assert.equal(rolePermission('owner', 'write').allowed, false);
  assert.equal(rolePermission('admin', 'write').allowed, false);
  assert.equal(rolePermission('edit', 'write').allowed, true);
  assert.equal(rolePermission('view', 'write').allowed, false);
});

test('全仓无弱 ok 判定（ok!==false / ok===false 自写判定）', () => {
  for (const f of readdirSync(nova)) {
    if (!/\.(mjs|html)$/.test(f)) continue;
    const s = readFileSync(new URL(f, nova), 'utf8');
    for (const line of s.split('\n')) {
      if (/ok\s*!==\s*false|ok\s*===\s*false/.test(line) && !line.includes('payloadRejection'))
        assert.fail(`${f} 仍有弱 ok 判定: ${line.trim()}`);
    }
  }
});

test('判定真源覆盖：业务模块必须 import state 或经 runtime businessRejection', () => {
  // 豁免：真源本身、纯规格/注册表数据、字段语义（值级校验）、预览会话（脱敏真源）
  const exempt = new Set([
    'muse-wiring-state.mjs', 'muse-wiring-sensitive.mjs', 'muse-wiring-permissions.mjs',
    'muse-wiring-field-semantics.mjs', 'muse-wiring-batch12.mjs',
    'muse-semantics-423.mjs', 'muse-semantics-mod050810.mjs',
    'muse-semantics-mod060302.mjs', 'muse-semantics-mod0912.mjs',
    'muse-wiring-semantics.mjs', 'muse-wiring-write.mjs', 'muse-wiring-cards.mjs',
  ]);
  for (const f of readdirSync(nova)) {
    if (!f.endsWith('.mjs') || exempt.has(f)) continue;
    const s = readFileSync(new URL(f, nova), 'utf8');
    assert.ok(s.includes('muse-wiring-state') || s.includes('businessRejection'),
      `${f} 未接判定真源`);
  }
});

import { payloadRejection } from '../public/nova/muse-wiring-state.mjs';
import { isSensitiveKey, redactText, stripSensitive } from '../public/nova/muse-wiring-sensitive.mjs';
import { permissionFor } from '../public/nova/muse-wiring-permissions.mjs';
import { planWrite, executeWrite } from '../public/nova/muse-wiring-write.mjs';
import { judgeEvidence, poolState as ps2 } from '../public/nova/takeover-02.mjs';
import { fuseQuotes, FRESH } from '../public/nova/takeover-03.mjs';
import { reconcileLedgers } from '../public/nova/takeover-04.mjs';
import { dispatch423 } from '../public/nova/muse-semantics-423.mjs';
import { poolBoard } from '../public/nova/muse-wiring-shell.mjs';
import { extractRows } from '../public/nova/muse-wiring-cards.mjs';

test('真源归一：键名大小写/全角/嵌套/中文/布尔标志', () => {
  for (const p of [{ meta: { ok: false } }, { OK: false }, { Status: 'error' },
    { is_error: true }, { unauthorized: true }, { status: '失败' },
    { status: 'not_ok' }, { code: 'E500' }, { items: [{ ok: false }] }])
    assert.ok(payloadRejection(p), JSON.stringify(p));
  assert.equal(payloadRejection({ expired: '2999-01-01' }), null);
  assert.equal(payloadRejection({ ok: '成功' }), null);
  assert.equal(payloadRejection({ ok: undefined }), null);
  // 业务行 status/code 不算信封拒绝
  assert.equal(payloadRejection({ log: [{ status: 'timeout', code: '1' }] }), null);
});

test('脱敏归一：复数/leet/自然语言/空格卡号', () => {
  for (const k of ['passwords', 'tokens', 'pass', 'encryptionKey', 't0ken', 'refreshTokens'])
    assert.equal(isSensitiveKey(k), true, k);
  assert.ok(!redactText('password is hunter2').includes('hunter2'));
  assert.ok(!redactText('token is abc123xyz').includes('abc123xyz'));
  assert.ok(!redactText('6222 0212 3456 7890').includes('6222'));
  assert.deepEqual(stripSensitive({ passwords: ['hunter2'] }), {});
});

test('权限回读路由与写规格 per-action', () => {
  assert.equal(permissionFor('edit', 'GET', '/api/lock/pending-list').allow, true);
  assert.equal(permissionFor('view', 'GET', '/api/lock/pending-list').allow, false);
  assert.equal(planWrite({ route: '/api/holdings', role: 'edit', body: { action: 'add' } }).ok, false);
  assert.equal(planWrite({ route: '/api/paper', role: 'edit', body: { action: 'toggle' } }).ok, false);
});

test('pipeline 链路拒绝不判 hit；shell 自报角色不授权', () => {
  assert.equal(judgeEvidence([{ value: 2, threshold: 1, op: '>=', ok: false }])[0].status, 'unknown');
  assert.equal(fuseQuotes([{ code: '600000', price: 10, at: 1000, source: 'a', ok: false }], 1500, 0.5, '600000').kind, 'missing');
  assert.equal(reconcileLedgers({ ok: false }, { ok: false }).ok, false);
  const pb = poolBoard({ '/api/state': { sessionRole: 'edit', yierList: [{ code: '600000' }] } }, null);
  assert.ok(pb.every(x => x.state !== 'ready' || !x.rows?.length || x.id !== 'yier'));
  assert.deepEqual(extractRows({ ok: false, rows: [{ code: '600000' }] }), []);
  assert.ok(Object.isFrozen(FRESH));
});

test('semantics gate 与写 ack', async () => {
  assert.equal(dispatch423('FN011', { ok: false, locked: true }).state, 'rejected');
  const r = await executeWrite({ client: { api: async (route, o) => o.method === 'POST' ? undefined : { action: 'add', code: '600000', qty: 100 } },
    route: '/api/holdings', role: 'edit', body: { action: 'add', code: '600000', qty: 100 },
    confirmed: true, writeEnabled: true, allowUntrusted: true });
  assert.equal(r.ok, false);
});
