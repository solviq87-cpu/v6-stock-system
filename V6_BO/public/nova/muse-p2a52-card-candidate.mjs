// P2-A52 复杂字段 -> 卡片/候选消费接线（2026-12-19，#1149 独占新建文件，未推送未合并未部署不签收）
// 红队P2-A高1-3整改：ok-empty/undetermined列未判定，零候选与无日期
// 佐证候选gate不开。
// 背景：muse-p2a-complex52 已把 52 条复杂字段离线深消费（consumed/needs-backend/
// missing/ok-null/invalid/blocked/stale）并给出每条落卡清单，但卡片视图
// (consumeCardP2A) 与候选视图 (consumeCandidateP2A) 仍走 fdget158 旧行，
// 复杂字段在那两处恒 needs-backend。本模块只做接线叠加：复用
// consumeComplex52 的行结果聚合到 40 卡与候选代码证据，不重实现字段契约、
// 不造分数/排名/真值。缺后端样本（needs-backend/missing/blocked）如实记
// verdict='undetermined'（未判定），不冒充通过；consumed 只表示离线子键
// 消费成立，success/responseVerified 恒 false，真实回包/正式入口/签收未验。
import { payloadRejection } from './muse-wiring-state.mjs';
import { consumeComplex52 } from './muse-p2a-complex52.mjs';
import { auditP2ACardCoverage } from './muse-p2a-card-candidate.mjs';

// 候选消费相关的复杂字段：候选整行七条 + 雷达信号 + 关注条件 + focus。
// 持仓 FD101 属持仓卡消费、不进候选证据，避免把持仓冒充候选。
export const P2A52_CANDIDATE_IDS = Object.freeze([
  'FD140', 'FD116', 'FD173', 'FD178', 'FD196', 'FD225', 'FD243',
  'FD141', 'FD161', 'FD126',
]);
// 红队高1-3：ok-empty（零行）/undetermined（裸行、roster 未覆盖、
// 无交易日）与缺失同列未判定，不进 consumed、不开 gate。
const UNDETERMINED = new Set(['needs-backend', 'missing', 'blocked',
  'ok-empty', 'undetermined']);
const OK = new Set(['consumed', 'ok-null']);

function verdictOf(rows) {
  if (!rows.length) return 'no-complex-fields';
  if (rows.some(r => r.state === 'invalid' || r.state === 'stale')) return 'invalid';
  if (rows.some(r => UNDETERMINED.has(r.state))) return 'undetermined';
  return rows.every(r => OK.has(r.state)) ? 'consumed-offline' : 'undetermined';
}
const idsIn = (rows, states) => rows.filter(r => states.has(r.state)).map(r => r.id);
function tally(rows) {
  const byState = {};
  for (const r of rows) byState[r.state] = (byState[r.state] || 0) + 1;
  return byState;
}
const slim = r => ({ id: r.id, route: r.route, path: r.path, state: r.state,
  issues: r.issues, evidence: r.evidence });

function cardView(cardMeta, rows) {
  const mine = rows.filter(r => (r.cards || []).includes(cardMeta.cardId));
  return {
    cardId: cardMeta.cardId, name: cardMeta.name, routes: cardMeta.routes,
    complexTotal: mine.length, byState: tally(mine), verdict: verdictOf(mine),
    consumedIds: idsIn(mine, OK),
    // 未判定清单：缺后端样本/缺失/被守卫阻断，逐条保留不折叠成通过
    undeterminedIds: idsIn(mine, UNDETERMINED),
    invalidIds: idsIn(mine, new Set(['invalid', 'stale'])),
    rows: mine.map(slim),
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted',
  };
}

// 架构门禁整改：判定真源实际调用（此前 import 后零调用）——逐路由
// 登记被真源拒绝的回包，拒绝路由的字段只列未判定、不进 consumed。
const rejectedRoutesOf = (payloadByRoute) =>
  (payloadByRoute && typeof payloadByRoute === 'object'
    && !Array.isArray(payloadByRoute)
    ? Object.entries(payloadByRoute)
        .filter(([, p]) => payloadRejection(p)).map(([route]) => route)
    : []);

