'use strict';
/**
 * DTL sprint B 42.a / 45.a descriptive-method evidence (synthetic input).
 *
 * 42.a: multiple success cases (>=4) plus failure controls (>=3) run
 * through the ORIGINAL entry readPickReviewResearch; the success class
 * common-feature summary (score/opposition means, sector and
 * ruleFingerprint counts, denominators/missing) is asserted against
 * hand-computed values, with the failure class as contrast. Empty and
 * single-success runs must explicitly say the sample is insufficient.
 * 45.a: structured exclusionKind blocked rows (risk-reward-discipline,
 * quote-gate) plus legacy-field / unknown-kind / missing-kind rows run
 * through the same entry; exclusionStrataByKind layers are asserted
 * (samples / correctRejection / missed / meanExcessPct), legacy and
 * unknown kinds form their own strata and are never guessed into a
 * known kind, and filterValueVerdict stays 'unknown'.
 *
 * proofLimit: descriptive method on synthetic input only. This does not
 * certify real common features of successful signals, statistical
 * advantage (42.b), causal filter value (45.b), or whole items 42/45.
 */
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { dailyReview, freezeBoard, readPickReviewResearch } = require('../src/core/daily-pick-review');
const { appendEvent } = require('../src/core/research-workspace-store');

const day = '2026-11-20', at = Date.parse(day + 'T10:10:00+08:00');
const target = '2026-11-23', after = Date.parse(target + 'T16:10:00+08:00');
const authorize = () => true;
const ruleFp = 'd'.repeat(64);
const near = (actual, expected) =>
  assert.ok(Math.abs(actual - expected) < 1e-9, `${actual} != ${expected}`);

// Selected rows: price 10 for all, T+1 close decides changePct.
// success (successPct=2): +10/+5/+8/+3, scores 90/80/85/75,
//   opposition views 1/0/2/1, sectors bank/bank/tech/bank.
// failure: -10/-5/-2, scores 60/55/65, opposition 3/2/4,
//   sectors tech/tech/bank.
// Blocked rows (missedPct=5), benchmark index +1% for every row, so
// excessPct = changePct - 1:
//   risk-reward-discipline: -10/-5 correct-rejection, +10 missed
//   quote-gate:             +2 correct-rejection, +6 missed
//   legacy excludedBy:      -10 correct-rejection (own stratum)
//   unknown kind:           -5 type unknown (own stratum, not guessed)
//   missing kind:           +10 type unknown (own stratum, not missed)
const SELECTED = [
  ['600001', 11, 90, 1, 'bank'], ['600002', 10.5, 80, 0, 'bank'],
  ['600003', 10.8, 85, 2, 'tech'], ['600004', 10.3, 75, 1, 'bank'],
  ['600011', 9, 60, 3, 'tech'], ['600012', 9.5, 55, 2, 'tech'],
  ['600013', 9.8, 65, 4, 'bank'],
];
const BLOCKED = [
  ['600021', 9, { exclusionKind: 'risk-reward-discipline' }],
  ['600022', 9.5, { exclusionKind: 'risk-reward-discipline' }],
  ['600023', 11, { exclusionKind: 'risk-reward-discipline' }],
  ['600024', 10.2, { exclusionKind: 'quote-gate' }],
  ['600025', 10.6, { exclusionKind: 'quote-gate' }],
  ['600026', 9, { excludedBy: 'risk-gate' }],
  ['600027', 9.5, { exclusionKind: 'new-gate-x' }],
  ['600028', 11, {}],
];
const INDEX_SERIES = [{ code: '1.000001', knownAt: after - 1000, day: target,
  source: 'archived-index', bars: [[target, 3030]] }]; // 3000 -> 3030 = +1%

