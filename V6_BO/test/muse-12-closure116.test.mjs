// 12闭环机制：116逐号裁决（真正完整/差最后一步/外部
// 阻断/未完成）+ 公开14接 muse-live 审计区。假 fetch
// 只验接线与裁决口径，真实取数实测见凭据
// fayo-12-closure116-20261219。116∩326=0，裁决不改
// 326 剩余、正式签收新增恒 0。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { auditP1aRealPayloads }
  from '../public/nova/muse-p1a-closeout.mjs';
import { deriveP1aLiveSupply }
  from '../public/nova/muse-p1a-live-supply.mjs';
import { fetchP1aPublicSupply, adjudicateP1a116Closure,
  P1A_PUBLIC14_IDS }
  from '../public/nova/muse-p1a-public-supply.mjs';

const D = '2026-12-18';
const NOW = Date.parse('2026-12-19T22:58:00+08:00');
const baseline = {
  '/api/state': { snapshotDay: D, marketClock: { day: D },
    dashboard: { totalStocks: 5582, rows: [
      { code: '600000', name: '浦发银行', day: D }] },
    closeSession: { tradeDate: D, cards: { ranked:
      { tradeDate: D, rows: [{ code: '600000', day: D }] } } } },
  '/api/v6/matches': { day: D, totalStocks: 5582,
    totalScanned: 5582, count: 1, page: 1, pageSize: 50,
    items: [{ code: '600000', day: D }] },
  '/api/quant-picks': { day: D, totalScanned: 5582, count: 1,
    items: [{ code: '600000', day: D }] },
  '/api/reference-indexes': { day: D, indices: [
    { code: '000001', value: 3619.74, day: D },
    { code: '399001', value: 10722.548, day: D },
    { code: '399006', value: 2338.389, day: D }] },
};
const auditWith = (supplyById, sourceKind = 'fetched') => {
  const s = deriveP1aLiveSupply(baseline, { tradeDay: D });
  return auditP1aRealPayloads({ routeTable: baseline,
    poolDenominators: s.poolDenominators,
    payloadById: supplyById, sourceKind },
    { tradeDay: D, role: 'edit' });
};
const jsonRes = obj => ({ ok: true, status: 200,
  arrayBuffer: async () =>
    new TextEncoder().encode(JSON.stringify(obj)).buffer,
  json: async () => obj });
const textRes = text => ({ ok: true, status: 200,
  arrayBuffer: async () => new TextEncoder().encode(text).buffer });
const pool = rows => ({ data: { tc: rows.length, pool: rows } });
function fakeFetch({ failZt = false } = {}) {
  return async (url) => {
    const u = String(url);
    if (u.includes('getHQNodeStockCount')) return jsonRes(5);
    if (u.includes('getHQNodeData')) return jsonRes([
      { symbol: 'sh600000', code: '600000', name: '浦发银行', trade: '10.41', changepercent: -0.95 },
      { symbol: 'sz000001', code: '000001', name: '平安银行', trade: '11', changepercent: 1.2 },
      { symbol: 'sz300750', code: '300750', name: '宁德时代', trade: '380', changepercent: 0 },
      { symbol: 'sh688001', code: '688001', name: '华兴源创', trade: '30', changepercent: 2.1 },
      { symbol: 'bj920002', code: '920002', name: '万达轴承', trade: '20', changepercent: -1.1 }]);
    if (u.includes('getBoardRankList')) {
      const offset = Number(/offset=(\d+)/.exec(u)[1]);
      const all = [
        { code: 'sh600000', name: '浦发银行', zxj: 10.41, zdf: -0.95 },
        { code: 'sz000001', name: '平安银行', zxj: 11, zdf: 1.2 },
        { code: 'sz300750', name: '宁德时代', zxj: 380, zdf: 0 }];
      return jsonRes({ code: 0, data: { total: 3,
        rank_list: offset === 0 ? all : [] } });
    }
    if (u.includes('hq.sinajs.cn')) return textRes(
      'var hq_str_sh600000="浦发银行,10.5,10.51,10.41,10.57,'
      + '10.36,10.4,10.41,49476486,516867852,0,0,0,0,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sh000001="上证指数,0,0,3619.74,0,0,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sz399001="深证成指,0,0,10722.548,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";\n'
      + 'var hq_str_sz399006="创业板指,0,0,2338.389,0,0,0,0,'
      + '0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,'
      + '2026-12-18,15:00:00,00";');
    if (u.includes('getTopicZTPool'))
      return failZt ? { ok: false, status: 502 } : jsonRes(pool([
        { c: '002045', n: '国光电器', p: 13460, zdp: 9.97,
          hybk: '消费电子', lbc: 3 },
        { c: '600000', n: '浦发银行', p: 10410, zdp: 9.99,
          hybk: '银行', lbc: 1 },
        { c: '000001', n: '平安银行', p: 11000, zdp: 10.01,
          hybk: '银行', lbc: 2 }]));
    if (u.includes('getTopicZBPool')) return jsonRes(pool([
      { c: '002045', n: '国光电器', p: 13000, zdp: 6.1,
        hybk: '消费电子', zbc: 1 }]));
    if (u.includes('getTopicDTPool')) return jsonRes(pool([
      { c: '000002', n: '万科A', p: 5000, zdp: -10, hybk: '房地产' }]));
    if (u.includes('smartbox'))
      return textRes('v_hint="sh~600000~浦发银行~pfyh~GP-A"');
    if (u.includes('scale=240')) return jsonRes([
      { day: '2026-12-17', open: '10.4', high: '10.6',
        low: '10.3', close: '10.51', volume: '40000000' },
      { day: D, open: '10.5', high: '10.57', low: '10.36',
        close: '10.41', volume: '49476486' }]);
    if (u.includes('scale=5')) return jsonRes([
      { day: `${D} 09:35:00`, open: '10.5', high: '10.5',
        low: '10.4', close: '10.45', volume: '100000' },
      { day: `${D} 15:00:00`, open: '10.4', high: '10.42',
        low: '10.4', close: '10.41', volume: '200000' }]);
    if (u.includes('MoneyFlow'))
      return jsonRes([{ opendate: D, netamount: '25520048' }]);
    if (u.includes('cninfo')) return jsonRes({
      totalAnnouncement: 1, announcements: [{
        secCode: '600000', secName: '浦发银行',
        announcementId: '1225730638',
        announcementTitle: '关于绿色金融债券发行完毕的公告',
        announcementTime: Date.parse('2026-12-17T00:00:00+08:00'),
        adjunctUrl: 'finalpage/2026-12-17/1225730638.PDF' }] });
    throw new Error(`unexpected ${u}`);
  };
}

