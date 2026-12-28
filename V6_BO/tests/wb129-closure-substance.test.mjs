'use strict';
import versions from './versioned-source.cjs';
// WB-129 · 长版总任务书 24 个实质核验点「原业务完成条件」专项复验。
// 执行书第二节第5项/第三节：WB128 的 8×3=24/24 检查条件较原目标弱，不承认自动结案；
// 不得再发明 24 个更容易过的指标，须逐项核原实质条件，未满足如实标未通过/部分完成。
// 本测试只针对真实运行时/原模块实际计算与真实回包/档案结果，不接受非零、文件存在、
// 哈希、状态字段、常量 true、自报 passed 或单纯计数单独作通过判据。
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../..');
const V = path.join(ROOT, 'docs/validation');
const C = require('../src/core/total-taskbook-closure-runtime.cjs');
const I = require('../src/core/fayo-integration-runtime.cjs');
const VERIFY = require('../src/core/taskbook-real-verification-runtime.cjs');
const sha = p => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const d = C.buildClosure(ROOT, { today: '2026-12-26' });
const sv = d.acceptance.verification;
const items = sv.checkpoints24;
const WEAK = ['existence', 'file-exists', 'count-only', 'hash', 'status-field', 'constant-true', 'self-reported-passed', 'nonzero'];
const EXPECT_IDS = Array.from({ length: 8 }, (_, k) => 'S' + (k + 1)).flatMap(s => [s + '-K1', s + '-K2', s + '-K3']);

test('一、acceptance.verification 暴露同一 24 核验点的互斥真实状态与实际证据路径', () => {
  assert.ok(sv && sv.schemaVersion === 1, 'acceptance.verification 必须真实暴露');
  assert.notEqual(sv, d.verification, '不得用 WB128 弱判据结果冒充实质核证结果');
  assert.equal(sv.mode, 'original-substance-condition-verification');
  assert.equal(sv.count, 24);
  assert.equal(items.length, 24);
  assert.deepEqual(items.map(x => x.id), EXPECT_IDS, '沿用原 8×3 核验点编号，不新增分母、不改名');
  assert.deepEqual([...sv.statuses].sort(), ['未通过', '继承', '部分完成', '通过'].sort());
  assert.equal(Object.values(sv.counts).reduce((n, x) => n + x, 0), 24, '四类状态互斥且合计 24');
  assert.equal(sv.fullyClosedRegistered + sv.notClosed, 24);
  assert.equal(sv.fullyClosedRegistered, sv.counts['继承'] + sv.counts['通过']);
  assert.equal(sv.notClosed, sv.counts['未通过'] + sv.counts['部分完成']);
  for (const c of items) {
    assert.ok(sv.statuses.includes(c.status), c.id + ' 状态必须属于四类互斥状态');
    assert.equal(c.conditionsMet, c.conditions.filter(x => x.met === true).length, c.id);
    assert.equal(c.conditionsTotal, c.conditions.length, c.id);
    assert.ok(c.source.length > 20 && /任务书|执行书|长版总任务书/.test(c.source), c.id + ' 须写明任务书原文');
    assert.ok(c.predicate.length > 20, c.id + ' 须写明 predicate');
    assert.ok(c.acceptanceObject.length > 10, c.id + ' 不得缩小/改名验收对象');
    assert.ok(c.resultSource.length > 10, c.id + ' 须写明真实结果来源');
    assert.ok(Array.isArray(c.evidence) && c.evidence.length >= 1, c.id + ' 须有实际证据路径');
    for (const f of c.evidence) assert.equal(fs.existsSync(path.join(V, f)), true, c.id + '/' + f);
    for (const e of sv.evidenceIndex) {
      assert.equal(e.exists, true, e.file);
      assert.equal(sha(path.join(V, e.file)), e.sha256, e.file);
    }
  }
});

test('二、24 核验点逐项绑定真实运行时/原模块实际计算或真实回包结果，弱判据不得单独构成通过', () => {
  const kinds = new Set();
  for (const c of items) {
    assert.ok(/真实|VERIFY|PHOENIX|INTRADAY|businessLoop|marketFoundation|architectureLoop|fayo-integration-runtime|WB-1/.test(c.resultSource), c.id);
    assert.ok(c.conditions.length >= 2, c.id + ' 判据须由多项真实结果共同构成');
    for (const x of c.conditions) {
      assert.ok(C.SUBSTANCE_KINDS.includes(x.kind), c.id + '/' + x.name + ' 非真实结果类别');
      assert.ok(!WEAK.includes(x.kind), c.id + '/' + x.name + ' 弱判据');
      assert.ok(x.required && x.required.length > 8, c.id + '/' + x.name);
      assert.ok(x.observed !== null && typeof x.observed === 'object', c.id + '/' + x.name + ' 须给出实测值');
      assert.notEqual(x.observed, true, '常量 true 不得作判据');
      assert.ok(Object.keys(x.observed).length >= 2, c.id + '/' + x.name + ' 不得只给一个计数字段');
      assert.ok(Array.isArray(x.evidence) && x.evidence.length >= 1 && x.evidence.every(e => e.exists), c.id + '/' + x.name);
      assert.equal(typeof x.met, 'boolean');
      kinds.add(x.kind);
    }
    assert.match(c.method, /存在\/计数\/哈希\/状态字段\/常量 true\/自报 passed 均不单独作通过判据/);
  }
  for (const k of ['runtime-computation', 'real-replay', 'real-http-packet', 'same-batch-packet',
    'original-consumer', 'real-run-recovery', 'real-field-linkage', 'real-dom-operation', 'full-linux-result']) {
    assert.ok(kinds.has(k), '须实际使用真实结果类别 ' + k);
  }
  assert.ok(sv.prohibitedWeakCriteria.length >= 7);
  // 严格状态机：只有全部真实条件满足才允许继承/通过；任一未满足必须部分完成或未通过。
  for (const c of items) {
    const all = c.conditions.every(x => x.met === true);
    if (all) assert.ok(['继承', '通过'].includes(c.status), c.id + ' 完全满足才登记');
    else assert.ok(['未通过', '部分完成'].includes(c.status), c.id + ' 未满足不得登记通过');
    if (c.conditionsMet === 0) assert.equal(c.status, '未通过', c.id + ' 零真实条件满足须如实未通过');
    if (c.conditionsMet > 0 && !all) assert.equal(c.status, '部分完成');
  }
});

