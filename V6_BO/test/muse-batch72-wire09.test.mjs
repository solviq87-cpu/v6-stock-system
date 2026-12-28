// muse-batch72-wire09.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';

import {
  PRE_POST_STATES,
  hashWriteScope,
  normalizeExecutorOutcome,
  createGuardedWriteExecutor
} from '../public/nova/muse-batch72-wire09.mjs';

const HOUR = 60 * 60 * 1000;

function key(number) {
  return `00000000-0000-4000-8000-${String(number).padStart(12, '0')}`;
}

function baseArgs(overrides = {}) {
  return {
    actor: 'user-1',
    route: '/internal/write',
    role: 'editor',
    body: { title: '测试', value: 1 },
    confirmed: true,
    writeEnabled: true,
    ...overrides
  };
}

function createKeyGenerator(start = 1) {
  let current = start;
  return () => key(current++);
}

// guard storage 适配器契约 {load():string|null, save(string)}
class MemoryStorage {
  constructor() { this.value = null; }
  load() { return this.value; }
  save(value) { this.value = String(value); }
  dump() { return this.value ?? ''; }
}

test('PRE_POST_STATES 包含前置拒绝状态', () => {
  assert.ok(Object.isFrozen(PRE_POST_STATES));
  assert.ok(PRE_POST_STATES.includes('invalid'));
  assert.ok(PRE_POST_STATES.includes('duplicate-in-flight'));
  assert.ok(PRE_POST_STATES.includes('capacity'));
});

test('无 executor、写入禁用和未确认均不创建 guard 条目', async () => {
  let calls = 0;

  const noExecutor = createGuardedWriteExecutor({
    generateKey: createKeyGenerator()
  });

  const noExecutorResult = await noExecutor.execute(baseArgs());
  assert.equal(noExecutorResult.state, 'disabled');
  assert.match(noExecutorResult.reason, /离线|未注入/);
  assert.equal(noExecutor.guard.size(), 0);

  const adapter = createGuardedWriteExecutor({
    generateKey: createKeyGenerator(),
    executor: async () => {
      calls++;
      return { ok: true, state: 'done' };
    }
  });

  const disabled = await adapter.execute(baseArgs({
    writeEnabled: false
  }));
  assert.equal(disabled.state, 'disabled');

  const unconfirmed = await adapter.execute(baseArgs({
    confirmed: false
  }));
  assert.equal(unconfirmed.state, 'needs-confirm');

  assert.equal(calls, 0);
  assert.equal(adapter.guard.size(), 0);
});

test('非普通 body 无法守卫时拒绝调用 executor', async () => {
  let calls = 0;
  const adapter = createGuardedWriteExecutor({
    generateKey: createKeyGenerator(),
    executor: async () => {
      calls++;
      return { ok: true, state: 'done' };
    }
  });

  const result = await adapter.execute(baseArgs({ body: null }));

  assert.equal(result.state, 'invalid');
  assert.equal(result.notApplied, true);
  assert.equal(calls, 0);
  assert.equal(adapter.guard.size(), 0);
});

test('unknown 后禁止换键，同键探查成功后允许新键', async () => {
  let calls = 0;
  const firstKey = key(101);
  const differentKey = key(102);
  const finalKey = key(103);

  const adapter = createGuardedWriteExecutor({
    executor: async ({ body }) => {
      calls++;
      if (calls === 1) {
        return {
          ok: false,
          state: 'error-unknown',
          idempotencyKey: body.idempotencyKey
        };
      }
      return {
        ok: true,
        state: 'done',
        idempotencyKey: body.idempotencyKey
      };
    }
  });

  const first = await adapter.execute(baseArgs({
    body: {
      title: '测试',
      value: 1,
      idempotencyKey: firstKey
    }
  }));

  assert.equal(first.state, 'error-unknown');
  assert.equal(first.idempotencyKey, firstKey);
  assert.equal(first.guard.quarantine, true);

  const changed = await adapter.execute(baseArgs({
    body: {
      title: '测试',
      value: 1,
      idempotencyKey: differentKey
    }
  }));

  assert.equal(changed.state, 'unknown-quarantine');
  assert.equal(changed.idempotencyKey, firstKey);
  assert.equal(changed.quarantine, true);
  assert.equal(changed.allowNewKey, false);
  assert.equal(calls, 1);

  const probe = await adapter.execute(baseArgs());
  assert.equal(probe.ok, true);
  assert.equal(probe.state, 'done');
  assert.equal(probe.idempotencyKey, firstKey);
  assert.equal(probe.guard.beginState, 'same-key-probe');
  assert.equal(probe.guard.quarantine, false);
  assert.equal(calls, 2);

  const afterRelease = await adapter.execute(baseArgs({
    body: {
      title: '测试',
      value: 1,
      idempotencyKey: finalKey
    }
  }));

  assert.equal(afterRelease.ok, true);
  assert.equal(afterRelease.idempotencyKey, finalKey);
  assert.equal(calls, 3);
});

