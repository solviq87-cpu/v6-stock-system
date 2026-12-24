// 架构收敛第八轮永久回归：清剩余中风险
// 1) ack 无关嵌套 id/revision/ok/status 不作正向证据（只认顶层/data/result）。
// 2) alerts/paper 等 history 行不作写后置证明（权威集合/实体口径）。
// 3) semanticsEntryGate rows/members/history 等集合嵌套强拒绝/串项不绕过，
//    业务行 stale/locked/pending 行状态不误杀。
// 4) classifyState/extractRows 数组拒绝/模拟行与对象同口径。
// 5) boards/shell/stock 视图层模拟载荷标 simulated 且行/字段不透传。
// 6) atomic claim 互斥 owner token+心跳+陈旧回收不删继任锁、无 grave 泄漏。
// 7) fetchSinaQuotes body 总时限与大小上限（流式/声明/全量三路）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, utimes, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { validateEnvelope, semanticsEntryGate }
  from '../public/nova/muse-wiring-envelope.mjs';
import { writeVerification } from '../public/nova/muse-wiring-write.mjs';
import { classifyState } from '../public/nova/muse-wiring-batch1.mjs';
import { extractRows } from '../public/nova/muse-wiring-cards.mjs';
import { marketOverview, analyzeView, createSearchSession }
  from '../public/nova/muse-wiring-boards.mjs';
import { poolBoard, evidenceBoard, listView } from '../public/nova/muse-wiring-shell.mjs';
import { boardShell, hitReasons, aggregateKline } from '../public/nova/muse-wiring-stock.mjs';
import { createAtomicClaimStore } from '../server/muse-atomic-claim.mjs';
import { fetchSinaQuotes } from '../public/nova/muse-closure-batch4.mjs';
import { dispatchBinding } from '../public/nova/muse-wiring-runtime.mjs';

test('第八轮 ack 无关嵌套 id/revision/ok/status 不作正向证据', () => {
  const ack = (x) => validateEnvelope(x, { kind: 'ack' }).ok;
  for (const x of [
    { detail: { user: { id: 'u1' } } }, { meta: { revision: 9 } },
    { meta: { id: 'm1' } }, { items: [{ id: 'old' }] },
    { history: [{ revision: 3 }] }, { detail: { ok: true } },
    { user: { status: 'done' } }, { data: { meta: { ok: true } } },
    { entity: { id: 'e1' } }, { audit: [{ ok: true }] },
  ]) assert.equal(ack(x), false, JSON.stringify(x));
  // batch21 M1 夹具契约更新：ack 正向须 ok，id/revision 单独不算正向
  for (const x of [{ id: 'a1' }, { revision: 2 },
    { data: { id: 'a1' } }, { result: { revision: 2 } }])
    assert.equal(ack(x), false, JSON.stringify(x));
  for (const x of [{ ok: true },
    { status: 'done' }, { data: { ok: true, id: 'a1' } },
    { result: { ok: true, revision: 2 } },
    { data: { result: { ok: true } } }])
    assert.equal(ack(x), true, JSON.stringify(x));
  // 负向标志仍全嵌套 fail-closed
  assert.equal(ack({ ok: true, detail: { simulated: true } }), false);
  assert.equal(ack({ ok: true, history: [{ status: 'pending' }] }), false);
});

test('第八轮 alerts history 行不证明已处理，权威行/ack 绑定才证明', () => {
  const route = '/api/risk-workbench/alerts';
  const body = { action: 'ack', id: 'a1' };
  const hist = writeVerification(route, body,
    { alerts: [], history: [{ id: 'a1', state: 'acked' }] }, { ok: true });
  assert.equal(hist.ok, false);
  assert.equal(hist.bindingRequired, true);
  assert.equal(writeVerification(route, body,
    { alerts: [], audit: [{ id: 'a1', state: 'acked' }] }, { ok: true }).ok, false);
  assert.equal(writeVerification(route, body,
    { alerts: [{ id: 'a1', state: 'acked' }] }, { ok: true }).ok, true);
  assert.equal(writeVerification(route, body,
    { alerts: [] }, { ok: true, id: 'a1' }).ok, true);
});

