// 14 闭环机制：飞书五类编号绑定（R21/REPORT04/EV07/FLOW07/
// FLOW08/C25/SYS14/SYS23）不换任务。业务信号自动入队调用方 +
// 逐号证据闭环。恒 not_sent：真实发送（本人服务端配置通道后
// 服务端发送+真实回执）列外部，不冒充已实发、不计签收。
import { FEISHU_CARD_TYPES } from './muse-distill14-feishu-cards.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';

export const FEISHU14_IDS = Object.freeze([
  'R21', 'REPORT04', 'EV07', 'FLOW07', 'FLOW08', 'C25', 'SYS14', 'SYS23',
]);

export const FEISHU14_BINDINGS = Object.freeze({
  R21: { title: '飞书智能联动 · Radar→原24项对应',
    role: 'radar 确认事件信号自动入队策略卡',
    external: '真实飞书通道发送+回执（待本人服务端配置）' },
  REPORT04: { title: '全部应展示指标与证据核对',
    role: '五类卡指标/证据逐项核对，缺段未判定列名',
    external: '后端真实回包喂卡（策略/候选/风险/持仓真值）' },
  EV07: { title: '策略证据按股、日、场景匹配',
    role: '信号证据 code/day/scene 与卡一致才入队，串股拒绝',
    external: '真实策略证据回包' },
  FLOW07: { title: '风险到通知 · 同一真实样本全链标识',
    role: '信号 id 贯穿入队 dedupeKey 与回执',
    external: '真实风险样本+真实发送回执同 id 核对' },
  FLOW08: { title: '通知到持续跟踪 · 同一真实样本全链标识',
    role: '队列条目保留信号 id 供持续跟踪读回',
    external: '真实发送后跟踪状态回填' },
  C25: { title: '通知路由与通道 · 公共与私密独立，失败不自动重发/换通道',
    role: '通道未配置恒 not_sent，attemptDispatch 不重发不换通道',
    external: '本人配置公共/私密通道后服务端路由验证' },
  SYS14: { title: '通知失败、队列阻塞与资源报警，记录自愈',
    role: 'held/suppressed/queue-full/corrupt 逐项登记报警面',
    external: '真实通道失败报警实测' },
  SYS23: { title: '重启后通知防重、防错收件人与补偿',
    role: 'dedupeKey=信号id+卡型，跨重启 duplicate 不重复入队',
    external: '真实发送后重启防重实测' },
});

// 业务信号 kind → 五类卡型。radar 确认事件走策略卡（R21）。
const SIGNAL_CARD = Object.freeze({
  radar_confirmed: 'strategy',
  strategy_confirmed: 'strategy',
  selection_result: 'stock_selection',
  market_risk: 'market_risk',
  position_risk: 'position_risk',
  daily_review: 'daily_review',
});

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

/**
 * 业务信号 → 卡输入。缺全链 id / 证据不匹配 / 必填缺失一律
 * undetermined 列名，不入队不造数。
 * signal: { id, kind, code?, day, scene?, generatedAt, severity?,
 *           data:{...卡必填}, dashboard?, evidence:[{label,value,
 *           source,asOf,code?,day?,scene?}], keyNumbers? }
 */
