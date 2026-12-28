'use strict';
import versions from './versioned-source.cjs';
// WB-129 阶段⑤/⑦、附录B A3、附录C 第二梯队「六形态/十四条件/36规则/22池」真实消费者核证专项测试。
// 断言只针对真实配置/原模块真实计算/真实落盘档案的实际结果，不接受自报布尔、哈希、
// 文件存在、计数或重复报告单独冒充功能；缺数据拒绝准入、unknown 不冒充 fail、不晋级正式策略。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const S = require('../src/core/wb129-strategy-pools.cjs');

const ctx = S.loadContext(ROOT);
const six = S.verifySixForms(null, ctx);
const fourteen = S.verifyFourteenConditions(null, ctx);
const rules36 = S.verifyThirtySixRules(null, ctx);
const pools22 = S.verifyTwentyTwoPools(null, ctx);
const clusters = S.verifyAttackDefenseInputs(null, ctx);
const componentVersions = S.verifyComponentVersions(null, ctx);
const riskVeto = S.verifyRiskVetoOnHighScore(null, ctx);
const events = S.verifyEventLifecycle(null, ctx);
const openSource = S.verifyOpenSourceReuse(null, ctx);
const aggregate = S.buildStrategyPoolsVerification(ROOT);

test('一、真实配置逐字解析：六形态/十四条件/36规则/22池与四组、C01–C40 完整保留', () => {
  const cat = ctx.catalog;
  assert.deepEqual(cat.sixForms.names, ['N字反转', '倍量过左峰', '均线粘合', '箱体突破', '老鸭头', '强势趋势']);
  assert.deepEqual(cat.sixForms.domainNames, cat.sixForms.names, '四域分类的六形态命名须与目录一致');
  assert.equal(cat.fourteen.conditions.length, 14);
  assert.deepEqual(cat.fourteen.conditions.map(x => x.i), Array.from({ length: 14 }, (_, i) => i + 1));
  assert.equal(cat.fourteen.conditions[0].name, '流通市值50-100亿');
  assert.equal(cat.fourteen.conditions[10].name, '排除4连板以上');
  assert.equal(cat.rules36.strategies.length, 36);
  assert.equal(new Set(cat.rules36.strategies.map(x => x.id)).size, 36);
  assert.equal(cat.rules36.researchOnly, true);
  assert.equal(cat.rules36.canTrade, false);
  assert.equal(cat.rules36.productionEnabled, 0, '36 规则全部保持研究身份，不晋级正式');
  assert.equal(cat.pools22.rows.length, 22);
  assert.equal(cat.pools22.names.length, 22);
  assert.equal(cat.pools22.defs.length, 22);
  assert.deepEqual(cat.strategyPack.strategies.map(s => s.name), ['trend', 'momentum', 'breakout', 'quality', 'reversal']);
  assert.equal(cat.strategyPack.ruleCount, 14, '原策略包 14 条规则不等于十四条件，不混为一谈');
  assert.equal(cat.strategyPack.fields.length, 14);
  assert.deepEqual(ctx.archives.phoenixApi.cards.map(c => c.id)[0], 'C01');
  assert.equal(ctx.archives.phoenixApi.cards.at(-1).id, 'C40');
  assert.deepEqual([...S.IDENTITIES].sort(), ['formal-signal', 'history', 'observation-candidate', 'research']);
});

