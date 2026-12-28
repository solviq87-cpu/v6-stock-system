// P3-BC21 权威真源接口回归（2026-12-19）：REPORT04/11 分母名册
// 真源、SITE05 隔离入口注册表、证据原件校验闭环。原反例：裸数字
// 分母、自报 entryRef、来源标注+哈希字符串冒充原件，一律不送审；
// 真源注入齐备也只封顶 partial 可交复核，永不自签、签收新增 0。
// 夹具名册/入口/原件为合成注入模拟，非权威数值确认（E3 待主工程）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import {
  P3BC21_IDS, sha256Hex, createAuthoritativeDenominator,
  validateAuthoritativeDenominator, denominatorIssuesFor,
  createIsolatedEntryRegistry, isolatedEntryIssuesFor,
  verifyEvidenceArtifact, p3bc21AuthorityStatus,
} from '../public/nova/muse-p3bc21-authority.mjs';
import { p3bcCheck, assembleP3CEvidence } from '../public/nova/muse-p3bc-closeout.mjs';
import {
  P3BC36_REVIEW_CANDIDATE_IDS, assembleP3bc36Evidence,
} from '../public/nova/muse-p3bc36-evidence.mjs';
import { dispatchIntegrated } from '../public/nova/muse-integration-hub.mjs';

const NOW = Date.parse('2026-12-19T10:00:00Z');
const REV = 'rev-1';
const roster = (kind, n, over = {}) => createAuthoritativeDenominator({
  kind, ids: Array.from({ length: n }, (_, i) => `${kind}-${i + 1}`),
  revision: REV, sourceRef: `main-roster/${kind}`, issuedAt: NOW - 60000,
  ...over });
const OPT = { nowMs: NOW, today: '2026-12-19', revision: REV,
  denominators: { indicators: roster('indicators', 268),
    features: roster('features', 117) },
  isolatedEntries: createIsolatedEntryRegistry([{ entryRef: 'iso-1',
    environment: 'isolated', productionTouched: false, revision: REV,
    sourceRef: 'main-entry/iso-1', criticalPath: ['open', 'pool', 'stock'] }]),
  artifactResolver: ref => { const id = String(ref).replace(/^ev-/, '');
    return { content: `artifact:${REV}:${id}`, id, revision: REV }; } };
const SITE05_OK = { entryKind: 'isolated', entryRef: 'iso-1',
  productionTouched: false,
  steps: [{ name: 'open', passed: true }, { name: 'pool', passed: true },
    { name: 'stock', passed: true }] };

test('范围：21 条与 p3bc36 可复核候选同集；sha256 与 node crypto 一致', () => {
  assert.equal(P3BC21_IDS.length, 21);
  assert.deepEqual([...P3BC21_IDS].sort(),
    [...P3BC36_REVIEW_CANDIDATE_IDS].sort());
  for (const s of ['', 'abc', '绯曜FAYO证据原件', 'x'.repeat(1000)])
    assert.equal(sha256Hex(s),
      createHash('sha256').update(s, 'utf8').digest('hex'), s.slice(0, 8));
});

test('分母真源：名册派生分母+指纹重算，篡改/串版/自报来源全暴露', () => {
  const ind = OPT.denominators.indicators;
  assert.equal(ind.count, 268);
  assert.deepEqual(validateAuthoritativeDenominator(ind,
    { kind: 'indicators', revision: REV, nowMs: NOW }), []);
  // 篡改 count / ids / fingerprint 任一即指纹或对账不符
  assert.ok(validateAuthoritativeDenominator({ ...ind, count: 1 },
    { kind: 'indicators', nowMs: NOW }).length);
  assert.ok(validateAuthoritativeDenominator(
    { ...ind, ids: ind.ids.slice(0, 1), count: 1 },
    { kind: 'indicators', nowMs: NOW })
    .some(x => x.includes('fingerprint')));
  assert.ok(validateAuthoritativeDenominator({ ...ind, fingerprint: 'a'.repeat(64) },
    { kind: 'indicators', nowMs: NOW }).length);
  // 串名册 / 串版 / 过期 / 自报 provenance
  assert.ok(validateAuthoritativeDenominator(ind,
    { kind: 'features', nowMs: NOW }).some(x => x.includes('串名册')));
  assert.ok(validateAuthoritativeDenominator(ind,
    { kind: 'indicators', revision: 'rev-2', nowMs: NOW })
    .some(x => x.includes('串版')));
  assert.ok(validateAuthoritativeDenominator(ind,
    { kind: 'indicators', nowMs: NOW, maxAgeMs: 1000 })
    .some(x => x.includes('时效窗')));
  assert.ok(validateAuthoritativeDenominator(
    { ...ind, provenance: 'self-reported' }, { nowMs: NOW }).length);
  // 构造期拒绝：重复 ids 注水、自报来源、空名册
  assert.throws(() => roster('indicators', 2, { ids: ['a', 'a'] }), /重复/);
  assert.throws(() => roster('indicators', 2, { sourceRef: 'fixture:x' }), /自报/);
  assert.throws(() => roster('indicators', 0, { ids: [] }), /非空/);
});

