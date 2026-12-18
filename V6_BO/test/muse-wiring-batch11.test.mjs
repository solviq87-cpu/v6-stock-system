import { test } from 'node:test';
import assert from 'node:assert/strict';
import { turnoverEvidenceView } from '../public/nova/muse-wiring-batch11.mjs';

const payload = { result: { code: '300470', tradeDate: '2026-12-18',
  evidence: { volumeShares: 1000, floatShares: 10000 },
  evaluations: [{ id: 'R1', checks: [
    { field: 'turnoverRate', value: 10, threshold: 5, pass: true, evidenceDate: '2026-12-18' },
    { field: 'floatTurnover', value: 1, pass: true, revoked: true },
    { field: '换手承接', value: null, pass: null, evidenceDate: '2026-12-19' },
    { field: 'volumeRatio', value: 2, pass: true },
  ] }] } };

test('ready: 复算与排除撤回/未来证据', () => {
  const v = turnoverEvidenceView(payload, { code: '300470', date: '2026-12-18', role: 'editor' });
  assert.equal(v.state, 'ready');
  assert.equal(v.turnoverCalc, 10);
  assert.equal(v.satisfiedCount, 1);
  assert.equal(v.canEdit, false);
  assert.deepEqual(v.importAction.explicit, true);
  assert.equal(v.importAction.auto, false);
});
test('身份歧义不展示', () => {
  assert.equal(turnoverEvidenceView(payload, { code: '600000', date: '2026-12-18' }).state, 'identity_mismatch');
  assert.equal(turnoverEvidenceView(payload, { code: '30047', date: '2026-12-18' }).state, 'identity_mismatch');
});
test('日期不一致与断源未运行', () => {
  assert.equal(turnoverEvidenceView(payload, { code: '300470', date: '2026-12-17' }).state, 'date_mismatch');
  assert.equal(turnoverEvidenceView({ ok: false, error: 'source unavailable' }, { code: '300470' }).state, 'not_run');
});
test('缺流通股本不复算不填零；查看者无导入入口', () => {
  const p2 = structuredClone(payload); delete p2.result.evidence.floatShares;
  const v = turnoverEvidenceView(p2, { code: '300470', date: '2026-12-18', role: 'viewer' });
  assert.equal(v.turnoverCalc, null);
  assert.equal(v.importAction, null);
});
