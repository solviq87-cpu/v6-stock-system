// 40卡证据缺口逐卡判定汇总层专项：判定互斥对账/责任归属/派单
// 顺序/本地卡纠正/真实回包0如实。计数锚点来自 2026-12-19 离线
// 审计实测（契约22+note12+无证据6=40，105路由73无字段）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgeCardGap, judgeAllCardGaps, gapDispatchQueue,
  cardGapSummary, GAP_VERDICTS } from '../public/nova/muse-card-gap.mjs';

test('逐卡判定五档互斥合计40,与证据三档对账', () => {
  const all = judgeAllCardGaps();
  assert.equal(all.cards, 40);
  assert.deepEqual(all.byVerdict, {
    'contract-full-routes': 5, 'contract-partial-routes': 17,
    'note-only': 12, 'no-evidence': 5, 'local-no-route': 1 });
  assert.equal(all.reconciliation.verdictSum, 40);
  assert.equal(all.reconciliation.equalsCards, true);
  assert.equal(all.reconciliation.evidenceSum, 40);
  assert.equal(all.totals.contractCards, 22);
  assert.equal(all.totals.noteCards, 12);
  assert.deepEqual(all.totals.noEvidenceCards,
    ['C20', 'C21', 'C26', 'C34', 'C35', 'C36']);
  // 每卡 verdict 合法且单选
  for (const c of all.perCard) assert.ok(GAP_VERDICTS[c.verdict], c.cardId);
  assert.equal(new Set(all.perCard.map(c => c.cardId)).size, 40);
});

test('真实回包0如实:全卡未验未签收,汇总不升级', () => {
  const all = judgeAllCardGaps();
  assert.equal(all.responseVerifiedCards, 0);
  assert.equal(all.formallyAcceptedNew, 0);
  for (const c of all.perCard) {
    assert.equal(c.responseVerified, false, c.cardId);
    assert.equal(c.acceptance, 'not-accepted', c.cardId);
  }
  // 即使契约覆盖全部路由也只是等回包,不是已验收
  const full = all.perCard.filter(c => c.verdict === 'contract-full-routes');
  assert.deepEqual(full.map(c => c.cardId),
    ['C01', 'C03', 'C05', 'C12', 'C18']);
  for (const c of full) {
    assert.equal(c.severity, 'awaiting-response');
    assert.equal(c.primaryOwner, 'login-real-response');
    assert.deepEqual(c.gaps.map(g => g.kind), ['response-unverified']);
  }
  assert.deepEqual(cardGapSummary(), {
    cards: 40, contractFullRoutes: 5, contractPartialRoutes: 17,
    noteOnly: 12, noEvidence: 5, localNoRoute: 1,
    routesWithoutContractFields: 73,
    responseVerifiedCards: 0, formallyAcceptedNew: 0 });
});

test('缺口结构化归属:契约归主工程,语义归前端,回包归登录', () => {
  const all = judgeAllCardGaps();
  assert.equal(all.totals.uniqueRoutes, 105);
  assert.equal(all.totals.routesWithoutContractFields, 73);
  assert.equal(all.totals.uniqueContractBindings, 268);
  assert.equal(all.gapKindCounts['response-unverified'], 39); // 本地卡除外
  assert.equal(all.gapKindCounts['no-contract'], 5);
  assert.equal(all.gapKindCounts['note-only-contract-missing'], 12);
  assert.equal(all.gapKindCounts['routes-without-fields'], 17);
  const owners = Object.values(all.ownerQueue).flat();
  assert.equal(owners.length, 40);
  assert.equal(all.ownerQueue['main-engine-contract'].length, 34);
  assert.equal(all.ownerQueue['login-real-response'].length, 5);
  assert.deepEqual(all.ownerQueue['owner-confirm'], ['C36']);
  // C06 语义未收录单列,不掩盖其路由缺口与回包未验
  const c06 = judgeCardGap('C06');
  assert.equal(c06.verdict, 'contract-partial-routes');
  assert.ok(c06.semanticUnknown > 0);
  assert.deepEqual(c06.gaps.map(g => g.kind),
    ['routes-without-fields', 'semantic-unknown', 'response-unverified']);
  assert.equal(c06.gaps[1].owner, 'frontend-semantics');
  // C26 无证据且路由最多(9条),阻断级
  const c26 = judgeCardGap('C26');
  assert.equal(c26.verdict, 'no-evidence');
  assert.equal(c26.severity, 'blocking');
  assert.equal(c26.routeCount, 9);
  assert.equal(c26.primaryOwner, 'main-engine-contract');
});

test('本地卡C36纠正口径:不归主工程补契约,不声称云端同步', () => {
  const c36 = judgeCardGap('C36');
  assert.equal(c36.verdict, 'local-no-route');
  assert.equal(c36.severity, 'local');
  assert.deepEqual(c36.gaps.map(g => g.kind), ['local-sync-unverified']);
  assert.match(c36.nextAction, /云端同步/);
  assert.equal(c36.responseVerified, false);
});

test('派单队列:阻断先行,P0优先,无字段路由多者先行,顺序确定', () => {
  const q = gapDispatchQueue();
  assert.equal(q.length, 40);
  assert.deepEqual(q, gapDispatchQueue()); // 可复跑
  const sev = q.map(r => r.severity);
  assert.equal(sev.filter(s => s === 'blocking').length, 17);
  assert.equal(sev.indexOf('major'), 17);
  assert.equal(sev.indexOf('awaiting-response'), 34);
  assert.equal(q.at(-1).cardId, 'C36'); // 本地最后
  // 阻断级内 P0 在 P1/P2 之前
  const blocking = q.slice(0, 17);
  const firstNonP0 = blocking.findIndex(r => r.priority !== 'P0');
  assert.ok(blocking.slice(firstNonP0).every(r => r.priority !== 'P0'));
  for (const r of q) {
    assert.equal(r.responseVerified, false, r.cardId);
    assert.ok(r.nextAction.length > 0, r.cardId);
  }
});

test('异常输入:未知卡/小写/空白/非字符串不冒充判定', () => {
  for (const bad of ['C99', '', null, undefined, 42, {}]) {
    const r = judgeCardGap(bad);
    assert.equal(r.verdict, 'unknown-card', String(bad));
    assert.equal(r.responseVerified, false);
    assert.equal(r.acceptance, 'not-accepted');
  }
  assert.equal(judgeCardGap(' c01 ').cardId, 'C01');
  assert.equal(judgeCardGap('c01').verdict, 'contract-full-routes');
  // 返回值互不共享:改一份不污染下一份
  const a = judgeCardGap('C02');
  a.routesWithoutFields.push('/api/fake');
  a.gaps.length = 0;
  const b = judgeCardGap('C02');
  assert.ok(!b.routesWithoutFields.includes('/api/fake'));
  assert.ok(b.gaps.length > 0);
});
