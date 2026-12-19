// P1-B 样本 manifest 分母指纹校验器专项（合成样本，只验逻辑）
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSampleManifest, verifySampleManifest,
  denominatorFingerprint, createSampleManifestHandler }
  from '../public/nova/muse-p1b-manifest.mjs';
import { sampleIdSetFingerprint }
  from '../public/nova/muse-p1b-recon-health-readback.mjs';

const rows = () => [
  { sampleId: 'S-SECRET-1', stratum: 'bull', hit: true, ret: 1.5 },
  { sampleId: 'S-SECRET-2', stratum: 'bull', hit: false, ret: -0.5 },
  { sampleId: 'S-SECRET-3', stratum: 'bear', hit: true, ret: 2 },
  { sampleId: 'S-SECRET-4', stratum: 'bear', hit: false, ret: 0 },
  { sampleId: 'S-SECRET-5', excluded: true,
    exclusionReason: 'suspended-no-trade' },
];
const meta = { datasetId: 'study-x', source: 'export-a',
  window: { from: '2026-01-01', to: '2026-12-18' },
  exportRevision: 7, asOf: 1000000 };
const built = (r = rows(), m = meta) => {
  const b = buildSampleManifest(r, m);
  assert.equal(b.ok, true, JSON.stringify(b)); return b.manifest; };
const noDenom = r => {
  assert.equal(r.ok, false); assert.equal(r.denominator, null);
  assert.equal(r.ratePct, null);
  assert.equal(r.acceptance, 'not-formally-accepted');
  assert.ok(!JSON.stringify(r).includes('S-SECRET'),
    '不得回显 sampleId 原文: ' + JSON.stringify(r)); };

test('签发+校验闭环:分母=入选去重数,排除/分层/三指纹全等才 verified', () => {
  const m = built();
  assert.equal(m.rowCount, 5); assert.equal(m.denominator, 4);
  assert.equal(m.excludedCount, 1); assert.equal(m.duplicateCount, 0);
  assert.deepEqual(m.strata, { bull: 2, bear: 2 });
  // sampleIdHash 与既有层同口径兼容
  assert.equal(m.sampleIdHash, sampleIdSetFingerprint(rows()));
  const r = verifySampleManifest({ rows: rows(), manifest: m,
    claimed: { denominator: 4, numerator: 2, ratePct: 50 },
    expected: { datasetId: 'study-x', source: 'export-a',
      window: meta.window, exportRevision: 7 } });
  assert.equal(r.state, 'verified', JSON.stringify(r));
  assert.equal(r.denominator, 4); assert.equal(r.ratePct, 50);
  assert.equal(r.freshness, 'unverified-no-threshold');
  // 行序/键序漂移、指纹大小写不误报
  const shuffled = [...rows()].reverse()
    .map(r => Object.fromEntries(Object.entries(r).reverse()));
  const upper = { ...m, contentHash: m.contentHash.toUpperCase() };
  assert.equal(verifySampleManifest(
    { rows: shuffled, manifest: upper }).state, 'verified');
  assert.equal(denominatorFingerprint(rows()), m.denominatorIdHash);
});

test('同 ID 集换内容/漏行/串样本:contentHash 与分母指纹必抓', () => {
  const m = built();
  const tampered = rows(); tampered[0] = { ...tampered[0], ret: 99 };
  const t = verifySampleManifest({ rows: tampered, manifest: m });
  assert.equal(t.state, 'mismatch'); noDenom(t);
  assert.deepEqual(t.differences, ['contentHash'],
    'ID 集未变时旧两键核对会放行,本层须靠 contentHash 抓');
  const dropped = verifySampleManifest(
    { rows: rows().slice(0, 4), manifest: m });
  assert.equal(dropped.state, 'mismatch'); noDenom(dropped);
  assert.ok(dropped.differences.includes('rowCount'));
  assert.ok(dropped.differences.includes('excludedCount'));
  const swapped = rows();
  swapped[4] = { sampleId: 'OTHER', excluded: true,
    exclusionReason: 'suspended-no-trade' };
  const s = verifySampleManifest({ rows: swapped, manifest: m });
  assert.equal(s.state, 'mismatch'); noDenom(s);
  assert.ok(s.differences.includes('sampleIdHash'));
  assert.ok(!s.differences.includes('denominatorIdHash'),
    '排除行 ID 变化不应误报分母指纹');
});