// 40 卡复杂字段消费视图（一次 consumeComplex52，40 卡共享同一批行结果）
export function consumeP2A52Cards(payloadByRoute = {}, ctx = {}) {
  const base = consumeComplex52(payloadByRoute, ctx);
  const perCard = auditP2ACardCoverage().perCard.map(c => cardView(c, base.rows));
  const verdicts = {};
  for (const c of perCard) verdicts[c.verdict] = (verdicts[c.verdict] || 0) + 1;
  return { total: base.total, byState: base.byState,
    consumedIds: base.consumedIds, remainingIds: base.remainingIds,
    rejectedRoutes: rejectedRoutesOf(payloadByRoute),
    cards: perCard.length, verdicts, perCard,
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted' };
}

export function consumeP2A52Card(cardId, payloadByRoute = {}, ctx = {}) {
  const meta = auditP2ACardCoverage().perCard.find(c => c.cardId === cardId);
  if (!meta) return { cardId, name: null, verdict: 'unknown-card',
    complexTotal: 0, byState: {}, consumedIds: [], undeterminedIds: [],
    invalidIds: [], rows: [], blockers: [`卡片不存在: ${String(cardId)}`],
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted' };
  return { ...cardView(meta, consumeComplex52(payloadByRoute, ctx).rows),
    rejectedRoutes: rejectedRoutesOf(payloadByRoute) };
}

// 候选消费：只汇 consumed 行的 evidence.codes 为逐代码来源证据。
// invalid/未判定行的 codes 不可信，不进证据表（单独登记）；不计算分数、
// 不排名、不推断信号强弱——score 恒 null，verdict 只表证据完整性。
export function consumeP2A52Candidates(payloadByRoute = {}, ctx = {}) {
  const base = consumeComplex52(payloadByRoute, ctx);
  const rows = base.rows.filter(r => P2A52_CANDIDATE_IDS.includes(r.id));
  const byCode = new Map();
  for (const r of rows) {
    if (r.state !== 'consumed' || !Array.isArray(r.evidence?.codes)) continue;
    for (const code of r.evidence.codes) {
      if (!byCode.has(code)) byCode.set(code, { code, sources: [] });
      byCode.get(code).sources.push({ id: r.id, route: r.route,
        dated: r.evidence.dated === true });
    }
  }
  const undeterminedIds = idsIn(rows, UNDETERMINED);
  const invalidIds = idsIn(rows, new Set(['invalid', 'stale']));
  // 零候选不开 gate：即便字段全 consumed，候选代码为零也只记未判定，
  // 不把「零个候选」报成候选证据齐备可用。
  let verdict = verdictOf(rows);
  if (verdict === 'consumed-offline' && byCode.size === 0)
    verdict = 'undetermined';
  // 无日期佐证不开 gate：matches/watch/focus 等无日期契约字段单独
  // 不能证明新鲜，每代码须至少一处带日期已消费来源（旧池已 stale
  // 时更不能靠无日期字段洗成当日候选）。
  // watch/focus 仅关注名单，单独出现不要求日期佐证；出现在候选整行/
  // 雷达字段的代码必须有带日期来源。
  const undatedCodes = [...byCode.values()]
    .filter(c => c.sources.some(s => !['FD161', 'FD126'].includes(s.id))
      && !c.sources.some(s => s.dated)).map(c => c.code);
  if (verdict === 'consumed-offline' && undatedCodes.length)
    verdict = 'undetermined';
  const candidates = [...byCode.values()]
    .sort((a, b) => a.code.localeCompare(b.code))
    .map(c => ({ ...c, sourceCount: c.sources.length,
      datedSourceCount: c.sources.filter(s => s.dated).length,
      score: null,
      // 任一候选字段未判定/无效时，逐代码结论同样未判定，不因多源出现升级
      verdict: verdict === 'consumed-offline'
        && (c.sources.some(s => s.dated)
          || c.sources.every(s => ['FD161', 'FD126'].includes(s.id)))
        ? 'evidence-complete-offline' : 'undetermined' }));
  return {
    fieldIds: [...P2A52_CANDIDATE_IDS], byState: tally(rows), verdict,
    rejectedRoutes: rejectedRoutesOf(payloadByRoute),
    consumedIds: idsIn(rows, OK), undeterminedIds, invalidIds,
    candidates, candidateCount: candidates.length, undatedCodes,
    gate: { usable: verdict === 'consumed-offline' && candidates.length > 0,
      reasons: [
        ...(candidates.length === 0
          ? ['候选代码为零（零行/证据未齐），零候选证据 gate 不开'] : []),
        ...(undatedCodes.length
          ? [`候选代码无带日期来源佐证: ${undatedCodes.join(',')}，新鲜度未判定 gate 不开`] : []),
        ...(undeterminedIds.length
          ? [`候选复杂字段未判定(缺后端样本/缺失/阻断/零行/证据未齐): ${undeterminedIds.join(',')}`] : []),
        ...(invalidIds.length ? [`候选复杂字段无效/过期: ${invalidIds.join(',')}`] : []),
      ] },
    rows: rows.map(slim),
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted',
  };
}

export function summarizeP2A52(payloadByRoute = {}, ctx = {}) {
  const cards = consumeP2A52Cards(payloadByRoute, ctx);
  const cand = consumeP2A52Candidates(payloadByRoute, ctx);
  return { total: cards.total, consumed: cards.consumedIds.length,
    remaining: cards.remainingIds, byState: cards.byState,
    cardVerdicts: cards.verdicts,
    candidateVerdict: cand.verdict, candidateCount: cand.candidateCount,
    candidateUndetermined: cand.undeterminedIds,
    success: false, responseVerified: false,
    acceptance: 'not-formally-accepted', level: 'partial' };
}