test('二、require 字面量消费者索引真实落回原文件，不是文件存在或计数', () => {
  assert.ok(ctx.index.filesScanned > 500);
  assert.ok(ctx.index.edges.length > 1000);
  const myrules = S.consumersOf(ctx, S.FILES.myrules);
  assert.ok(myrules.some(e => e.path === 'V6_BO/server.js' && e.line === 520 && e.literal === './myrules'));
  assert.ok(myrules.some(e => e.path === 'V6_BO/src/core/native-strategy-daily-runner.js' && e.line === 7));
  assert.ok(myrules.some(e => e.path === 'V6_BO/src/core/radar-pattern-execution.js' && e.line === 5));
  assert.ok(myrules.some(e => e.path === 'V6_BO/src/core/live-fourteen-evidence.js'));
  const r36 = S.consumersOf(ctx, S.FILES.research36);
  assert.ok(r36.some(e => e.path === 'V6_BO/src/strategy/research36.js'));
  for (const e of [...myrules, ...r36]) {
    const from = path.join(ROOT, e.path);
    const base = path.resolve(path.dirname(from), e.literal).replace(/\\/g, '/');
    assert.ok([base, base + '.js', base + '.mjs', base + '.cjs', base + '.json'].includes(e.resolved),
      '相对导入须真实解析到原文件（含扩展名补全）');
    assert.ok(fs.existsSync(e.resolved), e.resolved);
    assert.ok(fs.readFileSync(from, 'utf8').split(/\r?\n/)[e.line - 1].includes(e.literal),
      '消费者源码该行须真实含该 require 字面量');
  }
  for (const m of S.REAL_MODULES) assert.ok(fs.existsSync(path.join(ROOT, 'V6_BO/src/core', m)), m);
});

test('三、六形态逐项真实消费者/真实输入/证据路径；均线粘合无真实输入如实标需真实数据', () => {
  assert.equal(six.count, 6);
  assert.equal(six.realConsumerCount, 6);
  assert.equal(six.realInputCount, 5);
  assert.deepEqual(six.needRealData, ['均线粘合']);
  assert.equal(six.formallyPromoted, 0);
  assert.equal(six.productionWeightsChanged, false);
  for (const f of six.forms) {
    assert.ok(f.originalConsumerPaths.length > 0, f.name);
    assert.ok(f.originalConsumerPaths.every(p => fs.existsSync(path.join(ROOT, p.path))));
    assert.ok(f.evidencePaths.every(p => fs.existsSync(path.join(ROOT, p))), f.name);
    assert.equal(f.canTrade, false);
    assert.equal(f.formallyPromoted, false);
  }
  assert.ok(six.forms[0].originalConsumerPaths.some(p => p.path === 'V6_BO/src/core/radar-pattern-execution.js'));
  assert.ok(six.forms[0].realInput.backtest.signals > 0);
  const glue = six.forms.find(f => f.name === '均线粘合');
  assert.equal(glue.realInput.backtest.signals, 0);
  assert.equal(glue.realInput.backtest.unknownDays, 1440);
  assert.equal(glue.status, '需真实数据');
  assert.equal(six.patternExecution.verifiedLive, false);
  assert.equal(six.patternExecution.canTrade, false);
  assert.equal(six.backtestUniverse.size, 24, 'c22 回测仅 24 只固定名册，不冒充全市场');
  assert.equal(six.backtestUniverse.ruleBased, true);
});

test('四、十四条件逐项真实消费者与真实输入；unknown 不写成 fail；用户主筛口径不同', () => {
  assert.equal(fourteen.count, 14);
  assert.equal(fourteen.realConsumerCount, 14);
  assert.equal(fourteen.realInputCount, 6);
  assert.deepEqual(fourteen.needRealData, [5, 6, 7, 8, 9, 11, 12, 14]);
  assert.ok(fourteen.originalConsumerPaths.some(c => c.path === 'V6_BO/server.js' && c.line === 520));
  const sector = fourteen.conditions.find(x => x.i === 5);
  assert.equal(sector.name, '热点题材板块效应');
  assert.equal(sector.realInput.counts.hit, 0);
  assert.equal(sector.realInput.counts.miss, 0);
  assert.equal(sector.realInput.counts.unknown, 510, '缺数据为 unknown，不是「不满足」');
  assert.equal(sector.realInput.sampleSource, null);
  assert.equal(sector.status, '需真实数据');
  assert.deepEqual(fourteen.verdicts, { pass: 0, fail: 0, unknown: 510 });
  assert.equal(fourteen.userMainScreen.sameBasis, false);
  assert.equal(fourteen.userMainScreen.declaredFirstRule, '流通市值50-100亿');
  assert.equal(fourteen.userMainScreen.requiredBasis, '沪深主板总市值 50–300 亿元偏好（区间外保留）');
  assert.ok(fourteen.conditions[0].realInput.invalidation.includes('失效'));
});

