// batch84：核心业务闭环接线核查——Radar/复盘/模拟/风险四域闸门
// 此前 muse-radar-review-paper-risk-core.mjs 页面侧零引用（仅测试导入），
// 候选页 deriveCoreInputs 直达 runCoreChain，未经四域复核隔离。
// 本批接线：三路编辑只读 GET 补取数 + patch 进核心链 + 状态可见。
// complete 仅证据链完整，不代表正式验收/风险批准/交易许可。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { linkFourDomainCore } from '../public/nova/muse-radar-review-paper-risk-core.mjs';

const cand = readFileSync(new URL('../public/nova/muse-candidate.html', import.meta.url), 'utf8');

test('候选页导入并调用四域闸门，位于 derive 与多源桥核心链调用之间', () => {
  assert.match(cand, /import \{ linkFourDomainCore \} from '\.\/muse-radar-review-paper-risk-core\.mjs'/);
  const iDerive = cand.indexOf('deriveCoreInputs({');
  const iGate = cand.indexOf('linkFourDomainCore({');
  const iRun = cand.indexOf('runRoutedCoreChain({'); // 中央共享接线：桥内调用 runCoreChain
  assert.ok(iDerive > 0 && iGate > iDerive && iRun > iGate,
    `顺序 derive(${iDerive}) < gate(${iGate}) < run(${iRun})`);
});

test('三路补取数走 edit 门控 grab 只读 GET，无写请求新增', () => {
  for (const route of ['/api/opportunity-radar/receiver',
    '/api/research/deep/capital-policy', '/api/research/risk-center'])
    assert.ok(cand.includes(`grab('${route}')`), route);
  assert.ok(!/apiPost|method:\s*['"]POST['"]/.test(cand), '候选页不得新增 POST');
});

test('核心链四域字段只认 patch，不再直用 derived 未复核值', () => {
  for (const f of ['ledgerA', 'ledgerB', 'positions', 'account', 'radar',
    'reviewEvidence', 'reviewReturns', 'declaredAccount', 'learning',
    'riskLimits', 'paperEquity', 'peakEquity'])
    assert.ok(cand.includes(`${f}: patch.${f}`), f);
  assert.ok(!cand.includes('radar: derived.radar'));
  assert.ok(!cand.includes('account: derived.account'));
});

test('四域状态随核心链结果可见且不冒充签收', () => {
  assert.match(cand, /四域闸门/);
  assert.match(cand, /complete 仅证据链完整，未正式验收/);
});

test('模块可达性：四域模块已接，剩余孤儿仅限已登记隔离/台账模块', () => {
  const dir = new URL('../public/nova/', import.meta.url);
  const files = Object.fromEntries(readdirSync(dir)
    .filter(f => f.endsWith('.mjs') || f.endsWith('.html'))
    .map(f => [f, readFileSync(new URL(f, dir), 'utf8')]));
  const importsOf = t => [...t.matchAll(/(?:from\s+|import\s*\(\s*|import\s+)['"]\.\/([\w.-]+)['"]/g)]
    .map(m => m[1]);
  const seen = new Set(); const stack = importsOf(files['muse-candidate.html']);
  while (stack.length) {
    const f = stack.pop();
    if (seen.has(f)) continue;
    seen.add(f);
    if (files[f]) stack.push(...importsOf(files[f]));
  }
  assert.ok(seen.has('muse-radar-review-paper-risk-core.mjs'), '四域模块须可达');
  // 核心闭环模块不得再成孤儿（并行线新模块不在此断言范围）：
  // minute-fund-flow=授权未确认隔离未启用、indicator-governance=治理台账，
  // 两者为已登记不接线，不在此列。
  for (const f of ['muse-core-chain.mjs', 'muse-flow-market-pool-stock.mjs',
    'muse-patterns6.mjs', 'muse-fourteen-recheck.mjs', 'muse-pipeline.mjs',
    'muse-radar-offline.mjs', 'muse-paper-equity.mjs',
    'muse-batch82-market-timeliness.mjs'])
    assert.ok(seen.has(f), `${f} 须从候选页可达`);
});

test('闸门反例：接收器关隔离 radar、拒绝回包整包隔离、view 不消费编辑回包', () => {
  const now = Date.parse('2026-12-19T10:00:00+08:00');
  const derived = { radar: [{ code: '600000', type: 'surge', at: now - 60000 }],
    reviewEvidence: { code: '600000', signalDate: '2026-12-18', freezeHash: 'h1' } };
  const off = linkFourDomainCore({ code: '600000', now, today: '2026-12-19',
    role: 'edit', derived,
    receiverPayload: { result: { receiver: { status: 'off' } } } });
  assert.equal(off.patch.radar, null);
  assert.equal(off.domains.radar.status, 'blocked');

  const rejected = linkFourDomainCore({ code: '600000', now, today: '2026-12-19',
    role: 'edit', derived, paperPayload: { ok: false },
    holdingsPayload: { status: 'error' } });
  assert.ok(rejected.rejectedPayloads.includes('paperPayload'));
  assert.ok(rejected.rejectedPayloads.includes('holdingsPayload'));
  assert.notEqual(rejected.status, 'complete');

  const view = linkFourDomainCore({ code: '600000', now, today: '2026-12-19',
    role: 'view', derived,
    pickReviewPayload: { rows: [] },
    receiverPayload: { result: { receiver: { status: 'on' } } } });
  // view 角色编辑回包不消费：复盘无出处隔离，radar 仅 partial 不 ready
  assert.equal(view.patch.reviewEvidence, null);
  assert.notEqual(view.domains.radar.status, 'ready');
});