test('静默缩小分母三招全堵:改分母数/无理由排除/无效行', () => {
  const m = built();
  const shrunk = verifySampleManifest({ rows: rows(),
    manifest: { ...m, denominator: 2 } });
  assert.equal(shrunk.state, 'mismatch'); noDenom(shrunk);
  assert.ok(shrunk.differences.includes('rowCount-identity'));
  const noReason = rows();
  noReason[3] = { ...noReason[3], excluded: true };
  const nr = verifySampleManifest({ rows: noReason, manifest: m });
  assert.equal(nr.state, 'incomplete-denominator'); noDenom(nr);
  assert.equal(nr.reason, 'excluded-without-reason');
  assert.equal(buildSampleManifest(noReason, meta).ok, false,
    '无理由排除拒绝签发 manifest');
  const invalid = [...rows(), { hit: true }];
  const iv = verifySampleManifest({ rows: invalid, manifest: m });
  assert.equal(iv.state, 'incomplete-denominator'); noDenom(iv);
  const conflictMark = rows();
  conflictMark[0] = { ...conflictMark[0], included: true, excluded: true,
    exclusionReason: 'x' };
  assert.equal(verifySampleManifest(
    { rows: conflictMark, manifest: m }).state, 'incomplete-denominator');
});

test('重复行:精确重复只计一次并报数,同 ID 内容冲突拒绝', () => {
  const dup = [...rows(), { ...rows()[0] }];
  const m = built(dup);
  assert.equal(m.rowCount, 6); assert.equal(m.denominator, 4);
  assert.equal(m.duplicateCount, 1);
  const r = verifySampleManifest({ rows: dup, manifest: m });
  assert.equal(r.state, 'verified'); assert.equal(r.duplicateCount, 1);
  const conflict = [...rows(), { ...rows()[0], ret: 7 }];
  const c = verifySampleManifest({ rows: conflict, manifest: built() });
  assert.equal(c.state, 'rejected');
  assert.equal(c.reason, 'sample-id-content-conflict'); noDenom(c);
  assert.equal(buildSampleManifest(conflict, meta).ok, false);
  assert.equal(denominatorFingerprint(conflict), null);
});

test('分层分母逐层复算且和须等于总分母', () => {
  const m = built();
  const badLayer = verifySampleManifest({ rows: rows(),
    manifest: { ...m, strata: { bull: 3, bear: 1 } } });
  assert.equal(badLayer.state, 'mismatch'); noDenom(badLayer);
  assert.ok(badLayer.differences.includes('strata.bull'));
  assert.ok(!badLayer.differences.includes('strata-sum'),
    '层和对但逐层错也要抓');
  const noStrata = { ...m }; delete noStrata.strata;
  const ns = verifySampleManifest({ rows: rows(), manifest: noStrata });
  assert.equal(ns.state, 'mismatch'); noDenom(ns);
  const moved = rows(); moved[2] = { ...moved[2], stratum: 'bull' };
  assert.equal(verifySampleManifest(
    { rows: moved, manifest: m }).state, 'mismatch');
});

test('manifest 缺失/不全=unverified 不冒充,域外/别名冲突/模拟拒绝', () => {
  const m = built();
  const missing = verifySampleManifest({ rows: rows() });
  assert.equal(missing.state, 'unverified'); noDenom(missing);
  assert.equal(missing.actual.denominator, 4, '诊断计数可给,分母停显');
  const partial = { ...m }; delete partial.contentHash;
  const p = verifySampleManifest({ rows: rows(), manifest: partial });
  assert.equal(p.state, 'unverified');
  assert.deepEqual(p.missingFields, ['contentHash']); noDenom(p);
  for (const bad of [{ denominator: -1 }, { denominator: 4.5 },
      { contentHash: 'xyz' }, { schemaVersion: 2 },
      { sampleCount: 99 }, { simulated: true }]) {
    const r = verifySampleManifest({ rows: rows(),
      manifest: { ...m, ...bad } });
    assert.equal(r.ok, false, JSON.stringify(bad)); noDenom(r);
  }
  // 别名同值可接受,异值拒绝
  assert.equal(verifySampleManifest({ rows: rows(),
    manifest: { ...m, sampleCount: 4, totalRows: 5 } }).state, 'verified');
  assert.equal(verifySampleManifest({ rows: null, manifest: m }).state,
    'unknown');
});