export function signalToCardInput(signal) {
  const und = (missing) => ({ ok: false, state: 'undetermined',
    missing, delivery: { state: 'not_sent' }, countsAsReal: false });
  if (!isObj(signal)) return und(['signal']);
  const env = {};
  for (const k of ['ok', 'success', 'error']) if (k in signal) env[k] = signal[k];
  if (payloadRejection(env)) return { ok: false, state: 'rejected',
    reason: 'envelope-rejected', missing: [],
    delivery: { state: 'not_sent' }, countsAsReal: false };
  const cardType = SIGNAL_CARD[signal.kind];
  const missing = [];
  if (!cardType) missing.push('kind');
  if (typeof signal.id !== 'string' || !signal.id) missing.push('id');
  if (!signal.generatedAt) missing.push('generatedAt');
  if (!signal.day) missing.push('day');
  // EV07：证据逐条按股/日/场景匹配，串股/串日证据整单未判定。
  const evidence = Array.isArray(signal.evidence) ? signal.evidence : [];
  if (!evidence.length) missing.push('evidence');
  for (const e of evidence) {
    if (!isObj(e)) { missing.push('evidence-item'); continue; }
    if (e.code !== undefined && signal.code !== undefined
      && e.code !== signal.code) missing.push('evidence-code-mismatch');
    if (e.day !== undefined && e.day !== signal.day)
      missing.push('evidence-day-mismatch');
    if (e.scene !== undefined && signal.scene !== undefined
      && e.scene !== signal.scene) missing.push('evidence-scene-mismatch');
  }
  const data = isObj(signal.data) ? signal.data : {};
  if (cardType) for (const f of FEISHU_CARD_TYPES[cardType].required)
    if (data[f] === null || data[f] === undefined || data[f] === '')
      missing.push(`data.${f}`);
  if (missing.length) return und([...new Set(missing)]);
  return { ok: true, state: 'ready', signalId: signal.id, cardType,
    dedupeKey: `${signal.id}:${cardType}`,
    code: typeof signal.code === 'string' ? signal.code : undefined,
    card: { cardType, title: signal.title ?? FEISHU_CARD_TYPES[cardType].label,
      severity: signal.severity, generatedAt: signal.generatedAt,
      data, dashboard: signal.dashboard, evidence,
      keyNumbers: signal.keyNumbers },
    countsAsReal: false };
}

/**
 * 业务信号自动入队调用方：默认自动触发（偏好只做例外管理，
 * 由链内 muted/minSeverity 处理）。supply 为正式入口
 * feishuNotifySupply() 供数面或通知链本身（须有 enqueue）。
 * 未供给如实 undetermined，不造内存队列。
 */
export function autoEnqueueSignals(supply, signals, opts = {}) {
  const base = { delivery: { state: 'not_sent' }, countsAsReal: false,
    signoffDelta: 0 };
  if (!supply || typeof supply.enqueue !== 'function')
    return { ...base, ok: false, state: 'undetermined',
      missing: ['feishuNotifySupply（edit 会话供数面）'], results: [] };
  const list = Array.isArray(signals) ? signals : [];
  const results = list.map((signal) => {
    const mapped = signalToCardInput(signal);
    if (!mapped.ok) return { signalId: signal?.id ?? null,
      state: mapped.state, missing: mapped.missing ?? [],
      reason: mapped.reason ?? null, enqueued: false,
      delivery: { state: 'not_sent' } };
    let entry;
    try {
      entry = supply.enqueue({ card: mapped.card, code: mapped.code,
        dedupeKey: mapped.dedupeKey,
        preferences: opts.preferences });
    } catch { entry = null; }
    if (!isObj(entry)) return { signalId: mapped.signalId,
      state: 'rejected', reason: 'enqueue-threw', enqueued: false,
      delivery: { state: 'not_sent' } };
    return { signalId: mapped.signalId, cardType: mapped.cardType,
      dedupeKey: mapped.dedupeKey, state: entry.state,
      duplicate: entry.duplicate === true,
      enqueued: entry.state === 'queued' || entry.duplicate === true,
      missing: entry.missing ?? [],
      undecidedSections: entry.undecidedSections ?? [],
      receiptState: entry.receipt?.state ?? 'not_sent',
      delivery: { state: 'not_sent' } };
  });
  return { ...base, ok: true, state: 'done', results,
    queued: results.filter((r) => r.state === 'queued').length,
    duplicate: results.filter((r) => r.duplicate).length,
    held: results.filter((r) => r.state === 'held').length,
    suppressed: results.filter((r) => r.state === 'suppressed').length,
    undetermined: results.filter((r) => r.state === 'undetermined').length,
    rejected: results.filter((r) => r.state === 'rejected').length };
}

/**
 * 信号证据组装（页面真实展示面）：队列条目逐条组装信号 id、
 * 卡型、标题、证据（label/value/source/asOf/code/day/scene）、
 * 缺失/未判定段与恒 not_sent。无 display 的旧条目如实标
 * evidenceMissing，不造证据。只组装已入队真实留存，不发送。
 */
