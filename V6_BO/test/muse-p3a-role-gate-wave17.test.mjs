// 326 波次17 C5b sensitive15 定性专项（2026-12-19）。
// 覆盖：声明键归一化同判（变体藏异角色/串项）、敏感/身份键
// 只报键名不回显、C5b 15 条定性表与 p3a58 编号集对账、严格门
// 深层扫描。全部隔离口径：不转完整、不计签收、身份未验证。
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkP3aClaims, p3aRoleGate, C5B_SENSITIVE15_IDS,
  C5B_CLASSIFICATION, classifyC5bSensitive, sensitive15Gate }
  from '../public/nova/muse-p3a-role-gate.mjs';
import { P3A58_SENSITIVE15_IDS, P3A58_FIELD }
  from '../public/nova/muse-p3a58-sensitive-isolated.mjs';

test('W17-1 C5b 定性表 15 条与 p3a58 编号/字段逐条对账', () => {
  assert.equal(C5B_SENSITIVE15_IDS.length, 15);
  assert.equal(new Set(C5B_SENSITIVE15_IDS).size, 15);
  assert.deepEqual([...C5B_SENSITIVE15_IDS].sort(),
    [...P3A58_SENSITIVE15_IDS].sort());
  for (const id of C5B_SENSITIVE15_IDS) {
    const row = classifyC5bSensitive(id);
    assert.equal(row.id, id);
    assert.equal(row.field, P3A58_FIELD[id], id);
    assert.equal(row.adjudication, 'pending', id);
    assert.equal(row.proof, 'isolated', id);
    assert.equal(row.countsAsReal, false, id);
    assert.equal(row.realPost, false, id);
    assert.equal(row.signoffDelta, 0, id);
    for (const p of ['server-session-identity-source',
      'backend-persistence-contract', 'real-write-authorization'])
      assert.ok(row.pending.includes(p), `${id}:${p}`);
  }
  // 四组身份范围如实区分，配置组未决不冒充 owner-only
  assert.equal(C5B_CLASSIFICATION.FN078.identityScope,
    'actor-scoped-self-asserted');
  assert.equal(C5B_CLASSIFICATION.FD054.identityScope,
    'owner-only-self-asserted-binding');
  assert.equal(C5B_CLASSIFICATION.FD088.identityScope,
    'issuer-redeemer-same-actor-self-asserted');
  assert.equal(C5B_CLASSIFICATION.FD264.identityScope,
    'any-actor-unresolved');
  assert.ok(C5B_CLASSIFICATION.FD264.pending
    .includes('config-writer-identity-scope'));
  assert.equal(classifyC5bSensitive('FD999'), null);
  assert.equal(classifyC5bSensitive(null), null);
  assert.equal(classifyC5bSensitive(' fd054 ').id, 'FD054');
});

test('W17-2 声明键变体同判：异角色/串项藏不住', () => {
  for (const opts of [
    { role: 'edit', ROLE: 'view' },
    { role: 'edit', rOlE: 'view' },
    { role: 'edit', user_role: 'view' },
    { role: 'edit', ' role': 'view' },
    { role: 'edit', 'x-role': 'view' },
    { role: 'edit', data: { User_Role: 'view' } },
    { role: 'edit', SESSION: { role: 'view' } },
  ]) assert.equal(p3aRoleGate(opts, 'FD054').ok, false,
    JSON.stringify(Object.keys(opts)));
  for (const opts of [
    { role: 'edit', Id: 'FD999' },
    { role: 'edit', 'task-id': 'FD999' },
    { role: 'edit', data: { case_id: 'FD999' } },
  ]) assert.equal(p3aRoleGate(opts, 'FD054').ok, false);
  // 同编号变体键放行；Symbol 隐藏声明不满足门
  assert.equal(p3aRoleGate({ role: 'edit', ID: 'fd054' },
    'FD054').ok, true);
  assert.equal(p3aRoleGate({ [Symbol('role')]: 'edit' },
    'FD054').ok, false);
  assert.equal(p3aRoleGate({ role: 'edit',
    [Symbol('role')]: 'view' }, 'FD054').ok, false);
  // 原型链变体键继承声明同判
  const inherited = Object.create({ ROLE: 'view' });
  inherited.role = 'edit';
  assert.equal(p3aRoleGate(inherited, 'FD054').ok, false);
});

test('W17-3 敏感/身份键只报规范键名，值永不回显', () => {
  const marker = 'W17-SECRET-MARKER';
  const r = p3aRoleGate({ role: 'edit', token: marker,
    'API-Key': marker, userId: marker,
    data: { sessionId: marker } }, 'FD054');
  assert.equal(r.ok, true); // 通用门登记不拒绝（兼容既有调用）
  assert.deepEqual(r.sensitiveKeysPresent,
    ['apikey', 'sessionid', 'token']);
  assert.deepEqual(r.identityKeysPresent, ['userid']);
  assert.equal(r.identityVerified, false);
  assert.equal(r.identitySource, 'self-asserted-role');
  assert.ok(!JSON.stringify(r).includes(marker));
  // 访问器敏感键不触发 getter、fail-closed
  let touched = false;
  const evil = { role: 'edit',
    get token() { touched = true; return marker; } };
  assert.equal(p3aRoleGate(evil, 'FD054').ok, false);
  assert.equal(touched, false);
});

test('W17-4 C5b 严格门：15 条正例 + 深层反例全拒', () => {
  for (const id of C5B_SENSITIVE15_IDS) {
    const r = sensitive15Gate(id, { role: 'edit' });
    assert.equal(r.ok, true, id);
    assert.equal(r.identityVerified, false, id);
    assert.equal(r.classification.adjudication, 'pending', id);
    assert.equal(r.signoffDelta, 0, id);
    assert.equal(r.calls, 0, id);
  }
  const marker = 'W17-SECRET-MARKER';
  const bad = [
    { role: 'edit', nested: { role: 'view' } },
    { role: 'edit', nested: { id: 'FD999' } },
    { role: 'edit', items: [{ role: 'view' }] },
    { role: 'edit', token: marker },
    { role: 'edit', deep: { deeper: { password: marker } } },
    { role: 'edit', userId: 'someone' },
    { role: 'edit', nested: { actor_id: 'someone' } },
    { role: 'view' },
    {},
    null,
  ];
  for (const opts of bad) {
    const r = sensitive15Gate('FD054', opts);
    assert.equal(r.ok, false, JSON.stringify(opts)?.slice(0, 60));
    assert.ok(!JSON.stringify(r).includes(marker));
  }
  assert.equal(sensitive15Gate('FD999', { role: 'edit' }).state,
    'not-c5b-sensitive15');
  // 循环结构不死循环、深层声明仍判
  const cyc = { role: 'edit' };
  cyc.self = cyc;
  assert.equal(sensitive15Gate('FD054', cyc).ok, true);
  const cycBad = { role: 'edit', nested: { role: 'view' } };
  cycBad.self = cycBad;
  assert.equal(sensitive15Gate('FD054', cycBad).ok, false);
});

test('W17-5 通用门兼容：ignoreRole/汇总入口/拒绝信封不回归', () => {
  const sync = checkP3aClaims({ payload: { role: 'view' },
    id: 'FD054', requireRole: false, ignoreRole: true });
  assert.equal(sync.ok, true);
  assert.equal(sync.identityVerified, false);
  // 汇总入口夹带单条 id 变体键仍串项拒绝
  assert.equal(checkP3aClaims({ opts: { role: 'edit',
    taskId: 'FD054' }, id: null, requireRole: true }).ok, false);
  assert.equal(checkP3aClaims(null).ok, false);
});
