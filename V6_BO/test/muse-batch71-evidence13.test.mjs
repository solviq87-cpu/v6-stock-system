// batch71 线02 evidence13 严格语义回归：原反例（现行 dispatch 实测假通过）
// 须被 strictEvidence13 拒绝；合法载荷最高 partial，绝不 executed。
import test from 'node:test';
import assert from 'node:assert/strict';
import { strictEvidence13, EVIDENCE13_IDS } from '../public/nova/muse-batch71-evidence13.mjs';
import { PATTERNS6 } from '../public/nova/muse-wiring-batch1.mjs';

const NOW = Date.parse('2026-12-19T12:00:00Z');
const st = extra => ({ sample: { denominator: 100, numerator: 60, source: 'tencent-history', firstKnownAt: NOW - 86400000, decisionAt: NOW - 3600000, ...extra } });
const run = (id, p) => strictEvidence13(id, p, { now: NOW });

test('13 编号齐全且合法载荷全部 partial（不 executed）', () => {
  assert.equal(EVIDENCE13_IDS.length, 13);
  const good = {
    '17.a': st({ pattern: '假突破' }),
    '27.a': { sample: { denominator: 6, numerator: 5, source: 's', firstKnownAt: NOW - 2, decisionAt: NOW - 1, regimes: ['牛', '熊', '震荡'], strategies: ['A', 'B'] } },
    '28.a': st({ regime: '连续跌停' }),
    '31.a': st({ strategies: ['A', 'B'], strategyKind: 'formal' }),
    '31.b': st({ strategies: ['A'], strategyKind: 'research' }),
    '32.j': st({ patterns: [...PATTERNS6], tradability: true }),
    STR05: st({ singleRatePct: 50, combinedRatePct: 60, claimedGainPct: 10 }),
    FN090: { action: 'strategy36Observe', role: 'edit', code: '600000', date: '2026-12-18' },
    FN115: { action: 'ruleComparison', role: 'edit', systems: ['a', 'b', 'c', 'd'], sampleId: 's1' },
    SYS05: { strategyVersion: 'v1', paramsHash: 'a'.repeat(64), inputHash: 'b'.repeat(64), outputHash: 'c'.repeat(64), replayOutputHash: 'c'.repeat(64) },
    SYS06: { signalId: 's1', code: '600000', day: '2026-12-18', hitCriteria: 'h', excludeCriteria: 'e', riskCriteria: 'r', notifyCriteria: 'n', freezeHash: 'a'.repeat(64) },
    EV01: { patterns: [...PATTERNS6], conditions: ['c1', 'c2', 'c3', 'c4', 'c5', 'c6'] },
    FLOW02: { sampleId: 's1', chain: [{ stage: 'scan', sampleId: 's1' }, { stage: 'strategy', sampleId: 's1' }] },
  };
  for (const id of EVIDENCE13_IDS) {
    const r = run(id, good[id]);
    assert.equal(r.state, 'partial', `${id}: ${r.reason}`);
    assert.equal(r.ok, false, id);
  }
  assert.equal(run('STR05', good.STR05).computed.gainPct, 10);
  assert.equal(run('27.a', good['27.a']).computed.cells, 6);
});

test('原反例逐项拒绝（现行 dispatch 曾判 partial/executed）', () => {
  const bad = [
    ['17.a', st({ pattern: 123 })],
    ['27.a', st({ regimes: [], strategies: [] })],
    ['27.a', st({ regimes: ['牛'], strategies: ['A'] })], // 分母100≠格数1
    ['31.a', st({ strategies: 1, strategyKind: 'formal' })],
    ['31.b', st({ strategies: ['A', 'A'], strategyKind: 'research' })],
    ['32.j', st({ patterns: ['only1'], tradability: false })],
    ['32.j', st({ patterns: Array(6).fill('a'), tradability: 'x' })],
    ['STR05', st({ singleRatePct: 999, combinedRatePct: -50 })],
    ['STR05', st({ singleRatePct: 90, combinedRatePct: 10 })], // 共振率与样本率脱钩
    ['FN090', { action: 'strategy36Observe', role: 'edit', code: '600000', date: '2999-01-01' }],
    ['FN090', { action: 'strategy36Observe', role: 'edit', code: '600000', date: '2026-12-18', evaluations: [{ ruleId: 'r1' }] }],
    ['FN115', { action: 'ruleComparison', role: 'edit', systems: ['a', 'a'], sampleId: 's' }],
    ['FN115', { action: 'ruleComparison', role: 'edit', systems: [{}, {}, {}, {}], sampleId: {} }],
    ['SYS05', { strategyVersion: {}, paramsHash: 'a'.repeat(64), inputHash: 'b'.repeat(64), outputHash: 'c'.repeat(64), replayOutputHash: 'c'.repeat(64) }],
    ['SYS05', { strategyVersion: 'v', paramsHash: 'a'.repeat(64), inputHash: 'a'.repeat(64), outputHash: 'a'.repeat(64), replayOutputHash: 'a'.repeat(64) }],
    ['SYS06', { signalId: {}, code: '600000', day: '2999-01-01', hitCriteria: {}, excludeCriteria: [], riskCriteria: true, notifyCriteria: 0, freezeHash: 'a'.repeat(64) }],
    ['EV01', { patterns: ['1', '2', '3', '4', '5', '6'], conditions: ['7', '8', '9', '10', '11', '12'] }],
    ['EV01', { patterns: [...PATTERNS6], conditions: [` ${PATTERNS6[0]}`, 'c2', 'c3', 'c4', 'c5', 'c6'] }],
    ['FLOW02', { sampleId: ' ', chain: [{ stage: 'scan', sampleId: ' ' }, { stage: 'strategy', sampleId: ' ' }] }],
    ['FLOW02', { sampleId: 's', chain: [{ stage: 'strategy', sampleId: 's' }, { stage: 'scan', sampleId: 's' }] }],
    ['FLOW02', { sampleId: 's', chain: [{ stage: 'scan', sampleId: 's' }, { stage: 'scan', sampleId: 's' }, { stage: 'strategy', sampleId: 's' }] }],
    // 共同底座：未来决策时点、负首次可知
    ['17.a', { sample: { denominator: 1, numerator: 1, source: 'x', firstKnownAt: NOW, decisionAt: NOW + 3600000, pattern: 'p' } }],
    ['28.a', { sample: { denominator: 10, numerator: 1, source: 's', firstKnownAt: -5, decisionAt: 0, regime: 'r' } }],
  ];
  for (const [id, p] of bad) {
    const r = run(id, p);
    // 空白 sampleId 判 missing 亦为不放行；其余须 rejected
    assert.ok(['rejected', 'missing'].includes(r.state) && r.state !== 'partial',
      `${id} 应不放行，实际 ${r.state}: ${r.reason}`);
  }
});

test('串项/模拟/未知编号不放行', () => {
  assert.equal(run('EV01', { itemId: 'FLOW02', patterns: [...PATTERNS6], conditions: ['a', 'b', 'c', 'd', 'e', 'f'] }).state, 'rejected');
  assert.equal(run('XX99', {}).state, 'rejected');
  assert.equal(run('17.a', null).state, 'missing');
});