export function assembleSignalEvidence(entries = []) {
  const rows = (Array.isArray(entries) ? entries : []).map((e) => {
    const d = isObj(e?.display) ? e.display : null;
    const evidence = Array.isArray(d?.evidence) ? d.evidence : [];
    return { entryId: e?.id ?? null, state: e?.state ?? null,
      cardType: e?.cardType ?? null, dedupeKey: e?.dedupeKey ?? null,
      signalId: typeof e?.dedupeKey === 'string'
        && e.dedupeKey.includes(':')
        ? e.dedupeKey.slice(0, e.dedupeKey.lastIndexOf(':')) : null,
      code: e?.receipt?.code ?? null,
      title: d?.title ?? null, severity: d?.severity ?? null,
      evidence, keyNumbers: Array.isArray(d?.keyNumbers)
        ? d.keyNumbers : [],
      evidenceMissing: evidence.length === 0,
      missing: Array.isArray(e?.missing) ? e.missing : [],
      undecidedSections: Array.isArray(e?.undecidedSections)
        ? e.undecidedSections : [],
      generatedAt: e?.generatedAt ?? null,
      delivery: { state: 'not_sent' }, countsAsReal: false };
  });
  return { rows, total: rows.length,
    withEvidence: rows.filter((r) => !r.evidenceMissing).length,
    delivery: { state: 'not_sent' }, countsAsReal: false,
    signoffDelta: 0 };
}

/**
 * 逐号证据闭环：内部环节是否齐 + 差最后一步（外部）是什么。
 * 输入为自动入队结果 + 队列 list/status/channelStatus 快照。
 * verdict: 'internal-closed'（只差外部）| 'missing'（内部缺口列名）
 */
export function feishu14Evidence({ auto = null, entries = [],
  status = null, channel = null } = {}) {
  const results = Array.isArray(auto?.results) ? auto.results : [];
  const queued = results.filter((r) => r.enqueued);
  const alarms = [];
  for (const e of Array.isArray(entries) ? entries : [])
    if (['held', 'suppressed'].includes(e.state))
      alarms.push(`${e.cardType}:${e.state}:${e.receipt?.reason ?? ''}`);
  if (status?.corrupt) alarms.push(`queue-corrupt:${status.corrupt}`);
  const checks = {
    R21: queued.some((r) => r.cardType === 'strategy')
      ? [] : ['radar/策略确认信号入队证据'],
    REPORT04: results.length
      ? [] : ['五类卡指标证据核对运行记录'],
    EV07: results.some((r) => r.enqueued)
      && !results.some((r) => (r.missing ?? [])
        .some((m) => m.startsWith('evidence-')))
      ? [] : ['证据 code/day/scene 匹配入队记录'],
    FLOW07: queued.length && queued.every((r) =>
      r.dedupeKey?.startsWith(`${r.signalId}:`))
      ? [] : ['信号 id 贯穿 dedupeKey 记录'],
    FLOW08: (Array.isArray(entries) ? entries : []).some((e) =>
      queued.some((r) => r.dedupeKey === e.dedupeKey))
      ? [] : ['队列条目保留信号 id 读回记录'],
    C25: channel && channel.configured === false
      && (status?.sent ?? 0) === 0
      ? [] : ['通道未配置恒 not_sent 状态记录'],
    SYS14: status ? [] : ['队列 status/阻塞报警面记录'],
    SYS23: results.some((r) => r.duplicate)
      || (status?.persisted === true && queued.length)
      ? [] : ['跨重启 duplicate 或持久化入队记录'],
  };
  const perId = {};
  for (const id of FEISHU14_IDS) {
    const missing = checks[id];
    perId[id] = { title: FEISHU14_BINDINGS[id].title,
      role: FEISHU14_BINDINGS[id].role,
      verdict: missing.length ? 'missing' : 'internal-closed',
      missing, lastStepExternal: FEISHU14_BINDINGS[id].external,
      countsAsReal: false, signoffDelta: 0 };
  }
  return { perId, alarms,
    signalEvidence: assembleSignalEvidence(entries),
    internalClosed: FEISHU14_IDS.filter((id) =>
      perId[id].verdict === 'internal-closed'),
    missingIds: FEISHU14_IDS.filter((id) =>
      perId[id].verdict === 'missing'),
    delivery: { state: 'not_sent' }, countsAsReal: false,
    signoffDelta: 0 };
}
