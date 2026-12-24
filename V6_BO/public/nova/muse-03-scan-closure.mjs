// 03 闭环机制（2026-12-19）：绑定扫描/名册/异动相关 326 编号不换任务。
// 绑定集 = B4 行情扫描 16（B4_MARKET_IDS，含 FD173 扫描分母、
// FD141 雷达异动、FD116/FD243 池、FD160/FD161 异动关注）
// + C5a 四池 POST 35（扫描池后端语义）= 51，全部在 326 台账内。
// 组装链：ScanExecutor 轮次覆盖（名册应扫/实扫/缺码）
//   -> matches 分母 totalScanned/totalStocks（只认本轮真实覆盖，
//      名册口径如实标注，腾讯板块 4605 不冒充沪深北 5582）
//   -> producer-feed 供数判定 -> 正式入口 mount 注入+批量派发汇总
//   -> 逐号分类：真正完整 / 差最后一步（缺什么）/ 外部阻断。
// 口径：consumed/候选 ≠ 转完整；countsAsReal/success 恒 false，
// 转完整与正式签收归中央/主工程，本模块不自证、不签收。
import { B4_MARKET_IDS, B4_MARKET_EVIDENCE,
  marketSourcesFromHistory, feedP2A52FromProducers }
  from './muse-p2a-producer-feed.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const SCAN_POOL35_IDS = Object.freeze([
  ...Array.from({ length: 9 }, (_, i) => `FD${187 + i}`),
  ...Array.from({ length: 9 }, (_, i) => `FD${205 + i}`),
  ...Array.from({ length: 9 }, (_, i) => `FD${234 + i}`),
  ...Array.from({ length: 8 }, (_, i) => `FD${251 + i}`),
]);
export const SCAN_CLOSURE_IDS = Object.freeze(
  [...B4_MARKET_IDS, ...SCAN_POOL35_IDS]);

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const intOk = v => Number.isSafeInteger(v) && v >= 0;

// 扫描轮次 -> matches 分母。只认整数覆盖且实扫≤应扫、应扫>0；
// 畸形/自报完整与覆盖矛盾一律不供分母（FD173 如实 undetermined）。
export function scanRoundDenominator(scanRound) {
  const r = isObj(scanRound) ? scanRound : {};
  const expected = r.expected ?? r.totalStocks ?? r.rosterTotal;
  const scanned = r.scanned ?? r.totalScanned;
  if (!intOk(expected) || expected === 0 || !intOk(scanned)
    || scanned > expected)
    return { supplied: false,
      reason: '扫描轮次覆盖缺失/畸形，不臆造分母' };
  const complete = scanned === expected && r.complete !== false
    && !(Array.isArray(r.missing) && r.missing.length);
  if (r.complete === true && !complete)
    return { supplied: false,
      reason: '轮次自报 complete 与覆盖/缺码矛盾，拒绝供分母' };
  return { supplied: true, totalStocks: expected,
    totalScanned: scanned, completeForScope: complete,
    coveragePct: Math.round(scanned / expected * 10000) / 100,
    rosterScope: typeof r.rosterScope === 'string'
      ? r.rosterScope : 'scan-round-roster-unlabelled',
    missingCount: expected - scanned };
}

const LAST_STEP = {
  strong: '中央裁决 + 正式入口登录真实回包逐号核验'
    + '（盘中项另待自然交易时段两轮/异动插队实测）',
  'sample-pool': '后端池成员资格真值（样本股行不计池资格）'
    + ' + 中央裁决',
  'weak-omitted-condition': '后端 watch condition 真值'
    + '（契约可省略、实际缺席）+ 中央裁决',
  'undetermined-coverage': '扫描分母已组装时差后端 matches 回包'
    + '/盘中两轮覆盖实测 + 中央裁决；未组装时先补本轮覆盖',
};