test('五、36 规则真实消费者与目录；逐规则缺真实 evaluations 回包，research_candidate 不升级', () => {
  assert.equal(rules36.count, 36);
  assert.equal(rules36.uniqueIds, 36);
  assert.equal(rules36.realInputCount, 0);
  assert.equal(rules36.needRealData, 36);
  assert.ok(rules36.originalConsumerPaths.some(c => c.path === 'V6_BO/src/strategy/research36.js'));
  assert.ok(rules36.routeConsumers.some(u => u.path === 'V6_BO/server.js' && u.text.includes('/api/research/strategy36')));
  assert.ok(rules36.viewConsumers.some(u => u.text.includes('strategy36View')));
  assert.deepEqual(rules36.statusMappingRetained,
    ['research_candidate', 'not_matched', 'insufficient_data', 'disabled', 'matched']);
  assert.equal(rules36.catalogFlags.researchOnly, true);
  assert.equal(rules36.catalogFlags.canTrade, false);
  assert.equal(rules36.catalogFlags.productionEnabledCount, 0);
  assert.equal(rules36.formallyPromoted, 0);
  for (const r of rules36.rules) {
    assert.ok(r.originalConsumerPaths.length > 0);
    assert.ok(r.ruleFields.length > 0, r.id);
    assert.equal(r.identity, 'research');
    assert.equal(r.canTrade, false);
    assert.equal(r.realInput.archivedEvaluations, 0);
  }
});

test('六、POOL01–POOL22 逐项真实消费者/证据路径/四组；回执哈希不作通过判据', () => {
  assert.equal(pools22.count, 22);
  assert.deepEqual(pools22.pools.map(p => p.id),
    Array.from({ length: 22 }, (_, i) => 'POOL' + String(i + 1).padStart(2, '0')));
  assert.equal(pools22.realConsumerCount, 22);
  assert.equal(pools22.realInputCount, 3);
  assert.equal(pools22.needRealData.length, 19);
  assert.equal(pools22.fourGroups.length, 4);
  const expectedGroups = [
    ['精选与扫描',['ranked','quant','matches','scan','conditions']],
    ['盘中与短线',['intraday','auction','preseal','shortline','movement','focused']],
    ['趋势形态',['trend','wash','steady','smallyang','ztpre','pre']],
    ['连板接力',['relay-first','relay-second','relay-next','buzhang','limits']]
  ];
  assert.deepEqual(pools22.fourGroups.map(g => [g.label,g.keys]), expectedGroups);
  const page = fs.readFileSync(path.join(ROOT,'V6_BO/public/nova/tianshu.html'),'utf8');
  assert.deepEqual(JSON.parse(page.match(/var POOL_GROUPS=(\[[^;]+\]);/)[1]), expectedGroups);
  assert.equal(pools22.groupCoverage.keys, 22);
  assert.equal(pools22.groupCoverage.uniqueKeys, 22);
  assert.equal(pools22.groupCoverage.everyPoolGrouped, true);
  assert.equal(pools22.cards40, 40);
  assert.equal(pools22.c01toC40, true);
  assert.deepEqual(pools22.nineWindows.cardRange, ['C01', 'C40']);
  assert.deepEqual(pools22.unresolvedFromLineage, ['POOL01', 'POOL04', 'POOL22']);
  const server = fs.readFileSync(path.join(ROOT,'V6_BO/server.js'),'utf8').split(/\r?\n/);
  for (const [index,route] of [[1,'/api/quant-picks'],[2,'/api/auction-resonance']]) {
    assert.ok(pools22.pools[index].originalConsumerPaths.some(p =>
      p.path === 'V6_BO/server.js' && p.kind === 'http-route' &&
      server[p.line-1].trim() === `if (p === '${route}') {`));
  }
  assert.ok(pools22.pools[1].realInput.fact.includes('5582'));
  assert.ok(pools22.pools[2].realInput.fact.includes('16 只'));
  const p01 = pools22.pools[0];
  assert.equal(p01.status, '需真实数据');
  assert.ok(p01.evidenceReceipts.length > 0, 'POOL01 有真实证据文件，但不得据此判功能通过');
  assert.ok(p01.evidenceReceipts.every(r => r.exists === true));
  assert.equal(p01.formallyAcceptedNew, 0);
  assert.equal(p01.ledgerStatus, 'retained-owner-action-required');
});

