// 08 持久化闭环：账本26 日志落盘/重启重放/毒化反例。
// 隔离合成行，只证明本地持久化链；countsAsReal=false 不签收。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPersistentLedger26, createLedger26MemoryStorage }
  from '../public/nova/muse-p1a-p1b-ledger26-supply.mjs';

const AT = Date.parse('2026-12-19T10:00:00Z');
const DAY = '2026-12-19';

function seed(P) {
  assert.equal(P.c1.recordC37({ decisionId: 'd1', batchId: 'b1',
    version: 'v1', day: DAY, at: AT, rows: [
      { code: '600000', outcome: 'selected', arrived: true },
      { code: '000001', outcome: 'rejected', arrived: false }] })
    .persisted, true);
  assert.equal(P.c1.executeC31({ key: 'k1', at: AT,
    content: { v: 1 }, confirmed: true }).persisted, true);
  assert.equal(P.c1.previewC39({ config: { watch: ['600000'] },
    at: AT }).persisted, true);
  assert.equal(P.c1.saveC39({ config: { watch: ['600000'] },
    at: AT + 1 }).persisted, true);
  assert.equal(P.c1.deliverC39({ receiptId: 'r1', at: AT + 2 })
    .persisted, true);
  assert.equal(P.recon.appendRows('11.a',
    [{ sampleId: 's1', code: '600000', returnPct: 1 },
     { sampleId: 's2', code: '000001', returnPct: -1 }],
    { source: 'export-a', window: DAY, asOf: AT, ctx: {} })
    .persisted, true);
}

test('08:写落盘→重启重放恢复C1/B1状态,收据一致', () => {
  const storage = createLedger26MemoryStorage();
  const P = createPersistentLedger26({ storage });
  seed(P);
  assert.equal(P.status().journalEntries, 6);
  assert.equal(P.status().persistence, 'injected-storage');
  const Q = createPersistentLedger26({ storage }); // 重启
  assert.equal(Q.status().state, 'ready');
  assert.equal(Q.status().journalEntries, 6);
  assert.equal(Q.c1.readC37('b1').state, 'produced');
  assert.equal(Q.c1.readC37('b1').payload.denominator, 2);
  assert.equal(Q.c1.readC31('k1').state, 'produced');
  assert.equal(Q.c1.readC39().payload.deliveredClaimed, true);
  assert.equal(Q.recon.rows('11.a').length, 2);
  assert.equal(Q.c1.coverage().countsAsReal, false);
  // 重启后继续写：日志续链不覆盖
  assert.equal(Q.c1.executeC31({ key: 'k1', at: AT + 9,
    content: { v: 2 }, confirmed: true }).journalSeq, 7);
  const R = createPersistentLedger26({ storage });
  assert.equal(R.c1.readC31('k1').state, 'produced');
  assert.equal(R.status().journalEntries, 7);
});

test('08:undetermined不入日志;敏感字段拒绝执行不落盘', () => {
  const storage = createLedger26MemoryStorage();
  const P = createPersistentLedger26({ storage });
  const bad = P.c1.recordC37({ decisionId: 'd', batchId: 'b',
    version: 'v', day: '2099-01-01', at: AT, rows: [] });
  assert.equal(bad.state, 'undetermined');
  assert.equal(bad.persisted, false);
  const secret = P.c1.executeC31({ key: 'k', at: AT, confirmed: true,
    content: { apiKey: 'x' } });
  assert.equal(secret.state, 'rejected');
  assert.equal(secret.error, 'ledger26-secret-field-refused');
  assert.equal(P.status().journalEntries, 0);
  assert.equal(storage.getItem('fayo-ledger26-supply-v1'), null);
});

test('08:日志篡改/损坏重启fail-closed,不静默清空', () => {
  const storage = createLedger26MemoryStorage();
  const P = createPersistentLedger26({ storage });
  seed(P);
  const key = 'fayo-ledger26-supply-v1';
  const doc = JSON.parse(storage.getItem(key));
  doc.entries[0].args[0].rows[0].code = '600519'; // 篡改不改哈希
  storage.setItem(key, JSON.stringify(doc));
  const Q = createPersistentLedger26({ storage });
  assert.equal(Q.status().state, 'corrupt');
  assert.match(Q.status().corruptReason, /journal-chain-invalid/);
  assert.equal(Q.c1.readC37('b1').state, 'rejected');
  assert.equal(Q.c1.recordC37({ decisionId: 'd2', batchId: 'b2',
    version: 'v1', day: DAY, at: AT, rows: [
      { code: '600000', outcome: 'selected', arrived: true }] })
    .error, 'ledger26-journal-corrupt');
  storage.setItem(key, '{not-json');
  assert.equal(createPersistentLedger26({ storage })
    .status().corruptReason, 'journal-not-json');
});

test('08:双实例分歧拒绝覆盖;落盘失败毒化且重建无该写', () => {
  const storage = createLedger26MemoryStorage();
  const A = createPersistentLedger26({ storage });
  const B = createPersistentLedger26({ storage });
  seed(A);
  const stale = B.c1.executeC31({ key: 'kb', at: AT,
    content: { v: 9 }, confirmed: true });
  assert.equal(stale.error, 'ledger26-journal-diverged');
  assert.equal(B.status().state, 'poisoned');
  assert.equal(createPersistentLedger26({ storage })
    .c1.readC31('kb').state, 'undetermined'); // 未覆盖丢账

  const flaky = createLedger26MemoryStorage();
  const realSet = flaky.setItem;
  let fail = false;
  flaky.setItem = (k, v) => { if (fail) throw new Error('disk');
    realSet(k, v); };
  const P = createPersistentLedger26({ storage: flaky });
  assert.equal(P.c1.executeC31({ key: 'k1', at: AT,
    content: { v: 1 }, confirmed: true }).persisted, true);
  fail = true;
  const lost = P.c1.executeC31({ key: 'k2', at: AT,
    content: { v: 2 }, confirmed: true });
  assert.equal(lost.error, 'persistence-write-failed');
  assert.equal(lost.persisted, false);
  assert.equal(P.c1.readC31('k1').state, 'rejected'); // 毒化不回显
  fail = false;
  const Q = createPersistentLedger26({ storage: flaky });
  assert.equal(Q.c1.readC31('k1').state, 'produced');
  assert.equal(Q.c1.readC31('k2').state, 'undetermined');
});

test('08:未注入适配器明示memory-only;原始ledger7不外露绕日志', () => {
  const P = createPersistentLedger26();
  assert.equal(P.status().persistence, 'memory-only');
  assert.equal(P.c1.ledger7, undefined);
  assert.equal(P.c1.executeC31({ key: 'k', at: AT,
    content: { v: 1 }, confirmed: true }).persistence, 'memory-only');
  assert.throws(() => createPersistentLedger26({ storage: {} }),
    /ledger26-storage-adapter-invalid/);
});
