'use strict';
// WB-124 批次 1：原 1229 项逐编号验收收口——技术验收通过清单与正式签收确认提交。
// 只读核验 WB-123/WB-122/WB-120 真实证据，不重新盘点、不伪造签收、不放宽门禁。
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const V = path.join(ROOT, 'docs/validation');
const read = p => JSON.parse(fs.readFileSync(path.join(V, p), 'utf8'));
const d = read('fayo-wb124-per-number-acceptance-closure-20261225.json');
const w = read('fayo-wb123-per-item-acceptance-20261225.json');
const g = read('fayo-wb123-gap-closure-20261225.json');
const u = read('fayo-wb122-unified-acceptance-20261225.json');
const cr = read('fayo-1149-candidate-review-84.json');
const dev = read('fayo-1149-development.json');
const ledger = fs.readFileSync(path.join(V, 'fayo-168-20261217/items.csv'), 'utf8').trim().split(/\r?\n/);

test('WB-124 唯一台账与六类分母不变，949 已签收不重做，本轮范围 197 项', () => {
  assert.equal(d.ledger.rows, 1229);
  assert.equal(ledger.length - 1, 1229);
  assert.deepEqual(d.ledger.sixStateDenominators, dev.exclusiveCounts);
  assert.equal(d.ledger.signedNotRedone, 949);
  assert.equal(d.ledger.denominatorUnchanged, true);
  assert.deepEqual(d.ledger.classDistribution183, { C: 65, B: 39, A: 46, D: 33 });
  assert.deepEqual(d.scope.byGroup,
    { candidateReview47: 47, evidenceSupplement39: 39, inherited46: 46, realGap65: 65 });
  assert.equal(Object.values(d.scope.byGroup).reduce((a, b) => a + b, 0), 197);
  assert.equal(d.scope.noRepeatedInventory, true);
  assert.equal(d.scope.noStackedCriteria, true);
  assert.equal(d.scope.ownOriginalAcceptanceCriteriaOnly, true);
});

test('WB-124 技术验收通过清单 174 项逐编号与 WB-123 真实证据一致、零正式签收', () => {
  const p = d.technicalAcceptancePassList;
  assert.equal(p.total, 174);
  assert.deepEqual(p.byGroup,
    { candidateReview47: 47, evidenceSupplement39: 39, inherited46: 46, realGap65: 42 });
  assert.equal(new Set(p.ids).size, 174);
  assert.deepEqual(p.ids, p.items.map(x => x.id));
  const wb123 = new Map([
    ...w.candidateReview47.items, ...w.evidenceSupplement39.items, ...w.inherited46.items
  ].map(x => [x.id, x]));
  const closure = new Map(g.closure42.items.map(x => [x.id, x]));
  const review = new Map(cr.items.map(x => [x.id, x]));
  const cand47 = new Map(u.candidateReview47.items.map(x => [x.id, x]));
  for (const x of p.items) {
    assert.equal(x.verdict, 'technical-acceptance-pass', x.id);
    assert.equal(x.criteriaScope, 'own-original-criteria-only', x.id);
    assert.equal(x.noStackedCriteria, true, x.id);
    assert.equal(x.noRepeatedDevelopment, true, x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.arbiter, '阿音（技术裁决与验收）', x.id);
    assert.ok(x.ownOriginalCriteria.acceptanceObject, x.id);
    if (x.group === 'realGap65') {
      const c = closure.get(x.id);
      assert.ok(c, x.id);
      assert.equal(x.evidence.wb123DispositionFactVerified, c.checks.dispositionFactVerified, x.id);
      assert.equal(x.evidence.wb122EvidencePathsExist,
        u.realGap65.items.find(y => y.id === x.id).allEvidencePathsExist, x.id);
      assert.ok(x.evidence.dispositionFacts.length > 0, x.id);
    } else {
      const s = wb123.get(x.id);
      assert.ok(s, x.id);
      assert.equal(x.evidence.wb123EvidenceVerified, s.checks.evidenceVerified, x.id);
      assert.equal(x.evidence.evidenceCount, s.evidenceCount, x.id);
      assert.equal(x.evidence.evidenceBytes, s.evidenceBytes, x.id);
      assert.equal(x.evidence.inUniqueLedger, true, x.id);
      assert.equal(x.evidence.inDevelopmentLedger, true, x.id);
      assert.ok(x.evidence.sha256VerifiedFiles + x.evidence.gitObjectsVerified >= 1, x.id);
      if (x.group === 'candidateReview47') {
        assert.ok(cand47.has(x.id), x.id);
        assert.equal(x.ownOriginalCriteria.proofs.length, cand47.get(x.id).proofs.length, x.id);
        assert.equal(x.evidence.reviewRecordCoverage, true, x.id);
        assert.equal(x.evidence.proofsAllExist, true, x.id);
      }
    }
  }
});