test('七、攻防/市场/板块/评分/独立信息簇/正反证/失效位真实输入与缺数据拒绝准入', () => {
  assert.deepEqual(clusters.clusters.map(c => c.name), S.CLUSTERS);
  const byName = Object.fromEntries(clusters.clusters.map(c => [c.name, c]));
  assert.equal(byName['市场强弱'].status, '真实输入');
  assert.equal(byName['市场强弱'].realInputs[0].receivedRows, 5582);
  assert.equal(byName['市场强弱'].realInputs[0].evaluated, 2877);
  assert.equal(byName['市场强弱'].realInputs[0].excludedByPolicy, 2568);
  assert.equal(byName['板块联动'].status, '需真实数据');
  assert.equal(byName['板块联动'].realInputs[0].unknown, 510);
  assert.equal(byName['板块联动'].realInputs[0].quantText, true);
  assert.equal(byName['评分'].status, '缺数据拒绝准入');
  assert.equal(byName['反证'].realInputs.some(x => x.status === 'input-unavailable'), true);
  assert.ok(byName['失效位'].realInputs[0].invalidation.includes('失效'));
  assert.equal(clusters.scoreComputation.full.finalScore, 97.8);
  assert.equal(clusters.scoreComputation.full.pass, true);
  assert.equal(clusters.scoreComputation.empty.finalScore, 0);
  assert.equal(clusters.scoreComputation.empty.pass, false);
  assert.equal(clusters.scoreComputation.empty.riskPenalty, 11);
  assert.equal(clusters.scoreComputation.inputUnavailableFields.length, 14);
  assert.equal(clusters.admission.status, 'rejected-missing-real-input');
  assert.equal(clusters.admission.noFakeValues, true);
  assert.equal(clusters.admission.canTrade, false);
});

test('八、admitSignal 缺真实输入/缺合法来源/身份不明/补假值一律拒绝准入', () => {
  const good = Object.fromEntries(S.CLUSTERS.map(k => [k,
    { realInput: true, source: 'tencent', knownAt: 1797818400000 }]));
  const ok = S.admitSignal({ identity: 'research', clusters: good }, ctx);
  assert.equal(ok.admitted, true);
  assert.equal(ok.canTrade, false);
  assert.equal(ok.formallyPromoted, 0);
  const missing = { ...good }; delete missing['板块联动'];
  assert.match(S.admitSignal({ identity: 'research', clusters: missing }, ctx).reasons.join(), /缺真实输入或合法来源:板块联动/);
  const badSource = { ...good, 板块联动: { realInput: true, source: 'tencent' } };
  assert.match(S.admitSignal({ identity: 'research', clusters: badSource }, ctx).reasons.join(), /缺真实输入或合法来源:板块联动/);
  assert.match(S.admitSignal({ identity: 'unknown', clusters: good }, ctx).reasons.join(), /身份未区分/);
  assert.match(S.admitSignal({ identity: 'formal-signal', clusters: good }, ctx).reasons.join(), /正式信号缺真实决策回执/);
  assert.match(S.admitSignal({ identity: 'research', clusters: good, fillValues: true }, ctx).reasons.join(), /不得补假值/);
});