test('D1 ready5裁决：全集广度闭环4转完整，题材1差最后一步', async () => {
  const r = await fetchP1aPublicSupply({ fetchFn: fakeFetch(),
    tradeDay: D, code: '600000', now: NOW });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.suppliedIds, P1A_PUBLIC14_IDS);
  const a = auditWith(r.supplyById);
  assert.deepEqual(a.byState,
    { missing: 94, retired: 1, ready: 5, partial: 16 });
  const c = adjudicateP1a116Closure(a, r.supplyById);
  // FN084 巨潮公告证据、REVIEW07 龙头榜（score 口径明示）
  // 字段齐+真实已验+无口径阻断 → 真正完整
  assert.deepEqual(c.completeIds.sort(),
    ['C02', 'FN084', 'REVIEW01', 'REVIEW07']);
  // REVIEW01/C02 已用 hs_a 全集名册（含科创/北交）闭环；
  // REVIEW06 行业聚合≠题材：差最后一步并写明缺什么
  const last = Object.fromEntries(
    c.lastStep.map(v => [v.id, v.lacking]));
  assert.match(last.REVIEW06, /行业聚合口径≠题材/);
  assert.deepEqual(c.byVerdict, { complete: 4, 'last-step': 17,
    'external-blocked': 57, retired: 1, incomplete: 37 });
  assert.deepEqual(c.retiredIds, ['FN072']);
  assert.equal(c.total, 116);
  assert.equal(c.formallyAcceptedNew, 0);
  assert.equal(c.signoffDelta, 0);
  assert.match(c.line, /116与326交集0/);
  // 每条非完整都写明具体缺少什么
  for (const v of c.verdicts)
    if (v.verdict !== 'complete') assert.ok(v.lacking, v.id);
});

test('D2 防假完整：manual不计已验、冲突/外部剩余不转完整', async () => {
  const r = await fetchP1aPublicSupply({ fetchFn: fakeFetch(),
    tradeDay: D, code: '600000', now: NOW });
  const manual = adjudicateP1a116Closure(
    auditWith(r.supplyById, 'manual'), r.supplyById);
  assert.equal(manual.byVerdict.complete ?? 0, 0);
  const fake = adjudicateP1a116Closure({ items: [
    { id: 'FN084', state: 'ready', ok: true,
      realPayloadVerified: true, missing: [],
      conflicts: ['x'], supplyNeed: 'direct-view(supplyById)' },
    { id: 'REVIEW07', state: 'ready', ok: true,
      realPayloadVerified: true, missing: [], conflicts: [],
      externalRemaining: '真机未验',
      supplyNeed: 'direct-view(supplyById)' },
    { id: 'C02', state: 'ready', ok: false,
      realPayloadVerified: true, missing: [], conflicts: [],
      supplyNeed: 'direct-view(supplyById)' },
  ] }, {});
  assert.equal(fake.byVerdict.complete ?? 0, 0);
  assert.equal(fake.byVerdict['last-step'], 3);
});

test('D3 源失败：涨停池挂则REVIEW06/07不供不转完整', async () => {
  const r = await fetchP1aPublicSupply({
    fetchFn: fakeFetch({ failZt: true }),
    tradeDay: D, code: '600000', now: NOW });
  const c = adjudicateP1a116Closure(
    auditWith(r.supplyById), r.supplyById);
  assert.ok(!c.completeIds.includes('REVIEW07'));
  assert.ok(c.incompleteIds.includes('REVIEW06')
    || c.externalBlockedIds.includes('REVIEW06')
    || c.lastStep.some(v => v.id === 'REVIEW06') === false);
  assert.deepEqual(c.completeIds.sort(),
    ['C02', 'FN084', 'REVIEW01']);
});

test('D4 muse-live审计区接线：公开14按钮+裁决+失效清旧', () => {
  const here = dirname(fileURLToPath(import.meta.url));
  const html = readFileSync(join(here,
    '../public/nova/muse-live.html'), 'utf8');
  assert.match(html, /id="btnP1aPublicSupply"/);
  assert.match(html, /fetchP1aPublicSupply, adjudicateP1a116Closure, P1A_PUBLIC14_IDS/);
  assert.match(html, /async function runP1aPublicSupply\(\)/);
  assert.match(html, /adjudicateP1a116Closure\(audit, mergedSupplyById\)/);
  assert.match(html, /公开14逐号证据闭环/);
  assert.match(html, /completeIds: closure\.completeIds/);
  assert.match(html, /gen\.p1a\+\+; p1aPublicSupply = null/);
  assert.match(html, /无可信交易日/);
  assert.match(html, /\$\('btnP1aPublicSupply'\)\.onclick/);
});
