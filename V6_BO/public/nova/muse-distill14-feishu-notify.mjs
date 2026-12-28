// muse-distill14-feishu-notify.mjs — 14号再下一波：飞书卡接通知链
// 调用面（入队/派发尝试/通道状态/回执形状预埋）。
// 红线：真实飞书通道待本人配置（webhook/密钥不进本模块、不进页面/
// 日志/本地存储），本模块恒不发送：
// - 入队只构建卡并登记本地队列（persisted:false），delivery 与
//   receipt.state 恒 'not_sent'，sentAt/receiptAt/messageId 恒 null，
//   gatewayAccepted/deviceConfirmed 恒 false，attempts 恒 0。
// - 调用方自报 channel.configured / 注入 sender 函数 / 伪造
//   receipt/sentAt/messageId 均不采信：自报忽略留痕、sender 永不
//   调用、伪造投递声明整单拒绝；敏感键（webhook/secret/token 等）
//   出现即拒绝且不回显。访问器（getter）入参 fail-closed 不触发。
// - 回执形状与既有通知链对齐预埋：pipeline notify 段读
//   {state,at,channel,source,conflict,code}（not_sent→unknown，
//   不记成功）；push-log-readout 读 {deliveryStatus:'not-sent',
//   gatewayAccepted,sentAt,receiptAt}（→「本次未发送」）。
//   通道配置后由主工程在服务端填真实回执，本形状不冒充已发/已送达。
// - 偏好只做例外管理：默认自动入队，mutedCardTypes/minSeverity
//   命中则 suppressed 留痕（仍 not_sent）；undetermined 卡（必填
//   缺失）held 不进可发队列，rejected 卡不入队。
// - 持久化（本波）：注入本地存储适配器 {getItem,setItem}（浏览器
//   localStorage 同形）后，入队条目以哈希链日志落盘，重启恢复
//   队列与 dedupeKey 去重集，同一卡跨重启不重复入队。落盘成功
//   才报 persisted:true；未注入恒 memory-only/persisted:false。
//   日志篡改/损坏/语义造假（自称已发送等）fail-closed：整队
//   corrupt 拒绝新入队、不静默清空、不覆盖原日志。双实例同
//   storage 分歧拒绝覆盖（防丢对方去重键）。恢复条目回执仍恒
//   not_sent，持久化不等于已发送/已送达。

import { buildFeishuCard, FEISHU_CARD_TYPES }
  from './muse-distill14-feishu-cards.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { sha256Hex } from './muse-p3bc21-authority.mjs';

const canon = (v) => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : isObj(v) ? `{${Object.keys(v).sort()
      .map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`
  : JSON.stringify(v) ?? 'undefined';
const clone = (v) => JSON.parse(JSON.stringify(v));

/** 内存版存储适配器（无 localStorage 的宿主/测试用，同形接口）。 */
export function createFeishuMemoryStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null),
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: (k) => { m.delete(k); } };
}

const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const SENSITIVE_KEY = /webhook|secret|token|password|api[_-]?key/i;
const FAKE_CLAIM_KEY = /^(receipt|sentAt|receiptAt|messageId|gatewayAccepted|deviceConfirmed|deliveredAt)$/;
const SEVERITY_RANK = { info: 0, warning: 1, high: 2 };

export const FEISHU_RECEIPT_FIELDS = Object.freeze([
  'state', 'channel', 'source', 'code', 'cardType', 'dedupeKey',
  'queuedAt', 'at', 'sentAt', 'receiptAt', 'gatewayAccepted',
  'gatewayCode', 'messageId', 'deviceConfirmed', 'conflict',
  'attempts', 'networkAttempts', 'retry', 'reason', 'countsAsReal',
]);

// 递归描述符扫描：访问器不触发直接判坏；敏感键/伪造投递声明定位。
function scanInput(v, seen = new Set(), depth = 0) {
  if (!v || typeof v !== 'object' || seen.has(v) || depth > 8) return null;
  seen.add(v);
  for (const [k, desc] of
      Object.entries(Object.getOwnPropertyDescriptors(v))) {
    if (desc.get || desc.set) return 'accessor-input';
    if (SENSITIVE_KEY.test(k)) return 'sensitive-field';
    if (depth === 0 && FAKE_CLAIM_KEY.test(k) &&
        desc.value !== null && desc.value !== undefined &&
        desc.value !== false) return 'fake-delivery-claim';
    const r = scanInput(desc.value, seen, depth + 1);
    if (r) return r;
  }
  return null;
}

