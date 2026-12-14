'use strict';
// DTL slice G next-batch consumer projections (preparation only; acceptance
// unchanged 43/80, 357/452). Covers 09.i,19.a,20.a,25.a,26.a,27.a/b,28.a,
// 30.a/b/d/e/f/g (+30.c explicit unknown),31.a/b,47.b/c,48.c/e,49.b-h,51.a-d.
const test = require('node:test');
const assert = require('node:assert/strict');
const { admitSimilarEntityCandidates } = require('../src/core/similar-entity-query');
const { projectMainlineRotation } = require('../src/core/market-linkage-history');
const { projectRegimeTransitions, projectRecoveryOrder } = require('../src/core/observed-market-regime');
const { buildEnvironmentMatrix, declaredLeaves } = require('../src/core/strategy-registry-coverage');
const { assessAblationEvidence } = require('../src/core/research-stats-validity');
const workbench = require('../src/core/research-interaction-workbench');

const DAYS = ['2026-12-01','2026-12-02','2026-12-03','2026-12-04','2026-12-07','2026-12-08'];

test('47.b/c candidate admission: historical same-type only, labels mature-known, no score', () => {
  const query = { entityType:'sector', entityId:'BK001', asOf:'2026-12-08',
    features:[{name:'breadth',knownAtRequired:true}], labelHorizons:[5],
    classificationVersion:'v1', membersKnownAt:'2026-12-01', membersEffectiveAt:'2026-12-01' };
  const cand = (over={}) => ({ entityType:'sector', entityId:'BK002', asOf:'2026-12-01',
    classificationVersion:'v1', membersKnownAt:'2026-11-30', membersEffectiveAt:'2026-11-30',
    features:{breadth:{value:0.6,knownAt:'2026-12-01'}},
    labels:{5:{value:0.02,maturedAt:'2026-12-07',knownAt:'2026-12-07'}}, ...over });
  const r = admitSimilarEntityCandidates(query, [
    cand(),
    cand({entityId:'600001'}),                                   // stock-shaped, undeclared
    cand({entityId:'BK003', asOf:'2026-12-08'}),                 // not historical
    cand({entityId:'BK004', features:{breadth:{value:1,knownAt:'2026-12-02'}}}), // future feature
    cand({entityId:'BK005', classificationVersion:'v2'}),
    cand({entityId:'BK006', labels:{5:{value:1,maturedAt:'2026-12-09',knownAt:'2026-12-09'}}}),
    cand(),                                                      // duplicate of first
  ]);
  assert.equal(r.status, 'candidates-admitted-pending-qs-similarity');
  assert.equal(r.similarityScoreComputed, false);
  // BK006 admitted with unknown label; first BK002 rejected as duplicate pair
  assert.deepEqual(r.admitted.map(x=>x.entityId), ['BK006']);
  assert.equal(r.admitted[0].labels[5].status, 'unknown');
  assert.equal(r.rejectedCount, 6);
  assert.ok(r.rejected.some(x=>x.reasons.includes('stock-code-cannot-substitute-entity')||x.reasons.includes('code-shaped-entity-must-declare-index-identity')));
  // workbench original entry consumes candidates; without them stays pending
  const via = workbench.similarEntitySamples('/nonexistent', {...query, candidates:[cand()]});
  assert.equal(via.admittedCount, 1); assert.equal(via.groups.length, 0);
  const pending = workbench.similarEntitySamples('/nonexistent', query);
  assert.equal(pending.status, 'unknown');
});

test('19.a/20.a/09.i rotation: leader change, entered/left top, absence is unknown not a fall', () => {
  const snap = (date, rows) => ({ date, comparison:{ status:'observed-unverified',
    rows: rows.map(([code,rank])=>({code,rank,relativeReturn:0.01,coverage:0.9,role:'mixed'})) } });
  const r = projectMainlineRotation([
    snap(DAYS[0], [['A',1],['B',2],['C',3],['D',4]]),
    snap(DAYS[1], [['A',1],['C',2],['B',3],['D',4]]),
    snap(DAYS[2], [['C',1],['B',2],['D',3]]),            // A absent = unknown
    snap(DAYS[3], [['C',1],['D',2],['B',3],['A',4]]),
  ], { tradeDates: DAYS, topK: 3 });
  assert.equal(r.status, 'observed-descriptive');
  assert.equal(r.leaderChanges, 1);
  assert.equal(r.fundMigrationInferred, false);
  const a = r.boards.find(b=>b.code==='A');
  assert.equal(a.unknownSessions, 1); assert.equal(a.fadingObserved, true); assert.equal(a.leaderSessions, 2);
  assert.deepEqual(r.rotationEvents[1].becameUnknown, ['A']);
  assert.deepEqual(r.rotationEvents[2].leftTop, []);
  // non-consecutive declared dates fail closed
  const gap = projectMainlineRotation([snap(DAYS[0],[['A',1]]), snap(DAYS[2],[['A',1]])], {tradeDates:DAYS});
  assert.equal(gap.status, 'unknown');
});