function runEntry(t, selected, blocked) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fayo-sprintb-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const cfg = { root: path.join(dir, 'picks'),
    workspaceRoot: path.join(dir, 'research'), day, authorize };
  const board = { authority: 'fayo-decision-center', schemaVersion: 1, day,
    calculatedAt: at, sessionOpen: true, ruleVersion: 'native-test-rule',
    ruleFingerprint: ruleFp,
    scan: { status: 'finished', validQuotes: 99, examined: 99 },
    weather: { status: 'green', canConsider: true }, reasons: [],
    reviewIndices: [{ code: '1.000001', price: 3000, source: 'tencent-index',
      quoteAt: at - 500, receivedAt: at - 200 }],
    cards: selected.map(([code, , score, opp, sector], i) => {
      const decisionId = String(i + 1).repeat(64);
      return { code, authority: 'fayo-decision-center', day, decisionId,
        reason: 'synthetic', priceBasis: 'unadjusted', score, sector,
        plan: { decisionId, buyLow: 9.8, buyHigh: 10, target: 12, stop: 9 },
        quoteBasis: { code, price: 10, source: 'tencent',
          quoteAt: at - 500, receivedAt: at - 200 },
        council: { views: Array.from({ length: opp },
          (_, j) => ({ label: 'v' + j, vote: '反对' })) },
        resonanceStrategies: [{ id: 'volume', label: '量价' }],
        conclusion: { evidence: [] } };
    }),
    reviewControls: blocked.map(([code, , extra]) => ({ code, role: 'blocked',
      reason: 'synthetic-blocked', score: 50, price: 10,
      priceBasis: 'unadjusted', quoteAt: at - 500, receivedAt: at - 100,
      source: 'tencent', ...extra })) };
  freezeBoard(cfg.root, board, { now: at, authorize });
  for (const [code, close] of [...selected, ...blocked])
    appendEvent(cfg.workspaceRoot, 'analysis',
      { asOf: after - 2000, symbol: code, provider: 'tencent',
        observationHash: 'e'.repeat(64), priceBasis: 'unadjusted',
        bars: [{ date: target, open: 10, high: Math.max(10, close),
          low: Math.min(10, close), close, volume: 9000,
          knownAt: after - 3000, corporateAction: false,
          corporateActionKnownAt: after - 4000 }] },
      { requestId: 'bar_' + code, now: after });
  dailyReview({ ...cfg, now: after + 100, save: true, indexSeries: INDEX_SERIES });
  return readPickReviewResearch({ ...cfg, now: after + 100,
    indexSeries: INDEX_SERIES,
    caseContractThresholds: { successPct: 2, missedPct: 5 },
    caseFeatureMinSamples: 3 });
}

test('42.a success common features vs failure contrast via original entry', t => {
  const view = runEntry(t, SELECTED, BLOCKED);
  const ev = view.caseFeatureEvidence;
  assert.equal(ev.denominator, 15); // 7 selected + 8 blocked
  assert.equal(ev.reconciled, true);
  assert.equal(ev.verifiedCases, 13); // unknown-kind + missing-kind refused
  assert.equal(ev.unverifiedExcluded, 2);
  assert.equal(ev.status, 'descriptive-only');
  assert.equal(ev.successSampleStatus, 'descriptive-only');
  assert.equal(ev.statisticalAdvantageVerified, false);
  assert.equal(ev.filterValueVerified, false);
  assert.equal(ev.causalClaim, false);

  const s = ev.classes.success, f = ev.classes.failure;
  assert.equal(s.samples, 4); assert.equal(f.samples, 3);
  near(s.shareOfVerifiedPct, 400 / 13);
  // Hand-computed: success change (10+5+8+3)/4=6.5, excess minus 1% index.
  near(s.changePct.mean, 6.5); near(s.excessPct.mean, 5.5);
  assert.equal(s.excessPct.known, 4); assert.equal(s.excessPct.missing, 0);
  assert.equal(s.grossOnly, 0); // benchmark reached every case
  near(f.changePct.mean, -17 / 3); near(f.excessPct.mean, -20 / 3);
  // Common-feature summary: score (90+80+85+75)/4=82.5 vs (60+55+65)/3=60;
  // opposition views (1+0+2+1)/4=1 vs (3+2+4)/3=3.
  near(s.features.score.mean, 82.5);
  assert.equal(s.features.score.known, 4);
  assert.equal(s.features.score.missing, 0);
  assert.equal(s.features.score.denominator, 4);
  near(f.features.score.mean, 60);
  near(s.features.opposition.mean, 1);
  near(f.features.opposition.mean, 3);
  assert.deepEqual(s.features.sector.counts, { bank: 3, tech: 1 });
  assert.equal(s.features.sector.missing, 0);
  assert.deepEqual(f.features.sector.counts, { tech: 2, bank: 1 });
  assert.deepEqual(s.features.ruleFingerprint.counts, { [ruleFp]: 4 });
  assert.deepEqual(f.features.ruleFingerprint.counts, { [ruleFp]: 3 });
  // Benchmark comparison is descriptive only even when minSamples met.
  assert.equal(ev.benchmarkComparison.status, 'descriptive-only');
  near(ev.benchmarkComparison.successMeanExcessPct, 5.5);
  near(ev.benchmarkComparison.failureMeanExcessPct, -20 / 3);
  assert.equal(ev.benchmarkComparison.statisticalAdvantageVerified, false);
  assert.ok(view.researchNextActions.includes(ev.nextAction));
});