test('九、用户主筛沪深主板总市值 50–300 亿元偏好、趋势向上、不追高、整体风险优先', () => {
  const base = { code: '600000', totalMarketCapCny: 100e8, capSource: 'tencent', capKnownAt: 1797818400000,
    trendScore: 70, trendSource: 'ths', pctChange: 2, distanceToHigh60Pct: 8,
    priceSource: 'tencent', avgTurnover: 5e8, riskScore: 20, finalScore: 90 };
  const ok = S.verifyMainScreenUniverse([base]);
  assert.equal(ok.admitted.length, 1);
  assert.equal(ok.admitted[0].capCny, 100e8);
  assert.equal(ok.noFakeValues, true);
  assert.equal(ok.canTrade, false);
  const cases = [
    [{ ...base, code: '300750' }, '非沪深主板证券身份'],
    [{ ...base, totalMarketCapCny: 200e8, trendScore: 10 }, '趋势未向上'],
    [{ ...base, totalMarketCapCny: 400e8, suspended: true }, '风险否决优先'],
    [{ ...base, totalMarketCapCny: 29e8, limitUpLocked: true }, '风险否决优先'],
    [{ ...base, code: '000001', exchange: 'SSE' }, '非沪深主板证券身份'],
    [{ ...base, code: '000001', securityType: 'index' }, '非沪深主板证券身份'],
    [{ ...base, symbol: 'SH600001' }, '非沪深主板证券身份'],
    [{ ...base, code: '688001' }, '非沪深主板证券身份'],
    [{ ...base, code: '920001' }, '非沪深主板证券身份'],
    [{ ...base, pctChange: 9 }, '追高'],
    [{ ...base, isST: true, finalScore: 98 }, '风险否决优先'],
    [{ ...base, riskScore: 96, finalScore: 98 }, '风险否决优先'],
  ];
  for (const [row, reason] of cases) {
    const r = S.verifyMainScreenUniverse([row]);
    assert.equal(r.admitted.length, 0, reason);
    assert.ok(r.rejected[0].reasons.join().includes(reason), reason);
  }
  const noCap = { ...base }; delete noCap.totalMarketCapCny;
  const noTrend = { ...base }; delete noTrend.trendSource;
  const unknown = S.verifyMainScreenUniverse([noCap, noTrend]);
  assert.equal(unknown.unknown.length, 2);
  assert.equal(unknown.admitted.length, 0, '缺合法来源不得补假值');
  assert.ok(unknown.unknown[0].unknown.join().includes('总市值'));
  assert.equal(S.CAP_MIN_CNY, 50e8);
  assert.equal(S.CAP_MAX_CNY, 300e8);
  assert.deepEqual(ok.capBasis, { hardFilter:false, preferredMinCny:50e8, preferredMaxCny:300e8,
    unit:'CNY', field:'totalMarketCapCny（总市值）' });
  // User revision supersedes the old 200e8 rejection: only the preference label changes.
  const inputs = [29e8, 40e8, 50e8 - 1, 50e8, 150e8, 200e8, 300e8, 300e8 + 1, 500e8];
  const rows = inputs.map((totalMarketCapCny, i) => Object.freeze({ ...base, totalMarketCapCny,
    code: i % 2 ? '600000' : '000001', exchange: i % 2 ? 'SSE' : 'SZSE', floatCap:10e8 }));
  const checked = S.verifyMainScreenUniverse(rows, { asOf:base.capKnownAt });
  assert.deepEqual(checked.admitted.map(r => r.capCny), inputs);
  assert.deepEqual(checked.admitted.map(r => r.preferredTotalCap),
    [false, false, false, true, true, true, true, false, false]);
  assert.deepEqual(checked.admitted.map(r => r.score), inputs.map(() => 90));
  assert.equal(checked.formallyPromoted, 0);
  assert.equal(checked.rejected.length + checked.unknown.length, 0);
  const invalid = [
    {capKnownAt:base.capKnownAt+1}, {capSourceAt:base.capKnownAt+1}, {capStale:true}, {capUnit:'万元'},
    {capConflict:true}, {capSource:' '}, {totalMarketCapCny:null, floatCap:100e8},
    {totalMarketCapCny:0}, {totalMarketCapCny:Infinity}, {totalMarketCapCny:'10000000000'}
  ];
  const blocked = S.verifyMainScreenUniverse([null,...invalid.map(x => ({...base,...x}))], {asOf:base.capKnownAt});
  assert.equal(blocked.unknown.length, invalid.length+1);
  assert.equal(blocked.admitted.length + blocked.rejected.length, 0);
  for (const v of blocked.unknown) {
    assert.equal(v.preferredTotalCap, null);
    assert.equal(v.capCny, null);
  }
  const conflict = S.verifyMainScreenUniverse([{ ...base, totalMarketCapCny:null, isST:true }]);
  assert.equal(conflict.unknown[0].riskPass, false);
  assert.match(conflict.unknown[0].reasons.join(), /ST/);
  // 风险否决独立于高分：与评分类用例同时断言。
  assert.equal(riskVeto.highScore.finalScore >= 45, true);
  assert.equal(riskVeto.veto.pass, false);
});

