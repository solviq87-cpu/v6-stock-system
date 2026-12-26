// 09 再下一波：五期限绩效面凭据门永久回归。
// 原反例：extractC23 对无首次提示凭据的 observed change 照计、
// 同 code 不同 freezeHash 行按 code 去重丢弃；本面须无凭据未判定
// 剔除（不计提示前涨幅）、不同冻结分别计、同键异值整键冲突。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { reviewHorizonPerformance, formatReviewHorizonPerformance,
  firstSignalCredential } from '../public/nova/muse-review-horizon-performance.mjs';

const cred = (over = {}) => ({ freezeHash: 'fh1',
  firstSignalAt: '2026-12-18T09:35:00+08:00', firstSignalPrice: 10,
  changeBasis: 'from-first-signal', ...over });
const payload = (rows, over = {}) => ({ result: { day: '2026-12-18',
  asOf: '2026-12-19T15:00:00+08:00', rows, ...over } });
const win = (days, change, over = {}) =>
  ({ days, status: 'observed', change, ...over });

test('无首次提示凭据：observed change 未判定剔除，不进分母不填零', () => {
  const v = reviewHorizonPerformance(payload([
    { code: '600000', freezeHash: 'a', price: 10, windows: [win(1, 50)] },
  ]), { day: '2026-12-18', today: '2026-12-19' });
  const t1 = v.horizons[0];
  assert.equal(v.status, 'undetermined');
  assert.equal(v.reason, 'first-signal-credential-missing');
  assert.equal(t1.samples, 0);
  assert.equal(t1.meanPct, null);
  assert.equal(t1.counts.noCredential, 1);
  assert.match(formatReviewHorizonPerformance(v)[1], /未判定/);
});

test('凭据齐但起点未申报自提示起算：仍剔除（防提示前涨幅混入）', () => {
  const row = { code: '600000', ...cred(), windows: [win(5, 8)] };
  delete row.changeBasis;
  const v = reviewHorizonPerformance(payload([row]),
    { today: '2026-12-19' });
  assert.equal(v.credentialedRows, 1);
  assert.equal(v.horizons[2].samples, 0);
  assert.equal(v.horizons[2].counts.noCredential, 1);
});

test('五期限齐备凭据：逐期限样本/均值/中位/胜率，pending 等分列', () => {
  const rows = [
    { code: '600000', ...cred(), windows: [win(1, 2), win(3, -1),
      win(5, 0), { days: 10, status: 'pending' },
      { days: 20, status: 'unvaluable' }] },
    { code: '000001', ...cred({ freezeHash: 'fh2' }),
      windows: [win(1, 4), win(3, 3), win(5, 6)] },
  ];
  const v = reviewHorizonPerformance(payload(rows),
    { day: '2026-12-18', today: '2026-12-19' });
  assert.equal(v.status, 'observed');
  assert.equal(v.countsAsReal, false);
  const [t1, t3, t5, t10, t20] = v.horizons;
  assert.deepEqual([t1.samples, t1.meanPct, t1.medianPct, t1.winRatePct],
    [2, 3, 3, 100]);
  assert.equal(t3.winRatePct, 50);
  assert.equal(t5.zeroChange, 1);
  assert.equal(t10.counts.pending, 1);
  assert.equal(t10.samples, 0);
  assert.equal(t20.counts.unvaluable, 1);
  assert.equal(t20.counts.missing, 1);
});

test('同 code 不同 freezeHash 分别计；同键同值去重、异值整键冲突', () => {
  const mk = (fh, change) => ({ code: '600000',
    ...cred({ freezeHash: fh }), windows: [win(1, change)] });
  const v = reviewHorizonPerformance(payload(
    [mk('a', 2), mk('b', 4), mk('a', 2), mk('b', 9)]),
    { today: '2026-12-19' });
  const t1 = v.horizons[0];
  assert.equal(t1.samples, 1); // a 入样，b 异值整键剔除
  assert.equal(t1.meanPct, 2);
  assert.equal(t1.counts.duplicate, 1);
  assert.equal(t1.counts.conflict, 1);
});

test('未来凭据/畸形时点/price 冒充提示价/串日/模拟信封一律未判定', () => {
  assert.equal(firstSignalCredential(
    { freezeHash: 'x', firstSignalAt: '2026-12-20T09:00:00+08:00',
      firstSignalPrice: 10 }, { asOfDay: '2026-12-19' }).ok, false);
  assert.equal(firstSignalCredential(
    { freezeHash: 'x', firstSignalAt: 'garbage',
      firstSignalPrice: 10 }).ok, false);
  // rows[].price 不算提示价
  assert.deepEqual(firstSignalCredential(
    { freezeHash: 'x', firstSignalAt: '2026-12-18', price: 10 }).missing,
    ['firstSignalPrice']);
  const row = { code: '600000', ...cred(), windows: [win(1, 2)] };
  assert.equal(reviewHorizonPerformance(payload([row]),
    { day: '2026-12-17' }).reason, 'dayMismatch');
  assert.equal(reviewHorizonPerformance(
    { ...payload([row]), simulated: true }).status, 'undetermined');
  assert.equal(reviewHorizonPerformance(null).reason, 'payload-missing');
});

test('本页接线：secReview 五期限面+刷新按钮+留存/失效清理在位', () => {
  const html = readFileSync(new URL(
    '../public/nova/muse-live.html', import.meta.url), 'utf8');
  assert.match(html, /id="outReviewPerf"/);
  assert.match(html, /id="btnReviewPerf"/);
  assert.match(html, /reviewHorizonPerformance\(lastPickReview/);
  assert.match(html, /lastPickReview = null/); // 身份失效/派生失效清
  assert.doesNotMatch(html, /五期限绩效面与独立复盘页仍未接通/);
});

test('仅接纳本次截点内的精确提示时刻，非观察状态及对照样本不得计收益', () => {
  const row = { code:'600000', role:'selected', ...cred(), windows:[win(1,2)] };
  const end = Date.parse(row.firstSignalAt);
  const read = (patch, asOf = end) => reviewHorizonPerformance(payload([{...row,...patch}],{asOf})).horizons[0];
  assert.equal(read({firstSignalAt:end}).samples,1);
  assert.equal(read({firstSignalAt:end+1}).samples,0);
  for (const firstSignalAt of ['2026-12-17T15:59:59Z','2026-12-18','2026-12-18T09:00:00',1e27])
    assert.equal(read({firstSignalAt}).samples,0);
  for (const asOf of ['2026-13-40',null,1e27]) assert.equal(read({},asOf).samples,0);
  assert.equal(read({role:'near'}).samples,0);
  for (const status of ['withdrawn', 'unknown', undefined, 'pending-close']) {
    const h=read({windows:[win(1,5,{status})]});
    assert.equal(h.samples,0);
    assert.equal(h.counts[status==='pending-close'?'pending':'unvaluable'],1);
  }
});

test('同冻结记录提示价或撤回状态冲突时剔除整键，顺序无关',()=>{
 const row={code:'600000',role:'selected',...cred(),windows:[win(1,5,{target:'2026-12-19'})]};
 for(const patch of [{firstSignalPrice:12},{reviewPaths:[{days:1,target:'2026-12-19',status:'source-unavailable'}]}]){
  const altered={...row,...patch};
  for(const rows of [[row,altered],[altered,row]]){
   const h=reviewHorizonPerformance(payload(rows)).horizons[0];
   assert.equal(h.samples,0);
   assert.equal(h.counts.conflict,1);
  }
 }
});
