import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {
  BROKER_ARRIVAL_UNKNOWN_TEXT,REVIEW_READONLY_TEXT,
  decisionAccountReviewRows,reviewEnvelopeState
} from '../public/nova/daily-pick-review.mjs';
import {CLOSE_REVIEW_READONLY_TEXT,cloudReport} from '../public/nova/close-review.js';

const here=path.dirname(fileURLToPath(import.meta.url));
const pickSource=fs.readFileSync(path.join(here,'../public/nova/daily-pick-review.mjs'),'utf8');
const closeSource=fs.readFileSync(path.join(here,'../public/nova/close-review.js'),'utf8');
const asMap=rows=>new Map(rows);
const now=Date.now()-60000;

test('C37 decision-center and account-summary render as structured rows, not a raw dump',()=>{
  const rows=decisionAccountReviewRows({
    decisionCenter:{ok:true,day:'2026-12-25',calculatedAt:now,sessionOpen:false,
      weather:{status:'yellow',label:'谨慎',summary:'量能不足',canConsider:false,positionCapPct:30,missing:['板块资金']},
      cards:[{code:'600000',name:'样本'}],scan:{status:'finished',outcome:'selected'},qualifiedCount:4,
      reasons:['风险门禁未全过']},
    accountSummary:{ok:true,summary:{schemaVersion:1,asOf:now,
      positions:{state:'observed',open:2,lastFillAt:now},
      pool:{state:'observed',count:5,authoritative:true,dropped:1,lastDay:'2026-12-25',
        last:{side:'BUY',code:'600000',at:now}},
      pre:{state:'empty',count:0,authoritative:true,dropped:0,lastDay:null,last:null},
      notice:{state:'observed',window:10,acceptedAt:now,unknownAt:null,failedAt:null},
      pickReview:{day:'2026-12-24',status:'selected',counts:{selected:1}}}}});
  const map=asMap(rows);
  assert.equal(map.get('只读提示'),REVIEW_READONLY_TEXT);
  assert.match(map.get('决策中心'),/2026-12-25 · 计算 .* · 非交易时段/);
  assert.match(map.get('市场环境'),/谨慎 · 量能不足 · 不可考虑参与 · 仓位上限 30\.0% · 缺项 板块资金/);
  assert.equal(map.get('当期入选'),'1 只 · 600000 样本');
  assert.match(map.get('扫描回执'),/状态 finished · 结果 selected · 合格 4 只/);
  assert.match(map.get('确认成交持仓'),/2 个持仓期 · 最近确认成交/);
  assert.match(map.get('精选模拟账本'),/现存 5 条 · 买入 600000/);
  assert.match(map.get('预选模拟账本'),/已核现存 0 条/);
  assert.match(map.get('私密通知'),/网关受理 .*设备送达与已读未知（受理不等于送达）/);
  assert.match(map.get('选股复盘摘要'),/2026-12-24 · 状态 selected · 已冻结入选 1 只/);
  assert.equal(map.get('券商到账'),BROKER_ARRIVAL_UNKNOWN_TEXT);
  assert.match(BROKER_ARRIVAL_UNKNOWN_TEXT,/券商实际到账未知.*恒未知.*不以人工记录或模拟账本替代/);
});