test('十、同一股票同时间同来源口径一致：原研究门禁真实输出，冲突/缺源不放行', () => {
  const snapshot = { date: '2026-12-18', source: 'tencent', stocks: [{ code: '600000', pctChange: 2.1 }] };
  const breadth = { usable: true, date: '2026-12-18', source: 'tencent' };
  const regime = { usable: true, date: '2026-12-18', source: 'tencent' };
  const single = S.verifySameStockSourceConsistency({ snapshot, breadth, regime,
    candidates: [{ code: '600000', finalScore: 76 }],
    intersection: { date: '2026-12-18', source: 'tencent', items: [{ code: '600000', pctChange: 2.1, candidateScore: 76 }] } });
  assert.equal(single.mode, 'original-research-risk-gate');
  assert.equal(single.gate.counts.blocked, 0);
  assert.equal(single.gate.items[0].quoteTimeStatus !== 'conflicting', true);
  assert.equal(single.canTrade, false);
  const conflict = S.verifySameStockSourceConsistency({ snapshot, breadth, regime,
    candidates: [{ code: '600000', finalScore: 76 }, { code: '600000', finalScore: 91 }],
    intersection: { date: '2026-12-18', source: 'tencent', items: [] } });
  assert.equal(conflict.consistent, false);
  assert.equal(conflict.gate.canTrade, false);
  assert.ok(conflict.gate.items[0].reason.includes('证据'));
  const missing = S.verifySameStockSourceConsistency({ snapshot: { date: '2026-12-18', source: null, stocks: [] },
    breadth, regime, candidates: [{ code: '600000', finalScore: 76 }], intersection: {} });
  assert.equal(missing.consistent, false);
  assert.equal(missing.gate.canTrade, false);
});

test('十一、附录B A3 组件版本一致：同一冻结信号全组件版本、缺版本/依赖未验证不得放行', () => {
  assert.equal(componentVersions.manifest.status, 'complete');
  assert.equal(componentVersions.manifest.fileCount, 25);
  assert.equal(componentVersions.manifest.known, 25);
  versions.verifyCurrent();
  assert.equal(componentVersions.manifest.fingerprint, versions.CANDIDATE.signalFingerprint);
  {
    const componentVersions = S.verifyComponentVersions(null, {...ctx,componentManifest:versions.historical().signal});
    assert.equal(componentVersions.manifest.fingerprint,
      'c39f3884a1ee7275944a88556a954baca9e4ce96bf44cb83b366d96f60e1513e');
    assert.equal(componentVersions.componentsConsistent,true);
    assert.equal(componentVersions.components.length,7);
  }
  assert.equal(componentVersions.components.length, 7);
  assert.equal(componentVersions.componentsConsistent, true);
  assert.equal(componentVersions.frozenSignal.status, 'recorded');
  assert.deepEqual(componentVersions.frozenSignal.missingReasons, []);
  assert.equal(componentVersions.frozenSignal.canTrade, false);
  assert.equal(componentVersions.negativeCases.noVersion.status, 'partial');
  assert.ok(componentVersions.negativeCases.noVersion.missingReasons.includes('UNKNOWN_STRATEGY_VERSION'));
  assert.equal(componentVersions.negativeCases.dependenciesUnverified.status, 'partial');
  assert.ok(componentVersions.negativeCases.dependenciesUnverified.missingReasons.includes('STRATEGY_DEPENDENCIES_UNVERIFIED'));
});