// 组装闭环：history=真实历史原始形状（同 feedB4MarketHistory），
// scanRound=ScanExecutor.runFullRound 结果（或同形覆盖登记），
// focusRound=异动/重点轮登记（可选，只登记不冒充盘中已验），
// mount=正式入口 mount（可选，注入供数路由并批量派发绑定集）。
export function runScanClosure({ history = {}, scanRound = null,
  focusRound = null, mount = null } = {}) {
  const rejection = payloadRejection(history);
  const sources = marketSourcesFromHistory(
    rejection ? {} : history);
  const denom = scanRoundDenominator(scanRound);
  if (denom.supplied && isObj(sources.archive?.matches)) {
    sources.archive.matches = { ...sources.archive.matches,
      totalScanned: denom.totalScanned,
      totalStocks: denom.totalStocks,
      completeForScope: denom.completeForScope };
  }
  const fed = feedP2A52FromProducers(sources,
    { tradeDay: sources.tradeDay, roster: sources.roster,
      ...(Number.isFinite(sources.now) ? { now: sources.now } : {}) });
  const byId = new Map(fed.rows.map(r => [r.id, r]));

  let injected = null, summary = null;
  if (mount && typeof mount.injectRealPayloads === 'function'
    && Object.keys(fed.payloadByRoute).length) {
    injected = mount.injectRealPayloads(fed.payloadByRoute,
      { source: '03-scan-closure adapter-mapped',
        tradeDay: sources.tradeDay });
    if (typeof mount.dispatchLiveSummary === 'function')
      summary = mount.dispatchLiveSummary([...SCAN_CLOSURE_IDS],
        { expectedTotal: SCAN_CLOSURE_IDS.length });
  }

  const rows = SCAN_CLOSURE_IDS.map(id => {
    if (SCAN_POOL35_IDS.includes(id))
      return { id, group: 'C5a-pool35', evidence: 'isolated-post',
        state: 'isolated', supplied: false,
        lastStep: '后端四池 POST 真实回包（edit 会话）'
          + ' + 池语义中央裁决',
        external: 'backend-post-edit-session',
        complete: false };
    const r = byId.get(id) ?? {};
    const evidence = B4_MARKET_EVIDENCE[id];
    const consumed = r.supplied && r.deepState === 'consumed';
    return { id, group: 'B4-market16', evidence,
      state: r.deepState ?? 'missing', supplied: !!r.supplied,
      convertibleCandidate: !!r.convertibleCandidate,
      blockers: r.blockers ?? [],
      lastStep: consumed || id === 'FD173'
        ? LAST_STEP[evidence] : '真实历史供数未齐：'
          + (r.missingInputs?.join('/') || r.deepState || 'missing'),
      external: evidence === 'strong'
        ? 'central-ruling+login-response+intraday'
        : 'backend-truth+central-ruling',
      complete: false };
  });
  const lastStepReady = rows.filter(r =>
    r.group === 'B4-market16'
    && (r.state === 'consumed'
      || (r.id === 'FD173' && denom.supplied
        && r.state !== 'missing'))).map(r => r.id);
  return {
    boundTotal: SCAN_CLOSURE_IDS.length,
    boundIds: [...SCAN_CLOSURE_IDS],
    tradeDay: sources.tradeDay,
    denominator: denom,
    focusRound: isObj(focusRound) ? {
      kind: focusRound.kind ?? null,
      expected: focusRound.expected ?? null,
      refreshed: focusRound.refreshed ?? null,
      missing: focusRound.missing ?? null,
      note: '异动/重点轮登记；自然盘中时延未验，列外部',
    } : null,
    injected, summary,
    rows,
    // 真正完整恒空：本链不签收，候选须中央裁决+真实回包/盘中。
    trulyComplete: [],
    lastStepReady,
    externalBlocked: rows.map(r => r.id),
    remaining326: 326, converted: 0,
    countsAsReal: false, responseVerified: false, success: false,
    acceptance: 'not-formally-accepted',
    note: '绑定51逐号组装完成≠转完整；差最后一步见 lastStepReady'
      + ' 与逐行 lastStep，盘中/登录回包/后端POST列外部不伪造',
  };
}