test('done 和 POST 前 invalid 释放，rejected 按 notApplied 决定隔离', async () => {
  const states = [
    { ok: true, state: 'done' },
    { ok: false, state: 'invalid' },
    { ok: false, state: 'rejected' },
    { ok: false, state: 'rejected', notApplied: true },
    { ok: true, state: 'done' }
  ];

  let calls = 0;
  const adapter = createGuardedWriteExecutor({
    executor: async ({ body }) => ({
      ...states[calls++],
      idempotencyKey: body.idempotencyKey
    })
  });

  const done = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(201) }
  }));
  assert.equal(done.guard.kind, 'success');
  assert.equal(done.guard.allowNewKey, true);

  const invalid = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(202) }
  }));
  assert.equal(invalid.state, 'invalid');
  assert.equal(invalid.guard.allowNewKey, true);

  const rejected = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(203) }
  }));
  assert.equal(rejected.state, 'rejected');
  assert.equal(rejected.guard.quarantine, true);

  const blocked = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(204) }
  }));
  assert.equal(blocked.state, 'unknown-quarantine');
  assert.equal(calls, 3);

  const releasedByProbe = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(203) }
  }));
  assert.equal(releasedByProbe.state, 'rejected');
  assert.equal(releasedByProbe.notApplied, true);
  assert.equal(releasedByProbe.guard.allowNewKey, true);

  const finalWrite = await adapter.execute(baseArgs({
    body: { value: 1, idempotencyKey: key(205) }
  }));
  assert.equal(finalWrite.ok, true);
  assert.equal(calls, 5);
});

test('并发时第二次 execute 被 duplicate-in-flight 拒绝', async () => {
  let calls = 0;
  let release;

  const pending = new Promise(resolve => {
    release = resolve;
  });

  const adapter = createGuardedWriteExecutor({
    generateKey: createKeyGenerator(301),
    executor: async ({ body }) => {
      calls++;
      await pending;
      return {
        ok: true,
        state: 'done',
        idempotencyKey: body.idempotencyKey
      };
    }
  });

  const firstPromise = adapter.execute(baseArgs());
  await new Promise(resolve => setImmediate(resolve));

  const second = await adapter.execute(baseArgs());

  assert.equal(second.state, 'duplicate-in-flight');
  assert.equal(second.allowNewKey, false);
  assert.equal(calls, 1);

  release();
  const first = await firstPromise;

  assert.equal(first.ok, true);
  assert.equal(first.state, 'done');
  assert.equal(calls, 1);
});