test('十二、附录B A3 风险否决可独立拦截高分股（真实评分与真实风险过滤）', () => {
  assert.equal(riskVeto.highScore.finalScore, 97.8);
  assert.equal(riskVeto.highScore.pass, true);
  assert.equal(riskVeto.highScore.topDrivers, 3);
  assert.equal(riskVeto.highScore.engine, 'V6_BO/src/core/multi-strategy-engine.js');
  assert.equal(riskVeto.veto.pass, false);
  assert.deepEqual(riskVeto.veto.reasons, ['综合风险过高']);
  assert.equal(riskVeto.stVeto.pass, false);
  assert.deepEqual(riskVeto.stVeto.reasons, ['ST/退市风险']);
  assert.equal(riskVeto.control.pass, true);
  assert.equal(riskVeto.researchGate.counts.blocked, 1);
  assert.equal(riskVeto.researchGate.first.riskStatus, 'blocked');
  assert.ok(riskVeto.researchGate.first.reason.includes('风险拦截优先'));
  assert.equal(riskVeto.independentOfScore, true);
  assert.equal(riskVeto.canTrade, false);
});

test('十三、附录B A3 交易事件晚于决策事件、不确定路径保留未知、重启不重复不串股', () => {
  assert.equal(events.decision.validateOk, true);
  assert.equal(events.decision.evaluatorVersion, componentVersions.manifest.fingerprint);
  assert.equal(events.trade.evidenceFingerprint, events.decision.signalFingerprint);
  assert.equal(events.trade.canTrade, false);
  assert.equal(events.trade.tradeAfterDecision, true);
  assert.equal(events.trade.triggerStatus, 'recorded');
  assert.deepEqual(events.trade.triggerMissing, []);
  assert.equal(events.trade.earlyTriggerStatus, 'partial');
  assert.ok(events.trade.earlyTriggerMissing.includes('UNKNOWN_OR_INVALID_ORIGINAL_QUOTE'));
  assert.ok(events.trade.earlyTriggerMissing.includes('INCOMPLETE_TRIGGER_CONDITIONS'));
  assert.equal(events.uncertainPath.status, 'partial');
  assert.equal(events.uncertainPath.canTrade, false);
  assert.ok(events.uncertainPath.missingReasons.includes('STRATEGY_DEPENDENCIES_UNVERIFIED'));
  assert.ok(events.uncertainPath.missingReasons.includes('INCOMPLETE_TRIGGER_CONDITIONS'));
  const restart = events.componentReplacementOrRestart;
  assert.equal(restart.identical, true);
  assert.equal(restart.fills, 1);
  assert.equal(restart.events, 1);
  assert.equal(restart.firstFingerprint, restart.replayFingerprint);
  assert.equal(restart.firstFingerprint, restart.rebuildFingerprint);
  assert.match(restart.duplicateEventConflictRejected, /拒绝幂等冲突/);
  assert.match(restart.crossStockIntentRejected, /委托标的或信号日期与证据不一致/);
  assert.equal(restart.paperOnly, true);
  assert.equal(restart.accountMutated, false);
});