/** 通道状态：恒待本人配置；自报 configured 不采信（服务端真值另计）。 */
export function feishuChannelStatus(config) {
  const bad = isObj(config) ? scanInput(config) : null;
  return {
    channel: 'feishu',
    configured: false,
    state: 'pending-owner-configuration',
    selfReportedIgnored: isObj(config) && config.configured === true,
    rejectedInput: bad, // 敏感/访问器入参只报类别，不回显值
    requiredFromOwner: ['服务端配置飞书机器人通道（地址/密钥不进前端）',
      '配置后由服务端发送并回填真实回执'],
    countsAsReal: false,
  };
}

/** 预埋回执形状：恒 not_sent，真实发送字段全 null/false/0。 */
export function emptyFeishuReceipt({ code = null, cardType = null,
  dedupeKey = null, queuedAt = null, reason = 'channel-not-configured' } = {}) {
  return {
    state: 'not_sent', channel: 'feishu', source: null,
    code, cardType, dedupeKey, queuedAt,
    at: null, sentAt: null, receiptAt: null,
    gatewayAccepted: false, gatewayCode: null, messageId: null,
    deviceConfirmed: false, conflict: false,
    attempts: 0, networkAttempts: 0,
    retry: { maxAttempts: 3, nextAttemptAt: null,
      policy: 'pending-owner-channel' },
    reason, countsAsReal: false,
  };
}

/** 投影为 push-log 行形状（readout 判「本次未发送」，不冒充送达）。 */
export function toFeishuPushLogRow(entry) {
  const r = isObj(entry?.receipt) ? entry.receipt : emptyFeishuReceipt();
  return {
    status: '本次未发送', deliveryStatus: 'not-sent',
    gatewayAccepted: false, attemptFailed: false,
    ts: r.queuedAt, generatedAt: entry?.generatedAt ?? null,
    sentAt: null, receiptAt: null,
    cardType: r.cardType, dedupeKey: r.dedupeKey,
  };
}

const defaultDedupeKey = (cardInput, built) =>
  [built.cardType, cardInput?.data?.dataTime ?? cardInput?.data?.reviewDate
    ?? 'no-data-time', cardInput?.title ?? ''].join('|');

const ENTRY_STATES = new Set(['queued', 'held', 'suppressed']);

