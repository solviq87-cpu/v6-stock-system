'use strict';
// WB-126 · 1229 项逐号验收总表与 106 项逐个解除尝试的真实性复验。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const V = path.join(ROOT, 'docs/validation');
const d = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb126-lineage-acceptance-1229.json'), 'utf8'));
const integration = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb126-production-http-integration-20261226.json'), 'utf8'));

test('1229 项逐号验收状态真实、互斥且证据 SHA256 可核', () => {
  assert.equal(d.summary.totalOriginalItems, 1229);
  assert.equal(d.items.length, 1229);
  assert.equal(new Set(d.items.map(x => x.id)).size, 1229);
  const counts = {};
  for (const x of d.items) counts[x.status] = (counts[x.status] || 0) + 1;
  assert.equal(counts['formally-signed-inherited'], 949);
  assert.equal(counts['technical-acceptance-pass'], 174);
  assert.equal(d.summary.formalSignoffRegistrationIds.length, 4);
  assert.deepEqual(d.summary.formalSignoffRegistrationIds, ['C16', 'RT013', 'RT015', 'REPORT12']);
  assert.equal(d.summary.formallySignedInherited + d.summary.technicalAcceptancePass + d.summary.remainingUnresolved, 1229);
  let verified = 0;
  for (const x of d.items) {
    assert.equal(x.noAdditionalAcceptanceConditions, true, x.id);
    assert.equal(typeof x.acceptanceObject, 'string', x.id);
    for (let i = 0; i < x.evidenceFiles.length; i++) {
      const f = x.evidenceFiles[i];
      const p = path.join(V, f);
      assert.ok(fs.existsSync(p), x.id + '/' + f);
      const sha = crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
      assert.equal(sha, x.evidenceSha256Verified[i], x.id + '/' + f);
      verified++;
    }
    if (x.status === 'technical-acceptance-pass') assert.equal(x.formalSignoff, false, x.id + ' 技术通过不等于正式签收');
    if (x.status.startsWith('retained-')) {
      assert.equal(x.formalSignoff, false, x.id + ' 不得虚假签收');
      assert.ok(x.minimalNecessaryAction?.minimalNecessaryAction, x.id + ' 须列最少必要操作');
    }
  }
  assert.ok(verified > 500, '逐号证据应真实核验 ' + verified);
});

test('106 项逐个尝试五类等效方案，均落真实证据与最少必要操作', () => {
  const a = d.resolutionAttempts106;
  assert.equal(a.length, 106);
  assert.equal(new Set(a.map(x => x.id)).size, 106);
  assert.equal(new Set(a.map(x => x.id)).size, d.summary.remainingUnresolved);
  for (const x of a) {
    assert.equal(x.attemptedMethods.length, 5, x.id);
    assert.ok(x.evidenceHits.length > 0, x.id + ' 必须有真实命中证据');
    for (const h of x.evidenceHits) {
      assert.ok(h.file && /^[a-f0-9]{64}$/.test(h.sha256 || ''), x.id + '/' + h.file);
      const p = path.join(ROOT, h.kind === 'production-source-or-test' ? h.file : path.join('docs/validation', h.file));
      if (h.kind !== 'production-source-or-test') {
        assert.equal(crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex'), h.sha256, x.id + '/' + h.file);
      }
    }
    assert.equal(x.offlineNotClaimedAsRealtimeAcceptance, true, x.id);
    assert.equal(x.equivalentEvidenceMeetsOriginalStandard, false, x.id + ' 不得拿离线等效冒充原标准');
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.technicalAcceptancePass, false, x.id);
    assert.ok(['owner-action-required', 'future-real-event-required', 'external-authorization-required'].includes(x.verdict), x.id);
    assert.ok(x.minimalNecessaryAction.minimalNecessaryAction.length > 10, x.id);
    assert.equal(x.minimalNecessaryAction.estimatedNewDevelopment, 0, x.id + ' 最少必要操作不得要求重复开发');
  }
  const by = {}; for (const x of a) by[x.verdict] = (by[x.verdict] || 0) + 1;
  assert.deepEqual(by, d.summary.remainingByVerdict);
});

test('正式只读入口与冻结接口一致，10 项 NO_SOURCE_ROUTE 真实解除', () => {
  assert.equal(integration.noSourceRouteResolution.before, 10);
  assert.equal(integration.noSourceRouteResolution.after, 0);
  assert.equal(integration.noSourceRouteResolution.fieldWithRealValue + integration.noSourceRouteResolution.fieldNullPreserved,
    integration.noSourceRouteResolution.fieldTotal);
  assert.equal(integration.noSourceRouteResolution.fieldWithRealValue, 30);
  assert.equal(integration.noSourceRouteResolution.fieldNullPreserved, 9);
  assert.equal(integration.productionChain.serverJsUnchanged, true);
  assert.equal(integration.productionChain.routes.length, 3);
  assert.equal(integration.productionChain.frozenFingerprints.diagnosticImplementationManifest.fingerprint,
    '43ee211c0078445f61ce7a6849290f3276ae49b39a284fcf462ad11116799b3e');
  assert.equal(integration.productionChain.frozenFingerprints.buildSignalRuleSourceManifest.fingerprint,
    '7c04181ffa1e9f539927b25d936cd6165ef5eb8e1b2f075e1ede7dd6e1769b11');
  assert.equal(integration.productionChain.frozenFingerprints.SEEDS, 26);
  assert.deepEqual(integration.productionChain.routes, d.summary.productionReadOnlyRoutes);
  assert.equal(d.summary.thisRoundNoNewFormalSignoff, 0);
});

test('174 项按原条件逐项提交签收、4 项正式登记已办理且不擅自签收', () => {
  const s = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb126-signoff-submission-20261226.json'), 'utf8'));
  assert.equal(s.summary.technicalAcceptancePassCount, 174);
  assert.equal(s.items.length, 174);
  assert.equal(new Set(s.items.map(x => x.id)).size, 174);
  assert.equal(s.summary.newFormalSignoff, 0);
  assert.equal(s.summary.repeatedDevelopment, 0);
  assert.equal(s.summary.repeatedEffectiveTests, 0);
  assert.equal(s.summary.additionalAcceptanceConditions, 0);
  for (const x of s.items) {
    assert.equal(x.criteriaScope, 'own-original-criteria-only', x.id);
    assert.equal(x.signoffSubmission, 'submitted-to-arbiter-per-number', x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.technicalAcceptancePass, true, x.id);
    assert.ok(x.acceptanceObject.length > 0, x.id);
    assert.equal(x.evidenceFiles.length, x.evidenceSha256Verified.length, x.id);
  }
  assert.equal(s.formalSignoffRegistration.length, 4);
  assert.deepEqual(s.formalSignoffRegistration.map(x => x.id), ['C16', 'RT013', 'RT015', 'REPORT12']);
  for (const x of s.formalSignoffRegistration) {
    assert.equal(x.formalSignoffRegistration, 'completed-waiting-owner-confirmation', x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.ownerConfirmationRequired, true, x.id);
  }
});