test('三、点名的四项弱判据已换成原业务完成条件，且未满足项如实保留', () => {
  const byId = Object.fromEntries(items.map(x => [x.id, x]));
  // S2-K2：原仅检查 status 存在 → 真实 HTTP 回包、原消费者拒绝信封、真实运行和恢复。
  const s2k2 = byId['S2-K2'];
  assert.ok(s2k2.conditions.some(c => c.kind === 'real-http-packet' && c.met), '真实 HTTP 启动逐项回包');
  assert.ok(s2k2.conditions.some(c => c.kind === 'real-run-recovery' && !c.met), '真实恢复接续条件不得靠 status 字符串');
  assert.ok(['未通过', '部分完成'].includes(s2k2.status));
  assert.match(s2k2.reason, /原业务完成条件未满足/);
  // S3-K2：原仅查版本链 + 晋级 0 → 逐类故障注入、隔离实际恢复（指针存在不证明可回滚）。
  const s3k2 = byId['S3-K2'];
  assert.ok(s3k2.conditions.some(c => c.kind === 'real-run-recovery' && !c.met));
  assert.match(s3k2.predicate + s3k2.acceptanceObject, /恢复|回滚|故障/);
  assert.ok(['未通过', '部分完成'].includes(s3k2.status));
  // S7-K3：原仅计 22 池/40 卡 → 真实同批同股同值回包、原消费者真实接线。
  const s7k3 = byId['S7-K3'];
  assert.ok(s7k3.conditions.some(c => c.kind === 'same-batch-packet'));
  assert.ok(s7k3.conditions.some(c => c.kind === 'original-consumer' && c.met));
  assert.ok(['未通过', '部分完成'].includes(s7k3.status));
  assert.match(s7k3.acceptanceObject, /不得仅计 22 池\/40 卡/);
  // S8-K3：原仅检查 Linux 配置和字段计数 → 完整 Linux/Node22 真实结果、逐提交凭证、真实 DOM/双端。
  const s8k3 = byId['S8-K3'];
  assert.equal(s8k3.status, '未通过');
  assert.ok(s8k3.conditions.filter(c => c.kind === 'full-linux-result').length === 2);
  assert.ok(s8k3.conditions.some(c => c.kind === 'real-dom-operation' && !c.met));
  const linux = s8k3.conditions.find(c => c.kind === 'full-linux-result' && c.name.includes('CI'));
  assert.equal(linux.observed.conclusion, 'success');
  assert.equal(linux.observed.tap.fail, 0);
  assert.equal(linux.observed.windowsBlockedTests, 3, '只有 3 个被 Windows 阻塞的文件复验，不是完整回归');
  assert.equal(linux.met, false, '仅 Linux 配置/字段计数/3 个测试不得构成完整 Linux 结果');
  const local = s8k3.conditions.find(c => c.name.includes('C03/C37'));
  assert.ok(local.observed.totalFail > 0, '本地真实回归仍有真实失败，不能标通过');
  // S7-K2 / S8-K3 的真实 DOM 操作与凤凰网页请求响应不得被后端契约字段存在替代。
  const s7k2 = byId['S7-K2'];
  assert.ok(s7k2.conditions.some(c => c.kind === 'real-dom-operation' && !c.met));
  const dom = s7k2.conditions.find(c => c.name.includes('浏览器'));
  assert.equal(dom.observed.cards, 40);
  assert.ok(dom.observed.missing > 0, '页面字段仍有 missing，不得拿后端字段存在冒前端完成');
  assert.equal(dom.met, false);
  // 未满足项如实给出原因、实测与证据路径。
  assert.ok(sv.counts['未通过'] > 0 && sv.counts['部分完成'] > 0);
  assert.ok(sv.externalOrFutureConditions.length >= 20);
  for (const x of sv.externalOrFutureConditions) {
    assert.ok(EXPECT_IDS.includes(x.checkpoint));
    assert.ok(x.required.length > 8 && x.observed && typeof x.observed === 'object');
    assert.ok(Array.isArray(x.evidence));
  }
  for (const c of items.filter(x => x.status === '未通过' || x.status === '部分完成')) {
    assert.match(c.reason, /原业务完成条件未满足.*实测=/);
  }
});

