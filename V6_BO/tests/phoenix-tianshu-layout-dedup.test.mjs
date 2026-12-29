import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

const html=readFileSync(new URL('../public/nova/tianshu.html',import.meta.url),'utf8');
const dedupCss=html.slice(html.indexOf('布局去重（22:10）'),html.indexOf('</style>'));
const renderIdx=html.slice(html.indexOf('function renderIndices()'),
  html.indexOf('function renderHomeStocks()'));
const chartFn=html.slice(html.indexOf('function idxDailySeries'),
  html.indexOf('function renderIndices()'));

test('home indices are one compact horizontal strip card, shared by desk and mobile',()=>{
  assert.equal((html.match(/id="idxStripCard"/g)||[]).length,1);
  assert.equal((html.match(/id="indexRow"/g)||[]).length,1);
  // Strip sits before the desktop dashboard so both form factors show the same card.
  assert.ok(html.indexOf('id="idxStripCard"')<html.indexOf('id="deskDash"'));
  assert.match(html,/body\.desk #view-home>\*:not\(#deskDash\):not\(#card-C37\):not\(#homeExtras\):not\(#idxStripCard\)\{display:none\}/);
  // Each index is a compact item (name/point/pct), not a big card with its own source lines.
  assert.match(renderIdx,/class="idx-item" data-idx-open=/);
  assert.doesNotMatch(renderIdx,/index-cell/);
  assert.match(dedupCss,/\.idx-strip\{display:flex;overflow-x:auto/);
  assert.match(dedupCss,/@media \(max-width:430px\)\{\.idx-item\{flex-basis:78px/);
  // Source/day/time/reason unified into one meta line under the strip.
  assert.match(html,/id="idxStripMeta"/);
  assert.match(renderIdx,/交易日 "\+days\.join\(" \/ "\)\+" · 来源 "\+sources\.join\(" \/ "\)/);
});

test('C02 index warnings compact identical reasons without hiding which index needs review',()=>{
  const from=html.indexOf('function indexWarningSummary(');
  const end=html.indexOf('function renderIndices()',from);
  assert.ok(from>0&&end>from);
  const summary=vm.runInNewContext(html.slice(from,end)+'\nindexWarningSummary');
  const expired='该指数观测已失效',rows=['上证','深证成指','创业板指','科创50'].map(name=>({name,reason:expired}));
  assert.equal(summary(rows),'4 项指数报价已失效，仅供回看');
  assert.equal(summary(rows.slice(0,1)),'上证报价已失效，仅供回看');
  rows[1].reason=null;
  rows[3].reason='交易日冲突';
  assert.equal(summary(rows),'上证、创业板指报价已失效，仅供回看；科创50：交易日冲突');
  assert.equal(summary([{name:'上证'}]),'');
  assert.equal(summary([]),'');
  assert.match(renderIdx,/meta\.textContent="交易日 "[\s\S]*reasons\.join\("；"\)/);
  assert.match(html,/读快照 <b class="num" id="capMarket">90<\/b>s/);
  assert.match(html,/全市场每 10 分钟扫描一轮/);
});

test('KPI row no longer铺 per-index or sentiment duplicate cards',()=>{
  const map=html.slice(html.indexOf('var kpis=[];'),html.indexOf('var statusRows=['));
  assert.doesNotMatch(map,/indices\.forEach/);
  assert.doesNotMatch(map,/上涨家数占比/);
  const mockKpis=html.slice(html.indexOf('kpis: ['),html.indexOf('segs:'));
  assert.doesNotMatch(mockKpis,/上证指数|上涨家数占比/);
});

test('sentiment and breadth merged into one card without repeated counts',()=>{
  const sentiment=html.slice(html.indexOf('<div class="sentiment">'),
    html.indexOf('<div class="home-extras"'));
  assert.match(sentiment,/id="homeBreadthRow"/);
  assert.match(sentiment,/id="sentCounts"/);
  assert.equal((html.match(/id="homeBreadthRow"/g)||[]).length,1);
  const extras=html.slice(html.indexOf('function renderHomeExtras()'),
    html.indexOf('function renderSentiment()'));
  assert.match(extras,/\["涨停"/);
  assert.doesNotMatch(extras,/\["上涨家数"|\["下跌家数"|\["平盘家数"/);
});

test('opp index chart switches index and intraday/daily without new requests',()=>{
  const opp=html.slice(html.indexOf('id="view-opp"'),html.indexOf('id="view-stock"'));
  assert.match(opp,/id="idxChartCard"/);
  assert.match(opp,/id="idxChartTabs"/);
  assert.match(opp,/id="idxChartSvg"/);
  // Sector / ranking / anomaly / ETF / news stay reachable from the chart card.
  for(const anchor of ['card-C17','poolTabs','radarList','card-C18','card-C19'])
    assert.ok(opp.includes('data-anchor="'+anchor+'"'),anchor);
  assert.match(chartFn,/data-idx-sel=/);
  assert.match(chartFn,/data-idx-mode="intraday"/);
  assert.match(chartFn,/data-idx-mode="daily"/);
  // Daily reuses the snapshot's indexSeries; intraday accumulates the same stream.
  assert.match(chartFn,/marketRecovery\.indexSeries/);
  assert.match(html,/function accumulateIndexTrail\(list\)/);
  // Never call the stock kline API for an index (bare code would collide with a stock).
  assert.doesNotMatch(chartFn,/TianShuAPI\.kline|liveGet|fetch\(/);
  // Missing daily series shows the specific reason instead of fake candles.
  assert.match(chartFn,/日线收盘走势未取得/);
  assert.match(chartFn,/分时样本不足/);
  // Strip item click selects the same index in the chart.
  assert.match(html,/_idxSel=b\.getAttribute\("data-idx-open"\);renderIndexChart\(\);go\("opp","idxChartCard"\)/);
});

test('search placeholder is short and the full guidance wraps below',()=>{
  assert.match(html,/id="searchInput" type="search" placeholder="代码 \/ 名称 \/ 功能"/);
  assert.match(html,/class="search-hint">可搜股票代码、名称，或功能关键词（如：修改密码、检测、飞书）。/);
  assert.match(dedupCss,/\.search-fold \.input\{box-sizing:border-box;min-height:48px;font-size:16px;text-overflow:clip\}/);
  assert.match(dedupCss,/\.search-hint\{[^}]*overflow-wrap:anywhere\}/);
});

test('global fixed-bar geometry is reused, not redefined by the dedup block',()=>{
  assert.match(html,/--bottom-clear:calc\(10px \+ var\(--bottomnav-h\) \+ 16px \+ var\(--safe-b\) \+ var\(--kb-inset\)\)/);
  assert.doesNotMatch(dedupCss,/--(?:topbar-h|bottomnav-h|bottom-clear|safe-b|safe-t|kb-inset):/);
  assert.match(html,/\.view \.card,\.view \[id\]\{scroll-margin-top:calc\(var\(--topbar-h\) \+ 8px\);scroll-margin-bottom:var\(--bottom-clear\)\}/);
});
