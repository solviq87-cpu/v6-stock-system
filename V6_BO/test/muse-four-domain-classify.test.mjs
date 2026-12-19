import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyFourDomains, POOLS22_NAMES, PATTERNS6_NAMES,
} from '../public/nova/muse-four-domain-classify.mjs';

const fullPools = () => POOLS22_NAMES.map((pool, i) => ({
  id: `p${i}`, pool, state: i % 2 ? 'empty' : 'ready',
  rows: i % 2 ? [] : [{ code: '600000' }], count: i % 2 ? 0 : 1,
}));
const fullFourteen = () => ({
  status: 'ok', total: 14, judged: 14, hit: 9, miss: 5, unknown: 0,
  viewOverclaims: false, issues: [],
  items: Array.from({ length: 14 }, (_, i) => ({
    i: i + 1, recomputed: i < 9 ? 'hit' : 'miss' })),
});
const fullPatterns = () => ({
  status: 'ok',
  patterns: PATTERNS6_NAMES.map(name => ({ name, metrics: { x: 1 } })),
});
const fullEvidence = () => PATTERNS6_NAMES.map(name => ({
  id: `pattern-${name}`, value: 1, op: '>=', threshold: 0 }));
const fullRules = (n = 36) => ({
  state: 'ready', catalogCount: n,
  catalog: Array.from({ length: n }, (_, i) => ({ id: `r${i + 1}` })),
  evaluations: Array.from({ length: n }, (_, i) => ({
    id: `r${i + 1}`, status: 'research_candidate' })),
  counts: { researchCandidate: n, notMatched: 0, insufficient: 0, disabled: 0, total: n },
});

test('四域齐全才 complete，研究候选不升级 formalHit', () => {
  const r = classifyFourDomains({
    poolBoard: fullPools(), fourteenRecheck: fullFourteen(),
    patterns6: fullPatterns(), patterns6Evidence: fullEvidence(),
    strategy36View: fullRules(),
  });
  assert.equal(r.status, 'complete');
  assert.equal(r.completeDomains, 4);
  assert.equal(r.remaining.length, 0);
  assert.equal(r.domains[3].formalHit, null);
});

test('36规则仅1条 evaluation 的 view ready 是过报，降 partial', () => {
  const r = classifyFourDomains({ strategy36View: fullRules(1) });
  const d = r.domains[3];
  assert.equal(d.status, 'partial');
  assert.equal(d.viewOverclaims, true);
  assert.ok(d.issues.some(s => s.includes('evaluations-1-not-36')));
  assert.ok(r.remaining.some(x => x.id === 'rules36-missing-evaluations'));
});

test('36规则 catalog/evaluation 错配与重复 id 不 complete', () => {
  const v = fullRules();
  v.evaluations[35] = { id: 'r1', status: 'not_matched' };
  const d = classifyFourDomains({ strategy36View: v }).domains[3];
  assert.equal(d.status, 'partial');
  assert.ok(d.issues.some(s => s.includes('duplicate')));
  assert.ok(d.issues.some(s => s.includes('without-evaluation')));
});

test('22池缺池/重复/行数矛盾按规范全集报剩余编号', () => {
  const board = fullPools().slice(0, 20);
  board.push({ ...board[0] });
  board[1] = { ...board[1], state: 'ready', rows: [], count: 3 };
  const d = classifyFourDomains({ poolBoard: board }).domains[0];
  assert.equal(d.status, 'partial');
  assert.ok(d.remaining.some(x => x.id === 'POOL21'));
  assert.ok(d.remaining.some(x => x.id === 'POOL22'));
  assert.ok(d.remaining.some(x => x.id === 'POOL02'));
  assert.ok(d.issues.some(s => s.includes('duplicate')));
});

test('十四 view 过报/unknown 不 complete，剩余逐条列', () => {
  const f = fullFourteen();
  f.status = 'partial'; f.judged = 13; f.hit = 8; f.unknown = 1;
  f.viewOverclaims = true; f.items[0].recomputed = 'unknown';
  const d = classifyFourDomains({ fourteenRecheck: f }).domains[1];
  assert.equal(d.status, 'partial');
  assert.deepEqual(d.remaining, [{ id: 'fourteen-1', state: 'unknown' }]);
});

test('六形态无 spec 证据指标齐全也只 partial，不判命中', () => {
  const d = classifyFourDomains({ patterns6: fullPatterns() }).domains[2];
  assert.equal(d.status, 'partial');
  assert.equal(d.withMetrics, 6);
  assert.equal(d.judged, 0);
  assert.ok(d.remaining.every(x => x.state === 'no-spec-unknown'));
});

test('全缺失为 missing，模拟/拒绝为 blocked 不冒充 missing', () => {
  assert.equal(classifyFourDomains({}).status, 'missing');
  assert.equal(classifyFourDomains(null).status, 'missing');
  const r = classifyFourDomains({
    fourteenRecheck: { status: 'simulated', items: [], issues: [] },
    strategy36View: { state: 'simulated' },
  });
  assert.equal(r.domains[1].status, 'blocked');
  assert.equal(r.domains[3].status, 'blocked');
});