test('第八轮 paper/receiver/prune history 行不冒充当前权威状态', () => {
  const paper = writeVerification('/api/paper',
    { action: 'toggle', accountId: 'acc1' },
    { paper: { accountId: 'acc1', state: 'running' },
      history: [{ accountId: 'acc1', state: 'stopped' }] },
    { ok: true, state: 'stopped', accountId: 'acc1' });
  assert.equal(paper.ok, false);
  assert.equal(writeVerification('/api/paper',
    { action: 'toggle', accountId: 'acc1' },
    { paper: { accountId: 'acc1', state: 'stopped' } },
    { ok: true, state: 'stopped', accountId: 'acc1' }).ok, true);
  // prune remainingCount 只核权威设备集合，history 设备行不计入
  assert.equal(writeVerification('/api/lock/devices', { action: 'prune' },
    { devices: [{ id: 'd2' }], history: [{ id: 'd1' }, { id: 'd9' }] },
    { ok: true, prunedIds: ['d1'], remainingCount: 1 }).ok, true);
  // receiver enabled 只核权威实体，history 矛盾行不误杀/不证明
  assert.equal(writeVerification('/api/opportunity-radar/receiver',
    { action: 'preferences', prefs: { enabled: true }, enabled: true },
    { receiver: { prefs: { enabled: true }, enabled: true, revision: 5 },
      history: [{ enabled: false }] },
    { ok: true, revision: 2 }).ok, true);
});

test('第八轮 semanticsEntryGate rows/members/history 集合嵌套不绕过', () => {
  for (const k of ['rows', 'members', 'history', 'list', 'alerts', 'holdings']) {
    assert.equal(semanticsEntryGate('T1', { [k]: [{ ok: false, error: 'x' }] }).ok,
      false, k);
    assert.equal(semanticsEntryGate('T1', { [k]: [{ bindingId: 'OTHER', value: 1 }] }).ok,
      false, k);
    assert.equal(semanticsEntryGate('T1', { [k]: [{ status: 'error', value: 1 }] }).ok,
      false, k);
    assert.equal(semanticsEntryGate('T1', { data: { [k]: [{ denied: true }] } }).ok,
      false, k);
  }
});

test('第八轮 semanticsEntryGate 业务行状态不误杀（MD05 stale 率可达）', () => {
  for (const p of [
    { rows: [{ stale: true }, { stale: false }] },
    { members: [{ id: 'm1', name: 'x', status: 'locked' }] },
    { history: [{ id: 'h1', status: 'pending', value: 1 }] },
    { rows: [{ id: 'r1', status: 'pending', value: 1 }] },
  ]) assert.equal(semanticsEntryGate('T1', p).ok, true, JSON.stringify(p));
  assert.equal(dispatchBinding('MD05',
    { rows: [{ stale: true }, { stale: false }] }).output.staleRate, 0.5);
});

test('第八轮 classifyState 数组拒绝/模拟行不报 ok，身份核行', () => {
  assert.equal(classifyState({ data: [{ ok: false, code: '600000' }] }), 'error');
  assert.equal(classifyState({ data: [{ error: 'x', code: '600000' }] }), 'error');
  assert.equal(classifyState({ data: [{ simulated: true, code: '600000' }] }), 'simulated');
  assert.equal(classifyState({ data: [{ provenance: 'demo', code: '600000' }] }), 'simulated');
  assert.equal(classifyState({ data: [{ locked: true }] }), 'permission');
  assert.equal(classifyState({ data: [{ code: '600000' }], expectCode: '000001' }), 'error');
  assert.equal(classifyState({ data: [{ code: '600000' }], expectCode: '600000' }), 'ok');
  assert.equal(classifyState({ data: [{ code: '600000' }] }), 'ok');
  assert.equal(classifyState({ data: [] }), 'empty');
});

test('第八轮 extractRows 数组拒绝/模拟行不可用', () => {
  assert.deepEqual(extractRows([{ ok: false, code: '600000' }]), []);
  assert.deepEqual(extractRows([{ simulated: true, code: '600000' }]), []);
  assert.deepEqual(extractRows([{ code: '600000' }]), [{ code: '600000' }]);
});

