import versions from './versioned-source.cjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const V6 = path.dirname(HERE);
const ROOT = path.dirname(V6);
const P = path.join(ROOT, 'docs/validation');
const j = n => JSON.parse(fs.readFileSync(path.join(P, n), 'utf8'));

const ruling = j('fayo-wb125-arbiter-ruling-submission-20261226.json');
const reg = j('fayo-wb125-formal-signoff-registration-20261226.json');
const upd = j('fayo-wb125-per-item-remaining-update-20261226.json');
const w = j('fayo-wb124-per-number-acceptance-closure-20261225.json');
const r = j('fayo-wb124-280-item-reconciliation-20261225.json');
const e = j('fayo-wb125-phoenix-backend-runtime-20261226.json');
const i = j('fayo-wb125-intraday-runtime-20261226.json');

test('174 项逐项裁定提交：编号一致、零正式签收、不重复开发', () => {
  assert.equal(ruling.total, 174);
  assert.equal(ruling.items.length, 174);
  assert.deepEqual(ruling.ids, w['technicalAcceptancePassList'].ids);
  assert.deepEqual(ruling.byGroup, w['technicalAcceptancePassList'].byGroup);
  assert.equal(ruling.formalSignoff, false);
  assert.equal(ruling.selfSignoff, false);
  assert.equal(ruling.noRepeatedDevelopment, true);
  for (const x of ruling.items) {
    assert.ok(x.acceptanceObject, x.id);
    assert.equal(typeof x.ownOriginalBasis, 'string', x.id);
    assert.ok(Array.isArray(x.proofs), x.id);
    assert.ok(x.evidence && Object.values(x.evidence).some(v => v === true), x.id);
    assert.equal(x.criteriaScope, 'own-original-criteria-only', x.id);
    assert.equal(x.noStackedCriteria, true, x.id);
    assert.equal(x.noRepeatedDevelopment, true, x.id);
    assert.equal(x.submissionStatus, 'submitted-for-per-item-arbiter-ruling', x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.arbiter, '阿音（技术裁决与验收）', x.id);
  }
});

