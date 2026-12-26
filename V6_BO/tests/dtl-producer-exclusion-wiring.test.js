'use strict';
// DTL 切片E：正式生产者-消费者接线集成测试。
// 生产者（decision-model/decision-center）分支直接写入结构化
// exclusionKind + decisionStage + frozenWeather + score，blockedKindCounts
// 为按股结构化分母；消费者（review-case-contract）只认结构化码，
// 历史自由文本行保持 unknown（fail-closed，不猜）。
const test = require('node:test'), assert = require('node:assert/strict');
const model = import('../src/core/decision-model.mjs');
const { buildDecisionCenter } = require('../src/core/decision-center');
const { classifyReviewCases, classifyFrozenReview, EXCLUSION_KINDS } = require('../src/core/review-case-contract');
const day = '2026-11-25', now = Date.parse(day + 'T10:00:00+08:00');
const stock = (symbol = '600001', patch = {}) => ({ code: symbol, name: '公开报价候选', price: 10, pct: 2, score: 85,
  quoteAt: now - 1000, receivedAt: now - 500, quoteSource: 'tencent', quoteMode: 'public-live-unverified', canTrade: true,
  poolDay: day, volume: 100000, amount: 1000000, paths: ['横盘放量'], pathWhy: { 横盘放量: '成交量达到现有阈值' },
  sector: '芯片', levels: { ma5: 9.8, stop: 9.7, t1: 11, r1: 11.05 }, ...patch });
const state = (rows = [stock()]) => ({ trading: true, marketClock: { day, trading: true }, closeSession: null, pool: rows, poolDay: day,
  decisionAccountEvidence: { source: 'PAPER.pool / PAPER_CFG.pool', sourceAt: now - 500, kind: 'server-account-snapshot' },
  decisionLevels: Object.fromEntries(rows.map(row => [row.code, { levels: row.levels, source: '原腾讯日 K', sourceAt: now - 30000, throughDay: day, asOf: now, quoteAt: row.quoteAt, adjustment: 'qfq' }])),
  marketDistribution: { kind: 'market-distribution-intraday', source: '打板客盘中涨跌分布', scope: '沪深京 A 股（含 ST）',
    day, quoteAt: now - 30000, knownAt: now - 20000, adv: 3000, dec: 1000, flat: 100, observed: 4100, total: 4100, upLimit: 70, downLimit: 10 },
  dabanke: { day, knownAt: now - 20000, ecology: [{ label: '当日封板', success: 70, total: 90 }] },
  paper: { pool: { enabled: true, equity: 100000, cash: 100000, positions: [], executionPolicy: { maxPositions: 5, allocationPct: 19.6 } } } });

test('producer branches emit structured exclusionKind, decisionStage, frozenWeather and score', async () => {
  const { buildDecisionBoard } = await model;
  const held = state([stock('600001')]); held.paper.pool.positions = [{ code: '600001', shares: 100 }];
  const cases = [
    [held, 'held-position'],
    [state([stock('600002', { sealed: true })]), 'sealed-limit'],
    [state([stock('600003', { levels: { stop: 9.7, t1: 11 } })]), 'plan-incomplete'],
    [state([stock('600004', { levels: { ma5: 9.8, stop: 9.7, t1: 10.3 } })]), 'risk-reward-discipline'],
    [state([stock('600005', { opened: true })]), 'conclusion-not-watchable'],
  ];
  for (const [s, kind] of cases) {
    const board = buildDecisionBoard(s, { now });
    const row = board.reviewControls.find(r => r.role === 'blocked');
    assert.ok(row, kind); assert.equal(row.exclusionKind, kind);
    assert.ok(EXCLUSION_KINDS.includes(row.exclusionKind));
    assert.equal(row.decisionStage, 'decision-board-control');
    assert.equal(row.score, 85);
    assert.equal(row.frozenWeather.status, 'green'); assert.equal(row.frozenWeather.day, day);
    assert.equal(board.blockedKindCounts[kind], 1);
    assert.equal(board.cards.length, 0);
  }
  // 无 control 行的分支仍有按股结构化分母，不冒充逐股证据。
  const quoteGate = buildDecisionBoard(state([stock('600006', { quoteAt: now - 60000 })]), { now });
  assert.equal(quoteGate.blockedKindCounts['quote-gate'], 1);
  assert.equal(quoteGate.reviewControls.length, 0);
  const noScore = buildDecisionBoard(state([stock('600007', { score: null })]), { now });
  assert.equal(noScore.blockedKindCounts['score-or-evidence-insufficient'], 1);
  // 入选/near 行显式 exclusionKind:null + 冻结环境，环境为值拷贝。
  const board = buildDecisionBoard(state([stock('600008', { score: 90 }), stock('600009', { score: 89 }),
    stock('600010', { score: 88 }), stock('600011', { score: 87 })]), { now });
  assert.equal(board.cards[0].exclusionKind, null);
  assert.equal(board.cards[0].decisionStage, 'decision-board-qualified');
  assert.equal(board.cards[0].frozenWeather.status, 'green');
  board.weather.positionCapPct = 1;
  assert.equal(board.cards[0].frozenWeather.positionCapPct, undefined);
  const near = board.reviewControls.find(r => r.role === 'near');
  assert.equal(near.exclusionKind, null); assert.equal(near.decisionStage, 'decision-board-near');
  assert.equal(near.frozenWeather.status, 'green'); assert.equal(near.score, 87);
});