test('第八轮 boards 视图模拟不透传', () => {
  const m = marketOverview(
    { simulated: true, dashboard: { indices: [{ name: 'x' }], mood: 'up' } }, null);
  assert.equal(m.state, 'simulated');
  assert.deepEqual(m.indices, []);
  assert.equal(m.mood, null);
  const a = analyzeView({ simulated: true, code: '600000', price: 10 },
    { code: '600000' });
  assert.equal(a.state, 'simulated');
  assert.equal(a.price, null);
  const sess = createSearchSession();
  sess.begin('600000');
  assert.equal(sess.select({ simulated: true, code: '600000', name: 'x' }).code, null);
  assert.equal(marketOverview({ dashboard: { indices: [{ name: 'x' }], mood: 'up' } },
    null).state, 'ok');
});

test('第八轮 shell 视图模拟标 simulated 不计 0 不透传', () => {
  const route = poolBoard({ '/api/quant-picks':
    { simulated: true, rows: [{ code: '600000' }] } }).find((p) => p.id === 'quant');
  assert.equal(route.state, 'simulated');
  assert.equal(route.rows, null);
  assert.equal(route.count, null);
  const ranked = poolBoard({ '/api/state':
    { simulated: true, dashboard: { rows: [{ code: '600000' }] } } })[0];
  assert.equal(ranked.state, 'simulated');
  assert.equal(ranked.count, null);
  const ev = evidenceBoard({ '/api/v6/matches':
    { simulated: true, rows: [{ code: '600000', pattern: 'N字反转' }] } }, 'view');
  assert.equal(ev.patterns[0].state, 'simulated');
  assert.deepEqual(ev.patterns[0].rows, []);
  const lv = listView([{ simulated: true, code: '600000' }]);
  assert.equal(lv.state, 'simulated');
  assert.deepEqual(lv.rows, []);
  assert.equal(listView([{ code: '600000' }]).total, 1);
});

test('第八轮 stock 视图模拟不透传', () => {
  const b = boardShell('radar', { simulated: true, rows: [{ code: '600000' }] });
  assert.equal(b.state, 'simulated');
  assert.deepEqual(b.rows, []);
  assert.equal(boardShell('radar', [{ simulated: true, code: '600000' }]).state,
    'simulated');
  assert.equal(boardShell('paper', { simulated: true, rows: [{ code: '600000' }] }).state,
    'simulated');
  assert.equal(boardShell('radar', { rows: [{ code: '600000' }] }).state, 'ready');
  assert.deepEqual(hitReasons({ simulated: true, pattern: 'x', reason: 'y' }), []);
  const k = aggregateKline([{ date: '2026-01-05', open: 1, high: 2, low: 1,
    close: 2, simulated: true }], 'day');
  assert.deepEqual(k.rows, []);
  assert.equal(k.skipped, 1);
});

const claimFile = (dir, key) => join(dir,
  createHash('sha256').update(String(key).normalize('NFC')).digest('hex') + '.claim');