test('REPORT04/11：裸数字不再放行，名册对账齐备才可送审（经 hub）', () => {
  const p04 = { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 };
  const p11 = { featuresBefore: 117, featuresAfter: 117, removed: [] };
  // 原反例：裸数字与载荷自报一致也不算对账
  for (const [id, p, bare] of [['REPORT04', p04, { expectedIndicators: 268 }],
      ['REPORT11', p11, { expectedFeatures: 117 }]]) {
    const r = dispatchIntegrated(id, p, { nowMs: NOW, today: OPT.today, ...bare });
    assert.equal(r.closeoutReady, false, id);
    assert.ok(r.reason.includes('裸数字'), r.reason);
    const none = dispatchIntegrated(id, p, { nowMs: NOW, today: OPT.today });
    assert.equal(none.closeoutReady, false, id);
  }
  // 名册注入后对账通过，封顶 partial 不签收
  for (const [id, p] of [['REPORT04', p04], ['REPORT11', p11]]) {
    const r = dispatchIntegrated(id, p, OPT);
    assert.equal(r.closeoutReady, true, `${id} ${r.reason}`);
    assert.equal(r.state, 'partial');
    assert.equal(r.acceptance, 'not-formally-accepted');
  }
  // 分母与名册不符 / 裸数字与名册冲突
  assert.ok(denominatorIssuesFor('REPORT04', 1, OPT).issues
    .some(x => x.includes('≠权威名册 268')));
  assert.ok(denominatorIssuesFor('REPORT11', 117,
    { ...OPT, expectedFeatures: 1 }).issues.some(x => x.includes('冲突')));
});

test('SITE05：entryRef 须注册表解析，自报/未知/串版/过期/路径不符不放行', () => {
  const ok = dispatchIntegrated('SITE05', SITE05_OK, OPT);
  assert.equal(ok.closeoutReady, true, ok.reason);
  assert.equal(ok.state, 'partial');
  // 原反例：任意 entryRef 字符串自报隔离入口
  const selfRef = dispatchIntegrated('SITE05', SITE05_OK,
    { nowMs: NOW, today: OPT.today });
  assert.equal(selfRef.closeoutReady, false);
  assert.ok(selfRef.reason.includes('未与真源注册表对账'), selfRef.reason);
  const unknown = p3bcCheck('SITE05', { ...SITE05_OK, entryRef: 'iso-999' }, OPT);
  assert.equal(unknown.closeoutReady, false);
  assert.ok(unknown.reason.includes('不在真源注册表'), unknown.reason);
  // 关键路径与登记不符（少步/换序）不算走通登记路径
  const wrongPath = p3bcCheck('SITE05', { ...SITE05_OK,
    steps: [{ name: 'open', passed: true }, { name: 'stock', passed: true },
      { name: 'pool', passed: true }] }, OPT);
  assert.equal(wrongPath.closeoutReady, false);
  assert.ok(wrongPath.reason.includes('关键路径'), wrongPath.reason);
  // 串版 / 过期 / 生产环境条目（裸数组注入也逐项校验）
  const entry = { entryRef: 'iso-1', environment: 'isolated',
    productionTouched: false, revision: 'rev-0', sourceRef: 'main-entry/iso-1',
    criticalPath: ['open', 'pool', 'stock'] };
  assert.ok(isolatedEntryIssuesFor(SITE05_OK,
    { ...OPT, isolatedEntries: [entry] }).some(x => x.includes('串版')));
  assert.ok(isolatedEntryIssuesFor(SITE05_OK,
    { ...OPT, isolatedEntries: [{ ...entry, revision: REV, validUntil: NOW - 1 }] })
    .some(x => x.includes('过期')));
  assert.ok(isolatedEntryIssuesFor(SITE05_OK,
    { ...OPT, isolatedEntries: [{ ...entry, revision: REV,
      environment: 'production' }] }).some(x => x.includes('非 isolated')));
  assert.throws(() => createIsolatedEntryRegistry(
    [{ ...entry, environment: 'production' }]), /isolated/);
  assert.throws(() => createIsolatedEntryRegistry(
    [{ ...entry, criticalPath: ['open'] }]), /criticalPath/);
});