test('weather position cap emits per-stock blocked row into reviewControls', async () => {
  const board = await buildDecisionCenter(state([stock('600001')]),
    { now, config: { ruleVersion: 'test', weather: { positionCaps: { green: 10, yellow: 10, red: 0, unknown: 0 } } } });
  assert.equal(board.cards.length, 0);
  assert.equal(board.blockedKindCounts['weather-position-cap'], 1);
  const row = board.reviewControls.find(r => r.exclusionKind === 'weather-position-cap');
  assert.ok(row); assert.equal(row.role, 'blocked'); assert.equal(row.code, '600001');
  assert.equal(row.decisionStage, 'decision-center-weather-cap'); assert.equal(row.score, 85);
  assert.equal(row.frozenWeather.positionCapPct, 10); assert.equal(row.frozenWeather.status, 'green');
});

test('consumer classifies producer rows by structured kind; historical free-text stays unknown', async () => {
  const { buildDecisionBoard } = await model;
  const held = state([stock('600001')]); held.paper.pool.positions = [{ code: '600001', shares: 100 }];
  const board = buildDecisionBoard(held, { now });
  const freezeHash = 'a'.repeat(64);
  const rows = board.reviewControls.map(r => ({ ...r, freezeHash, scanStatus: 'finished',
    windows: [{ status: 'observed', changePct: -2, target: '2026-11-26' }] }));
  const result = classifyReviewCases(rows, { successPct: 0, missedPct: 5 });
  assert.equal(result.cases[0].type, 'correct-rejection');
  assert.equal(result.cases[0].exclusionKind, 'held-position');
  assert.equal(result.cases[0].exclusionKindStatus, 'known');
  assert.equal(result.cases[0].decisionStage, 'decision-board-control');
  assert.equal(result.cases[0].frozenWeather.status, 'green');
  assert.equal(result.cases[0].score, 85);
  // 历史行只有自由文本：不猜 kind，保持 unknown 且不可学习。
  const legacy = classifyReviewCases([{ code: '600001', role: 'blocked', reason: '原模拟盘已持有该股',
    freezeHash, scanStatus: 'finished', windows: [{ status: 'observed', changePct: -2, target: '2026-11-26' }] }],
    { successPct: 0, missedPct: 5 });
  assert.equal(legacy.cases[0].type, 'unknown'); assert.equal(legacy.cases[0].learningEligible, false);
  // 未知 kind fail-closed；伪造天气状态降为 null 不冒充证据。
  const forged = classifyReviewCases([{ code: '600001', role: 'blocked', exclusionKind: 'invented-kind',
    frozenWeather: { status: 'purple', day }, freezeHash, scanStatus: 'finished',
    windows: [{ status: 'observed', changePct: -2, target: '2026-11-26' }] }], { successPct: 0, missedPct: 5 });
  assert.equal(forged.cases[0].type, 'unknown'); assert.equal(forged.cases[0].frozenWeather, null);
  // 冻结事件分母透传结构化计数。
  const frozen = classifyFrozenReview({ hash: freezeHash, data: { scan: { status: 'finished', examined: 1, validQuotes: 1 },
    blockedCounts: board.blockedCounts, blockedKindCounts: board.blockedKindCounts, reasons: [] } }, rows,
    { successPct: 0, missedPct: 5 });
  assert.deepEqual(frozen.denominator.blockedKindCounts, { 'held-position': 1 });
});