test('empty selection is a verified zero only when the board says so; missing stays unknown',()=>{
  const empty=asMap(decisionAccountReviewRows({
    decisionCenter:{day:'2026-12-25',calculatedAt:now,cards:[],weather:{label:'谨慎'}},
    accountSummary:{schemaVersion:1,asOf:now,positions:{state:'empty',open:0,lastFillAt:null},
      pool:{state:'unavailable'},pre:{state:'unavailable'},notice:{state:'unavailable'},pickReview:null}}));
  assert.equal(empty.get('当期入选'),'0 只');
  assert.match(empty.get('确认成交持仓'),/0 个持仓期/);
  assert.match(empty.get('精选模拟账本'),/不可读（未知，不标 0 条）/);
  assert.match(empty.get('选股复盘摘要'),/未取得（未知，不等于零入选）/);

  const missing=asMap(decisionAccountReviewRows({}));
  assert.match(missing.get('决策中心'),/未取得（未知，不等于零入选）/);
  assert.match(missing.get('账户摘要'),/未取得（未知，不等于空仓或零流水）/);
  assert.equal(missing.get('券商到账'),BROKER_ARRIVAL_UNKNOWN_TEXT);
  assert.doesNotMatch([...missing.values()].join(' '),/0 只|0 条|空仓。/);

  const invalid=asMap(decisionAccountReviewRows({
    decisionCenter:{ok:false},accountSummary:{ok:true,summary:{schemaVersion:2,asOf:now}}}));
  assert.match(invalid.get('决策中心'),/未取得/);
  assert.match(invalid.get('账户摘要'),/口径或读时待核验，数量未知（不标 0）/);
});

test('review envelope: empty selection never masks acquired decision/account/case data',()=>{
  const board={day:'2026-12-25',calculatedAt:now,cards:[]};
  const summary={ok:true,summary:{schemaVersion:1,asOf:now,positions:{state:'empty',open:0}}};
  assert.equal(reviewEnvelopeState({selectedCount:0,decisionCenter:board}),'ok');
  assert.equal(reviewEnvelopeState({selectedCount:0,accountSummary:summary}),'ok');
  assert.equal(reviewEnvelopeState({selectedCount:0,cases:{empty:'筛选完成，入选 0 只',identity:['复盘日 2026-12-25']}}),'ok');
  assert.equal(reviewEnvelopeState({selectedCount:0,decisionCenter:board,partialErrors:['learnStatus()']}),'stale');
  assert.equal(reviewEnvelopeState({selectedCount:2}),'ok');
  assert.equal(reviewEnvelopeState({selectedCount:0}),'empty');
  assert.equal(reviewEnvelopeState({}),'empty');
  assert.equal(reviewEnvelopeState({selectedCount:0,decisionCenter:{ok:false},accountSummary:null}),'empty');
});

test('close review: empty ladder does not mask acquired seats/turnover sections',()=>{
  const day='2026-12-24';
  const report=cloudReport({closeSession:{day}},{day,
    seats:[{code:'600000',name:'样本',category:'机构专用',dept:'机构专用',net:1000000}],
    marketTurnover:123456789000});
  assert.equal(report.rows.length,0);
  assert.equal(report.seats.length,1);
  assert.match(report.coverage,/涨停梯队名单未取得；已取得的统计、席位、成交与晋级等在各分区分别展示，不以空梯队掩盖/);
  assert.ok(report.stats.some(([label])=>label==='沪深成交'));

  const loading=cloudReport({closeSession:{day}},null);
  assert.match(loading.coverage,/正在读取该交易日的公开复盘/);
});

test('read-only hints and acquired-data retention are wired in both review surfaces',()=>{
  assert.match(CLOSE_REVIEW_READONLY_TEXT,/只读呈现.*不下单、不改账户、不发通知.*券商实际到账.*保持未知/);
  assert.match(closeSource,/'data-close-readonly':true/);
  assert.match(pickSource,/'data-review-readonly':true/);
  assert.match(pickSource,/'data-broker-arrival-unknown':true/);
  // Failed re-read / empty account-summary snapshot keep acquired review data.
  assert.match(pickSource,/沿用上次已取得复盘（非本次回执）/);
  assert.match(pickSource,/本次账户摘要未取得选股复盘摘要；沿用上次已取得复盘/);
  // Original strategy evaluation renders before the counts/rows guard.
  const guard=pickSource.indexOf("if(!data?.counts||!Array.isArray(data.rows)){");
  const evaluation=pickSource.indexOf('if(data)appendOriginalEvaluation(ctx,data,body);');
  assert.ok(evaluation>0&&guard>evaluation);
});