test('4 项正式签收登记：只提交登记，不擅自正式签收', () => {
  assert.equal(reg.total, 4);
  assert.deepEqual(reg.ids, ['C16', 'RT013', 'RT015', 'REPORT12']);
  assert.equal(reg.formalSignoff, false);
  assert.equal(reg.selfSignoff, false);
  assert.equal(reg.registrationStatus, 'formal-signoff-registration-submitted');
  assert.equal(reg.items.length, 4);
  for (const x of reg.items) {
    assert.equal(x.registrationStatus, 'formal-signoff-registration-submitted', x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.equal(x.technicalAcceptancePass, true, x.id);
    assert.ok(x.proofs.length > 0, x.id);
    assert.equal(typeof x.ownOriginalBasis, 'string', x.id);
  }
  assert.ok(fs.existsSync(path.join(P, 'fayo-wb125-formal-signoff-registration-20261226.md')));
});

test('剩余 106 项逐项更新：18 项真实进展、真正剩余数不虚假减少', () => {
  assert.equal(upd.totalRemaining, 106);
  assert.equal(upd.items.length, 106);
  assert.equal(upd.trueRemainingUnchanged, true);
  assert.deepEqual(upd.byCategory, r['trueRemaining']['byCategory']);
  assert.deepEqual(new Set(upd.items.map(x => x.id)), new Set(r['trueRemaining']['ids']));
  assert.equal(upd.thisRoundProgressCount, 18);
  assert.equal(upd.retainedNoAutonomousProgressCount, 88);
  assert.equal(new Set(upd.thisRoundProgressIds).size, 18);
  const runtimeIds = new Set();
  for (const c of e['contractPayloads']) for (const id of c['gapIds']) runtimeIds.add(id);
  for (const x of e['missingRouteResolution']) runtimeIds.add(x.id);
  for (const x of e['awaitingRealPayload']) runtimeIds.add(x.id);
  const intraday = new Set(r['intraday8'].ids);
  const expected = new Set([...r['trueRemaining']['ids']].filter(id => runtimeIds.has(id) || intraday.has(id)));
  assert.equal(expected.size, 18);
  assert.deepEqual(new Set(upd.thisRoundProgressIds), expected);
  for (const x of upd.items) {
    assert.ok(x.originalAcceptance, x.id);
    assert.ok(x.actualGap, x.id);
    assert.ok(x.liftMethod, x.id);
    assert.equal(x.formalSignoff, false, x.id);
    assert.ok(['runtime-implemented-offline-replay-awaiting-authorized-live-evidence', 'retained-no-autonomous-progress'].includes(x.updatedStatus), x.id);
    if (x.thisRoundProgress.length) {
      assert.equal(x.updatedStatus, 'runtime-implemented-offline-replay-awaiting-authorized-live-evidence', x.id);
      for (const p of x.thisRoundProgress) assert.ok(p.evidence.startsWith('docs/validation/fayo-wb125-'), x.id);
    } else assert.equal(x.updatedStatus, 'retained-no-autonomous-progress', x.id);
  }
});

test('逐项更新进展与本轮两个运行时证据的真实输出一致', () => {
  const fd182 = upd.items.find(x => x.id === 'FD182');
  const rp = i['intraday8'].find(x => x.id === 'FD182');
  assert.equal(fd182.thisRoundProgress.find(p => p.kind === 'intraday-quote-runtime').verdict, rp.verdict);
  assert.equal(fd182.thisRoundProgress.find(p => p.kind === 'intraday-quote-runtime').actualOutput.backupRecovered, i.summary.backupRecovered);
  const ev09 = upd.items.find(x => x.id === 'EV09');
  assert.equal(ev09.thisRoundProgress.length, 1);
  assert.equal(ev09.thisRoundProgress[0].kind, 'phoenix-backend-runtime');
  const ruled = e['missingRouteResolution'].find(x => x.id === 'EV09');
  assert.equal(ruled.verdict, 'semantic-carrier-ruled');
  assert.equal(i.summary.replayRows, 50);
  assert.equal(e.summary.totalContracts, 42);
  assert.equal(e.summary.contractsWithMismatches, 0);
  assert.ok(fs.existsSync(path.join(P, 'fayo-wb125-final-closure-20261226.md')));
});

test('冻结接口与本轮边界未变', () => {
  const { diagnosticImplementationManifest, SEEDS } = require(path.join(V6, 'src/core/evolution-diagnostic-version'));
  const { buildSignalRuleSourceManifest } = require(path.join(V6, 'src/core/signal-rule-manifest'));
  const d = diagnosticImplementationManifest(V6);
  versions.verifyCurrent(d);
  {
    const d = versions.historical().diagnostic;
    assert.equal(d.files.length, 456);
    assert.equal(d.fingerprint, '76a314100881122a910b5ebcb36934b4e593bdc7340b5bb0b68292c8a0eaa525');
  }
  assert.equal(d.files.some(x => x.path === 'server.js'), false);
  const s = buildSignalRuleSourceManifest(V6);
  assert.equal(s.status, 'complete');
  assert.equal(s.files.length, 25);
  assert.equal(s.fingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const s = versions.historical().signal;
    assert.equal(s.fingerprint, 'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
  }
  assert.equal(SEEDS.length, 26);
  assert.equal(e.summary.newHttpRoutes, 0);
  assert.equal(e.summary.serverJsModified, false);
  assert.equal(e.summary.frozenFingerprintChanged, false);
  assert.equal(i.summary.newHttpRoutes, 0);
  assert.equal(i.summary.serverJsModified, false);
  assert.equal(ruling.formalSignoff, false);
  assert.equal(reg.formalSignoff, false);
  assert.equal(upd.trueRemainingUnchanged, true);
});
