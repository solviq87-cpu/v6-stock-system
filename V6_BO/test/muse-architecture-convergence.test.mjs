import { ownerWriteSession } from './muse-owner-session.mjs';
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

// Separate native pages have their own transport and rejection handling.
// Every page is checked for positive acceptance by negative comparison.
// The central validator itself interprets explicit negative flags.
const modules = readdirSync(nova, {recursive:true});
test('全仓禁止 ok!==false 放行，统一契约消费者禁止自写 ok===false 判定', () => {
  for (const f of modules) {
    if (!/\.(mjs|html)$/.test(f)) continue;
    const s = readFileSync(new URL(f, nova), 'utf8');
    for (const line of s.split('\n')) {
      const selfReject = f !== 'muse-wiring-state.mjs'
        && /\bok\s*===\s*false/.test(line);
      if (/\bok\s*!==\s*false/.test(line) || selfReject)
        assert.fail(`${f} 仍有弱 ok 判定: ${line.trim()}`);
    }
  }
});

test('判定真源覆盖：业务模块必须 import state 或经 runtime businessRejection', () => {
  // 豁免：真源本身、纯规格/注册表数据、预览会话（脱敏真源）。
  // ARCH-H1 整改后 field-semantics 已接真源，移出豁免（自判
  // success 的模块不得再以豁免绕过判定真源）。
  const exempt = new Set([
    'muse-wiring-state.mjs', 'muse-wiring-sensitive.mjs', 'muse-wiring-permissions.mjs',
    'muse-wiring-batch12.mjs',
    'muse-semantics-423.mjs', 'muse-semantics-mod050810.mjs',
    'muse-semantics-mod060302.mjs', 'muse-semantics-mod0912.mjs',
    'muse-wiring-semantics.mjs', 'muse-wiring-write.mjs', 'muse-wiring-cards.mjs',
  ]);
  const read = f => readFileSync(new URL(f, nova), 'utf8');
  // Native workspaces inject the same session-scoped API. Verify each
  // link rather than requiring transport code in a presentation module.
  const app = read('app.js'), client = read('client.js');
  assert.match(app, /const client=createClient\(/);
  assert.match(app, /const api=\(path,options=\{\}\)=>\{[\s\S]*?return client\.api\(path,options\)/);
  assert.match(app, /signal,api,workspaceNavigation:true/);
  assert.match(client, /if\(!response\.ok\|\|data\?\.ok===false\)[^\n]*throw new ApiError/);
  assert.match(client, /if\(response\.status===401[^\n]*\{[\s\S]*?invalidate\(\);onUnauthorized\(\);throw new ApiError/);
  for (const f of modules) {
    if (!f.endsWith('.mjs') || exempt.has(f)) continue;
    const s = read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
    if (/muse-wiring-state|businessRejection/.test(s)) continue;
    // A module cannot combine the approved wrapper with another transport.
    assert.doesNotMatch(s, /\b(?:fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|apiGet|apiPost)\b/, f);
    let remaining = s.replace(/\bctx\.api\s*\(/g, 'checked(');
    if (f === 'workbench-sync.mjs') {
      assert.match(read('research-workbench.mjs'), /createWorkbenchSync\(\{api:ctx\.api,/);
      remaining = remaining.replace(/\bapi\s*\(/g, 'checked(');
    }
    if (f === 'investment-assistant-view.mjs') {
      assert.match(read('operations.js'), /renderInvestmentAssistant\(ctx,\{[^}]+\brequest\b/);
      assert.match(read('operations.js'), /function request\(ctx,path,options\).*?await ctx\.api\(path,/);
      remaining = remaining.replace(/\brequest\(ctx,/g, 'checked(');
    }
    assert.doesNotMatch(remaining, /\b(?:api|request)\s*\(/, f);
    if (!remaining.includes('checked(')) {
      assert.doesNotMatch(s, /['"`][^'"\n`]*\/api\//, f + ' 非展示模块须接判定真源');
    }
    if (f === 'muse-dispatch-cache-d.mjs') {
      assert.match(s, /from '\.\/muse-integration-hub\.mjs'/);
      assert.match(s, /=> dispatchIntegrated\(id,/);
      assert.match(read('muse-integration-hub.mjs'), /isRejectedOk\(/);
      continue;
    }
    // New Muse consumers may not fall back to an unguarded native path.
    assert.doesNotMatch(f, /^(?:muse-|takeover-|account-write\.)/, f + ' 未接判定真源');
  }
});

test('判定真源死 import 门禁：import 后零引用不算接真源', () => {
  // 三模块（p2a52/p3a-idem/p3a77）此前 import payloadRejection
  // 后零调用靠字符串过门禁；现要求每个真源导入名在 import 语句
  // 与注释之外至少一处引用（调用或转发），死 import 即 fail。
  for (const f of modules) {
    if (!f.endsWith('.mjs') || f === 'muse-wiring-state.mjs') continue;
    const s = readFileSync(new URL(f, nova), 'utf8');
    for (const m of s.matchAll(
      /import\s*\{([^}]*)\}\s*from\s*'\.\/muse-wiring-state\.mjs'/gs)) {
      const body = s.slice(m.index + m[0].length)
        .replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
      for (const part of m[1].split(',')) {
        const local = part.trim().split(/\s+as\s+/).pop()?.trim();
        if (!local) continue;
        assert.ok(new RegExp(`\\b${local}\\b`).test(body),
          `${f} 死 import 真源函数 ${local}（零引用）`);
      }
    }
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
  assert.equal(permissionFor('edit', 'GET', '/api/lock/pending-list').allow, false);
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
    confirmed: true, writeEnabled: true, ...ownerWriteSession() });
  assert.equal(r.ok, false);
});

// ---- ARCH-H1 + 三模块零调用 + ack 碰撞接线：原反例复跑 ----
import { payloadTerminalState, validateFieldSet, semanticFieldView }
  from '../public/nova/muse-wiring-field-semantics.mjs';
import { fieldView } from '../public/nova/muse-wiring-batch13.mjs';
import { verifyLockReadback } from '../public/nova/muse-p3a77-write-loop.mjs';
import { verifyIdemReadback } from '../public/nova/muse-p3a-idem.mjs';
import { consumeP2A52Cards, consumeP2A52Candidates }
  from '../public/nova/muse-p2a52-card-candidate.mjs';
import { dispatchP1a } from '../public/nova/muse-p1a-closeout.mjs';

test('ARCH-H1 原反例：拒绝载荷终态/整包/字段行/batch13 均不报 success', () => {
  for (const p of [{ ok: false }, { status: 'error' }, { meta: { ok: false } },
    { locked: 'locked' }, { simulated: true }, { success: false }]) {
    const t = payloadTerminalState(p);
    assert.equal(t.success, false, JSON.stringify(p));
    assert.notEqual(t.state, 'ok', JSON.stringify(p));
  }
  assert.equal(payloadTerminalState({ locked: 'locked' }).state, 'locked');
  assert.equal(payloadTerminalState({}).success, true); // 空包口径不变
  const set = validateFieldSet({ ok: false, count: 1, items: [{ code: '600000' }] }, []);
  assert.equal(set.ok, false); assert.equal(set.success, false);
  const rows = semanticFieldView({ ok: false, count: 3 },
    [{ id: 'FD001', path: 'count' }]);
  assert.equal(rows[0].success, false);
  const rows13 = fieldView({ ok: false, count: 3 },
    [{ id: 'FD001', path: 'count' }]);
  assert.ok(rows13.every(r => r.success !== true));
});

test('三模块真源实际调用：p3a 复核嵌套拒绝不放行、p2a52 登记拒绝路由', () => {
  assert.equal(verifyLockReadback('FD064', { req: 'r1', allow: true },
    { ok: true, caseId: 'FD064', req: 'r1', allow: true, meta: { ok: false } },
    { ok: true, list: [] }).ok, false);
  assert.equal(verifyLockReadback('FD064', { req: 'r1', allow: true },
    { ok: true, caseId: 'FD064', req: 'r1', allow: true },
    { ok: true, status: 'error', list: [] }).ok, false);
  assert.equal(verifyIdemReadback('FN019',
    { ok: true, runId: 'run-1', meta: { ok: false } },
    { ok: true, runId: 'run-1' }).ok, false);
  const cards = consumeP2A52Cards({ '/api/x': { ok: false } }, {});
  assert.deepEqual(cards.rejectedRoutes, ['/api/x']);
  assert.equal(cards.success, false);
  const cand = consumeP2A52Candidates({ '/api/x': { status: 'error' } }, {});
  assert.deepEqual(cand.rejectedRoutes, ['/api/x']);
  assert.equal(cand.gate.usable, false);
});

test('ack 碰撞接线：形态匹配只报 pending、不误杀不放行，额外拒绝不洗白', () => {
  const fd086 = verifyLockReadback('FD086', { id: 'd1' },
    { ok: true, caseId: 'FD086', id: 'd1', removed: true, revoked: true },
    { ok: true, items: [{ id: 'd2' }] });
  assert.equal(fd086.ok, false);
  assert.equal(fd086.state, 'pending-backend-contract');
  assert.deepEqual(fd086.collision, ['ack.revoked']);
  const fd064 = verifyLockReadback('FD064', { req: 'r1', allow: true },
    { ok: true, caseId: 'FD064', req: 'r1', allow: true, state: 'approved' },
    { ok: true, list: [], stats: { pending: 0 } });
  assert.equal(fd064.ok, false);
  assert.equal(fd064.state, 'retired');
  assert.equal(fd064.collision, undefined);
  // 碰撞叶在场但余部带额外拒绝：rejected，不洗白成 pending/ok
  const dirty = verifyLockReadback('FD086', { id: 'd1' },
    { ok: true, caseId: 'FD086', id: 'd1', removed: true, revoked: true,
      meta: { ok: false } },
    { ok: true, items: [{ id: 'd2' }] });
  assert.equal(dirty.ok, false); assert.equal(dirty.state, 'rejected');
  // 碰撞值域外（revoked 非 true / pending≠行数）不豁免
  assert.equal(verifyLockReadback('FD086', { id: 'd1' },
    { ok: true, caseId: 'FD086', id: 'd1', removed: true, revoked: 'yes' },
    { ok: true, items: [{ id: 'd2' }] }).ok, false);
  assert.equal(verifyLockReadback('FD064', { req: 'r1', allow: true },
    { ok: true, caseId: 'FD064', req: 'r1', allow: true, state: 'approved' },
    { ok: true, list: [], stats: { pending: 3 } }).ok, false);
  // FN100：未满足是业务 conflict 非 error；行内额外拒绝/ok-met 不一致不洗白
  assert.equal(dispatchP1a('FN100', { ok: true, runtimeReady: true,
    conditions: [{ name: 'a', ok: false }] }).state, 'conflict');
  assert.equal(dispatchP1a('FN100', { ok: true, runtimeReady: false,
    conditions: [{ name: 'a', ok: false, error: 'boom' }] }).state, 'error');
  assert.equal(dispatchP1a('FN100', { ok: true, runtimeReady: true,
    conditions: [{ name: 'a', ok: true, met: false }] }).state, 'error');
});

test('天枢真实写回执缺少明确成功、被锁定、拒绝或状态冲突时不报保存', async () => {
  const {runInNewContext} = await import('node:vm');
  const page = readFileSync(new URL('tianshu.html',nova),'utf8');
  const source = page.slice(page.indexOf('  function livePost('),page.indexOf('  function mockEnv('));
  assert.match(source,/function livePost/);
  for (const response of [null,{}, {ok:'true'},{ok:false},{ok:true,locked:true},
      {ok:true,hidden:true},{ok:true,status:'error'},{ok:true,success:false},{ok:true}]) {
    const livePost = runInNewContext(source+'\nlivePost', {
      window:{}, pendingReads:new Map(),sessionRequest:async()=>response,
      envelope:(_data,status)=>status,
    });
    assert.equal(await livePost('/api/holdings',{},'测试'),
      response?.ok && Object.keys(response).length === 1 && response.ok === true ? 'ok' : 'error');
  }
});