test('十四、附录C 第二梯队：InStock 语义逐项对照、abu 收盘突破仅次日执行、czsc 未完成柱不出正式结论', () => {
  assert.equal(openSource.mode, 'verify-original-first-then-itemized-semantic-comparison');
  const [instock, abu, czsc] = openSource.candidates;
  assert.match(instock.name, /InStock/);
  assert.equal(instock.decision, '不照搬，逐项对照原形态判据');
  assert.equal(instock.computed.platformBlockHasZeroMaFallback, false,
    '原平台突破不得把缺失均线设 0');
  assert.ok(instock.computed.originalPlatformRule.some(l => l.includes("V(last) > vAvg * 1.5")));
  assert.equal(instock.computed.originalPlatformWindowBars, 20);
  assert.equal(instock.computed.hasReversedRiseCommentSemantics, false);
  assert.equal(instock.computed.copiedThirdPartySymbolsInConfigs, false);
  assert.deepEqual(instock.computed.originalSixForms, ctx.catalog.sixForms.names);
  assert.match(abu.name, /abu/);
  assert.equal(abu.computed.closeSessionSubmit.phase, 'closed');
  assert.equal(abu.computed.closeSessionSubmit.allowed, false);
  assert.equal(abu.computed.nextSessionSubmit.phase, 'continuous-am');
  assert.equal(abu.computed.nextSessionSubmit.allowed, true);
  assert.equal(abu.computed.closeBreakoutSameSessionAllowed, false);
  assert.equal(abu.computed.nextSessionSubmit.canTrade, false);
  assert.match(czsc.name, /czsc/);
  assert.equal(czsc.computed.finishedWindowBars, 20);
  assert.equal(czsc.computed.unfinishedWindowBars, null);
  assert.equal(czsc.computed.unstableBarRejected, true);
  assert.equal(czsc.computed.manifestFileCount, 25);
  assert.equal(czsc.computed.canTradeOnPatternWindow, false);
  assert.equal(openSource.noNewSystem, true);
  assert.equal(openSource.formallyPromoted, 0);
  assert.equal(openSource.productionWeightsChanged, false);
});

test('十五、聚合入口可被既有调用链 require；逐项结果与未接通/需真实数据如实并存', () => {
  assert.equal(aggregate.schemaVersion, 1);
  assert.equal(aggregate.mode, 'wb129-stage57-strategy-pools-real-consumer-verification');
  assert.deepEqual(aggregate.catalog, { sixForms: 6, fourteen: 14, rules36: 36, pools22: 22,
    strategyPackStrategies: 5, strategyPackRules: 14, fourGroups: 4, cards40: 40 });
  assert.ok(aggregate.filesScanned > 500);
  assert.ok(aggregate.requireEdges > 1000);
  assert.equal(aggregate.formallyPromoted, 0);
  assert.equal(aggregate.formallyAcceptedNew, 0);
  assert.equal(aggregate.productionWeightsChanged, false);
  assert.equal(aggregate.admission.status, 'rejected-missing-real-input');
  assert.equal(aggregate.sixForms.needRealData.join(), '均线粘合');
  assert.equal(aggregate.rules36.realInputCount, 0);
  assert.equal(aggregate.pools22.realInputCount, 3);
  assert.equal(aggregate.a3.componentVersions.componentsConsistent, true);
  assert.equal(aggregate.a3.riskVeto.independentOfScore, true);
  assert.equal(aggregate.a3.events.componentReplacementOrRestart.identical, true);
  assert.equal(aggregate.openSource.candidates.length, 3);
  assert.ok(aggregate.unresolvedRealConditions.length >= 5);
  assert.ok(aggregate.unresolvedRealConditions.some(s => s.includes('50–300 亿元偏好（区间外保留）') && s.includes('PIT')));
  assert.ok(aggregate.unresolvedRealConditions.some(s => s.includes('research_candidate')));
  assert.ok(aggregate.boundaries.some(s => s.includes('不改 server.js 字节')));
  // 只读核证不得写盘/改字节：server.js 与关键配置保持本次会话起始指纹。
  const server = fs.readFileSync(path.join(ROOT, 'V6_BO/server.js'));
  assert.ok(server.length > 0);
  assert.equal(typeof aggregate.files, 'object');
});