test('25.a/26.a transitions: unknown breaks dwell, first regime left-censored', () => {
  const rows = DAYS.slice(0,5).map((date,i)=>({date, knownAt:date,
    regime:['risk_off','risk_off','unknown','trend','trend'][i]}));
  const r = projectRegimeTransitions(rows, {tradeDates:DAYS});
  assert.equal(r.status,'observed-descriptive');
  assert.equal(r.transitionCount,0); // unknown between: no invented direct transition
  assert.equal(r.unknownSessions,1); assert.equal(r.currentRegime,'trend'); assert.equal(r.currentSince,DAYS[3]);
  const bad = projectRegimeTransitions(rows.map((x,i)=>i?x:{...x,knownAt:'2026-11-30'}),{tradeDates:DAYS});
  assert.equal(bad.status,'unknown');
});

test('30 recovery order: QS thresholds, confirmation, gap unknown, funds explicit unknown', () => {
  const series = vals => DAYS.map((date,i)=>({date,value:vals[i],knownAt:date}));
  const r = projectRecoveryOrder({ tradeDates:DAYS, troughDate:DAYS[0], asOf:DAYS[5],
    thresholds:{ breadth:{value:0.5,direction:'at-or-above'}, volume:{value:100,direction:'at-or-above'},
      sector:{value:0.5,direction:'at-or-above'}, coreStocks:{value:0.5,direction:'at-or-above'} },
    dimensions:{
      breadth: series([0.2,0.55,0.6,0.6,0.6,0.6]),
      volume:  series([50,60,70,110,120,120]),
      sector:  series([0.2,0.3,0.4,0.45,0.48,0.49]),
      coreStocks: series([0.2,0.55,0.6,0.6,0.6,0.6]).filter(x=>x.date!==DAYS[2]),
      // strategySignals: no threshold supplied
    }});
  assert.equal(r.status,'observed-descriptive');
  assert.deepEqual(r.order.map(g=>g.dimensions), [['breadth'],['volume']]);
  assert.equal(r.dimensions.sector.status,'not-recovered-in-window');
  assert.equal(r.dimensions.coreStocks.status,'unknown');
  assert.equal(r.dimensions.strategySignals.reason,'qs-threshold-not-supplied');
  assert.equal(r.dimensions.funds.status,'unknown');
  assert.match(r.dimensions.funds.reason,/not-substitute/);
});

test('27/28/31/51 matrix: unknown cells, not-wired cannot observe, fair gate needs identical basis', () => {
  const leaves = declaredLeaves();
  const wired = leaves.filter(l=>l.supportStatus==='wired').slice(0,2).map(l=>l.declaredKey);
  const notWired = leaves.find(l=>l.supportStatus!=='wired').declaredKey;
  const fair = { windowStart:'2026-01-01', windowEnd:'2026-06-30', benchmarkId:'bench1',
    executionBasis:'next-open-cost-v1', dataFingerprint:'fp1', sampleCount:120, metric:0.01 };
  const r = buildEnvironmentMatrix({ environments:['risk_off','trend'], cells:[
    {declaredKey:wired[0],environment:'risk_off',status:'observed',...fair},
    {declaredKey:wired[1],environment:'risk_off',status:'observed',...fair},
    {declaredKey:wired[1],environment:'trend',status:'observed',...fair,benchmarkId:'other'},
    {declaredKey:notWired,environment:'risk_off',status:'observed',...fair},
    {declaredKey:'nope',environment:'risk_off',status:'observed',...fair},
  ]});
  assert.equal(r.status,'observed-descriptive');
  assert.equal(r.rankingGate.risk_off.rankingAllowed,true);
  assert.equal(r.rankingGate.trend.rankingAllowed,false);
  assert.ok(r.rejected.some(x=>x.reasons.includes('not-wired-leaf-cannot-be-observed')));
  const row = r.rows.find(x=>x.declaredKey===wired[0]);
  assert.equal(row.cells.trend.status,'unknown-not-supplied');
  assert.equal(row.cells.trend.metric,null);
  assert.equal(r.completeness,'pending-owner-ruling');
});

test('48/49 ablation gate: same-basis + QS floors + significance, else descriptive/unknown', () => {
  const hash = 'a'.repeat(64);
  const side = metric => ({ cohortHash:hash, windowStart:'2026-01-01', windowEnd:'2026-06-30',
    benchmarkId:'b1', executionBasis:'next-open', costBasis:'cost-v1', sampleCount:200, metric });
  const ok = assessAblationEvidence({ kind:'funds', subjectId:'funds-feed',
    baseline:side(0.03), ablated:side(0.01), minSample:100, alpha:0.05,
    significance:{method:'paired-cluster',pValue:0.01}, independentPeriods:3, independentSecurities:50 });
  assert.equal(ok.verdict,'contribution-supported'); assert.ok(Math.abs(ok.delta-0.02)<1e-12);
  const noSig = assessAblationEvidence({ kind:'factor', subjectId:'f1',
    baseline:side(0.03), ablated:side(0.01), minSample:100, independentPeriods:3, independentSecurities:50 });
  assert.equal(noSig.status,'descriptive-only'); assert.equal(noSig.verdict,'unknown');
  const mismatch = assessAblationEvidence({ kind:'news', subjectId:'n1',
    baseline:side(0.03), ablated:{...side(0.01),costBasis:'free'}, minSample:100,
    independentPeriods:3, independentSecurities:50 });
  assert.equal(mismatch.status,'unknown');
  assert.ok(mismatch.reasons.includes('side-mismatch:costBasis'));
  const small = assessAblationEvidence({ kind:'sector', subjectId:'s1',
    baseline:side(0.03), ablated:side(0.01), independentPeriods:3, independentSecurities:50 });
  assert.ok(small.reasons.includes('qs-minSample-not-supplied'));
});