test('证据原件：resolver 取原件重算哈希+绑定，缺失/篡改/串项/旧版全拦', () => {
  const item = { id: 'ACT01', revision: REV, provenance: 'real-return',
    capturedAt: NOW - 60000, evidenceRef: 'ev-ACT01',
    evidenceHash: sha256Hex(`artifact:${REV}:ACT01`) };
  assert.deepEqual(verifyEvidenceArtifact(item,
    { revision: REV, artifactResolver: OPT.artifactResolver }), []);
  // 无 resolver：标注+哈希字符串不构成原件
  assert.ok(verifyEvidenceArtifact(item, { revision: REV })
    .some(x => x.includes('未接 artifactResolver')));
  // 原件缺失 / 取回抛错
  assert.ok(verifyEvidenceArtifact(item,
    { revision: REV, artifactResolver: () => null })
    .some(x => x.includes('原件缺失')));
  assert.ok(verifyEvidenceArtifact(item,
    { revision: REV, artifactResolver: () => { throw new Error('io'); } })
    .some(x => x.includes('取回失败')));
  // 原件被换（哈希不符）/ 串项 / 旧版重放 / 时点串证
  const swap = () => ({ content: 'forged', id: 'ACT01', revision: REV });
  assert.ok(verifyEvidenceArtifact(item,
    { revision: REV, artifactResolver: swap }).some(x => x.includes('SHA-256')));
  assert.ok(verifyEvidenceArtifact(item, { revision: REV,
    artifactResolver: () => ({ content: `artifact:${REV}:ACT01`,
      id: 'ACT02', revision: REV }) }).some(x => x.includes('串项')));
  assert.ok(verifyEvidenceArtifact(item, { revision: REV,
    artifactResolver: () => ({ content: `artifact:${REV}:ACT01`,
      id: 'ACT01', revision: 'rev-0' }) }).some(x => x.includes('旧版')));
  assert.ok(verifyEvidenceArtifact(item, { revision: REV,
    artifactResolver: () => ({ content: `artifact:${REV}:ACT01`,
      id: 'ACT01', revision: REV, capturedAt: NOW }) })
    .some(x => x.includes('capturedAt')));
  // 仅哈希无 ref：原件不可定位
  assert.ok(verifyEvidenceArtifact({ ...item, evidenceRef: undefined },
    { revision: REV, artifactResolver: OPT.artifactResolver })
    .some(x => x.includes('不可定位')));
});

test('闭环组装：无原件校验 21 条不送审，注入齐备才可交复核', () => {
  const payloads = {
    REPORT04: { indicatorsTotal: 268, indicatorsChecked: 268, evidenceMissing: 0 },
    REPORT11: { featuresBefore: 117, featuresAfter: 117, removed: [] },
    SITE05: SITE05_OK,
  };
  const mk = id => ({ id, revision: REV,
    provenance: id === 'SITE05' ? 'isolated-entry'
      : id.startsWith('REPORT0') || id === 'REPORT11'
        ? 'authoritative-roster' : 'real-return',
    capturedAt: NOW - 60000, evidenceRef: `ev-${id}`,
    evidenceHash: sha256Hex(`artifact:${REV}:${id}`),
    payload: payloads[id] });
  // 三条真源相关项：无注入全 notReady，有注入全 ready（子集口径）
  const items = ['REPORT04', 'REPORT11', 'SITE05'].map(mk);
  const bare = assembleP3bc36Evidence({ items, revision: REV,
    options: { nowMs: NOW, today: OPT.today } });
  assert.deepEqual(bare.readyIds, []);
  assert.deepEqual(bare.notReady.sort(), ['REPORT04', 'REPORT11', 'SITE05']);
  const wired = assembleP3bc36Evidence({ items, revision: REV, options: OPT });
  assert.deepEqual(wired.readyIds.sort(), ['REPORT04', 'REPORT11', 'SITE05']);
  assert.equal(wired.signoffAllowed, false);
  assert.equal(wired.formalSignoffDelta, 0);
  // P3-C 子集组装同样过原件门
  const sub = assembleP3CEvidence({ expectedIds: ['SITE05'], revision: REV,
    options: { nowMs: NOW, today: OPT.today },
    items: [{ id: 'SITE05', revision: REV, evidenceRef: 'ev-SITE05',
      evidenceHash: sha256Hex(`artifact:${REV}:SITE05`), payload: SITE05_OK }] });
  assert.equal(sub.assembledSubset, false);
  assert.deepEqual(sub.artifactIssues, ['SITE05']);
  const subOk = assembleP3CEvidence({ expectedIds: ['SITE05'], revision: REV,
    options: OPT,
    items: [{ id: 'SITE05', revision: REV, evidenceRef: 'ev-SITE05',
      evidenceHash: sha256Hex(`artifact:${REV}:SITE05`), payload: SITE05_OK }] });
  assert.equal(subOk.assembledSubset, true, subOk.reason);
  assert.equal(subOk.readyForMainReview, false); // 子集不算全名册
});

test('注入状态汇总：缺什么如实列，外部待办不冒充已接', () => {
  const none = p3bc21AuthorityStatus({ nowMs: NOW });
  assert.equal(none.ids21, 21);
  assert.equal(none.denominators.indicators.injected, false);
  assert.equal(none.isolatedEntries.injected, false);
  assert.equal(none.artifactResolver.injected, false);
  assert.equal(none.pendingExternal.length, 3);
  const full = p3bc21AuthorityStatus(OPT);
  assert.equal(full.denominators.indicators.valid, true);
  assert.equal(full.denominators.features.count, 117);
  assert.equal(full.isolatedEntries.count, 1);
  assert.equal(full.artifactResolver.injected, true);
  assert.equal(full.signoffAllowed, false);
  assert.equal(full.formalSignoffDelta, 0);
});
