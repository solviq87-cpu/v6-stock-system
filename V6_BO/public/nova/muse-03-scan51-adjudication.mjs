// 116攻坚/扫描51（2026-12-19）：差最后一步8中央裁决材料
// + 后端真值8组装口 + 四池35外部清单。只组装证据与解锁
// 条件，不签收、不转完整：候选须中央裁决+登录真实回包
// （盘中项另待自然交易时段），后端真值只认宿主 fetched
// 回包，样本池行/公开行情不冒充池成员资格。
import { SCAN_POOL35_IDS } from './muse-03-scan-closure.mjs';
import { P3A50_POOL35_CASES }
  from './muse-p3a50-task11-pool35.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const SCAN51_LAST_STEP8 = Object.freeze({
  FD138: { route: '/api/state', field: 'dashboard.indices[]',
    intraday: false },
  FD141: { route: '/api/state', field: 'opportunityRadar.items[]',
    intraday: true },
  FD116: { route: '/api/shortline', field: 'candidates[]',
    intraday: false },
  FD243: { route: '/api/wash-trend', field: 'items[]',
    intraday: false },
  FD160: { route: '/api/fast-stock-moves/watch',
    field: 'items[].name', intraday: true },
  FD024: { route: '/api/kline', field: 'rows[].volume',
    intraday: false },
  FD025: { route: '/api/kline', field: 'rows[].amount',
    intraday: false },
  FD173: { route: '/api/v6/matches', field: 'items[]',
    intraday: true },
});
export const SCAN51_BACKEND8 = Object.freeze({
  FD140: { route: '/api/state', field: 'dashboard.rows[]',
    need: '后端 dashboard 候选行（池资格真值）' },
  FD161: { route: '/api/fast-stock-moves/watch',
    field: 'items[].condition',
    need: '后端 watch condition 真值（逐行在场或后端明示省略语义）' },
  FD178: { route: '/api/quant-picks', field: 'items[]',
    need: '后端 quant-picks 池成员行+count 对账' },
  FD182: { route: '/api/quant-picks',
    field: 'items[].currentCardObservation.quote',
    need: '后端 quant-picks 逐行 quote 观察（键在场，null 明示）' },
  FD196: { route: '/api/auction-resonance', field: 'items[]',
    need: '后端 auction-resonance 池成员行+count 对账' },
  FD200: { route: '/api/auction-resonance',
    field: 'items[].currentCardObservation.quote',
    need: '后端 auction-resonance 逐行 quote 观察（键在场，null 明示）' },
  FD225: { route: '/api/intraday-strong', field: 'items[]',
    need: '后端 intraday-strong 池成员行+count 对账' },
  FD229: { route: '/api/intraday-strong',
    field: 'items[].currentCardObservation.quote',
    need: '后端 intraday-strong 逐行 quote 观察（键在场，null 明示）' },
});

const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

// 后端真值8组装：只认 sourceKind=fetched 的宿主回包；
// 形状核对不过整条保持外部，不拼公开样本、不填零。
function assembleBackend(id, supply) {
  const spec = SCAN51_BACKEND8[id];
  const base = { id, ...spec, assembled: false,
    external: 'backend-fetched-response',
    unlock: `宿主登录取 ${spec.route} 真实回包（fetched）`
      + `，${spec.need}，同日复跑判定后提请中央裁决` };
  if (!isObj(supply) || supply.sourceKind !== 'fetched'
    || !isObj(supply.payload)) return base;
  const p = supply.payload;
  if (payloadRejection(p)) return { ...base,
    reason: '回包为拒绝信封，不组装' };
  const rows = id === 'FD140' ? p.dashboard?.rows : p.items;
  if (!Array.isArray(rows)) return { ...base,
    reason: `${spec.field} 非数组，不组装` };
  if (['FD178', 'FD196', 'FD225'].includes(id)
    && p.count !== rows.length)
    return { ...base, reason: 'count 与 items 行数不一致，不组装' };
  if (['FD182', 'FD200', 'FD229'].includes(id)
    && rows.some(r => !isObj(r?.currentCardObservation)
      || !('quote' in r.currentCardObservation)))
    return { ...base, reason: '逐行 quote 键缺失，不组装' };
  if (id === 'FD161' && rows.some(r => !isObj(r)
    || !('condition' in r)))
    return { ...base,
      reason: 'condition 逐行未在场且无后端省略声明，不组装' };
  return { ...base, assembled: true, external: null,
    rowCount: rows.length,
    candidateForCentral: true,
    unlock: '已组装，差中央裁决（不自报转完整）' };
}

export function buildScan51Packet({ closure = null,
  backendSupply = {} } = {}) {
  const rowsById = new Map((closure?.rows ?? [])
    .map(r => [r.id, r]));
  const adjudication8 = Object.entries(SCAN51_LAST_STEP8)
    .map(([id, spec]) => {
      const r = rowsById.get(id) ?? {};
      const checklist = [
        '中央裁决（候选≠转完整）',
        `正式入口登录真实回包核验 ${spec.route} ${spec.field}`,
        ...(spec.intraday
          ? ['自然交易时段实测（两轮覆盖/异动插队5–10秒/15秒门）']
          : []),
      ];
      return { id, ...spec, evidence: r.evidence ?? null,
        state: r.state ?? 'unknown',
        supplied: !!r.supplied,
        denominator: id === 'FD173'
          ? (closure?.denominator ?? null) : undefined,
        checklist,
        recommendation: r.supplied
          ? 'hold-convert-after-login'
            + (spec.intraday ? '+intraday' : '')
          : 'hold-supply-incomplete',
        complete: false };
    });
  const backend8 = Object.keys(SCAN51_BACKEND8)
    .map(id => assembleBackend(id, backendSupply?.[id]));
  const pool35External = SCAN_POOL35_IDS.map(id => ({
    id, route: P3A50_POOL35_CASES[id]?.route ?? null,
    field: P3A50_POOL35_CASES[id]?.field ?? null,
    external: 'backend-post-edit-session+pool-semantics-ruling',
    unlock: 'edit 会话后端四池 POST 真实回包+回读一致'
      + '，且池语义中央裁决；隔离执行不计真实',
    complete: false }));
  return {
    total: adjudication8.length + backend8.length
      + pool35External.length,
    adjudication8, backend8, pool35External,
    backendAssembled: backend8.filter(x => x.assembled)
      .map(x => x.id),
    trulyComplete: [], converted: 0, remaining326: 326,
    countsAsReal: false, success: false,
    acceptance: 'not-formally-accepted',
    note: '裁决材料/组装/外部清单齐备≠销账；326减少只认'
      + '中央正式验收销账编号',
  };
}
