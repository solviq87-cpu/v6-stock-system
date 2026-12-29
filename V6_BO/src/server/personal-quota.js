'use strict';
const fs=require('node:fs'),path=require('node:path');
const console=require('./client-error-diagnostics').diagnosticConsole(globalThis.console);
function openQuota({root,todayStr,isReplica,atomicWrite,_govCfg}){
const fastinRepeat=new Map();
const PUSH_GOV = { day: '', codes: new Map(), total: 0, dropped: 0, lowProb: 0, noScore: 0, follow: 0, negEv: 0 };
function pushGovBlocked() {
  const dropped = Math.max(0, +PUSH_GOV.dropped || 0);
  const lowProb = Math.min(Math.max(0, +PUSH_GOV.lowProb || 0), dropped);
  // ⛔ 五类互不包含（dc 轮「三类互不包含」的延续，go 轮加第四类：跟风涨停；ig 轮加第五类：EV 为负）——
  //    noScore 是第三类（取不到质量分被拦），follow 是 go 轮 C3 的第四类
  //    （当日涨停池角色=跟风，按用户设置不推），negEv 是 #261 的第五类
  //    （同型信号实盘 EV 显著为负，ig 轮），都不许被算进 throttled 里冒充"重复/冷却"。
  const follow = Math.min(Math.max(0, +PUSH_GOV.follow || 0), Math.max(0, dropped - lowProb));
  const noScore = Math.min(Math.max(0, +PUSH_GOV.noScore || 0), Math.max(0, dropped - lowProb - follow));
  const negEv = Math.min(Math.max(0, +PUSH_GOV.negEv || 0), Math.max(0, dropped - lowProb - follow - noScore));
  return { dropped, lowProb, follow, noScore, negEv, throttled: Math.max(0, dropped - lowProb - follow - noScore - negEv) };
}
// 「今日推了几只票」：total 是一条**推送**记一次（同票不同模块各记一次，上限 pushMaxPerCode），
//   而"只"是股票的量词 —— 这两个数不是一回事，日志里以前两个都叫"只"。
function pushGovCodesN() {
  let n = 0;
  try { for (const r of PUSH_GOV.codes.values()) if (r && (+r.n || 0) > 0) n++; } catch { }
  return n;
}
const pushQuota = () => {
  const n = _govCfg('pushMaxPerDay');
  // ⛔ 不许再写 `Math.max(3, n)`（2026-10-06 修）：填 1 或 2 会被静默抬成 3 ——
  //    写入端 CFG_RANGE 的下界是 0、上界 2000，1 和 2 是它明确接受的值，
  //    使用端却换成另一个数，用户看到"已保存"实际生效的是 3，还不报错。
  //    要设下限就在**写入端**用 CFG_RANGE 挡（挡得住、说得清），不要在使用端偷偷改。
  return n <= 0 ? Infinity : n;   // 0 / 负数 = 不限量（注意：不能写成 `||默认`，0 是真配置项）
};
// 预估胜率门槛：低于此值的一律不发。这是"命中率"的主闸门。
const pushMinProb = () => _govCfg('pushMinProb');
const _modDay = { day: '', n: {} };
function pushGovStat() {
  try { govResetIfNewDay(); } catch {}
  const q = pushQuota();
  return {
    // Infinity 不能进 JSON（会变 null），这里显式转成 0 表示"不限"
    quota: q === Infinity ? 0 : q, unlimited: q === Infinity,
    // ⛔ 面板与推送脚注读同一份口径（pushGovBlocked / pushGovCodesN），不许各拼一份：
    //    used=条、codes=只、throttled=真·重复冷却（不含胜率不足），三者互不重叠。
    used: PUSH_GOV.total, codes: pushGovCodesN(), left: q === Infinity ? -1 : Math.max(0, q - PUSH_GOV.total),
    dropped: pushGovBlocked().dropped, lowProb: pushGovBlocked().lowProb, follow: pushGovBlocked().follow, negEv: pushGovBlocked().negEv, throttled: pushGovBlocked().throttled,
    minProbCfg: pushMinProb(),          // 原始配置值（面板要显示「配置 52 / 生效 60」时用）
    // ⛔ 这里给的是**原始配置值**：0 就写 0（= 不限），不许 Math.max(1,…) 美化成 1，
    //    否则面板/接口看到的上限与真正生效的上限不是同一个数（写入端与校验端一致）
    day: PUSH_GOV.day, maxPerCode: _govCfg('pushMaxPerCode'), cooldownMin: _govCfg('pushCooldownMin'),
    // 「少而精」条数闸门：今日已发几条、每类几条、拦了几条
    msgs: { total: MSG_STAT.total, cap: _govCfg('pushDailyMsgs'), by: MSG_STAT.by || {}, blocked: MSG_STAT.blocked || 0, caps: MSG_CAP },
  };
}
// ── 当日推送闸门的持久化（2026-10-06 修，本轮新角度：**改了内存但没落盘**）────────────
// 这类故障不报错、不崩，只是「闸门悄悄失效」，而它守的恰恰是用户最反感的那件事。
// PUSH_GOV（今日已推几只 / 每只票今天推过几次 / 冷却到几点）与
// _modDay（每个模块今天还剩几条额度）是**当日防刷屏的全部状态**，原来是纯内存、从不落盘：
//   · 今天已经推过 80 只 → 重启 → 名额"满了"又能再推 80 只；
//   · 某只票今天已推 2 次（到上限）或 30 分钟前刚推过 → 重启 → 次数与冷却全忘，立刻再推一遍；
//   · 某模块今天已用满额度 → 重启 → 从头再来一轮。
// 而线上实例会被平台回收后**冷启动**（不发版也会发生），于是这道 2026-10-01 专门为治
// 「推送跟菜市场一样全是票」加的闸，**每次冷启动后都要失效一次**。
// 现在落盘，按 day 恢复；day 变了自动重置，与内存里原有的换日逻辑完全一致。
// ⚠️ PUSH_GOV.dropped / lowProb 是纯统计（脚注里的数字），不落盘 —— 它们每轮都变，
//    跟着一起写会把落盘频率拉高一个量级，而丢掉只影响文案里的计数、不影响闸门。
// New candidate implementation. Replace the original PUSH_GOV_FILE block
// through its immediate loadPushGov(); call; keep that first load in place.
const PUSH_GOV_FILE = path.join(root, 'pushgov.json');
// MSG_STAT is declared later. Stage its disk state here rather than reading a
// lexical binding inside its temporal dead zone.
const _pushGovPersistence = { loaded: false, text: null, document: null, error: '',
  quota: null, quotaBlocked: '', legacyQuotaDay: '', quotaTarget: null,
  assistantHistory: null, assistantHistoryBlocked: '' };
function pushGovDay(value) {
  if (typeof value !== 'string' || !/^(?:\d{8}|\d{4}-\d{2}-\d{2})$/.test(value)) return '';
  const raw = value.replace(/-/g, '');
  const iso = raw.slice(0, 4) + '-' + raw.slice(4, 6) + '-' + raw.slice(6, 8);
  const time = Date.parse(iso + 'T00:00:00.000Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === iso ? raw : '';
}
function pushGovIsoDay(value) {
  const day = pushGovDay(value);
  return day ? day.slice(0, 4) + '-' + day.slice(4, 6) + '-' + day.slice(6, 8) : '';
}
function messageQuotaRecord(raw) {
  try {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || raw.version !== 1 || !pushGovDay(raw.day) ||
      Object.keys(raw).sort().join(',') !== 'blocked,by,day,total,version' ||
      !Number.isSafeInteger(raw.total) || raw.total < 0 || !Number.isSafeInteger(raw.blocked) || raw.blocked < 0 ||
      !raw.by || typeof raw.by !== 'object' || Array.isArray(raw.by) || Object.keys(raw.by).length > 64) return null;
    const by = {}; let total = 0;
    for (const [key, count] of Object.entries(raw.by)) {
      if (!key || key.length > 80 || /[\x00-\x1f\x7f]/.test(key) || ['__proto__', 'prototype', 'constructor'].includes(key) ||
        !Number.isSafeInteger(count) || count < 0) return null;
      total += count; if (!Number.isSafeInteger(total)) return null;
      by[key] = count;
    }
    if (total !== raw.total) return null;
    return { version: 1, day: raw.day, total: raw.total, by, blocked: raw.blocked };
  } catch { return null; }
}
function assistantDispatchIndexRecord(state) {
  try {
    if (!state || Object.keys(state).some(key => !['version', 'day', 'entries', 'blocked', 'legacyUnknownDay'].includes(key))) return null;
    return require('./assistant-dispatch-index').normalizeIndex({
    version: state.version, day: state.day, entries: state.entries }); } catch { return null; }
}
function blockPushGovStorage(reason) {
  _pushGovPersistence.error = reason;
  if (PUSH_GOV.assistantMessages) PUSH_GOV.assistantMessages = { ...PUSH_GOV.assistantMessages, blocked: reason };
  return false;
}
function verifyPushGovStorage() {
  if (!_pushGovPersistence.loaded || _pushGovPersistence.error) return false;
  try {
    const disk = fs.readFileSync(PUSH_GOV_FILE, 'utf8');
    return disk === _pushGovPersistence.text || blockPushGovStorage('pushgov-content-changed');
  } catch (error) {
    if (error?.code === 'ENOENT' && _pushGovPersistence.text === null) return true;
    return blockPushGovStorage('pushgov-storage-unavailable');
  }
}
function bindMessageQuota(target) {
  _pushGovPersistence.quotaTarget = target;
  const record = _pushGovPersistence.quota;
  if (record) Object.assign(target, { day: record.day, total: record.total, by: { ...record.by }, blocked: record.blocked });
}
function loadPushGov() {
  const today = typeof todayStr === 'function' ? todayStr() : '';
  const day = pushGovDay(today), iso = pushGovIsoDay(today);
  if (!day) return blockPushGovStorage('pushgov-clock-invalid');
  if (_pushGovPersistence.loaded && !verifyPushGovStorage()) return false;
  let raw = null, text = null;
  try { text = fs.readFileSync(PUSH_GOV_FILE, 'utf8'); raw = JSON.parse(text); }
  catch (error) {
    if (error?.code !== 'ENOENT') { _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-corrupt-or-unreadable'); }
  }
  if (text !== null) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !pushGovDay(raw.day) || pushGovDay(raw.day) > day ||
      !Number.isSafeInteger(raw.total) || raw.total < 0 || !Array.isArray(raw.codes) || !Array.isArray(raw.fastin) ||
      !raw.modDay || typeof raw.modDay !== 'object' || Array.isArray(raw.modDay) ||
      !raw.modDay.n || typeof raw.modDay.n !== 'object' || Array.isArray(raw.modDay.n) ||
      (raw.modDay.day && (!pushGovDay(raw.modDay.day) || pushGovDay(raw.modDay.day) > day))) {
      _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
    }
    const seen = new Set();
    for (const pair of raw.codes) {
      const [code, item] = Array.isArray(pair) ? pair : [];
      if (!Array.isArray(pair) || pair.length !== 2 || typeof code !== 'string' || !/^\d{6}$/.test(code) || seen.has(code) ||
        !item || !Number.isSafeInteger(item.n) || item.n < 0 || !Number.isSafeInteger(item.ts) || item.ts < 0 ||
        !Array.isArray(item.types) || item.types.some(type => typeof type !== 'string')) {
        _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
      }
      seen.add(code);
    }
    if (Object.values(raw.modDay.n).some(value => !Number.isSafeInteger(value) || value < 0) ||
      raw.fastin.some(pair => !Array.isArray(pair) || pair.length !== 2 || typeof pair[0] !== 'string' || !pair[1] || typeof pair[1] !== 'object')) {
      _pushGovPersistence.loaded = true; return blockPushGovStorage('pushgov-record-invalid');
    }
  }
  _pushGovPersistence.loaded = true; _pushGovPersistence.text = text; _pushGovPersistence.document = raw;
  const oldDay = raw ? pushGovDay(raw.day) : '';
  const quotaPresent = raw && Object.hasOwn(raw, 'messageQuota');
  let quota = quotaPresent ? messageQuotaRecord(raw.messageQuota) : null;
  _pushGovPersistence.quotaBlocked = ''; _pushGovPersistence.legacyQuotaDay = '';
  if (quotaPresent && (!quota || pushGovDay(quota.day) > day)) {
    _pushGovPersistence.quotaBlocked = 'message-quota-record-invalid'; quota = null;
  } else if (!quotaPresent && raw && oldDay === day) {
    _pushGovPersistence.quotaBlocked = 'message-quota-legacy-unknown';
    _pushGovPersistence.legacyQuotaDay = oldDay;
  } else if (!quota || pushGovDay(quota.day) < day) quota = { version: 1, day: today, total: 0, by: {}, blocked: 0 };
  _pushGovPersistence.quota = quota;
  if (_pushGovPersistence.quotaTarget && quota) bindMessageQuota(_pushGovPersistence.quotaTarget);

  const indexPresent = raw && Object.hasOwn(raw, 'assistantMessages');
  let index = null;
  try { if (indexPresent) index = require('./assistant-dispatch-index').normalizeIndex(raw.assistantMessages); } catch {}
  if (indexPresent && (!index || index.day > iso || Object.values(index.entries).some(row => row.at > Date.now()))) {
    PUSH_GOV.assistantMessages = { blocked: 'assistant-history-invalid', legacyUnknownDay: '' };
  } else if (!indexPresent && raw && oldDay === day) {
    PUSH_GOV.assistantMessages = { blocked: 'assistant-history-legacy-unknown', legacyUnknownDay: iso };
  } else {
    PUSH_GOV.assistantMessages = { ...(index || { version: 1, day: iso, entries: {} }), blocked: '', legacyUnknownDay: '' };
  }
  // Capture only this writer's five scheduled reports. Earlier history remains
  // unknown; neither the current index nor the trimmed display log proves it.
  _pushGovPersistence.assistantHistory = null;
  _pushGovPersistence.assistantHistoryBlocked = '';
  const captureIndex = !PUSH_GOV.assistantMessages.blocked && assistantDispatchIndexRecord(PUSH_GOV.assistantMessages);
  const capture = require('./assistant-delivery-history');
  if (raw && Object.hasOwn(raw, 'assistantHistory')) {
    const history = captureIndex && capture.normalizeAssistantDeliveryHistory(raw.assistantHistory, { index: captureIndex });
    if (!history || history.coverage.throughAt > Date.now())
      _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-history-invalid';
    else _pushGovPersistence.assistantHistory = history;
  } else if (captureIndex) {
    const started = capture.beginAssistantDeliveryHistory({ index: captureIndex, at: Date.now() });
    if (started.ok) _pushGovPersistence.assistantHistory = started.history;
    else _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-source-unavailable';
  }
  // Preserve legacy counters on the same day. Only valid dated old records can
  // take the existing daily-reset path; malformed storage never becomes zero.
  PUSH_GOV.day = today; PUSH_GOV.total = oldDay === day ? raw.total : 0;
  PUSH_GOV.codes = new Map(oldDay === day ? raw.codes.map(([code, item]) => [code, { ...item, types: new Set(item.types) }]) : []);
  _modDay.day = today; _modDay.n = raw && pushGovDay(raw.modDay.day) === day ? { ...raw.modDay.n } : {};
  if (raw) for (const [code, record] of raw.fastin) if (pushGovDay(record.d) === day) fastinRepeat.set(code, record);
  return true;
}
function savePushGov() {
  if (typeof isReplica === 'function' && isReplica()) return false;
  if (!verifyPushGovStorage()) return false;
  const today = typeof todayStr === 'function' ? todayStr() : '';
  const day = pushGovDay(today), iso = pushGovIsoDay(today);
  if (!day || pushGovDay(PUSH_GOV.day) > day || pushGovDay(_modDay.day) > day) return blockPushGovStorage('pushgov-clock-invalid');
  try {
    const prior = _pushGovPersistence.document || {};
    const sameDay = pushGovDay(PUSH_GOV.day) === day;
    const doc = { ...prior, day: today, total: sameDay ? PUSH_GOV.total : 0,
      codes: sameDay ? [...PUSH_GOV.codes.entries()].map(([code, item]) => [code, { n: item.n, ts: item.ts, types: [...(item.types || [])] }]) : [],
      modDay: { day: today, n: pushGovDay(_modDay.day) === day ? { ..._modDay.n } : {} },
      fastin: [...fastinRepeat.entries()] };
    if (!_pushGovPersistence.quotaBlocked) {
      const target = _pushGovPersistence.quotaTarget || _pushGovPersistence.quota;
      const quota = target && messageQuotaRecord({ version: 1, day: target.day, total: target.total, by: target.by, blocked: target.blocked });
      if (!quota || pushGovDay(quota.day) > day) return blockPushGovStorage('message-quota-record-invalid');
      doc.messageQuota = quota;
    }
    let state = PUSH_GOV.assistantMessages;
    if (state?.blocked === 'assistant-history-legacy-unknown' && state.legacyUnknownDay && state.legacyUnknownDay < iso) {
      state = { version: 1, day: iso, entries: {}, blocked: '', legacyUnknownDay: '' };
      PUSH_GOV.assistantMessages = state;
    }
    if (state && !state.blocked) {
      const index = assistantDispatchIndexRecord(state);
      if (!index || index.day > iso || Object.values(index.entries).some(row => row.at > Date.now()))
        PUSH_GOV.assistantMessages = { ...state, blocked: 'assistant-history-invalid' };
      else if (!_pushGovPersistence.assistantHistoryBlocked) {
        const capture = require('./assistant-delivery-history');
        let history = _pushGovPersistence.assistantHistory;
        if (!history && !Object.hasOwn(prior, 'assistantHistory')) {
          const started = capture.beginAssistantDeliveryHistory({ index, at: Date.now() });
          if (started.ok) history = started.history;
        }
        history = capture.normalizeAssistantDeliveryHistory(history, { index });
        if (!history || history.coverage.throughAt > Date.now())
          _pushGovPersistence.assistantHistoryBlocked = 'assistant-capture-history-invalid';
        else {
          // Index and every retained transition are one atomic commit. A quota
          // write must never advance the index while leaving its archive behind.
          doc.assistantMessages = index;
          doc.assistantHistory = history;
          _pushGovPersistence.assistantHistory = history;
        }
      }
    }
    // If only an optional domain is unknown/corrupt, preserve its exact stored
    // presence/value. Ordinary valid quotas must not erase or unlock that domain.
    const text = JSON.stringify(doc);
    if (atomicWrite(PUSH_GOV_FILE, text) !== true) return blockPushGovStorage('pushgov-write-unconfirmed');
    // Windows 对只读文件句柄执行 fsync 会返回 EPERM；刚完成原子替换的文件须用可写句柄同步。
    const fd = fs.openSync(PUSH_GOV_FILE, process.platform === 'win32' ? 'r+' : 'r'); try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    const dir = fs.openSync(path.dirname(PUSH_GOV_FILE), 'r');
    try {
      try { fs.fsyncSync(dir); } catch (error) {
        // Windows 不支持经 Node fsync 目录项；仍实际尝试，EIO 等其他错误继续失败关闭。
        if (process.platform !== 'win32' || !['EACCES', 'EPERM', 'EINVAL', 'EISDIR'].includes(error?.code)) throw error;
      }
    } finally { fs.closeSync(dir); }
    if (fs.readFileSync(PUSH_GOV_FILE, 'utf8') !== text) return blockPushGovStorage('pushgov-readback-unconfirmed');
    _pushGovPersistence.text = text; _pushGovPersistence.document = doc;
    if (doc.messageQuota && !_pushGovPersistence.quotaBlocked) _pushGovPersistence.quota = doc.messageQuota;
    return true;
  } catch { return blockPushGovStorage('pushgov-write-unconfirmed'); }
}
loadPushGov();
function govResetIfNewDay() {
  const d = (typeof todayStr === 'function') ? todayStr() : '';
  if (PUSH_GOV.day !== d) {
    // ⛔ 统计类的数必须跟着一起清零：漏掉 lowProb 时它就成了"自进程启动以来的累计"，
    //    而脚注写的是「今日 N 条因预估胜率不足被挡」—— 一个跨天不清零的数被当成今天的数报出去。
    PUSH_GOV.day = d; PUSH_GOV.codes = new Map(); PUSH_GOV.total = 0; PUSH_GOV.dropped = 0; PUSH_GOV.lowProb = 0; PUSH_GOV.noScore = 0; PUSH_GOV.follow = 0; PUSH_GOV.negEv = 0;
    console.log(`[gov] 新交易日，推送额度重置：名额 ${pushQuota()} 条/天`);
    savePushGov();   // 换日也要落盘：否则重启后读到的还是昨天的 day（会被判跨日丢弃，等于白记一天）
  }
}
const MSG_CAP = { 健康告警: 5, 盘中: 6, 补涨龙: 2, 大单: 2, 冲板: 3, 埋伏: 1, 相似: 1, 涨停挖掘: 1, 竞价: 2, 竞价预览: 1, 竞价梯队: 4, 竞价共振: 5, 模拟盘: 1, 异动: 4, 趋势: 6, 持仓: 3, 消息: 2, 外围: 1, 一进二: 1, 连板接力: 1, 洗盘: 2, 其它: 1 };
// Retain the original literal so the existing isolated legacy gates can still
// read their own counter. In production the earlier disk load binds here.
const MSG_STAT = { day: '', total: 0, by: {}, blocked: 0 };
bindMessageQuota(MSG_STAT);

return {pushGovStat};
}
module.exports={openQuota};
