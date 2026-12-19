// EV14 页面上下文实跑探针（2026-12-20，只 #1149 本地源，
// 未推送/未合并/未部署，零新增费用）。
// 复跑：node docs/validation/fayo-116-ev14-page-probe-20261220.mjs
// 口径：合成/离线探针，不冒充生产正式入口实呈现。
//  - synthetic89：内部真值解除包 89 条映射为页面审计
//    items 形态（state/ok=false/missing/supplyNeed=need），
//    经 buildEv14PageContext+renderEv14Html 呈现；
//  - realAuditOffline：muse-live 审计区同款调用
//    auditP1aRealPayloads 空供数离线实跑（sourceKind=empty，
//    无 fetched 回包），验证真实审计对象（含逐条 ok=false）
//    不再被信封误杀、ev14 摘要可登记；
//  - wiring：muse-live.html 审计区接线静态核对（只证明
//    接线存在，运行证据来自上面两路函数实跑）。
// 销账 0，116 与剩余 307 交集 0，签收新增 0。
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { auditP1aRealPayloads, extractEV14 }
  from '../../V6_BO/public/nova/muse-p1a-closeout.mjs';
import { buildInternalTruthUnlockPacket }
  from '../../V6_BO/public/nova/muse-116-internal-truth-unlock.mjs';
import { adjudicateView3, buildEv14PageContext,
  renderEv14Html }
  from '../../V6_BO/public/nova/muse-116-view3-packet.mjs';
import { reconcile116Complete }
  from '../../V6_BO/public/nova/muse-116-complete-reconcile.mjs';

const sha256 = s => createHash('sha256').update(s).digest('hex');
const htmlStats = html => ({
  bytes: Buffer.byteLength(html),
  liCount: (html.match(/<li>/g) ?? []).length,
  sha256: sha256(html),
  summaryVisible: html.includes('EV14 缺项呈现（五要素，'),
  fiveElementsVisible: ['错误：', '原因：', '影响：', '复验条件：']
    .every(k => html.includes(k)),
});

// 合成 89：解除包真实缺项清单映射页面审计形态
const packet = buildInternalTruthUnlockPacket();
assert.equal(packet.total, 89);
const audit89 = { items: packet.items.map(i => ({
  id: i.id, state: i.stateWithoutSupply, ok: false,
  missing: i.missingFields, supplyNeed: i.need })) };
const ctx89 = buildEv14PageContext(audit89);
assert.ok(ctx89, 'synthetic89 ctx null');
assert.equal(ctx89.sourceTotal, 89);
assert.equal(ctx89.pageContext, true);
assert.equal(ctx89.countsAsReal, false);
assert.ok(ctx89.missingItems.every(s => typeof s === 'string'
  && s.trim()));
assert.equal(new Set(ctx89.missingItems).size, 89);
assert.equal(ctx89.missingItemDetails.length, 89);
assert.ok(ctx89.missingItemDetails.every((d, k) =>
  ctx89.missingItems[k].startsWith(`${d.id}：`)));
assert.equal(ctx89.extractorState, 'ready');
assert.equal(extractEV14(ctx89).state, 'ready');
const html89 = renderEv14Html(ctx89);
assert.equal(htmlStats(html89).liCount, 89);
const gate89 = adjudicateView3({ EV14: ctx89 });
assert.deepEqual(gate89.candidates, ['EV14']);

// 离线真实审计对象：muse-live runP1aAudit 同款空供数
const audit = auditP1aRealPayloads(
  { payloadById: {}, sourceKind: 'empty' });
const ctxReal = buildEv14PageContext(audit);
assert.ok(ctxReal, 'real audit ctx null（ok=false 误杀未修复）');
assert.equal(ctxReal.extractorState, 'ready');
const htmlReal = renderEv14Html(ctxReal);
assert.equal(htmlStats(htmlReal).liCount, ctxReal.sourceTotal);
// muse-live 状态面 ev14 摘要同款派生
const ev14Summary = ctxReal ? { missing: ctxReal.sourceTotal,
  extractorState: ctxReal.extractorState } : null;

