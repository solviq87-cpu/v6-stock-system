import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeishuNotifyChain, createFeishuMemoryStorage }
  from '../public/nova/muse-distill14-feishu-notify.mjs';
import { feishuCardInputs1218 }
  from '../public/nova/muse-distill14-feishu-reconcile.mjs';
import { sha256Hex } from '../public/nova/muse-p3bc21-authority.mjs';

const NOW = () => '2026-12-19T22:50:00+08:00';
const inputs = feishuCardInputs1218();
const KEY = 'fayo-feishu-notify-queue-v1';
const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : v && typeof v === 'object' ? `{${Object.keys(v).sort()
      .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`
  : JSON.stringify(v) ?? 'undefined';

test('队列持久化+去重跨重启: 恢复条目恒not_sent/同卡不重复入队/序号续接', () => {
  const storage = createFeishuMemoryStorage();
  const a = createFeishuNotifyChain({ nowFn: NOW, storage });
  const q = a.enqueue({ card: inputs.daily_review, code: '600000' });
  assert.equal(q.state, 'queued');
  assert.equal(q.persisted, true);
  assert.equal(q.receipt.state, 'not_sent');
  const held = a.enqueue({ card: inputs.position_risk });
  assert.equal(held.state, 'held');
  assert.equal(held.persisted, true);
  assert.equal(a.status().persistence, 'injected-storage');
  assert.equal(a.status().persisted, true);
  assert.equal(a.status().sent, 0);

  // 重启: 新实例同 storage 恢复队列与去重集
  const b = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.equal(b.status().queued, 1);
  assert.equal(b.status().held, 1);
  assert.equal(b.list().length, 2);
  for (const e of b.list()) {
    assert.equal(e.persisted, true);
    assert.equal(e.delivery.state, 'not_sent');
    assert.equal(e.receipt.state, 'not_sent');
    assert.equal(e.receipt.sentAt, null);
    assert.equal(e.receipt.gatewayAccepted, false);
    assert.equal(e.countsAsReal, false);
  }
  const dup = b.enqueue({ card: inputs.daily_review, code: '600000' });
  assert.equal(dup.duplicate, true); // 跨重启去重, 不重复入队
  assert.equal(dup.id, q.id);
  assert.equal(b.list().length, 2);
  // 偏好变化也不绕过去重生成 suppressed
  const dup2 = b.enqueue({ card: inputs.daily_review,
    preferences: { mutedCardTypes: ['daily_review'] } });
  assert.equal(dup2.duplicate, true);
  assert.equal(b.status().suppressed, 0);
  // 新卡序号续接不撞 id
  const q2 = b.enqueue({ card: inputs.market_risk });
  if (q2.state === 'queued' || q2.state === 'held')
    assert.equal(q2.id, 'feishu-local-3');
  const d = b.attemptDispatch({ sender: () => { throw new Error('x'); } });
  assert.equal(d.state, 'not_sent');
  assert.equal(d.sent, 0);
});

test('日志篡改/造假已发送回执 fail-closed: corrupt拒绝入队不清空原日志', () => {
  const storage = createFeishuMemoryStorage();
  const a = createFeishuNotifyChain({ nowFn: NOW, storage });
  a.enqueue({ card: inputs.daily_review });
  const raw0 = storage.getItem(KEY);

  // 篡改内容不改哈希
  const doc1 = JSON.parse(raw0);
  doc1.entries[0].entry.receipt.state = 'confirmed';
  storage.setItem(KEY, JSON.stringify(doc1));
  const b = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.match(b.status().corrupt, /journal-chain-invalid/);
  assert.equal(b.list().length, 0);
  const r = b.enqueue({ card: inputs.daily_review });
  assert.equal(r.state, 'rejected');
  assert.match(r.reason, /queue-journal-corrupt/);
  assert.equal(r.receipt.state, 'not_sent');
  assert.equal(storage.getItem(KEY), JSON.stringify(doc1)); // 不覆盖

  // 攻击者重算哈希造假已发送: 语义校验仍拒绝
  const doc2 = JSON.parse(raw0);
  const rec = doc2.entries[0];
  rec.entry.receipt.state = 'confirmed';
  rec.entry.receipt.sentAt = '2026-12-19T22:51:00+08:00';
  rec.entry.receipt.gatewayAccepted = true;
  const { hash, ...rest } = rec;
  rec.hash = sha256Hex(canon(rest));
  storage.setItem(KEY, JSON.stringify(doc2));
  const c = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.match(c.status().corrupt, /journal-chain-invalid/);
  assert.equal(c.status().sent, 0);
  assert.equal(c.enqueue({ card: inputs.daily_review }).state, 'rejected');

  // 非 JSON 日志同样 corrupt 不静默清空
  storage.setItem(KEY, 'not-json{');
  const d = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.equal(d.status().corrupt, 'journal-not-json');
  assert.equal(storage.getItem(KEY), 'not-json{');
});

test('写失败不入队不报persisted; 双实例分歧拒绝覆盖; 满额不淘汰去重键', () => {
  const failing = { getItem: () => null,
    setItem: () => { throw new Error('quota'); } };
  const a = createFeishuNotifyChain({ nowFn: NOW, storage: failing });
  const r = a.enqueue({ card: inputs.daily_review });
  assert.equal(r.state, 'rejected');
  assert.equal(r.reason, 'storage-write-failed');
  assert.equal(r.persisted, false);
  assert.equal(a.list().length, 0);
  assert.equal(a.status().queued, 0);

  const storage = createFeishuMemoryStorage();
  const x = createFeishuNotifyChain({ nowFn: NOW, storage });
  const y = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.equal(x.enqueue({ card: inputs.daily_review }).state, 'queued');
  const div = y.enqueue({ card: inputs.position_risk });
  assert.equal(div.state, 'rejected');
  assert.equal(div.reason, 'storage-diverged'); // 不覆盖 x 的去重键
  const z = createFeishuNotifyChain({ nowFn: NOW, storage });
  assert.equal(z.enqueue({ card: inputs.daily_review }).duplicate, true);

  const s2 = createFeishuMemoryStorage();
  const capped = createFeishuNotifyChain({ nowFn: NOW, storage: s2,
    maxEntries: 1 });
  assert.equal(capped.enqueue({ card: inputs.daily_review }).state,
    'queued');
  const full = capped.enqueue({ card: inputs.position_risk });
  assert.equal(full.state, 'rejected');
  assert.equal(full.reason, 'queue-full');
  // 满额后原去重键仍在
  assert.equal(capped.enqueue({ card: inputs.daily_review }).duplicate,
    true);

  assert.throws(() => createFeishuNotifyChain({ storage: {} }),
    /storage-adapter-invalid/);
  // 未注入 storage 保持旧口径 memory-only
  const mem = createFeishuNotifyChain({ nowFn: NOW });
  assert.equal(mem.enqueue({ card: inputs.daily_review }).persisted,
    false);
  assert.equal(mem.status().persistence, 'memory-only');
});