test('身份钉住与版本:串数据集/窗口拒绝,同版本漂移与倒退抓', () => {
  const m = built();
  const pin = verifySampleManifest({ rows: rows(), manifest: m,
    expected: { datasetId: 'study-y' } });
  assert.equal(pin.state, 'rejected'); noDenom(pin);
  assert.deepEqual(pin.differences, ['datasetId']);
  const win = verifySampleManifest({ rows: rows(), manifest: m,
    expected: { window: { from: '2025-01-01', to: '2026-12-18' } } });
  assert.equal(win.state, 'rejected'); noDenom(win);
  const prev = { ...m, contentHash: 'a'.repeat(14) + '-' + 'b'.repeat(14) };
  const drift = verifySampleManifest({ rows: rows(), manifest: m,
    previousManifest: prev });
  assert.equal(drift.state, 'mismatch');
  assert.equal(drift.reason, 'same-revision-content-drift'); noDenom(drift);
  const regress = verifySampleManifest({ rows: rows(), manifest: m,
    previousManifest: { ...m, exportRevision: 8 } });
  assert.equal(regress.state, 'rejected');
  assert.equal(regress.reason, 'export-revision-regressed'); noDenom(regress);
  assert.equal(verifySampleManifest({ rows: rows(), manifest: m,
    previousManifest: { ...prev, exportRevision: 6 } }).state, 'verified',
    '版本前进且指纹变化是正常新导出');
});

test('声称复算:分子>分母/比率造假/分母声称不符停显,未知键列明', () => {
  const m = built();
  const over = verifySampleManifest({ rows: rows(), manifest: m,
    claimed: { numerator: 5 } });
  assert.equal(over.state, 'mismatch'); noDenom(over);
  const fakeRate = verifySampleManifest({ rows: rows(), manifest: m,
    claimed: { numerator: 2, ratePct: 90 } });
  assert.equal(fakeRate.state, 'mismatch');
  assert.deepEqual(fakeRate.claimedMismatches, ['ratePct']); noDenom(fakeRate);
  const fakeDenom = verifySampleManifest({ rows: rows(), manifest: m,
    claimed: { denominator: 2, numerator: 2, ratePct: 100 } });
  assert.equal(fakeDenom.state, 'mismatch'); noDenom(fakeDenom);
  const ok = verifySampleManifest({ rows: rows(), manifest: m,
    claimed: { numerator: 1, mystery: 1 } });
  assert.equal(ok.state, 'verified'); assert.equal(ok.ratePct, 25);
  assert.deepEqual(ok.uncomparedClaimedKeys, ['mystery']);
});

test('零分母不填假零;新鲜度阈值调用方给', () => {
  const empty = [{ sampleId: 'X1', excluded: true,
    exclusionReason: 'no-data' }];
  const m = built(empty);
  assert.equal(m.denominator, 0);
  const r = verifySampleManifest({ rows: empty, manifest: m,
    claimed: { numerator: 0, ratePct: 0 } });
  assert.equal(r.state, 'empty-denominator'); noDenom(r);
  const mf = built();
  assert.equal(verifySampleManifest({ rows: rows(), manifest: mf,
    now: 1000000 + 5000, maxAgeMs: 60000 }).freshness, 'within-threshold');
  const stale = verifySampleManifest({ rows: rows(), manifest: mf,
    now: 1000000 + 61000, maxAgeMs: 60000 });
  assert.equal(stale.state, 'stale'); noDenom(stale);
  const noStamp = { ...mf, asOf: null };
  assert.equal(verifySampleManifest({ rows: rows(), manifest: noStamp,
    now: 2000000, maxAgeMs: 60000 }).state, 'unverified');
  assert.equal(verifySampleManifest({ rows: rows(), manifest: mf,
    maxAgeMs: 60000 }).state, 'rejected', '给阈值不给 now 拒绝,不自定');
  assert.equal(verifySampleManifest({ rows: rows(), manifest: mf,
    now: 999999, maxAgeMs: 60000 }).reason, 'asOf-in-future');
});

test('handler:注入导出校验,缺失/异常 unknown 不回显原文', async () => {
  const m = built();
  const handler = createSampleManifestHandler(
    async () => ({ rows: rows(), manifest: m }),
    { expected: { datasetId: 'study-x' } });
  const r = await handler({ query: { id: 'x' } });
  assert.equal(r.state, 'verified'); assert.equal(r.denominator, 4);
  const missing = createSampleManifestHandler(async () => null);
  const miss = await missing(); assert.equal(miss.state, 'unknown');
  noDenom(miss);
  const boom = createSampleManifestHandler(async () => {
    throw new Error('secret upstream detail'); });
  const e = await boom();
  assert.equal(e.state, 'unknown'); noDenom(e);
  assert.ok(!JSON.stringify(e).includes('secret upstream'));
  assert.throws(() => createSampleManifestHandler(null), /loadExport/);
});