test('WB-124 47/39/46/42 分组与原台账、WB-123 逐编号证据集合逐项相符', () => {
  const by = k => new Set(d.technicalAcceptancePassList.items.filter(x => x.group === k).map(x => x.id));
  assert.deepEqual(by('candidateReview47'), new Set(w.candidateReview47.items.map(x => x.id)));
  assert.deepEqual(by('evidenceSupplement39'), new Set(w.evidenceSupplement39.items.map(x => x.id)));
  assert.deepEqual(by('inherited46'), new Set(w.inherited46.items.map(x => x.id)));
  assert.deepEqual(by('realGap65'), new Set(g.closure42.items.map(x => x.id)));
  const all = new Set(d.technicalAcceptancePassList.ids);
  for (const k of ['candidateReview47', 'evidenceSupplement39', 'inherited46', 'realGap65'])
    assert.equal([...by(k)].every(i => all.has(i)), true);
});

test('WB-124 四项原范围技术验收依据提交正式签收确认，不擅自正式签收', () => {
  const s = d.formalSignoffConfirmation;
  assert.equal(s.total, 4);
  assert.deepEqual(s.items.map(x => x.id), ['C16', 'RT013', 'RT015', 'REPORT12']);
  assert.match(s.basis, /C16、RT013、RT015、REPORT12/);
  assert.equal(s.action, '提交正式签收确认（不擅自正式签收）');
  assert.equal(s.submittedTo, '阿音（技术裁决与验收）');
  assert.equal(s.formalSignoff, false);
  assert.equal(s.selfSignoff, false);
  const pass = new Set(d.technicalAcceptancePassList.ids);
  const review = new Map(cr.items.map(x => [x.id, x]));
  const cand47 = new Map(u.candidateReview47.items.map(x => [x.id, x]));
  for (const x of s.items) {
    assert.ok(pass.has(x.id), x.id);
    assert.equal(x.technicalAcceptancePass, true, x.id);
    assert.equal(x.ayinPreliminaryRecognition, '已初步认可原范围技术验收依据', x.id);
    assert.equal(x.action, 'submit-formal-signoff-confirmation', x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.selfSignoff, false, x.id);
    assert.deepEqual(x.proofs, u.candidateReview47.items.find(y => y.id === x.id).proofs, x.id);
    assert.ok(x.ownOriginalBasis.length > 0, x.id);
  }
});

test('WB-124 真正剩余 23 项与 WB-123 保留条件逐项一致，单独保留、不重复消耗积分', () => {
  const r = d.trueRemaining;
  assert.equal(r.total, 23);
  assert.equal(r.realGap65Retained, 23);
  assert.deepEqual(new Set(r.ids), new Set(g.remaining23.items.map(x => x.id)));
  assert.equal(new Set(r.ids).size, 23);
  const gap = new Set(u.realGap65.items.map(x => x.id));
  const closed = new Set(g.closure42.items.map(x => x.id));
  assert.deepEqual(new Set([...gap].filter(x => !closed.has(x))), new Set(r.ids));
  for (const x of r.items) assert.equal(x.formalSignoff, false, x.id);
  assert.equal(r.otherSeparatelyRetained.intraday8.includes('依赖真实交易时段'), true);
  assert.equal(r.otherSeparatelyRetained.external42.includes('不采购、不解权限'), true);
  assert.ok(r.otherSeparatelyRetained.ayinRulings.length >= 5);
});

test('WB-124 原范围限制与真实外部条件单独保留、不附加为通过条件；可自主后台接口缺口单独指派', () => {
  const e = d.retainedConditionsSeparately;
  assert.equal(e.autonomousMissingUnresolved, 0);
  assert.equal(e.autonomousBackendInterfaceGapCount, 3);
  assert.deepEqual(e.autonomousBackendInterfaceGapsAssigned.map(x => x.id), ['R01', 'R02', 'R07']);
  assert.equal(e.categoryCounts.backendInterfaceGap, 3);
  assert.equal(e.categoryCounts.wb122RestoredOriginalValueCriteria, 4);
  assert.ok(e.categoryCounts.futureTradingDayOrObservation > 0);
  assert.ok(e.categoryCounts.externalAuthorizationOrOnsite > 0);
  assert.ok(e.categoryCounts.originalScopeLimitation > 0);
  assert.equal(e.excludedConditionsIndex.length, 174);
  for (const x of e.excludedConditionsIndex)
    assert.equal(x.retainedSeparately.every(c => typeof c.category === 'string'), true, x.id);
  assert.ok(d.boundaries.some(x => x.includes('不擅自正式签收')));
  assert.ok(d.boundaries.some(x => x.includes('不合并 dev、不部署生产')));
});