test('四、原八阶段唯一顺序、24 核验点口径与 1229 项分母/四类正式登记不变', () => {
  assert.equal(C.PHASES, VERIFY.PHASES_8);
  assert.deepEqual(C.PHASES.map(p => p.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
  assert.deepEqual(VERIFY.PHASES_8.map(p => p.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
  assert.match(C.PHASES[0].name, /基线与 P0 修复/);
  assert.match(C.PHASES[7].name, /MUSE（凤凰）交接/);
  assert.equal(sv.phases8.length, 8);
  assert.deepEqual(sv.phases8.map(p => p.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
  for (const p of sv.phases8) {
    assert.equal(p.total, 3);
    assert.deepEqual(p.checkpoints, [p.id + '-K1', p.id + '-K2', p.id + '-K3']);
    assert.equal(Object.values(p.counts).reduce((n, x) => n + x, 0), 3);
  }
  assert.ok(items.every(x => /^S[1-8]-K[1-3]$/.test(x.id)), '不得用 Radar R01–R24 冒充长版 24 核验点');
  assert.ok(items.every(x => !/^R\d\d$/.test(x.id)));
  assert.equal(d.acceptance.radarR01R24.count, 24);
  assert.match(d.acceptance.radarR01R24.note, /不是长版总任务书 24 个核验点/);
  const den = sv.denominators;
  assert.equal(den.totalOriginalItems, 1229);
  assert.equal(den.formallySignedInherited, 949);
  assert.equal(den.technicalAcceptancePass, 174);
  assert.equal(den.remainingUnresolved, 106);
  assert.equal(den.phases, 8);
  assert.equal(den.checkpoints, 24);
  assert.deepEqual(den.remainingByCategory, { 'C剩余23': 23, 'D依赖条件33': 33, '盘中待验8': 8, '外部阻断42': 42 });
  const lineage = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb126-lineage-acceptance-1229.json'), 'utf8'));
  assert.equal(lineage.items.length, 1229);
  assert.deepEqual(lineage.summary.statusCounts, {
    'formally-signed-inherited': 949, 'retained-owner-action-required': 96,
    'technical-acceptance-pass': 174, 'retained-future-real-event-required': 9,
    'retained-external-authorization-required': 1 });
  assert.deepEqual(lineage.summary.formalSignoffRegistrationIds, ['C16', 'RT013', 'RT015', 'REPORT12']);
  // 949 已签收 / 62 待开发 / 121 待集成 / 47 候选 / 8 盘中 / 42 外部四类正式登记不变。
  assert.equal(den.formallySignedInherited + den.remainingUnresolved + den.technicalAcceptancePass, 1229);
  assert.equal(47 + 46 + 39 + 42, den.technicalAcceptancePass);
  assert.equal(23 + 33 + 8 + 42, den.remainingUnresolved);
  assert.equal(d.architecture.serverJsModified, false);
  const declaredServerSha = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb126-production-http-integration-20261226.json'), 'utf8'))
    .productionChain.serverJsSha256;
  assert.equal(declaredServerSha, '10ebdc32675f2e25090714bfeb222be13a1edff057cf518b18e1fb7cebb4d1a2', '保留 WB126 历史服务端指纹');
  assert.equal(sha(path.join(ROOT, 'V6_BO/server.js')), versions.CANDIDATE.serverSha256);
  assert.equal(sha(path.join(versions.historical().root, 'server.js')), 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3', '冻结凤凰整合版（含对齐首轮的调度回执）server.js');
});

test('五、既有 wb127/wb128 只读入口与真实业务验收不回归', () => {
  // WB-128 既有 24/24 结果保持可读，但只作历史工程验收结果，不作为实质结案。
  assert.equal(d.verification.passed, 24);
  assert.equal(d.verification.failed, 0);
  assert.equal(d.acceptance.checkpoints24.count, 24);
  assert.equal(d.acceptance.checkpoints24.passed, 24);
  assert.ok(I.ROUTES.includes(C.ROUTE));
  assert.equal(I.VERIFY_ROUTE, '/api/fayo/taskbook-verification');
  const e = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb128-real-verification-20261226.json'), 'utf8'));
  assert.equal(e.title, d.title);
  assert.equal(e.date, d.date);
  assert.deepEqual(e.summary, d.summary, '不得改动既有落盘证据对应的摘要');
  assert.equal(e.verification.passed, 24);
  const e127 = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb127-total-taskbook-closure-20261226.json'), 'utf8'));
  assert.equal(e127.summary.barsChecked, d.foundation.barsChecked);
  assert.equal(e127.summary.totalOriginalItems, d.acceptance.totalOriginalItems);
  assert.equal(d.foundation.barsChecked, 9336);
  assert.equal(d.foundation.symbols, 24);
  assert.equal(d.business.candidate.totalFills, 267);
  assert.equal(d.learning.dailyReportDays, 109);
  // 正式只读入口仍按摘要/明细/分节工作，权限门不削弱。
  const u = s => new URL('http://x' + s);
  const s = I.replyFor(ROOT, C.ROUTE, u(C.ROUTE), 'edit');
  assert.equal(s.status, 200);
  assert.equal(s.body.summary.businessTotalFills, d.summary.businessTotalFills);
  const detail = I.replyFor(ROOT, C.ROUTE, u(C.ROUTE + '?view=detail'), 'edit');
  assert.equal(detail.status, 200);
  assert.equal(detail.body.verification.passed, 24);
  assert.equal(detail.body.acceptance.verification.count, 24);
  assert.equal(detail.body.acceptance.verification.notClosed, sv.notClosed);
  const section = I.replyFor(ROOT, C.ROUTE, u(C.ROUTE + '?section=acceptance'), 'edit');
  assert.equal(section.body.data.verification.count, 24);
  assert.equal(I.replyFor(ROOT, C.ROUTE, u(C.ROUTE), 'view').status, 403);
});

test('七、四项正式登记真实回读与 106 项逐号纠正接入台账：953/1229、剩余 276、三类互斥', () => {
  const rb = sv.formalSignoffReadback;
  assert.equal(rb.readbackSuccess, true);
  assert.equal(rb.checksTotal, 4);
  assert.equal(rb.checksAllPassed, 4);
  assert.equal(rb.checksWithOriginalScope, 4);
  assert.deepEqual(rb.readbackIds, ['C16', 'RT013', 'RT015', 'REPORT12']);
  assert.equal(rb.evidenceShaMatches, true);
  assert.equal(rb.itemsCsvShaMatches, true);
  assert.equal(rb.itemsCsvRows, 1229);
  assert.equal(rb.itemsCsvModified, false, '唯一台账历史快照不得改写');
  assert.equal(rb.registrationEntriesNew, 0);
  assert.equal(rb.duplicateRegistration, false);
  assert.equal(rb.noNetworkWrite, true);
  assert.equal(rb.readbackItems.length, 4);
  assert.ok(rb.readbackItems.every(x => x.formalSignoffFlag === false && x.selfSignoffFlag === false && Array.isArray(x.explicitlyExcluded)));
  const rbFile = JSON.parse(fs.readFileSync(path.join(V, 'fayo-wb129-formal-signoff-readback-20261226.json'), 'utf8'));
  assert.equal(sha(path.join(ROOT, rbFile.registrationEvidence.json)), rbFile.registrationEvidence.jsonSha256);
  assert.equal(sha(path.join(ROOT, rbFile.originalLedgerReference.localSnapshot)), rbFile.originalLedgerReference.itemsCsvSha256);
  const mx = sv.mutuallyExclusiveProgress;
  assert.equal(mx.check, true);
  assert.deepEqual(mx.categories, ['正式已签收', '待正式签收且技术已通过', '未满足原验收条件']);
  assert.deepEqual(mx.counts, { formallySigned: 953, remaining: 276, technicalPassAwaitingSignoff: 170,
    conditionsNotMet: 106, total: 1229, sum: 1229 });
  assert.equal(mx.counts.formallySigned + mx.counts.technicalPassAwaitingSignoff + mx.counts.conditionsNotMet, 1229);
  assert.equal(mx.remaining276, 276);
  assert.equal(mx.technicalPassStill174, 174);
  assert.equal(mx.fourInside174, true, '4 项含在 174 内，不是 174+4+106');
  assert.match(mx.groupCheck, /174 \+ 106 = 280/);
  assert.equal(mx.noNewFormalSignoffOutsideOwnerConfirmation, true);
  assert.equal(sv.denominators.totalOriginalItems, 1229);
  assert.equal(sv.denominators.formallySignedInherited, 949, 'WB-126 台账历史快照仍是 949，953 来自真实回读而非改分母');
  assert.match(sv.denominators.note, /不是两个分母/);
  const c106 = sv.remaining106Correction;
  assert.equal(c106.total, 106);
  assert.equal(c106.items, 106);
  assert.deepEqual(c106.newClassificationCounts, { autonomous: 106, ownerOnly: 69, naturalWindow: 56 });
  assert.equal(c106.rejectedLegacyBuckets['owner现场读屏96'], false);
  assert.equal(c106.rejectedLegacyBuckets['未来事件9'], false);
  assert.equal(c106.rejectedLegacyBuckets['外部授权1'], false);
  assert.equal(c106.noLegacyBuckets, 106);
  assert.equal(c106.external42SubCategoryTotal, 42);
  assert.equal(c106.formalSignoffCount, 0, '分类纠正不等于签收');
  assert.equal(c106.noAutonomousProgress, 88);
  assert.equal(c106.autonomousProgress, 18);
  // 88/18 由本轮逐项 wb125UpdatedStatus 真实计数，并与 WB-125 聚合档案交叉核对（非凭空聚合键）。
  const agg = c106.aggregateCrossCheck;
  assert.equal(agg.source, 'fayo-wb125-per-item-remaining-update-20261226.json');
  assert.equal(agg.totalRemaining, 106);
  assert.equal(agg.thisRoundProgressCount, 18);
  assert.equal(agg.retainedNoAutonomousProgressCount, 88);
  assert.equal(agg.trueRemainingUnchanged, true);
  assert.equal(agg.countsMatch, true);
  assert.equal(agg.progressIdsMatch, true, '18 项逐号进度 ID 与 WB-125 聚合档案必须一致');
  assert.match(agg.trueRemainingNote, /真正剩余仍为 106 项/);
  const wb125Agg = JSON.parse(fs.readFileSync(path.join(V, agg.source), 'utf8'));
  assert.equal(wb125Agg.items.length, 106);
  assert.equal(wb125Agg.thisRoundProgressCount + wb125Agg.retainedNoAutonomousProgressCount, 106);
  assert.match(c106.denominatorUnchangedDeclaration, /1229/);
  const byId = Object.fromEntries(items.map(x => [x.id, x]));
  assert.equal(byId['S8-K1'].status, '通过');
  assert.ok(byId['S8-K1'].conditions.every(c => c.met === true));
  assert.ok(byId['S8-K1'].evidence.includes('fayo-wb129-formal-signoff-readback-20261226.json'));
  assert.equal(byId['S8-K2'].status, '部分完成', '分类已纠正但 88 项仍无自主进展，不得改判通过');
  const s8k2c2 = byId['S8-K2'].conditions[1];
  assert.equal(s8k2c2.met, false);
  assert.equal(s8k2c2.observed.correctedItems, 106);
  assert.equal(s8k2c2.observed.noAutonomousProgress, 88);
  assert.equal(s8k2c2.observed.formalSignoffCount, 0);
  assert.equal(s8k2c2.observed.aggregateCrossCheck.countsMatch, true);
  assert.equal(s8k2c2.observed.aggregateCrossCheck.progressIdsMatch, true);
  assert.ok(s8k2c2.evidence.some(e => e.file === 'fayo-wb129-remaining-106-corrected-20261226.json'));
  assert.ok(s8k2c2.evidence.some(e => e.file === 'fayo-wb125-per-item-remaining-update-20261226.json'));
  assert.ok(sv.evidenceIndex.some(e => e.file === 'fayo-wb129-formal-signoff-readback-20261226.json'));
  assert.ok(sv.evidenceIndex.some(e => e.file === 'fayo-wb129-remaining-106-corrected-20261226.json'));
  assert.equal(d.acceptance.thisRoundNoNewFormalSignoff, 0);
});

test('六、实质核验结果可复算且完全通过才登记（不伪造、不擅自签收）', () => {
  const closure = { foundation: d.foundation, business: d.business, learning: d.learning, architecture: d.architecture };
  const again = C.substanceVerification(ROOT, closure, d.verification, d.acceptance);
  assert.deepEqual(again.counts, sv.counts);
  assert.deepEqual(again.checkpoints24.map(x => [x.id, x.status, x.conditionsMet]), items.map(x => [x.id, x.status, x.conditionsMet]));
  assert.equal(C.SUBSTANCE_SPECS.length, 24);
  assert.deepEqual(C.SUBSTANCE_SPECS.map(s => s.id), EXPECT_IDS);
  for (const s of C.SUBSTANCE_SPECS) {
    assert.equal(typeof s.conditions, 'function', s.id + ' 须有真实 predicate 函数');
    assert.ok(s.source && s.predicate && s.resultSource);
  }
  assert.equal(sv.fullyClosedRegistered, items.filter(x => ['继承', '通过'].includes(x.status)).length);
  assert.ok(sv.notClosed > 0, '外部/未来真实条件未满足者必须如实保留');
  assert.match(sv.declaration, /完全满足才登记继承\/通过，未满足如实标部分完成或未通过/);
  assert.equal(d.acceptance.thisRoundNoNewFormalSignoff, 0);
});

test('八、执行书第48行 13 个未完全闭合实质对象逐项落地，状态互斥且分母/八阶段不变', () => {
  const t = sv.thirteenSubstantiveObjects;
  assert.ok(t && t.schemaVersion === 1);
  assert.equal(t.mode, 'original-13-substantive-objects-real-verification');
  assert.match(t.source, /第48行 13 个未完全闭合实质对象/);
  assert.equal(t.count, 13);
  assert.equal(t.items.length, 13);
  assert.equal(t.newDenominator, false);
  assert.deepEqual([...t.statuses].sort(), ['未通过', '继承', '部分完成', '通过'].sort());
  assert.equal(Object.values(t.counts).reduce((n, x) => n + x, 0), 13, '状态互斥且合计 13');
  assert.equal(t.fullyClosed + t.notClosed, 13);
  assert.equal(t.fullyClosed, t.counts['继承'] + t.counts['通过']);
  assert.match(t.note, /不另造分母|不用 Radar R01–R24 冒充/);
  const names = ['原始行情证据绑定', '主备热备和交叉校验', '历史行情/复权/名册覆盖', '调度持久化/无人值守',
    'C03/C37业务闭环', '真实样本外/成本/滑点/风险', '攻防策略与市场板块联动',
    '因子蒸馏、去冗余、增益及反证', '自主学习/净化/影子回滚', '剩余业务接口和同股同批',
    '全系统架构统一与凤凰交接', '完整Linux/CI门禁', '真实盘中、角色、双端真机及最终上线验收'];
  assert.deepEqual(t.items.map(x => x.name), names, '必须逐项沿用 13 个原口径名称');
  assert.deepEqual(t.items.map(x => x.id), Array.from({ length: 13 }, (_, k) => 'SO-' + String(k + 1).padStart(2, '0')));
  for (const x of t.items) {
    assert.equal(x.originalText, x.name);
    assert.match(x.originalScope, /第48行.*沿用原口径，不另造分母/);
    assert.ok(t.statuses.includes(x.status), x.id + ' 状态须互斥');
    assert.equal(x.newAcceptanceItem, false);
    assert.match(x.checkpointScopeNote, /辅助工程验收口径，不是 13 个新项目/);
    assert.match(x.checkpointScopeNote, /R01–R24/);
    assert.match(x.realStatusBasis, /真实运行时\/原模块实际计算与真实回包条件逐条实测推导/);
    assert.ok(x.associatedCheckpoints.length >= 1);
    assert.ok(x.associatedCheckpoints.every(id => EXPECT_IDS.includes(id)), x.id + ' 仅关联原 8×3 核验点');
    assert.ok(x.associatedCheckpoints.every(id => !/^R\d\d$/.test(id)), x.id + ' 不得用 Radar R01–R24 冒充');
    assert.equal(x.conditionsTotal, x.metConditions.length + x.unmetConditions.length);
    assert.equal(x.conditionsMet, x.metConditions.length);
    assert.ok(x.conditionsTotal >= 2, x.id + ' 须由多项真实条件推导');
    assert.ok(x.measured && typeof x.measured === 'object' && Object.keys(x.measured).length >= 3,
      x.id + ' 须给出真实档案/原模块计算的实测值');
    assert.notEqual(x.measured, true);
    assert.ok(x.evidencePaths.length >= 1, x.id + ' 须有真实证据路径');
    for (const f of x.evidencePaths) assert.equal(fs.existsSync(path.join(V, f)), true, x.id + '/' + f);
    for (const e of x.evidenceIndex) assert.equal(sha(path.join(V, e.file)), e.sha256, x.id + '/' + e.file);
    for (const c of x.metConditions) {
      assert.ok(EXPECT_IDS.includes(c.checkpoint) && C.SUBSTANCE_KINDS.includes(c.kind), x.id + '/' + c.condition);
      assert.ok(c.observed && typeof c.observed === 'object', x.id + '/' + c.condition + ' 须给实测值');
    }
    for (const c of x.unmetConditions) {
      assert.ok(EXPECT_IDS.includes(c.checkpoint) && c.required.length > 8, x.id + '/' + c.condition);
      assert.ok(c.observed && typeof c.observed === 'object', x.id + '/' + c.condition + ' 须给未满足实测值');
      assert.ok(c.evidence.every(f => fs.existsSync(path.join(V, f))), x.id + '/' + c.condition);
    }
    if (x.conditionsMet === 0) assert.equal(x.status, '未通过', x.id + ' 零真实条件满足须如实未通过');
    else if (x.conditionsMet < x.conditionsTotal) assert.equal(x.status, '部分完成', x.id);
    else assert.ok(['继承', '通过'].includes(x.status), x.id + ' 完全满足才登记');
    if (x.status === '继承') assert.ok(x.inheritedFrom && x.inheritedFrom.length > 15, x.id + ' 继承须有真实证据说明');
    if (x.status === '未通过' || x.status === '部分完成') assert.match(x.statusReason, /未满足原业务完成条件/);
  }
  const byId = Object.fromEntries(t.items.map(x => [x.id, x]));
  assert.equal(byId['SO-01'].status, '继承', '原始行情证据绑定已由真实证据确认继承');
  assert.equal(byId['SO-01'].measured.priorServerSha, '10ebdc32675f2e25090714bfeb222be13a1edff057cf518b18e1fb7cebb4d1a2');
  assert.equal(byId['SO-01'].measured.candidateServerSha, versions.CANDIDATE.serverSha256);
  assert.equal(byId['SO-01'].measured.phoenixServerSha, 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3');
  assert.equal(byId['SO-01'].measured.serverPairVerified, true);
  assert.equal(byId['SO-02'].status, '部分完成');
  assert.equal(byId['SO-12'].status, '未通过', '完整 Linux/CI 门禁不得用 3 个测试冒充');
  assert.ok(byId['SO-12'].measured.totalLocalFail > 0);
  assert.ok(t.counts['部分完成'] > 0 && t.counts['未通过'] > 0 && t.counts['继承'] >= 1);
  // 分母、四类正式登记与八阶段×3 不变
  assert.equal(sv.denominators.totalOriginalItems, 1229);
  assert.equal(sv.denominators.phases, 8);
  assert.equal(sv.denominators.checkpoints, 24);
  assert.deepEqual(sv.phases8.map(x => x.id), ['S1', 'S2', 'S3', 'S4', 'S5', 'S6', 'S7', 'S8']);
  assert.equal(sv.checkpoints24.length, 24);
  assert.deepEqual(sv.checkpoints24.map(x => x.id), EXPECT_IDS);
  assert.equal(sv.mutuallyExclusiveProgress.check, true);
  assert.equal(sv.mutuallyExclusiveProgress.counts.sum, 1229);
  assert.equal(d.acceptance.radarR01R24.count, 24);
});

test('九、partitionEvidence 真实发现机制、验证依据与未预填边界', () => {
  const pe = sv.partitionEvidence;
  assert.ok(pe && pe.schemaVersion === 1);
  assert.equal(pe.mode, 'read-only-partition-evidence-hook');
  assert.equal(pe.newDenominator, false);
  assert.equal(pe.serverJsModified, false);
  assert.equal(pe.formalSignoff, false);
  assert.equal(pe.technicalAcceptancePass, false);
  assert.match(pe.note, /不预填未回报结果、不伪造证据|不预填未回报结果/);
  assert.equal(pe.partitionCount, 20);
  assert.equal(pe.registeredCount, 20);
  assert.equal(pe.pendingCount, 0);
  assert.equal(pe.partitions.length, 20);
  assert.deepEqual(pe.suiteVerification, { command: 'node --test V6_BO/tests/wb129-*.test.mjs', tests: 172, pass: 172, fail: 0 });
  assert.ok(pe.landedFiles.length >= 11);
  for (const e of pe.landedFiles) {
    assert.match(e.file, /^docs\/validation\/(fayo-)?wb129-/);
    assert.equal(e.exists, true);
    assert.match(e.sha256, /^[a-f0-9]{64}$/);
  }
  const byName = Object.fromEntries(pe.partitions.map(x => [x.partition, x]));
  const ad = byName['acceptance-docs'];
  assert.equal(ad.status, 'landed-verified');
  assert.equal(ad.pendingReason, null);
  assert.ok(ad.ownerFiles.length >= 11 && ad.evidencePaths.length >= 11);
  assert.ok(ad.evidencePaths.every(f => f.startsWith('docs/validation/')));
  assert.ok(ad.realResultKeys.length >= 4);
  const cl = byName['closure-ledger'];
  assert.equal(cl.status, 'landed-verified');
  assert.ok(cl.ownerFiles.includes('V6_BO/src/core/total-taskbook-closure-runtime.cjs'));
  assert.ok(cl.ownerFiles.includes('V6_BO/tests/wb129-closure-substance.test.mjs'));
  assert.ok(cl.realResultKeys.includes('thirteenSubstantiveObjects'));
  assert.ok(cl.realResultKeys.includes('partitionEvidence'));
  assert.ok(cl.evidencePaths.every(f => /^docs\/validation\//.test(f)), '证据路径须为仓库相对真实路径');
  assert.ok(cl.evidencePaths.every(f => fs.existsSync(path.join(ROOT, f))), '证据路径须真实可核');
  assert.ok(cl.evidencePaths.includes('docs/validation/fayo-wb129-formal-signoff-readback-20261226.json'));
  assert.ok(cl.evidencePaths.includes('docs/validation/fayo-wb129-remaining-106-corrected-20261226.json'));
  const rc = byName['runtime-chain'];
  assert.equal(rc.status, 'landed-verified');
  assert.ok(rc.ownerFiles.includes('V6_BO/src/core/fayo-integration-runtime.cjs'));
  assert.ok(rc.ownerFiles.includes('V6_BO/src/server/bootstrap.js'));
  assert.ok(rc.realResultKeys.length > 0);
  assert.ok(rc.evidencePaths.length > 0);
  // 验证依据：接线前全量 171/171；新增「测试十」后真实全量 172/172 与各分区专项测试实测通过数之和相等。
  let total = 0;
  for (const x of pe.partitions) {
    assert.deepEqual(x.verificationBasis.suite, pe.suiteVerification);
    assert.equal(x.verificationBasis.totalDedicatedFail, 0);
    assert.equal(x.verificationBasis.totalDedicatedPass,
      x.verificationBasis.dedicatedTests.reduce((n, t) => n + t.pass, 0));
    total += x.verificationBasis.totalDedicatedPass;
    assert.match(x.note, /不预填未回报结果、不伪造证据/);
  }
  assert.equal(total, 173, '17 份 wb129 专项测试 172 通过 + runtime-chain 的 fayo-integration-http-1229.test.js 1 通过（后者由正式 HTTP 集成测试单独实测，不计入 wb129 全量 172）');
  assert.equal(d.architecture.serverJsModified, false);
  assert.equal(sha(path.join(ROOT, 'V6_BO/server.js')), versions.CANDIDATE.serverSha256);
  assert.equal(sha(path.join(versions.historical().root, 'server.js')), 'f578fef289f06e00642ceab9d01ce0556dc0084a6e1ee158af43c9a5350accd3');
});

test('十、20 个分区全部 landed-verified 且文件/键/证据/哈希逐项可核', () => {
  const pe = sv.partitionEvidence;
  assert.equal(pe.partitions.length, 20);
  assert.equal(pe.pendingCount, 0);
  assert.equal(pe.newDenominator, false);
  const names = ['core-verification', 'runtime-chain', 'acceptance-docs', 'closure-ledger',
    'wb129-pit', 'wb129-scheduler', 'wb129-intraday', 'wb129-execution', 'wb129-research',
    'wb129-learning', 'wb129-architecture', 'wb129-phoenix-dom', 'wb129-baseline-p0',
    'wb129-ci-regression', 'wb129-ths-dailyk', 'wb129-realtime-gates', 'wb129-c03-c37',
    'wb129-strategy-pools', 'wb129-dual-branch', 'wb129-eight-api'];
  assert.deepEqual(pe.partitions.map(x => x.partition), names);
  const verificationKeys = new Set(Object.keys(sv));
  for (const x of pe.partitions) {
    assert.ok(['partition', 'ownerFiles', 'realResultKeys', 'evidencePaths'].every(k => k in x), x.partition);
    assert.equal(x.status, 'landed-verified', x.partition);
    assert.equal(x.pendingReason, null, x.partition);
    assert.ok(x.ownerFiles.length >= 1, x.partition + ' ownerFiles 至少一个');
    for (const f of x.ownerFiles) assert.equal(fs.existsSync(path.join(ROOT, f)), true, x.partition + '/' + f);
    assert.ok(x.realResultKeys.length > 0, x.partition + ' realResultKeys 非空');
    // 键来源真实：原模块 exports、产出 JSON 顶层键或 acceptance.verification 顶层键
    const moduleKeys = new Set();
    for (const f of x.ownerFiles.filter(y => /\.(cjs|js)$/.test(y) && !/\.test\./.test(y) && !y.includes('/server/'))) {
      try { for (const k of Object.keys(require(path.join(ROOT, f)))) moduleKeys.add(k); } catch { /* 非导出模块 */ }
    }
    const jsonKeys = new Set();
    for (const f of x.evidencePaths.filter(y => y.endsWith('.json'))) {
      try { for (const k of Object.keys(JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8')))) jsonKeys.add(k); } catch { /* 非 JSON */ }
    }
    for (const k of x.realResultKeys) {
      assert.ok(moduleKeys.has(k) || jsonKeys.has(k) || verificationKeys.has(k),
        x.partition + '/' + k + ' 须来自真实 exports/JSON 顶层键/acceptance.verification 顶层键');
    }
    assert.ok(x.evidencePaths.length >= 1, x.partition + ' evidencePaths 至少一个');
    for (const f of x.evidencePaths) {
      assert.ok(/^docs\/validation\//.test(f), x.partition + '/' + f + ' 须统一 docs/validation/ 前缀');
      assert.equal(fs.existsSync(path.join(ROOT, f)), true, x.partition + '/' + f);
    }
    assert.equal(x.ownerFileHashes.length, x.ownerFiles.length, x.partition + ' ownerFileHashes 与 ownerFiles 一一对应');
    for (const e of x.ownerFileHashes) {
      assert.match(e.sha256, /^[a-f0-9]{64}$/, x.partition + '/' + e.file);
      assert.equal(e.exists, true, x.partition + '/' + e.file);
    }
  }
  assert.equal(sv.denominators.totalOriginalItems, 1229);
  assert.equal(sv.checkpoints24.length, 24);
  assert.equal(sv.phases8.length, 8);
});

test('S3-K3 requires both independent restores, the exact server and private-read denial', () => {
  const spec = C.SUBSTANCE_SPECS.find(s => s.id === 'S3-K3');
  const a = Object.fromEntries(['devices','notifications'].map(k =>
    [k, JSON.parse(fs.readFileSync(path.join(V,C.SUBSTANCE_EVIDENCE[k])))]));
  const probe = {a,serverSha:sha(path.join(ROOT,'V6_BO/server.js')),serverPairVerified:true,roleProbe:{viewStatus:403}};
  const check = p => spec.conditions(p, (...args) => args[4])[1];
  assert.equal(check(probe),true);
  assert.equal(items.find(c => c.id === 'S3-K3').status,'通过');
  for (const mutate of [
    p => delete p.a.devices, p => delete p.a.notifications, p => p.roleProbe.viewStatus=200,
    p => p.a.devices.privateReadsDenied=2, p => p.a.devices.restorationPushCalls++,
    p => p.a.notifications.keys.added++, p => p.a.notifications.automaticRotation.pop(),
    p => p.a.devices.restoredRoles.push('view'), p => p.a.devices.retiredCredentialDenied=false,
    p => p.a.devices.removedPreferenceDenied=false, p => p.a.devices.ownerPreference='other',
    p => p.a.devices.ownerWidths.pop(), p => p.a.devices.setupNoticeAttempts++,
    p => p.a.notifications.setupCalls++, p => p.a.notifications.externalDelivery=true,
    p => p.a.notifications.views.pop(), p => p.serverSha='changed'
  ]) {
    const p=structuredClone(probe);
    mutate(p);
    assert.equal(check(p),false);
  }
});

test('S6-K3 cold restore retains later inspections and rejects an incomplete or unrelated copy', () => {
  const {verifiedRestore} = require('../src/core/learning-restore-proof.cjs');
  const receipt = JSON.parse(fs.readFileSync(path.join(V,C.SUBSTANCE_EVIDENCE.learningRestore)));
  const recovered = verifiedRestore(ROOT,d.learning,receipt);
  assert.ok(recovered && recovered.days === d.learning.dailyLearning.days);
  assert.equal(recovered.retainedTrials,d.learning.dailyLearning.trialLedger.inspectedTrials);
  assert.ok(recovered.retainedTrials > recovered.historicalTrials);
  for (const id of ['S6-K3','S3-K2']) {
    const replay = items.find(x=>x.id===id).conditions.find(c=>c.observed?.restore);
    assert.equal(replay.met,true);
    assert.deepEqual(replay.observed.restore,recovered);
  }
  for (const change of [
    v=>{v.runs[0].readback.retainedBudget=v.runs[0].readback.historicalBudget;},
    v=>{v.runs[1].readback.files.pop();},
    v=>{v.runs[1].process=v.runs[0].process;},
    v=>{v.after['V6_BO/strategies/extended-factor-pack.json']='changed';},
    v=>{v.damagedCopyRejected=false;},
    v=>{v.runs[0].restored=false;}
  ]) {
    const changed=structuredClone(receipt);
    change(changed);
    assert.equal(verifiedRestore(ROOT,d.learning,changed),null);
  }
  assert.equal(verifiedRestore(ROOT,d.learning,{status:'restore-executed'}),null);
});