test('第八轮 atomic 陈旧互斥锁回收无 grave/lockdir 泄漏', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fayo-claim19-'));
  try {
    const lockDir = claimFile(dir, 'k-stale') + '.lockdir';
    await mkdir(lockDir, { recursive: true });
    await writeFile(join(lockDir, 'owner'), 'dead-holder');
    const old = new Date(Date.now() - 60_000);
    await utimes(lockDir, old, old);
    const store = createAtomicClaimStore({ dir, mutexStaleMs: 500, mutexWaitMs: 3000 });
    const held = await store.claim('k-stale');
    assert.equal(held.ok, true);
    assert.equal(await held.release(), true);
    const left = await readdir(dir);
    assert.deepEqual(left.filter((f) => f.includes('lockdir') || f.includes('grave')), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('第八轮 atomic 新鲜互斥锁不被立即偷走，陈旧后才回收', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fayo-claim19-'));
  try {
    const lockDir = claimFile(dir, 'k-fresh') + '.lockdir';
    await mkdir(lockDir, { recursive: true });
    await writeFile(join(lockDir, 'owner'), 'live-holder');
    const store = createAtomicClaimStore({ dir, mutexStaleMs: 400, mutexWaitMs: 5000 });
    const t0 = Date.now();
    const held = await store.claim('k-fresh');
    assert.equal(held.ok, true);
    assert.ok(Date.now() - t0 >= 350, '新鲜锁须等到陈旧阈值才回收');
    await held.release();
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('第八轮 atomic 并发回收过期占位恰一胜者且 gen 只推进一次', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'fayo-claim19-'));
  try {
    let nowMs = Date.now();
    const mk = () => createAtomicClaimStore({ dir, ttlMs: 1000, now: () => nowMs });
    const first = await mk().claim('k-race');
    assert.equal(first.ok, true);
    nowMs += 2000; // 过期
    const results = await Promise.all(
      Array.from({ length: 8 }, () => mk().claim('k-race')));
    const winners = results.filter((r) => r.ok);
    assert.equal(winners.length, 1);
    assert.equal(winners[0].gen, first.gen + 1);
    await winners[0].release();
    const left = await readdir(dir);
    assert.deepEqual(left.filter((f) => f.includes('lockdir') || f.includes('grave')), []);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('第八轮 atomic 互斥参数越界构造期拒绝', () => {
  assert.throws(() => createAtomicClaimStore({ dir: '/tmp/x', mutexStaleMs: 10 }),
    /mutexStaleMs/);
  assert.throws(() => createAtomicClaimStore({ dir: '/tmp/x', mutexWaitMs: 10 }),
    /mutexWaitMs/);
});

const sinaLine = (code, date = '2026-12-18') =>
  `hq_str_${code}="${['n', '10', '10', '10.5', '11', '9', '0', '0', '100', '1000',
    ...Array(20).fill('0'), date, '10:00:00'].join(',')}";`;
const gbk = (text) => new TextEncoder().encode(text);

test('第八轮 fetchSina body 慢滴超时（arrayBuffer 与流式两路）', async () => {
  const slowBuf = await fetchSinaQuotes(['sh600000'], { timeoutMs: 60,
    fetchImpl: async () => ({ ok: true, status: 200,
      arrayBuffer: () => new Promise(() => {}) }) });
  assert.equal(slowBuf.status, 'error');
  assert.equal(slowBuf.error, 'timeout');
  let reads = 0;
  const slowStream = await fetchSinaQuotes(['sh600000'], { timeoutMs: 60,
    fetchImpl: async () => ({ ok: true, status: 200,
      headers: { get: () => null },
      body: { getReader: () => ({
        read: async () => (++reads === 1
          ? { done: false, value: gbk(sinaLine('sh600000')) }
          : new Promise(() => {})),
        cancel: async () => {},
      }) } }) });
  assert.equal(slowStream.status, 'error');
  assert.equal(slowStream.error, 'timeout');
});

test('第八轮 fetchSina body 大小上限三路拒绝不解析', async () => {
  const big = 'x'.repeat(5000);
  const declared = await fetchSinaQuotes(['sh600000'], { maxBodyBytes: 1024,
    fetchImpl: async () => ({ ok: true, status: 200,
      headers: { get: (k) => (k === 'content-length' ? '999999' : null) },
      arrayBuffer: async () => gbk(big).buffer }) });
  assert.equal(declared.error, 'response-too-large');
  const whole = await fetchSinaQuotes(['sh600000'], { maxBodyBytes: 1024,
    fetchImpl: async () => ({ ok: true, status: 200,
      arrayBuffer: async () => gbk(big).buffer }) });
  assert.equal(whole.error, 'response-too-large');
  let cancelled = false;
  const chunks = [gbk('x'.repeat(800)), gbk('x'.repeat(800))];
  const streamed = await fetchSinaQuotes(['sh600000'], { maxBodyBytes: 1024,
    fetchImpl: async () => ({ ok: true, status: 200,
      headers: { get: () => null },
      body: { getReader: () => ({
        read: async () => (chunks.length
          ? { done: false, value: chunks.shift() } : { done: true }),
        cancel: async () => { cancelled = true; },
      }) } }) });
  assert.equal(streamed.error, 'response-too-large');
  assert.equal(cancelled, true);
});

test('第八轮 fetchSina 正常流式 body 仍 ok、无 body 如实 error', async () => {
  const chunks = [gbk(sinaLine('sh600000'))];
  const ok = await fetchSinaQuotes(['sh600000'], { expectedDate: '2026-12-18',
    fetchImpl: async () => ({ ok: true, status: 200,
      headers: { get: () => null },
      body: { getReader: () => ({
        read: async () => (chunks.length
          ? { done: false, value: chunks.shift() } : { done: true }),
        cancel: async () => {},
      }) } }) });
  assert.equal(ok.status, 'ok');
  const noBody = await fetchSinaQuotes(['sh600000'],
    { fetchImpl: async () => ({ ok: true, status: 200 }) });
  assert.equal(noBody.status, 'error');
  assert.equal(noBody.error, 'response-body-unreadable');
});