test('45.a exclusion strata by structured kind via original entry', t => {
  const view = runEntry(t, SELECTED, BLOCKED);
  const ev = view.caseFeatureEvidence;
  assert.equal(ev.blockedDenominator, 8); // every blocked row in a stratum
  assert.equal(ev.verifiedBlockedDenominator, 6);
  assert.equal(ev.strataOnlyBlocked, 2);
  const strata = ev.exclusionStrataByKind;
  assert.deepEqual(Object.keys(strata).sort(),
    ['legacy-field', 'missing', 'quote-gate', 'risk-reward-discipline',
     'unknown-kind']);
  // risk-reward: excess -11/-6/+9 -> mean -8/3.
  assert.equal(strata['risk-reward-discipline'].samples, 3);
  assert.equal(strata['risk-reward-discipline'].correctRejection, 2);
  assert.equal(strata['risk-reward-discipline'].missed, 1);
  assert.equal(strata['risk-reward-discipline'].excessPctKnown, 3);
  near(strata['risk-reward-discipline'].meanExcessPct, -8 / 3);
  // quote-gate: excess +1/+5 -> mean 3.
  assert.equal(strata['quote-gate'].samples, 2);
  assert.equal(strata['quote-gate'].correctRejection, 1);
  assert.equal(strata['quote-gate'].missed, 1);
  near(strata['quote-gate'].meanExcessPct, 3);
  // Legacy excludedBy is its own stratum, never guessed into a kind.
  assert.equal(strata['legacy-field'].samples, 1);
  assert.equal(strata['legacy-field'].correctRejection, 1);
  assert.equal(strata['legacy-field'].missed, 0);
  near(strata['legacy-field'].meanExcessPct, -11);
  // Unknown / missing kind: own stratum, type refused so neither
  // correct-rejection nor missed is claimed, outcome still observed.
  assert.equal(strata['unknown-kind'].samples, 1);
  assert.equal(strata['unknown-kind'].correctRejection, 0);
  assert.equal(strata['unknown-kind'].missed, 0);
  near(strata['unknown-kind'].meanExcessPct, -6);
  assert.equal(strata['missing'].samples, 1);
  assert.equal(strata['missing'].correctRejection, 0);
  assert.equal(strata['missing'].missed, 0); // +10% is not claimed missed
  near(strata['missing'].meanExcessPct, 9);
  for (const s of Object.values(strata))
    assert.equal(s.filterValueVerdict, 'unknown');
  // Strata reconcile with class counts: CR 2+1+1=4, missed 1+1=2.
  assert.equal(ev.classes['correct-rejection'].samples, 4);
  assert.equal(ev.classes.missed.samples, 2);
  assert.equal(Object.values(strata).reduce((n, s) => n + s.samples, 0),
    ev.blockedDenominator);
});

test('42.a empty and single success samples are explicitly insufficient', t => {
  const single = runEntry(t, [SELECTED[0]], []);
  assert.equal(single.caseFeatureEvidence.classes.success.samples, 1);
  assert.equal(single.caseFeatureEvidence.successSampleStatus,
    'insufficient-single-success-sample');
  assert.equal(single.caseFeatureEvidence.benchmarkComparison.status,
    'unknown'); // failure side empty: no comparison claimed

  const none = runEntry(t, SELECTED.slice(4), []); // failures only
  assert.equal(none.caseFeatureEvidence.classes.success.samples, 0);
  assert.equal(none.caseFeatureEvidence.successSampleStatus,
    'unknown-no-success-samples');
  assert.equal(none.caseFeatureEvidence.classes.success.features.score.mean,
    null);
  assert.deepEqual(
    none.caseFeatureEvidence.classes.success.features.sector.counts, {});
});

test('isolated C37 uses frozen denominators, rejects mixed clocks and never certifies filter value',async t=>{
 const {reviewCaseLines}=await import('../public/nova/daily-pick-review.mjs');
 const view=runEntry(t,SELECTED,BLOCKED);
 const lines=reviewCaseLines(view).join('\n');
 assert.match(lines,/原始案例 15，核对 13/);
 assert.match(lines,/成功 4 .*超额均值 5\.50%/);
 assert.match(lines,/排除后效/);
 assert.match(lines,/600021 · 排除 · 盈亏比 .*毛变动 -10.00% · 超额 -11.00%/);
 const projection=view.controlCaseProjection;
 const undeclared={...view,controlCaseProjection:{...projection,thresholdsStatus:'not-declared',thresholds:null}};
 const raw=reviewCaseLines(undeclared).join('\n');
 assert.match(raw,/600024 · 排除 · 报价门禁/);
 assert.match(raw,/分类及效果未知/);
 assert.doesNotMatch(raw,/正确拒绝 [0-9]|漏选 [0-9]/);
 const wrong=structuredClone(view);
 wrong.controlCaseProjection.cases[0].code='600000';
 assert.match(reviewCaseLines(wrong)[0],/未核齐/);
 const omitted=structuredClone(view);
 omitted.controlCaseProjection.cases.pop();
 assert.match(reviewCaseLines(omitted)[0],/未核齐/);
 assert.match(lines,/不能证明过滤有效/);
 const c=view.caseFeatureEvidence;
 for(const invalid of [{...view,asOf:view.asOf+1},{...view,caseFeatureEvidence:{...c,verifiedCases:14}},
   {...view,caseFeatureEvidence:{...c,canTrade:true}},{...view,day:'wrong'}]){
   assert.match(reviewCaseLines(invalid)[0],/未核齐/);
 }
 assert.match(reviewCaseLines({status:'no-freeze'})[0],/数量未知/);
});