test('proof 六级映射且忽略伪造可信字段', () => {
  const expected = new Map([
    ['simulated', 'simulated'],
    ['isolated', 'isolated'],
    ['local', 'local'],
    ['frontend', 'frontend-readback'],
    ['server', 'server-recorded'],
    ['unknown-channel', 'none']
  ]);

  for (const [channel, proof] of expected) {
    const normalized = normalizeExecutorOutcome(
      {
        ok: true,
        state: 'verified',
        durability: 'store-confirmed'
      },
      { channel, posted: true }
    );

    assert.equal(normalized.proof, proof);
    assert.equal(normalized.trusted, false);
  }

  const forged = normalizeExecutorOutcome(
    {
      ok: true,
      state: 'verified',
      durability: 'store-confirmed',
      proof: 'server-recorded',
      trusted: true,
      countsAsReal: true
    },
    { channel: 'frontend', posted: true }
  );

  assert.equal(forged.proof, 'frontend-readback');
  assert.equal(forged.trusted, false);
  assert.equal(forged.countsAsReal, false);

  const real = normalizeExecutorOutcome(
    {
      ok: true,
      state: 'verified',
      durability: 'store-confirmed'
    },
    { channel: 'server', posted: true }
  );
  assert.equal(real.countsAsReal, true);

  const serverDone = normalizeExecutorOutcome(
    {
      ok: true,
      state: 'done',
      durability: 'store-confirmed'
    },
    { channel: 'server', posted: true }
  );
  assert.equal(serverDone.countsAsReal, false);

  const weakDurability = normalizeExecutorOutcome(
    {
      ok: true,
      state: 'verified',
      durability: 'memory'
    },
    { channel: 'server', posted: true }
  );
  assert.equal(weakDurability.countsAsReal, false);
});

test('适配器 channel 配置覆盖 executor 自报 proof', async () => {
  const adapter = createGuardedWriteExecutor({
    channel: 'frontend',
    generateKey: createKeyGenerator(401),
    executor: async ({ body }) => ({
      ok: true,
      state: 'done',
      idempotencyKey: body.idempotencyKey,
      proof: 'server-recorded',
      trusted: true,
      countsAsReal: true
    })
  });

  const result = await adapter.execute(baseArgs());

  assert.equal(adapter.channel, 'frontend');
  assert.equal(result.proof, 'frontend-readback');
  assert.equal(result.trusted, false);
  assert.equal(result.countsAsReal, false);
});

test('executor 返回异键时覆写为 error-unknown 并隔离', async () => {
  let calls = 0;
  const expectedKey = key(501);

  const adapter = createGuardedWriteExecutor({
    executor: async () => {
      calls++;
      return {
        ok: true,
        state: 'done',
        idempotencyKey: key(999),
        result: { retained: true }
      };
    }
  });

  const result = await adapter.execute(baseArgs({
    body: { value: 5, idempotencyKey: expectedKey }
  }));

  assert.equal(result.ok, false);
  assert.equal(result.state, 'error-unknown');
  assert.match(result.reason, /幂等键不一致/);
  assert.deepEqual(result.result, { retained: true });
  assert.equal(result.idempotencyKey, expectedKey);
  assert.equal(result.guard.quarantine, true);

  const blocked = await adapter.execute(baseArgs({
    body: { value: 5, idempotencyKey: key(502) }
  }));

  assert.equal(blocked.state, 'unknown-quarantine');
  assert.equal(calls, 1);
});

test('服务端 ttlMs=48h 时延长 guard deadline', async () => {
  const startedAt = 1_700_000_000_000;
  let currentTime = startedAt;

  const adapter = createGuardedWriteExecutor({
    now: () => currentTime,
    generateKey: createKeyGenerator(601),
    executor: async ({ body }) => ({
      ok: false,
      state: 'error-unknown',
      idempotencyKey: body.idempotencyKey,
      result: {
        ttlMs: 48 * HOUR
      }
    })
  });

  const result = await adapter.execute(baseArgs());

  assert.equal(result.guard.quarantine, true);
  assert.ok(result.guard.deadline >= startedAt + 48 * HOUR);
});