test('freeze chain preserves decisionStage/exclusionKind/frozenWeather and denominator revisions', async (t) => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const { freezeBoard, frozenRevision, dailyReview } = require('../src/core/daily-pick-review');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dtl-freeze-loop-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const held = state([stock('600001')]); held.paper.pool.positions = [{ code: '600001', shares: 100 }];
  const board = await buildDecisionCenter(held, { now, config: { ruleVersion: 'test' } });
  assert.equal(board.reviewControls[0].exclusionKind, 'held-position');
  const authorize = () => true;
  const first = freezeBoard(dir, board, { now, authorize });
  // 同一 board 重冻幂等；仅结构化分母变化也必须产生新修订，
  // 否则 quote-gate 等无 control 行的排除计数在冻结档案里静默过期。
  assert.equal(freezeBoard(dir, board, { now, authorize }).hash, first.hash);
  const forgedCounts = { ...board, blockedKindCounts: { ...board.blockedKindCounts, 'quote-gate': 2 } };
  assert.throws(() => freezeBoard(dir, forgedCounts, { now, authorize }), /完整决策总账未通过闭合校验/);
  // Build the denominator through the real ledger. A naked counter edit is not a revision.
  const extra = state([stock('600001'), stock('600006', { quoteAt: now - 60000 }), stock('600007', { quoteAt: now - 60000 })]);
  extra.paper.pool.positions = held.paper.pool.positions;
  const changed = await buildDecisionCenter(extra, { now, config: { ruleVersion: 'test' } });
  assert.deepEqual(changed.reviewControls, board.reviewControls);
  const second = freezeBoard(dir, changed, { now, authorize });
  assert.notEqual(second.hash, first.hash);
  assert.equal(second.data.blockedKindCounts['quote-gate'], 2);
  // 冻结回读：逐股排除码/决策阶段/冻结环境/评分原值保留。
  const read = frozenRevision({ root: dir, day, code: '600001', revision: first.hash, now });
  assert.equal(read.status, 'observed'); assert.equal(read.exclusionKind, 'held-position');
  assert.equal(read.decisionStage, 'decision-board-control'); assert.equal(read.score, 85);
  assert.equal(read.frozenWeather.status, 'green'); assert.equal(read.frozenWeather.day, day);
  // dailyReview 回读不覆盖 decisionStage：scanStage 是候选池扫描阶段
  // 口径（无归档时 unknown），与生产者决策阶段分开披露。
  const review = dailyReview({ root: dir, workspaceRoot: path.join(dir, 'ws'), day, now, includeAccountReview: false });
  const row = review.rows.find(r => r.code === '600001');
  assert.ok(row); assert.equal(row.decisionStage, 'decision-board-control');
  assert.equal(row.scanStage, 'unknown'); assert.equal(row.exclusionKind, 'held-position');
  // 消费者同时披露两口径；伪造 decisionStage/非法天气日降为 null。
  const cases = classifyReviewCases([{ ...row, windows: [{ status: 'observed', changePct: -2, target: '2026-11-26' }] }],
    { successPct: 0, missedPct: 5 }).cases;
  assert.equal(cases[0].decisionStage, 'decision-board-control');
  assert.equal(cases[0].frozenWeather.status, 'green');
  const forged = classifyReviewCases([{ code: '600001', role: 'blocked', exclusionKind: 'held-position',
    decisionStage: 'invented-stage', frozenWeather: { status: 'green', day: '2026-02-30', positionCapPct: 999 },
    freezeHash: 'a'.repeat(64), scanStatus: 'finished',
    windows: [{ status: 'observed', changePct: -2, target: '2026-11-26' }] }], { successPct: 0, missedPct: 5 }).cases;
  assert.equal(forged[0].decisionStage, null); assert.equal(forged[0].frozenWeather, null);
});
