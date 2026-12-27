import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createFlowArchive } from '../public/nova/muse-flow-market-pool-stock.mjs';
import { klineFieldView } from '../public/nova/muse-wiring-module04.mjs';
import { analyzeView } from '../public/nova/muse-wiring-boards.mjs';

// 红队 H3-H7 整改复跑:代际号防旧结果覆盖 + 401/换股/改输入清残留。
// 候选页为内联 module 脚本,按本仓候选页测试惯例断言源码顺序不变量:
// 复查必须位于 await 之后、写 DOM/归档之前,失效路径必须递增代际。
const html = readFileSync(
  new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');
const seg = (from, to) => {
  const a = html.indexOf(from), b = html.indexOf(to, a);
  assert.ok(a >= 0 && b > a, `${from} .. ${to}`);
  return html.slice(a, b);
};

test('H4 flow: gen.flow + snapshot captured before await, stale check before put/render', () => {
  const flow = seg("$('btnFlow').onclick", "$('btnCoreChain').onclick");
  assert.match(html, /core: 0, flow: 0, identity: 0/);
  const cap = flow.indexOf('const gFlow = ++gen.flow');
  const snapDay = flow.indexOf('const s36Date =');
  const inputAt = flow.indexOf('const inputAt = Date.now()');
  const awaitAt = flow.indexOf('await apiGet');
  assert.ok(cap >= 0 && snapDay > cap && inputAt > cap && awaitAt > snapDay,
    '代际/36规则日期/归档时刻须在发请求前捕获');
  // 36 规则日期用捕获值,不用完成时刻的全局 tradeDay 重标旧回包
  assert.match(flow, /strategy36Date: s36 \? s36Date : null, at: inputAt/);
  assert.doesNotMatch(flow, /strategy36Date: s36 \? tradeDay/);
  const stale1 = flow.indexOf('if (staleFlow()) return;');
  const put = flow.indexOf('flowArchive.put(r)');
  assert.ok(stale1 > awaitAt && put > stale1, 'await 后复查且在归档前');
  assert.match(flow, /gFlow !== gen\.flow \|\| gIdentity !== gen\.identity/);
  // 归档拒绝:不渲染被拒结果,有 kept 显较新结果;输出带代码/交易日标签
  assert.match(flow, /if \(put\.kept\) renderFlow\(put\.kept/);
  assert.match(flow, /被拒结果不展示/);
  assert.match(flow, /UI05 代码=' \+ esc\(res\.code\) \+ ' · 交易日=' \+ esc\(res\.day\)/);
});

test('H4 archive: old input finishing late is rejected, kept is the newer result', () => {
  const arc = createFlowArchive();
  assert.equal(arc.put({ code: '600000', day: '2026-12-19', at: 2000 }).accepted, true);
  const late = arc.put({ code: '600000', day: '2026-12-19', at: 1000 });
  assert.equal(late.accepted, false);
  assert.equal(late.reason, 'stale-same-stock-day');
  assert.equal(late.kept.at, 2000);
});

test('H3 core: stale rechecked after routed core chain and in catch, label present', () => {
  const core = seg("$('btnCoreChain').onclick", "$('btnStock').onclick");
  assert.match(core, /const staleCore = \(\) => gCore !== gen\.core \|\| gIdentity !== gen\.identity/);
  const run = core.indexOf('await runRoutedCoreChain');
  const recheck = core.indexOf('if (staleCore()) return;', run);
  const write = core.indexOf('out.textContent =', run);
  assert.ok(run >= 0 && recheck > run && write > recheck,
    '运行段结束后、写 DOM 前必须复查代际');
  assert.match(core, /catch \(e\) \{ if \(!staleCore\(\)\)/);
  assert.doesNotMatch(core, /核心链已取消/); // 旧结果不写取消文案覆盖新结果/清空态
  // 目标日(自然日)与交易日分列,不拿自然日冒充交易日
  assert.match(core, /'核心链 代码=' \+ code \+ ' · 目标日=' \+ day \+\s*' · 交易日=' \+ fmt\(freshState\?\.marketClock\?\.day \?\? tradeDay\)/);
});

test('H5 invalidation: clearAll/select/input/period/refresh clear derived zones', () => {
  const inv = seg('function invalidateDerived()', 'function setStep');
  assert.match(inv, /gen\.flow\+\+; gen\.core\+\+/);
  assert.match(inv, /flowArchive = createFlowArchive\(\)/);
  for (const id of ['outFlow', 'outCoreChain', 'out423', 'outCard'])
    assert.ok(inv.includes(`'${id}'`), id);

  const clear = seg('function clearAll(reason)', '// ---- 1 · 市场 ----');
  assert.match(clear, /for \(const k of Object\.keys\(gen\)\) gen\[k\]\+\+/);
  assert.match(clear, /invalidateDerived\(\)/);
  for (const id of ['inCode', 'inSearch', 'in423Id', 'in423Payload', 'inCardId', 'inCardPayload'])
    assert.ok(clear.includes(`'${id}'`), id);
  assert.match(clear, /updateHash\(\)/);

  assert.match(seg('async function selectStock', 'const period ='),
    /invalidateDerived\(\)/);
  assert.match(seg("$('inCode').addEventListener('input'", "$('selPeriod')"),
    /invalidateDerived\(\); updateHash\(\)/);
  assert.match(html, /\$\('selPeriod'\)\.onchange = \(\) => \{ if \(selectedCode\) selectStock\(selectedCode, 'period-change'\); else invalidateDerived\(\); \}/);
  assert.match(seg('async function refreshAll()', "$('btnRefresh').onclick"),
    /invalidateDerived\(\)/);
  // 同步校验先清旧结果,抛错不残留
  // P2-A45 D5 防重入包装后，run423Check 仍先清旧结果
  assert.match(html, /function run423Check\(\) \{\n  \$\('out423'\)\.innerHTML = '';/);
  assert.match(html, /busy423/);
  assert.match(html, /\$\('btnCard'\)\.onclick = async \(\) => \{\n  \$\('outCard'\)\.innerHTML = '';/);
});

test('H6 lastKline: cleared at selectStock start (incl invalid), resize guarded', () => {
  const sel = seg('async function selectStock', 'const period =');
  const clearAt = sel.indexOf('lastKlineRows = []; lastKlineCode = null; lastKlinePeriod = null;');
  assert.ok(clearAt >= 0 && clearAt < sel.indexOf("if (!/^\\d{6}$/.test(code))"),
    '清 lastKline 须在校验/等待之前,无效代码路径也不残留');
  assert.match(sel, /selectedCode = null; gen\.stock\+\+; gen\.kline\+\+; updateHash\(\);/);
  const resize = seg("window.addEventListener('resize'", 'async function refreshAll');
  assert.match(resize, /lastKlineCode === selectedCode/);
  assert.match(resize, /lastKlinePeriod === \$\('selPeriod'\)\.value/);
  assert.match(resize, /else drawKline\(\[\]\)/);
  assert.doesNotMatch(html, /setTimeout\(\(\) => drawKline\(lastKlineRows\)/);
});

test('H7 freshness probe: old/undated sources downgrade, same-day fresh', () => {
  // 可跑探针:抽页面内联 freshness 原样执行(期望日=tradeDay)
  const segFresh = seg('const day10 =', 'let loadedDayShanghai');
  const freshness = new Function('tradeDay', segFresh + '; return freshness;')('2026-12-19');
  assert.equal(freshness('2026-12-19'), 'fresh');
  assert.equal(freshness('2020-01-02'), 'stale'); // 旧 matches 反例
  assert.equal(freshness('2026-12-09'), 'stale'); // asOf 10 天前同理降级
  assert.equal(freshness(null), 'unknown'); // 无日期不冒充 fresh
  assert.equal(freshness('garbage'), 'unknown');
  const noExpect = new Function('tradeDay', segFresh + '; return freshness;')(null);
  assert.equal(noExpect('2026-12-19'), 'unknown'); // 期望日未知不判 fresh
  // 页面把期望日传给视图层:末根过期 K 线 partial、asOf 过旧 analyze stale
  const kv = klineFieldView({ code: '600000', hasMore: false,
    dataQuality: { amountMethod: 'reported', learningEligible: true },
    rows: [{ code: '600000', date: '2020-01-02', volume: 1, amount: 1 }] },
    { code: '600000', date: '2026-12-19' });
  assert.equal(kv.state, 'partial');
  assert.equal(analyzeView({ code: '600000', name: 'x', price: 10, pct: 0,
    asOf: '2026-11-01' }, { code: '600000', date: '2026-12-19' }).state, 'stale');
});

test('H7 basis/checklist: code+date labels, stale downgraded, cross-day prompt', () => {
  const basis = seg('// --- 判断依据区', '// ---- 搜索 ----');
  assert.match(basis, /matchesDay = matchesPayload/);
  assert.match(basis, /matchesFresh = freshness\(matchesDay\)/);
  assert.match(basis, /hitReasons\(matchesPayload, \{ code \}\)/);
  assert.match(basis, /判断依据（研究展示，非正式信号）代码=' \+ esc\(code\)/);
  assert.match(basis, /matches日期=' \+ esc\(matchesDay\)/);
  assert.match(basis, /降级不计新鲜命中/);
  assert.match(basis, /poolStaleCount/);
  assert.match(basis, /analyzeFresh === 'fresh'/);
  assert.match(basis, /stale\|unknown\|降级/);
  // analyze/K线传期望日 + 末根/新鲜度标签
  assert.match(html, /analyzeView\(aRes\.d, \{ code, date: day10\(tradeDay\)/);
  assert.match(html, /klineFieldView\(kRes\.d, \{ code, date: day10\(tradeDay\)/);
  assert.match(html, /klineFresh = snapshot \? '收盘复盘' : freshness\(klineLastDay\)/);
  assert.match(html, /klineFresh !== 'fresh' \? '（降级，不计当日依据）'/);
  assert.match(html, /末根=' \+ fmt\(klineLastDay\)|末根=\$\{fmt\(klineLastDay\)\}/);
  // 跨日回前台:清派生区 + 明示过期
  const vis = seg("document.addEventListener('visibilitychange'", 'async function refreshAll');
  assert.match(vis, /loadedDayShanghai !== todayShanghai\(\)/);
  assert.match(vis, /invalidateDerived\(\);/);
  assert.match(vis, /已跨日/);
});