test('hashWriteScope 规范化键序并忽略 idempotencyKey', async () => {
  const first = await hashWriteScope({
    actor: 'actor-a',
    route: '/secret/write-route',
    body: {
      alpha: 1,
      beta: {
        x: true,
        y: 'value'
      },
      idempotencyKey: key(701)
    }
  });

  const reordered = await hashWriteScope({
    actor: 'actor-a',
    route: '/secret/write-route',
    body: {
      idempotencyKey: key(702),
      beta: {
        y: 'value',
        x: true
      },
      alpha: 1
    }
  });

  const changed = await hashWriteScope({
    actor: 'actor-a',
    route: '/secret/write-route',
    body: {
      alpha: 2,
      beta: {
        x: true,
        y: 'value'
      }
    }
  });

  assert.match(first, /^[0-9a-f]{64}$/);
  assert.equal(first, reordered);
  assert.notEqual(first, changed);
});

test('storage 持久化内容不包含 route 明文', async () => {
  const storage = new MemoryStorage();
  const route = '/highly-sensitive/plaintext-route';

  const adapter = createGuardedWriteExecutor({
    storage,
    generateKey: createKeyGenerator(801),
    executor: async ({ body }) => ({
      ok: false,
      state: 'error-unknown',
      idempotencyKey: body.idempotencyKey
    })
  });

  const result = await adapter.execute(baseArgs({ route }));

  assert.equal(result.guard.quarantine, true);
  assert.ok(storage.dump().length > 2);
  assert.equal(storage.dump().includes(route), false);
  assert.equal(storage.dump().includes('highly-sensitive'), false);
});

test('调用方 body 不被写入或改写', async () => {
  const body = {
    title: '原始值',
    nested: { stable: true }
  };
  const snapshot = structuredClone(body);
  let receivedBody;

  const adapter = createGuardedWriteExecutor({
    generateKey: createKeyGenerator(901),
    executor: async ({ body: executorBody }) => {
      receivedBody = executorBody;
      return {
        ok: true,
        state: 'done',
        idempotencyKey: executorBody.idempotencyKey
      };
    }
  });

  const result = await adapter.execute(baseArgs({ body }));

  assert.deepEqual(body, snapshot);
  assert.equal(Object.hasOwn(body, 'idempotencyKey'), false);
  assert.notEqual(receivedBody, body);
  assert.equal(receivedBody.idempotencyKey, result.idempotencyKey);
});

// —— Muse 审查补测：begin 拒绝归一 / conflict 禁探查 / 嵌套伪造剥除
test('conflict 隔离禁止同键探查与换键，executor 不再调用', async () => {
  let calls = 0;
  const adapter = createGuardedWriteExecutor({
    channel: 'isolated',
    generateKey: createKeyGenerator(1001),
    executor: async ({ body }) => { calls++;
      return { ok: false, state: 'conflict',
        idempotencyKey: body.idempotencyKey }; }
  });
  const r1 = await adapter.execute(baseArgs());
  assert.equal(r1.guard.quarantine, true);
  assert.equal(r1.allowSameKeyProbe, false);
  const r2 = await adapter.execute(baseArgs()); // 同键探查亦拒
  assert.equal(r2.state, 'unknown-quarantine');
  assert.equal(r2.allowSameKeyProbe, false);
  assert.equal(r2.allowNewKey, false);
  assert.equal(r2.proof, 'isolated'); // begin 拒绝沿用配置 channel
  assert.equal(r2.classification.kind, 'unknown');
  assert.equal(calls, 1);
});

test('readback-failed 无法区分 POST 前后按 unknown 隔离；嵌套伪造字段剥除', async () => {
  const adapter = createGuardedWriteExecutor({
    generateKey: createKeyGenerator(1101),
    executor: async ({ body }) => ({ ok: false,
      state: 'readback-failed', idempotencyKey: body.idempotencyKey,
      proof: 'server-recorded', trusted: true, countsAsReal: true,
      result: { proof: 'server-recorded', trusted: true,
        countsAsReal: true, durability: 'store-confirmed' } })
  });
  const r = await adapter.execute(baseArgs());
  assert.equal(r.guard.quarantine, true);
  assert.equal(r.allowNewKey, false);
  assert.equal(r.proof, 'frontend-readback');
  assert.equal(r.countsAsReal, false);
  assert.equal(r.trusted, false);
  assert.equal('proof' in r.result, false);
  assert.equal('countsAsReal' in r.result, false);
});
