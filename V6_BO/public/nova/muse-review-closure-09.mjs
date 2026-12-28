// 09 闭环机制（2026-12-19）：绑定 REVIEW01–13/C23 原始编号
// 不换任务。组装既有局部成果为逐号闭环：公开真实供数
// （muse-p1a-public-supply，腾讯扫描/东财涨停炸板跌停池等
// adapter-mapped 标注）+ 宿主内部账本直供（internalSupplyById，
// 缺供不自产）+ pick-review 五期限绩效（首次提示凭据门）
// → dispatchP1a 唯一判定真源逐号核证据 → 三类分列：
//   evidence-complete 证据齐备候选（ready+ok，仍非正式签收、
//     countsAsReal=false，326 不在此改数）；
//   last-step 只差最后一步（partial 规格封顶待中央裁决公开
//     口径、或缺字段/冲突逐项列名）；
//   external 真外部/内部账本阻断（逐项写解除条件，不伪造、
//     不阻塞其余编号）。
// 公开池不改名内部池；REVIEW09–13 内部账本真值公开行情
// 不得反推；C23 无首次提示凭据恒外部未判定。
import { payloadRejection } from './muse-wiring-state.mjs';
import { dispatchP1a } from './muse-p1a-closeout.mjs';
import { fetchP1aPublicSupply }
  from './muse-p1a-public-supply.mjs';
import { reviewHorizonPerformance }
  from './muse-review-horizon-performance.mjs';
import { adjudicateReview0205, REVIEW0205_IDS }
  from './muse-review02-05-adjudication.mjs';

export const REVIEW_CLOSURE_IDS = Object.freeze([
  ...Array.from({ length: 13 }, (_, i) =>
    `REVIEW${String(i + 1).padStart(2, '0')}`), 'C23']);

const EXTERNAL = Object.freeze({
  REVIEW08: '集合竞价复盘池 items 为内部归档口径，公开竞价'
    + '行情不得拼凑；解除：后端 /api/auction-review 登录回包',
  REVIEW09: '选股复盘分母/选中/命中为内部账本真值，公开涨停池'
    + '不得反推；解除：内部复盘账本供给 denominator/selected/'
    + 'hitCount（首次确认凭据口径）',
  REVIEW10: '持续性 cohort 分母/仍有效为内部账本真值；解除：'
    + '内部账本供给 cohortSize/stillValid/claimedRate',
  REVIEW11: '策略胜率样本账本为内部真值；解除：内部账本供给'
    + 'strategyId/sampleSize/winCount/claimedWinRate',
  REVIEW12: '明日观察计划来源为内部计划真值，池候选/龙头榜'
    + '不得冒充计划；解除：内部计划供给 planDay/watchCodes/'
    + 'planSource',
  REVIEW13: '历史复盘档案来源未取，当前快照不得冒充档案；'
    + '解除：历史档案供给 archiveDay/source/archiveId',
  C23: '五期限绩效须首次提示凭据（freezeHash+首次提示时点+'
    + '首次提示价+changeBasis 自提示起算），无凭据样本恒剔除；'
    + '解除：pick-review 后端补首次提示字段契约并供给真实行',
});
const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);