// 页面真实展示用信号证据留存（REPORT04/EV07）：只留白名单标量
// 字段，敏感键已在 scanInput 整单拒绝；截断防日志膨胀。旧条目
// 无 display 仍合法（恢复校验只在存在时验形）。
const scalar = (v, max = 200) => typeof v === 'string'
  ? v.slice(0, max)
  : (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean'
    ? v : null;
export function sanitizeCardDisplay(card) {
  const evidence = (Array.isArray(card?.evidence) ? card.evidence : [])
    .slice(0, 20).filter(isObj).map((e) => ({
      label: scalar(e.label, 80), value: scalar(e.value),
      source: scalar(e.source, 80), asOf: scalar(e.asOf, 64),
      code: typeof e.code === 'string' && /^\d{6}$/.test(e.code)
        ? e.code : null,
      day: scalar(e.day, 32), scene: scalar(e.scene, 64),
    }));
  const keyNumbers = (Array.isArray(card?.keyNumbers)
    ? card.keyNumbers : []).slice(0, 20).filter(isObj).map((k) => ({
      label: scalar(k.label, 80), value: scalar(k.value) }));
  return { title: scalar(card?.title, 120),
    severity: scalar(card?.severity, 32), evidence, keyNumbers };
}
function validDisplay(d) {
  return d === undefined || (isObj(d)
    && Array.isArray(d.evidence) && d.evidence.length <= 20
    && d.evidence.every((e) => isObj(e)
      && ['label', 'value', 'source', 'asOf', 'code', 'day', 'scene']
        .every((k) => e[k] === null || typeof e[k] === 'string'
          || typeof e[k] === 'number' || typeof e[k] === 'boolean'))
    && Array.isArray(d.keyNumbers) && d.keyNumbers.length <= 20);
}

// 恢复条目语义校验：哈希对得上也不采信造假投递声明——回执必须
// 恒 not_sent 且真实发送字段全空，否则整日志 corrupt。
function validRestoredEntry(e) {
  const r = e?.receipt;
  return isObj(e) && ENTRY_STATES.has(e.state)
    && typeof e.id === 'string' && /^feishu-local-\d+$/.test(e.id)
    && FEISHU_CARD_TYPES[e.cardType]
    && typeof e.dedupeKey === 'string' && e.dedupeKey.length > 0
    && e.delivery?.state === 'not_sent' && e.countsAsReal === false
    && Array.isArray(e.missing) && Array.isArray(e.undecidedSections)
    && isObj(r) && r.state === 'not_sent' && r.channel === 'feishu'
    && r.cardType === e.cardType && r.dedupeKey === e.dedupeKey
    && r.at === null && r.sentAt === null && r.receiptAt === null
    && r.messageId === null && r.gatewayCode === null
    && r.gatewayAccepted === false && r.deviceConfirmed === false
    && r.attempts === 0 && r.networkAttempts === 0
    && r.countsAsReal === false
    && (r.code === null
      || (typeof r.code === 'string' && /^\d{6}$/.test(r.code)))
    && typeof r.queuedAt === 'string' && r.queuedAt.length > 0
    && validDisplay(e.display)
    && !hasSensitiveKey(e);
}

function hasSensitiveKey(v, depth = 0) {
  if (!v || typeof v !== 'object' || depth > 8) return false;
  return Object.entries(v).some(([k, val]) =>
    SENSITIVE_KEY.test(k) || hasSensitiveKey(val, depth + 1));
}

/**
 * 通知链调用面。enqueue({card, code?, dedupeKey?, preferences?,
 * channel?}) / attemptDispatch(opts?) / list() / status()。
 * nowFn 注入便于测试。storage 注入 {getItem,setItem} 本地存储
 * 适配器后队列+去重跨重启持久化；未注入仅内存 persisted:false。
 */
export function createFeishuNotifyChain({ preferences = {}, nowFn,
  storage = null, storageKey, maxEntries } = {}) {
  const now = typeof nowFn === 'function'
    ? nowFn : () => new Date().toISOString();
  const injected = storage !== null && storage !== undefined;
  if (injected && (typeof storage.getItem !== 'function'
      || typeof storage.setItem !== 'function'))
    throw new Error('feishu-queue-storage-adapter-invalid');
  const key = typeof storageKey === 'string' && storageKey
    ? storageKey.slice(0, 128) : 'fayo-feishu-notify-queue-v1';
  const cap = Number.isSafeInteger(maxEntries) && maxEntries > 0
    ? Math.min(maxEntries, 50000) : 5000;
  const persistence = injected ? 'injected-storage' : 'memory-only';
  const entries = []; const byDedupe = new Map(); let seq = 0;
  const counts = { queued: 0, held: 0, suppressed: 0, rejected: 0,
    duplicate: 0 };
  let journal = []; let corrupt = null; let lastRaw = null;
  let lastHash = 'genesis';

  if (injected) {
    let raw;
    try { raw = storage.getItem(key); }
    catch { corrupt = 'storage-read-failed'; }
    if (!corrupt) {
      lastRaw = raw ?? null;
      if (raw !== null && raw !== undefined && raw !== '') {
        let doc = null;
        try { doc = JSON.parse(raw); } catch { corrupt = 'journal-not-json'; }
        if (!corrupt && (!isObj(doc) || doc.version !== 1
            || !Array.isArray(doc.entries)))
          corrupt = 'journal-shape-invalid';
        if (!corrupt) {
          for (const [i, rec] of doc.entries.entries()) {
            const { hash, ...rest } = isObj(rec) ? rec : {};
            if (!isObj(rec) || rec.seq !== i + 1
                || rec.prevHash !== lastHash
                || sha256Hex(canon(rest)) !== hash
                || !validRestoredEntry(rec.entry)
                || rec.entry.id !== `feishu-local-${rec.seq}`
                || (rec.entry.state === 'queued'
                  && byDedupe.has(rec.entry.dedupeKey))) {
              corrupt = `journal-chain-invalid:${i + 1}`;
              entries.length = 0; byDedupe.clear(); journal = [];
              seq = 0; lastHash = 'genesis';
              counts.queued = 0; counts.held = 0; counts.suppressed = 0;
              break;
            }
            const entry = { ...clone(rec.entry), duplicate: false,
              persisted: true };
            entries.push(entry); journal.push(rec);
            if (entry.state === 'queued')
              byDedupe.set(entry.dedupeKey, entry);
            counts[entry.state] += 1;
            seq = rec.seq; lastHash = hash;
          }
        }
      }
    }
  }
  const queuePersisted = () => injected && !corrupt;

  // 落盘新条目：先查双实例分歧，再写整日志；失败不入队、不报成功。
  function persistEntry(entry) {
    let rawNow;
    try { rawNow = storage.getItem(key) ?? null; }
    catch { return 'storage-read-failed'; }
    if (rawNow !== lastRaw) return 'storage-diverged';
    const rec = { seq: seq + 1, prevHash: lastHash,
      entry: clone({ ...entry, persisted: true }) };
    rec.hash = sha256Hex(canon(rec));
    const raw = JSON.stringify({ version: 1,
      entries: [...journal, rec] });
    try { storage.setItem(key, raw); }
    catch { return 'storage-write-failed'; }
    journal.push(rec); lastRaw = raw; lastHash = rec.hash; seq = rec.seq;
    return null;
  }

  function enqueue(input) {
    const reject = (reason) => {
      counts.rejected += 1;
      return { ok: false, state: 'rejected', reason,
        delivery: { state: 'not_sent' },
        receipt: emptyFeishuReceipt({ reason }),
        countsAsReal: false, persisted: false };
    };
    if (corrupt) return reject(`queue-journal-corrupt:${corrupt}`);
    if (!isObj(input) || !isObj(input.card)) return reject('card-input-required');
    const env = {};
    for (const k of ['ok', 'success', 'error']) if (k in input) env[k] = input[k];
    if (payloadRejection(env)) return reject('envelope-rejected');
    const bad = scanInput(input);
    if (bad) return reject(bad); // 不回显敏感值/伪造回执原文
    if (!FEISHU_CARD_TYPES[input.card.cardType])
      return reject('unknown-card-type');

    const built = buildFeishuCard(input.card);
    const dedupeKey = typeof input.dedupeKey === 'string' && input.dedupeKey
      ? input.dedupeKey : defaultDedupeKey(input.card, built);
    const code = typeof input.code === 'string' && /^\d{6}$/.test(input.code)
      ? input.code : null;
    const base = { cardType: built.cardType ?? input.card.cardType,
      dedupeKey, generatedAt: input.card.generatedAt ?? null,
      missing: built.missing ?? [], undecidedSections:
        built.undecidedSections ?? [],
      display: sanitizeCardDisplay(input.card),
      selfReportedChannelIgnored: input.channel?.configured === true,
      delivery: { state: 'not_sent' }, countsAsReal: false,
      persisted: false };

    if (built.state === 'rejected')
      return reject(`card-rejected:${built.reason ?? 'unknown'}`);

    const prefs = { ...preferences, ...(isObj(input.preferences)
      ? input.preferences : {}) };
    const muted = Array.isArray(prefs.mutedCardTypes) &&
      prefs.mutedCardTypes.includes(base.cardType);
    const belowFloor = SEVERITY_RANK[prefs.minSeverity] !== undefined &&
      (SEVERITY_RANK[input.card.severity] ?? 0) <
        SEVERITY_RANK[prefs.minSeverity];

    let state; let reason;
    if (built.state !== 'built') {
      state = 'held'; reason = 'card-undetermined';
    } else if (byDedupe.has(dedupeKey)) {
      // 去重优先于偏好：已排队（含跨重启恢复）同键不因偏好变化
      // 再生成 suppressed 条目重复留痕。
      counts.duplicate += 1;
      const existing = byDedupe.get(dedupeKey);
      return { ...existing, duplicate: true,
        receipt: { ...existing.receipt,
          retry: { ...existing.receipt.retry } } };
    } else if (muted || belowFloor) {
      state = 'suppressed'; reason = muted
        ? 'muted-by-preference' : 'below-severity-floor';
    } else {
      state = 'queued'; reason = 'channel-not-configured';
    }
    // 满额不淘汰旧去重键（淘汰即跨重启重复入队），如实拒绝。
    if (entries.length >= cap) return reject('queue-full');
    const entry = { ...base, id: `feishu-local-${seq + 1}`, state,
      duplicate: false,
      receipt: emptyFeishuReceipt({ code, cardType: base.cardType,
        dedupeKey, queuedAt: now(), reason }) };
    if (injected) {
      const err = persistEntry(entry); // 落盘成功才入队/报 persisted
      if (err) return reject(err);
      entry.persisted = true;
    } else {
      seq += 1;
    }
    counts[state] += 1;
    entries.push(entry);
    if (state === 'queued') byDedupe.set(dedupeKey, entry);
    return entry;
  }

  // 派发尝试：通道未配置恒 not_sent；注入 sender 永不调用。
  function attemptDispatch(opts = {}) {
    return {
      ok: false, state: 'not_sent',
      reason: 'channel-not-configured-pending-owner',
      senderIgnored: typeof opts?.sender === 'function',
      selfReportedChannelIgnored: opts?.channel?.configured === true,
      queued: counts.queued, networkAttempts: 0, sent: 0,
      channel: feishuChannelStatus(opts?.channel),
      countsAsReal: false, persisted: queuePersisted(), persistence,
      corrupt,
    };
  }

  return {
    enqueue, attemptDispatch,
    channelStatus: feishuChannelStatus,
    list: () => entries.map((e) => ({ ...e,
      receipt: { ...e.receipt, retry: { ...e.receipt.retry } } })),
    status: () => ({ channel: feishuChannelStatus(), ...counts,
      sent: 0, countsAsReal: false, persisted: queuePersisted(),
      persistence, corrupt, entries: entries.length, cap }),
  };
}
