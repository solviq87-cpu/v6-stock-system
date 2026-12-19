// P2-A FD-GET 158 分类与提取补充测试（独占文件，未接共享分发）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { P2A_FDGET158, P2A_COUNTS, P2A_NEAR_COMPLETE_IDS,
  P2A_REMAINING_COMPLEX_IDS, extractField, consumeRoute, summarizeP2A }
  from '../public/nova/muse-p2a-fdget158.mjs';

const NOW = Date.UTC(2026, 11, 19, 10, 0, 0);

test('158 条分类齐全互斥：简单34/中等72/复杂52', () => {
  assert.equal(P2A_FDGET158.length, 158);
  assert.equal(new Set(P2A_FDGET158.map(s => s.id)).size, 158);
  assert.deepEqual({ ...P2A_COUNTS }, { total: 158, simple: 34, medium: 72, complex: 52 });
  assert.equal(P2A_NEAR_COMPLETE_IDS.length, 106);
  assert.equal(P2A_REMAINING_COMPLEX_IDS.length, 52);
  for (const s of P2A_FDGET158) {
    assert.match(s.route, /^\/api\//);
    assert.ok(s.path && s.type && s.permission && s.reason, s.id);
  }
});

test('简单标量：直读、恒定契约、枚举、缺失与 null 分开', () => {
  assert.equal(extractField({ ok: true }, 'FD001').state, 'ok');
  assert.equal(extractField({}, 'FD001').state, 'missing');
  assert.equal(extractField({ ok: null }, 'FD001').state, 'invalid');
  // FD007 恒 false：true 即契约异常
  assert.equal(extractField(
    { notificationArchive: { receiverDeliveryCertified: true } }, 'FD007').state, 'invalid');
  assert.equal(extractField(
    { notificationArchive: { receiverDeliveryCertified: false } }, 'FD007').state, 'ok');
  // FD102 valuationStatus 枚举收紧，任意字符串不放行
  assert.equal(extractField({ valuationStatus: 'pending' }, 'FD102').state, 'ok');
  assert.equal(extractField({ valuationStatus: 'done' }, 'FD102').state, 'invalid');
  // FD046 flowWhy 此前无消费者，现可提取；空串不冒充解释
  assert.equal(extractField({ flowWhy: '主力净流入' }, 'FD046').state, 'ok');
  assert.equal(extractField({ flowWhy: '' }, 'FD046').state, 'invalid');
});

test('中等数组行标量：逐值校验、空数组 missing、串股代码 invalid', () => {
  const rows = consumeRoute({ result: { day: '20261218', status: 'done', asOf: NOW,
    rows: [{ code: '600000', freezeHash: 'abc', price: 10.41, windows: [] },
           { code: '000001', freezeHash: 'def', price: null, windows: [] }] } },
    '/api/decision-center/pick-review', { now: NOW });
  const byId = Object.fromEntries(rows.map(r => [r.id, r]));
  assert.deepEqual(byId.FD155.value, ['600000', '000001']);
  assert.equal(byId.FD155.state, 'ok');
  assert.equal(byId.FD157.state, 'needs-backend'); // wire08 定键未验，不冒充 ok
  const bad = extractField({ result: { rows: [{ code: '60000' }] } }, 'FD155');
  assert.equal(bad.state, 'invalid');
  const empty = extractField({ result: { rows: [] } }, 'FD155');
  assert.equal(empty.state, 'missing');
});

test('中等跨字段：preRate/totalBalance/hasMore/count-shown/快照', () => {
  const pre = consumeRoute({ day: '20261218', sealedN: 30, preN: 40, preRate: 10,
    items: [], marketFrozen: false, freezeUnavailable: false,
    snapshotRetained: true }, '/api/preseal', { now: NOW });
  const p = Object.fromEntries(pre.map(r => [r.id, r]));
  assert.equal(p.FD217.state, 'invalid'); // 30/40=75 非 10
  assert.equal(p.FD223.state, 'invalid'); // retained 无 snapshotDay
  const state = consumeRoute({ external: { items: { margin: {
    note: 'x', rzBalance: 100, rqBalance: 5, totalBalance: 999,
    date: '2026-12-18', partial: false, sourceQuoteAt: 123 } } } },
    '/api/state', { now: NOW });
  const s = Object.fromEntries(state.map(r => [r.id, r]));
  assert.equal(s.FD145.state, 'invalid');
  assert.equal(s.FD148.state, 'invalid'); // 契约恒 null
  const m = consumeRoute({ snapshotId: 's1', totalScanned: 6000, totalStocks: 5582,
    totalSignals: 1, hasMore: false, nextCursor: 'abc', items: [{}, {}],
    completeForScope: true, liveCertified: false }, '/api/v6/matches', { now: NOW });
  const mm = Object.fromEntries(m.map(r => [r.id, r]));
  assert.equal(mm.FD168.state, 'invalid');
  assert.equal(mm.FD170.state, 'invalid');
  assert.equal(mm.FD172.state, 'invalid');
  const log = consumeRoute({ log: [{}], count: 1, shown: 5, sentToday: 1, result: {} },
    '/api/push-log', { now: NOW });
  assert.equal(Object.fromEntries(log.map(r => [r.id, r])).FD015.state, 'invalid');
});

test('时点未来 invalid；合法时点 ok', () => {
  assert.equal(extractField({ generatedAt: NOW + 3600000 }, 'FD117', { now: NOW }).state, 'invalid');
  assert.equal(extractField({ generatedAt: NOW - 1000 }, 'FD117', { now: NOW }).state, 'ok');
  assert.equal(extractField({ ts: '2099-01-01T00:00:00Z' }, 'FD003', { now: NOW }).state, 'invalid');
});

test('复杂52只判形状不冒充完成；脱敏不回显', () => {
  const idx = extractField({ dashboard: { indices: [{ name: '上证', price: 3619.74 }] } }, 'FD138');
  assert.equal(idx.state, 'needs-backend');
  assert.equal(extractField({ dashboard: { indices: 'x' } }, 'FD138').state, 'invalid');
  assert.equal(extractField({ items: [] }, 'FD178').state, 'needs-backend'); // 真实0行但子键未验
  const phone = extractField({ role: 'edit', hasPassword: true, hasViewPassword: false,
    hasBoundPhone: true, boundPhone: '138****0000', appVer: 'v6' }, 'FD052');
  assert.equal(phone.state, 'needs-backend');
  assert.equal(phone.value, '***');
  const raw = extractField({ boundPhone: '13800000000' }, 'FD052');
  assert.equal(raw.state, 'invalid');
  assert.ok(!JSON.stringify(raw).includes('13800000000'));
});

test('汇总恒不签收；未知编号 invalid 不抛错', () => {
  const rows = consumeRoute({ ok: true, at: NOW, ts: new Date(NOW).toISOString(),
    backoff: {}, dayGuard: {}, financial: {},
    notificationArchive: { receiverDeliveryCertified: false } }, '/api/diag', { now: NOW });
  const sum = summarizeP2A(rows);
  assert.equal(sum.total, 7);
  assert.equal(sum.success, false);
  assert.equal(sum.acceptance, 'not-formally-accepted');
  assert.equal(extractField({}, 'FD999').state, 'invalid');
  assert.equal(extractField(null, 'FD001').state, 'missing');
});

test('红队高1：零行/count谎报不ok，分页证据除外，shown对账', () => {
  const ctx = { now: NOW, tradeDay: '2026-12-19',
    roster: { '600000': '浦发银行', '000001': '平安银行' } };
  assert.equal(extractField({ items: [], count: 5 }, 'FD179', ctx).state, 'invalid');
  assert.equal(extractField({ items: [{ code: '600000' }], count: 999 }, 'FD179', ctx).state, 'invalid');
  assert.equal(extractField({ items: [], count: 0 }, 'FD179', ctx).state, 'ok');
  assert.equal(extractField({ items: [{}], count: 5, hasMore: true }, 'FD179', ctx).state, 'ok');
  assert.equal(extractField({ count: 5 }, 'FD179', ctx).state, 'undetermined');
  assert.equal(extractField({ log: [], count: 5, shown: 5 }, 'FD015', ctx).state, 'invalid');
  assert.equal(extractField({ items: [], totalSignals: 5 }, 'FD170', ctx).state, 'invalid');
});

test('红队高2：旧日期/旧时点 stale、未来 invalid，合法滞后不误杀', () => {
  const ctx = { now: NOW, tradeDay: '2026-12-19' };
  const old = Date.UTC(2020, 0, 2, 10);
  assert.equal(extractField({ marketClock: { day: '2020-01-02' } }, 'FD134', ctx).state, 'stale');
  assert.equal(extractField({ marketClock: { day: '2099-01-01' } }, 'FD134', ctx).state, 'invalid');
  assert.equal(extractField({ marketClock: { day: '2026-12-19' } }, 'FD134', ctx).state, 'ok');
  assert.equal(extractField({ snapshotDay: '20200102' }, 'FD136', ctx).state, 'stale');
  assert.equal(extractField({ snapshotDay: '20261218' }, 'FD136', ctx).state, 'ok');
  assert.equal(extractField({ snapshotRetained: true, snapshotDay: '20261218' }, 'FD185', ctx).state, 'stale');
  assert.equal(extractField({ generatedAt: old }, 'FD117', ctx).state, 'stale');
  assert.equal(extractField({ ts: '2020-01-02T10:00:00Z' }, 'FD003', ctx).state, 'stale');
  assert.equal(extractField({ day: '20200102' }, 'FD214', ctx).state, 'stale');
  assert.equal(extractField({ result: { day: '2026-12-18' } }, 'FD152', ctx).state, 'ok');
});

test('红队高3：999999 undetermined、串名/重复 invalid，roster内 ok', () => {
  const ctx = { now: NOW, tradeDay: '2026-12-19',
    roster: { '600000': '浦发银行', '000001': '平安银行' } };
  assert.equal(extractField({ items: [{ code: '999999' }] }, 'FD159', ctx).state, 'undetermined');
  assert.equal(extractField({ items: [{ code: '999999' }] }, 'FD218', ctx).state, 'undetermined');
  assert.equal(extractField({ result: { rows: [{ code: '999999' }] } }, 'FD155', ctx).state, 'undetermined');
  assert.equal(extractField({ items: [{ code: '600000', name: '平安银行' }] }, 'FD159', ctx).state, 'invalid');
  assert.equal(extractField({ items: [{ code: '600000' }, { code: '600000' }] }, 'FD159', ctx).state, 'invalid');
  assert.equal(extractField({ items: [{ code: '600000', name: '浦发银行' }] }, 'FD159', ctx).state, 'ok');
});

test('FD134 rejects a simulated market clock before extracting a valid-looking trading day',()=>{
 const ctx={tradeDay:'2026-12-19',now:NOW,role:'view'};
 for(const patch of [{simulated:true},{status:'mock'},{state:'simulation'},{source:'fixture'},{real:false}]){
  const r=extractField({...patch,marketClock:{day:ctx.tradeDay}},'FD134',ctx);
  assert.equal(r.state,'rejected',JSON.stringify(patch));
  assert.equal(r.value,null);
 }
});