// 接线静态核对（审计区呈现位置）
const live = readFileSync(new URL(
  '../../V6_BO/public/nova/muse-live.html', import.meta.url),
  'utf8');
const wiring = {
  importEv14: live.includes(
    "import { buildEv14PageContext, renderEv14Html }"),
  auditAreaId: live.includes('id="outP1aAudit"'),
  renderInAuditArea: live.includes(
    'renderEv14Html(buildEv14PageContext(audit))'),
  stateSummary: live.includes('buildEv14PageContext(audit)')
    && live.includes('extractorState: c.extractorState'),
};
assert.ok(Object.values(wiring).every(Boolean));

const reconcile = reconcile116Complete();
const dump = {
  probe: 'ev14-page-context-offline',
  date: '2026-12-20',
  syntheticOffline: true,
  productionFormalEntry: false,
  note: '合成/离线页面上下文探针；muse-live 为预览入口，'
    + '不冒充生产正式入口实呈现，浏览器 DOM/真机另计',
  defectFixed: 'buildEv14PageContext 旧版对整包审计跑 '
    + 'payloadRejection，逐条 ok=false（审计未就绪结论）'
    + '被误判拒绝信封，muse-live 审计区恒 null 不呈现；'
    + '现只查信封顶层 simulated/mock/ok/error + 全包模拟标志',
  synthetic89: {
    source: 'buildInternalTruthUnlockPacket 89 条'
      + '（public-partial31/login-backend32/'
      + 'internal-ledger22/view-device4）映射页面审计形态',
    byCategory: packet.byCategory,
    sourceTotal: ctx89.sourceTotal,
    pageContext: ctx89.pageContext,
    extractorState: ctx89.extractorState,
    missingItemsForm: 'string[]（id：need）',
    missingItems: ctx89.missingItems,
    missingItemsSha256: sha256(ctx89.missingItems.join('\n')),
    errorText: ctx89.errorText, cause: ctx89.cause,
    impact: ctx89.impact,
    recheckCondition: ctx89.recheckCondition,
    html: htmlStats(html89),
    candidateGate: gate89.candidates,
  },
  realAuditOffline: {
    source: "auditP1aRealPayloads({payloadById:{},"
      + "sourceKind:'empty'})，无 fetched 回包",
    auditTotal: audit.total, byState: audit.byState,
    sourceTotal: ctxReal.sourceTotal,
    extractorState: ctxReal.extractorState,
    missingItemsForm: 'string[]（id：supplyNeed）',
    firstMissingItems: ctxReal.missingItems.slice(0, 3),
    ev14Summary,
    html: htmlStats(htmlReal),
  },
  wiring,
  registrationInconsistency: {
    observedOnlyNotChanged: true,
    packetDoc: 'fayo-116-c01-ev14-central-packet-20261220.md：'
      + '对账登记完整14、C01 已裁 14→15 待登记同步、'
      + 'EV14 待裁 15→16',
    reconcileDoc: 'fayo-116-complete-reconcile-20261220.md / '
      + 'fayo-116-bulk89-review-20261220.md：完整14、'
      + '候选 C01/EV14',
    codeRegistryNow: {
      distribution: reconcile.distribution,
      candidateIds: reconcile.candidateIds,
      basis: 'muse-116-complete-reconcile.mjs 已登记 '
        + 'C01 14->15、EV14 15->16'
        + '（fayo-central-ev14-c36-batch-ruling-20261220.md）',
    },
    action: '本探针只登记不一致，不擅改计数；'
      + '14/15/16 以中央最终确认为准，文档同步待中央拍板',
  },
  completeNew: 0, remaining307: 307,
  intersection116With307: 0, signoffDelta: 0,
  countsAsReal: false,
};
console.log(JSON.stringify(dump, null, 2));