export function assembleReviewClosure({
  tradeDay, publicSupplyById = {}, internalSupplyById = {},
  pickReviewPayload = null, today = null,
} = {}) {
  const adjudication0205 = adjudicateReview0205({ tradeDay,
    publicSupplyById, backendSupplyById: internalSupplyById });
  const adjById = Object.fromEntries(
    adjudication0205.rows.map(r => [r.id, r]));
  const rows = REVIEW_CLOSURE_IDS.map(id => {
    if (id === 'C23') {
      const perf = pickReviewPayload
        ? reviewHorizonPerformance(pickReviewPayload,
          { day: tradeDay, today }) : null;
      const observed = perf?.horizons?.reduce(
        (n, h) => n + (h.samples ?? 0), 0) ?? 0;
      const supplied = isObj(internalSupplyById.C23)
        ? internalSupplyById.C23 : null;
      const d = supplied
        ? dispatchP1a(id, supplied, { day: tradeDay }) : null;
      if (d?.state === 'ready' && d.ok && observed > 0)
        return { id, closure: 'evidence-complete', state: d.state,
          source: 'internal-ledger+pick-review-credentialed',
          missing: [], conflicts: [],
          note: `五期限有凭据样本 observed=${observed}` };
      return { id, closure: 'external',
        state: d?.state ?? 'missing', source: supplied
          ? 'internal-ledger' : 'none',
        missing: d?.missing ?? ['firstSignalCredential'],
        conflicts: d?.conflicts ?? [],
        unlock: EXTERNAL.C23,
        note: perf ? `pick-review 已取但有凭据样本=${observed}`
          : 'pick-review 未取' };
    }
    const internal = isObj(internalSupplyById[id])
      && Object.keys(internalSupplyById[id]).length
      ? internalSupplyById[id] : null;
    const pub = isObj(publicSupplyById[id])
      && Object.keys(publicSupplyById[id]).length
      ? publicSupplyById[id] : null;
    const payload = internal ?? pub;
    if (!payload || payloadRejection(payload))
      return { id, closure: 'external', state: 'missing',
        source: 'none', missing: ['supply'], conflicts: [],
        unlock: EXTERNAL[id]
          ?? '公开源取数失败或未供，复跑公开供数/宿主供给' };
    const d = dispatchP1a(id, payload,
      { day: tradeDay, supplyById: internalSupplyById });
    const source = internal ? 'internal-ledger'
      : (payload.source ?? 'public adapter-mapped');
    if (d?.state === 'ready' && !d.missing?.length
        && !d.conflicts?.length)
      return { id, closure: 'evidence-complete', state: d.state,
        source, missing: [], conflicts: [],
        note: '证据齐备候选，非正式签收'
          + (d.ok ? '' : `；判定 ok 封顶（${d.externalRemaining
            ?? 'acceptance'}），待中央裁决/真实回包转绿`) };
    if (d && !d.missing?.length && !d.conflicts?.length)
      return { id, closure: 'last-step', state: d.state, source,
        missing: [], conflicts: [],
        ...(REVIEW0205_IDS.includes(id)
          ? { adjudication: adjById[id] } : {}),
        unlock: '字段齐备但规格判定封顶 partial：待中央裁决'
          + '公开池口径可替代，或后端路由回包供给后转 ready' };
    return { id, closure: 'last-step', state: d?.state ?? 'missing',
      source, missing: d?.missing ?? ['supply'],
      conflicts: d?.conflicts ?? [],
      unlock: EXTERNAL[id] ?? '补齐所列缺失字段后复跑判定' };
  });
  const by = c => rows.filter(r => r.closure === c).map(r => r.id);
  return { tradeDay, rows, adjudication0205,
    evidenceComplete: by('evidence-complete'),
    lastStep: by('last-step'), external: by('external'),
    countsAsReal: false, signoffDelta: 0,
    line: `REVIEW01–13/C23 闭环：证据齐备候选 `
      + `${by('evidence-complete').length}`
      + `（${by('evidence-complete').join('/') || '无'}），`
      + `只差最后一步 ${by('last-step').length}`
      + `（${by('last-step').join('/') || '无'}），`
      + `外部/内部账本 ${by('external').length}`
      + `（${by('external').join('/') || '无'}）；`
      + '候选非签收，326 不在此改数' };
}

export async function fetchAndAssembleReviewClosure({
  fetchFn = fetch, tradeDay, code = '600000',
  internalSupplyById = {}, pickReviewPayload = null,
  today = null, now = Date.now(),
} = {}) {
  const pub = await fetchP1aPublicSupply(
    { fetchFn, tradeDay, code, now });
  const closure = assembleReviewClosure({ tradeDay,
    publicSupplyById: pub.supplyById, internalSupplyById,
    pickReviewPayload, today });
  return { ...closure, publicLine: pub.line,
    publicErrors: pub.errors, suppliedIds: pub.suppliedIds };
}

export function formatReviewClosure(view) {
  if (!view?.rows) return ['复盘闭环未判定'];
  return [view.line, ...view.rows.map(r =>
    `${r.id} ${r.closure} state=${r.state} source=${r.source}`
    + (r.missing?.length ? ` missing=${r.missing.join('/')}` : '')
    + (r.conflicts?.length
      ? ` conflicts=${r.conflicts.join('/')}` : '')
    + (r.unlock ? ` 解除/下一步：${r.unlock}` : '')
    + (r.note ? ` ${r.note}` : ''))];
}
