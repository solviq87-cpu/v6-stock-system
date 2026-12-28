import { test } from 'node:test';
import assert from 'node:assert/strict';
import { diagView, diagErrorView, poolGenericState, fourteenView, strategy36View, evidenceUrl, paperView, scalarRows } from '../public/nova/muse-wiring-batch10.mjs';

test('diag ok=false financial分区不吞错', () => {
  const v = diagView({ ok: false, financial: { error: { message: 'x' } }, backoff: { a: 1 } });
  assert.equal(v.state, 'partial');
  assert.ok(v.financialError);
  assert.equal(v.sections.find(s => s.key === 'backoff').present, true);
  assert.equal(v.sections.find(s => s.key === 'dayGuard').present, false);
  assert.equal(diagView({ ok: true }).state, 'missing'); // ok=true 但分区全缺失不报正常
  assert.equal(diagView({ ok: true, backoff: {}, dayGuard: {}, financial: {}, notificationArchive: {} }).state, 'ready');
  assert.equal(diagView(null).state, 'missing');
});

test('poolGenericState 缺档不计0真实空才0', () => {
  assert.equal(poolGenericState({ freezeUnavailable: true, rows: [] }).count, null);
  assert.equal(poolGenericState({ locked: true }).state, 'locked');
  assert.equal(poolGenericState({ ready: false }).count, null);
  assert.deepEqual(poolGenericState({ rows: [] }), { state: 'empty', label: '真实空池', count: 0 });
  assert.equal(poolGenericState({ candidates: [1, 2] }).count, 2);
  assert.equal(poolGenericState(null).count, null);
});

test('fourteenView unknown优先', () => {
  const v = fourteenView({ fourteenReview: { status: 'available', tradeDate: '2026-12-18', items: [
    { i: 1, name: 'a', val: 1, threshold: 0, op: '>=', ok: true }, { i: 2, name: 'b', val: null, ok: true }, { i: 3, name: 'c', unknown: true, val: 9 },
  ] } });
  assert.equal(v.judged, 1);
  assert.equal(v.items[1].label, '未判定');
  assert.equal(v.items[2].val, null);
  assert.equal(fourteenView({}).state, 'missing');
});

test('strategy36View insufficient未判定', () => {
  const v = strategy36View({ catalog: { strategies: [{ id: 's1', name: 'x' }] },
    result: { code: '600000', evaluations: [{ id: 's1', status: 'insufficient_data', checks: [{ field: 'volumeRatio', value: null, pass: null }] }] } });
  assert.equal(v.catalogCount, 1);
  assert.match(v.evaluations[0].label, /未判定/);
  assert.equal(v.evaluations[0].checks[0].pass, null);
});

test('evidenceUrl mode/date契约', () => {
  assert.equal(evidenceUrl('templates', '600000').url, '/api/research/evidence-workbench?mode=templates');
  assert.match(evidenceUrl('evidence-gaps', '000586').url, /symbol=000586/);
  assert.equal(evidenceUrl('signals', '000586', '2026-12-18').url, '/api/signals/evidence?code=000586&date=2026-12-18');
  assert.equal(evidenceUrl('signals', '000586', '').ok, false);
  assert.equal(evidenceUrl('evidence-gaps', '586').ok, false);
});

test('paperView 两次查询同账户同日同版本才对账，冲突停对账', () => {
  const fp = 'a'.repeat(64);
  const ce = { status: 'reconciled', accountId: 'pool', day: '2026-12-18', checkedAt: 1766000000000,
    revision: 3, fingerprint: fp, canTrade: false };
  const acct = (over = {}) => ({ name: 'A', accountId: 'pool', equity: 100, marketValue: 95, initial: 100,
    accounting: { status: 'reconciled', availableCash: 5, reservedCash: 0, cash: 5,
      positions: [{ code: '600000', shares: 100 }], cashEvidence: { ...ce }, ...over } });
  const paper = { paper: { pool: acct(), pre: null } };
  const good = paperView(paper, { paper: { pool: { ...acct(), eventCount: 3 } } });
  assert.equal(good[0].state, 'ready');
  assert.equal(good[0].availableCash, 5);
  assert.equal(good[0].reservedCash, 0);
  assert.equal(good[0].positionsCount, 1);
  assert.equal(good[1].state, 'missing');
  // 两次读之间 revision 变化 -> 冲突停对账，金额不合并
  const rev = paperView(paper, { paper: { pool: acct({ cashEvidence: { ...ce, revision: 4 } }) } });
  assert.equal(rev[0].state, 'conflict');
  assert.equal(rev[0].availableCash, null);
  assert.equal(rev[0].positionsCount, null);
  // fingerprint / 同日 / 账户冲突
  assert.equal(paperView(paper, { paper: { pool: acct({ cashEvidence: { ...ce, fingerprint: 'b'.repeat(64) } }) } })[0].state, 'conflict');
  assert.equal(paperView(paper, { paper: { pool: acct({ cashEvidence: { ...ce, day: '2026-12-17' } }) } })[0].state, 'conflict');
  // 未知余额留空不显0；缺失持仓显未知
  const unk = paperView(paper, { paper: { pool: acct({ availableCash: null, positions: null }) } });
  assert.equal(unk[0].availableCash, null);
  assert.equal(unk[0].positionsCount, null);
  assert.notEqual(unk[0].state, 'ready');
  // 只读拒绝：账本查询失败原因保留
  const denied = paperView(paper, null, { ledgerError: { status: 403, message: 'forbidden' } });
  assert.match(denied[0].note, /forbidden/);
  assert.equal(denied[0].availableCash, null);
});

test('diag 逐项展开不显 undefined/[object Object]，身份/网络错误不吞', () => {
  const v = diagView({ ok: false, financial: { error: { message: 'x' } },
    backoff: { until: 't', nested: { a: 1 }, list: [{ code: '600000' }] } });
  const rows = v.sections.find(x => x.key === 'backoff').rows;
  assert.ok(rows.every(r => !/undefined|object Object/.test(r.display)));
  assert.match(rows.find(r => r.field === 'list').display, /600000/);
  assert.equal(diagView({ ok: false }).state, 'error');
  assert.equal(diagErrorView({ status: 401, message: 'no' }).kind, 'identity');
  assert.equal(diagErrorView(new TypeError('fetch failed')).kind, 'network');
});

test('strategy36 research_candidate 语义与计数分列', () => {
  const v = strategy36View({ catalog: { strategies: [{ id: 's1' }] }, result: { code: '300470',
    evaluations: [{ id: 'a', status: 'research_candidate', checks: [] },
      { id: 'b', status: 'not_matched', checks: [] },
      { id: 'c', status: 'insufficient_data', checks: [] }] } });
  assert.match(v.evaluations[0].label, /研究候选.*非正式入池/);
  assert.deepEqual([v.counts.researchCandidate, v.counts.notMatched, v.counts.insufficient], [1, 1, 1]);
});

test('scalarRows 缺失显—数组报行数', () => {
  const rows = scalarRows({ a: 0, b: null, c: [1, 2], d: { x: 1, y: null } });
  assert.equal(rows.find(r => r.field === 'a').display, '0');
  assert.equal(rows.find(r => r.field === 'b').missing, true);
  assert.match(rows.find(r => r.field === 'c').display, /0=1/);
});
