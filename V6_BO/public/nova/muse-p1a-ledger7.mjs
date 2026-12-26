// P1-A 内部 17 之后台账本 7 条隔离生产者补齐（2026-12-19，#1149
// 隔离新建，未推送未合并未部署不签收）：C03/EV09/EV10/C04/R14/
// R15/R18。此前 muse-backend-producers.p1aProducers 只有无状态
// 样本生产（输入即结论、无落账/回读），且产出形状与提取器
// muse-p1a43-extract 对不上（日期 yyyymmdd 不被 day10 认、R14
// logLines 是计数冒充数组、C03 无 route/分母与行数混同、EV10
// 不产代码集）。本模块补隔离账本层：写入落账（幂等/冲突拒绝/
// 冻结不可改/日志只追加）→ 回读产出提取器形状 payload → 用提取器
// 自身复核（extract 字段）。复用 p1aProducers/dedupCodes/ratePct/
// nextTradingDay 校验与派生，不重写判定真源。
// 铁律：缺数据一律 undetermined（missing 列明），不填零、不减法
// 补齐、不借旧日期；countsAsReal 恒 false、formallyAcceptedNew
// 恒 0；账本为空≠零命中/零信号事实，须显式落账才算数。
import { p1aProducers, dedupCodes, ratePct, nextTradingDay }
  from './muse-backend-producers.mjs';
import { extractC03, extractEV09, extractEV10, extractC04,
  extractR14, extractR15, extractR18 } from './muse-p1a43-extract.mjs';
import { payloadRejection } from './muse-wiring-state.mjs';
import { redactText } from './muse-wiring-sensitive.mjs';

export const P1A_LEDGER7_IDS = Object.freeze(
  ['C03', 'EV09', 'EV10', 'C04', 'R14', 'R15', 'R18']);
const EXTRACT = { C03: extractC03, EV09: extractEV09, EV10: extractEV10,
  C04: extractC04, R14: extractR14, R15: extractR15, R18: extractR18 };
const C03_ROUTES = Object.freeze(['/api/quant-picks',
  '/api/auction-resonance', '/api/intraday-strong', '/api/wash-trend',
  '/api/preseal', '/api/shortline', '/api/v6/matches']);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const fin = v => typeof v === 'number' && Number.isFinite(v);
const int = v => Number.isSafeInteger(v) && v >= 0;
const SECRET_KEY = /pass(word)?|token|secret|credential|private/i;
// 日期双格式入、yyyy-mm-dd 出（提取器 day10 口径），假日期拒绝。
const day10 = v => {
  const s = str(v)?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const dt = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(dt.getTime())
    && dt.toISOString().slice(0, 10) === s ? s : null;
};
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v) ? v : null;
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
// FNV-1a 指纹：快照完整性校验（非安全签名，不冒充权威账本哈希）。
const fingerprint = s => {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
};

export function createP1aLedger7() {
  // 账本分区：键含日期/身份，串日串股在键层隔离。
  const book = { C03: new Map(), EV09: new Map(), EV10: new Map(),
    C04: new Map(), R14: new Map(), R15: new Map(), R18: new Map() };
  let revision = 0;
  const ok = (id, extra = {}) => ({ id, state: 'recorded',
    isolated: true, countsAsReal: false, formallyAcceptedNew: 0,
    revision, ...extra });
  const reject = (id, missing, extra = {}) => ({ id,
    state: 'undetermined', missing, isolated: true,
    countsAsReal: false, formallyAcceptedNew: 0, revision, ...extra });
  // 模拟/错误信封不落账（与提取器 guard 同口径）；域内字段豁免
  // 由各条显式列明，避免 invalidated/frozenSignal 被误判。
  const envelopeBad = (input, exempt = []) => {
    if (!isObj(input)) return true;
    const probe = { ...input };
    for (const k of exempt) delete probe[k];
    return payloadRejection(probe) !== null;
  };
  const read = (id, payload, missing, opts) => {
    const extract = payload ? EXTRACT[id](clone(payload), opts) : null;
    const bad = missing.length || !extract
      || extract.state !== 'ready';
    return { id, state: bad ? 'undetermined' : 'produced',
      payload: payload ?? null,
      missing: [...new Set([...missing,
        ...(extract && extract.state !== 'ready'
          ? extract.missing : [])])],
      conflicts: extract?.conflicts ?? [], extract,
      isolated: true, countsAsReal: false, formallyAcceptedNew: 0,
      revision };
  };
  const noRecord = (id, key) => read(id, null, [`ledger:${key}无落账`]);

  return Object.freeze({
    ids: P1A_LEDGER7_IDS,
    get revision() { return revision; },

    // C03 七池：逐池落账 route/state/分母(扫描全集)/行代码/分页。
    // 分母须显式给（行数不冒充分母）；locked 等非 ready 池如实
    // 落账但回读 undetermined，不计零命中。
    recordC03(input = {}) {
      const day = day10(input.day);
      if (envelopeBad(input) || !day || !Array.isArray(input.pools))
        return reject('C03', ['day/pools']);
      const missing = [], seen = new Set(), pools = [];
      for (const [i, p] of input.pools.entries()) {
        const route = isObj(p) ? str(p.route) : null;
        if (!route || !C03_ROUTES.includes(route) || seen.has(route))
          missing.push(`pools[${i}].route`);
        if (route) seen.add(route);
        const state = isObj(p) ? str(p.state) : null;
        if (!['ready', 'empty', 'locked', 'missing', 'stale', 'error']
          .includes(state)) missing.push(`pools[${i}].state`);
        const dd = isObj(p) && Array.isArray(p.codes)
          ? dedupCodes(p.codes) : null;
        if (!dd || dd.invalid || dd.duplicatesRemoved)
          missing.push(`pools[${i}].codes(六位/去重)`);
        const denominator = isObj(p) && int(p.denominator)
          ? p.denominator : null;
        if (denominator === null) missing.push(`pools[${i}].denominator`);
        else if (dd && dd.codes.length > denominator)
          missing.push(`pools[${i}].行数>分母`);
        if (state === 'empty' && dd && dd.codes.length !== 0)
          missing.push(`pools[${i}].empty与行数矛盾`);
        if (isObj(p) && p.hasMore === true && !str(p.nextCursor))
          missing.push(`pools[${i}].nextCursor`);
        pools.push({ route, pool: str(p?.poolId) ?? route, state,
          day, count: dd ? dd.codes.length : null, denominator,
          reportedCount: dd ? dd.codes.length : null,
          hasMore: p?.hasMore === true, nextCursor: str(p?.nextCursor),
          codes: dd?.codes ?? null });
      }
      if (input.pools.length !== 7 || seen.size !== 7)
        missing.push('pools须恰为七池route全集');
      if (missing.length) return reject('C03', missing);
      const prev = book.C03.get(day);
      if (prev && JSON.stringify(prev) !== JSON.stringify(pools))
        return reject('C03', ['同日七池已落账且内容不同(冲突不覆盖)']);
      if (!prev) { book.C03.set(day, pools); revision++; }
      return ok('C03', { day, idempotent: Boolean(prev) });
    },
    readC03(dayIn) {
      const day = day10(dayIn);
      if (!day || !book.C03.has(day)) return noRecord('C03', dayIn);
      return read('C03', { day, pools: clone(book.C03.get(day)) }, [],
        { day });
    },

    // EV09 模型版本/学习档案：只认 13|14 显式落账，不从池行借用、
    // 不产 poolName（POOL13 命名冲突不由本层裁决）。
    recordEV09(input = {}) {
      const poolNo = str(input.poolId)?.replace(/^POOL/i, '')
        .padStart(2, '0');
      const day = day10(input.day);
      const profileDay = day10(input.learningProfileDay);
      const prod = p1aProducers.EV09({ poolId: poolNo,
        modelVersion: input.modelVersion,
        learningProfileDay: profileDay?.replace(/-/g, ''),
        asOf: day?.replace(/-/g, '') });
      if (envelopeBad(input) || !day || prod.state !== 'produced')
        return reject('EV09', ['day', ...prod.missing]);
      const key = `${poolNo}|${day}`;
      const rec = { poolId: `POOL${poolNo}`,
        modelVersion: str(input.modelVersion),
        learningProfileDay: profileDay, day };
      const prev = book.EV09.get(key);
      if (prev && JSON.stringify(prev) !== JSON.stringify(rec))
        return reject('EV09', ['同池同日档案已落账且不同(冲突不覆盖)']);
      if (!prev) { book.EV09.set(key, rec); revision++; }
      return ok('EV09', { key, idempotent: Boolean(prev) });
    },
    readEV09(poolId, dayIn) {
      const poolNo = str(poolId)?.replace(/^POOL/i, '').padStart(2, '0');
      const day = day10(dayIn);
      const rec = day && book.EV09.get(`${poolNo}|${day}`);
      if (!rec) return noRecord('EV09', `${poolId}|${dayIn}`);
      return read('EV09', clone(rec), [], { day });
    },

    // EV10 输入/保留/失效隔离：代码级落账，计数由代码集派生；
    // 只有计数没有代码集不落账（隔离不可证，不减法补齐）。
    recordEV10(input = {}) {
      const day = day10(input.day);
      const sets = {};
      const missing = [];
      for (const k of ['inputCodes', 'keptCodes', 'invalidatedCodes']) {
        const dd = Array.isArray(input[k]) ? dedupCodes(input[k]) : null;
        if (!dd || dd.invalid || dd.duplicatesRemoved)
          missing.push(`${k}(六位/去重代码集)`);
        sets[k] = dd?.codes ?? null;
      }
      if (!day) missing.push('day');
      if (missing.length) return reject('EV10', missing);
      const kept = new Set(sets.keptCodes);
      const inv = new Set(sets.invalidatedCodes);
      const union = new Set([...kept, ...inv]);
      const prod = p1aProducers.EV10({ input: sets.inputCodes,
        kept: sets.keptCodes, invalidated: sets.invalidatedCodes });
      if ([...kept].some(c => inv.has(c))) missing.push('kept∩invalidated');
      if (union.size !== sets.inputCodes.length
        || sets.inputCodes.some(c => !union.has(c)))
        missing.push('kept∪invalidated≠input(逐股去向未交代)');
      if (prod.state !== 'produced') missing.push(...prod.missing);
      if (envelopeBad(input, ['invalidatedCodes'])
        || missing.length) return reject('EV10', missing);
      const rec = { day, inputCount: sets.inputCodes.length,
        keptCount: kept.size, invalidatedCount: inv.size,
        keptCodes: sets.keptCodes, invalidatedCodes: sets.invalidatedCodes };
      const prev = book.EV10.get(day);
      if (prev && JSON.stringify(prev) !== JSON.stringify(rec))
        return reject('EV10', ['同日精选账已落账且不同(冲突不覆盖)']);
      if (!prev) { book.EV10.set(day, rec); revision++; }
      return ok('EV10', { day, idempotent: Boolean(prev) });
    },
    readEV10(dayIn) {
      const day = day10(dayIn);
      const rec = day && book.EV10.get(day);
      if (!rec) return noRecord('EV10', dayIn);
      return read('EV10', clone(rec), []);
    },

    // C04 竞价冻结存档：冻结后不可改（同股同日异信号拒绝）；
    // 缺档显式落账原因，回读 undetermined 不冒充已有信号。
    // 下个交易日由调用方供日历派生，日历未覆盖不臆造。
    recordC04(input = {}) {
      const code = code6(input.code);
      const auctionDay = day10(input.auctionDay ?? input.day);
      const nt = nextTradingDay(auctionDay?.replace(/-/g, ''),
        Array.isArray(input.tradingDays)
          ? input.tradingDays.map(d => day10(d)?.replace(/-/g, ''))
          : input.tradingDays);
      const missing = [...(code ? [] : ['code六位']),
        ...(auctionDay ? [] : ['auctionDay']), ...nt.missing];
      const frozen = isObj(input.frozenSignal)
        ? { signal: str(input.frozenSignal.signal),
            hash: str(input.frozenSignal.hash),
            frozenAt: fin(input.frozenSignal.frozenAt)
              ? input.frozenSignal.frozenAt
              : str(input.frozenSignal.frozenAt) }
        : str(input.frozenSignal) ? { signal: str(input.frozenSignal) }
        : null;
      const missingReason = str(input.missingReason);
      if (frozen && !(frozen.signal || frozen.hash || frozen.frozenAt))
        missing.push('frozenSignal(信号/哈希/冻结时点)');
      if (!frozen && !missingReason)
        missing.push('frozenSignal|missingReason');
      if (frozen && missingReason)
        missing.push('已有冻结信号又称缺档');
      if (Object.keys(isObj(input.frozenSignal)
        ? input.frozenSignal : {}).some(k => SECRET_KEY.test(k)))
        missing.push('frozenSignal敏感键禁止落账');
      if (envelopeBad(input, ['frozenSignal']) || missing.length)
        return reject('C04', missing);
      const rec = { code, auctionDay,
        frozenSignal: frozen && (frozen.signal || frozen.hash
          || frozen.frozenAt) ? frozen : null,
        missingReason: frozen ? null : missingReason,
        nextTradingDay: day10(nt.value.nextTradingDay),
        daily: isObj(input.daily) ? Object.fromEntries(
          ['open', 'high', 'low', 'close'].map(k =>
            [k, fin(input.daily[k]) && input.daily[k] > 0
              ? input.daily[k] : null])) : null };
      const key = `${code}|${auctionDay}`;
      const prev = book.C04.get(key);
      if (prev && JSON.stringify(prev) !== JSON.stringify(rec))
        return reject('C04', ['冻结存档不可改(同股同日冲突)']);
      if (!prev) { book.C04.set(key, rec); revision++; }
      return ok('C04', { key, idempotent: Boolean(prev),
        archiveState: rec.frozenSignal ? 'present' : 'missing' });
    },
    readC04(code, auctionDayIn) {
      const day = day10(auctionDayIn);
      const rec = code6(code) && day && book.C04.get(`${code}|${day}`);
      if (!rec) return noRecord('C04', `${code}|${auctionDayIn}`);
      return read('C04', clone(rec),
        rec.frozenSignal ? [] : ['frozenSignal(缺档)'],
        { code });
    },

    // R14 运行日志：按 runId 只追加，行时点单调；通知日志不收。
    // 文本落账即脱敏截断，敏感键行拒绝。
    appendR14(input = {}) {
      const runId = str(input.runId);
      const missing = [];
      if (!runId) missing.push('runId');
      if (input.source === 'push-log' || input.kind === 'pushLog')
        missing.push('通知日志不冒充运行日志');
      if (!Array.isArray(input.lines) || !input.lines.length)
        missing.push('lines非空数组');
      const prev = runId ? book.R14.get(runId) : null;
      const startedAt = fin(input.startedAt) ? input.startedAt
        : prev?.startedAt ?? null;
      if (!fin(startedAt)) missing.push('startedAt');
      if (prev && fin(input.startedAt)
        && input.startedAt !== prev.startedAt)
        missing.push('startedAt与已落账不一致');
      const lines = [];
      let lastAt = prev?.lines.at(-1)?.at ?? startedAt;
      if (Array.isArray(input.lines)) for (const [i, l] of
        input.lines.entries()) {
        const at = isObj(l) && fin(l.at) ? l.at : null;
        const text = isObj(l) ? str(l.text ?? l.message) : null;
        if (!at || !text) missing.push(`lines[${i}].at/text`);
        else if (at < lastAt) missing.push(`lines[${i}]时点非单调`);
        else lastAt = at;
        if (isObj(l) && Object.keys(l).some(k => SECRET_KEY.test(k)))
          missing.push(`lines[${i}]敏感键禁止落账`);
        lines.push({ at, level: isObj(l) ? str(l.level) : null,
          text: text ? redactText(text).slice(0, 200) : null });
      }
      if (envelopeBad(input) || missing.length)
        return reject('R14', missing);
      book.R14.set(runId, { runId, startedAt,
        lines: [...(prev?.lines ?? []), ...lines] });
      revision++;
      return ok('R14', { runId,
        logLineCount: book.R14.get(runId).lines.length });
    },
    readR14(runId) {
      const rec = str(runId) && book.R14.get(str(runId));
      if (!rec) return noRecord('R14', runId);
      const levels = {};
      for (const l of rec.lines) if (l.level)
        levels[l.level] = (levels[l.level] ?? 0) + 1;
      return read('R14', { runId: rec.runId, startedAt: rec.startedAt,
        lastLineAt: rec.lines.at(-1).at,
        logLines: rec.lines.map(({ at, text }) => ({ at, text })),
        levels }, []);
    },

    // R15 扫描任务状态：参数只收标量非敏感键；回读带 scanned/
    // denominator（分母显式），scanning 过期由提取器判冲突。
    recordR15(input = {}) {
      const prod = p1aProducers.R15(input);
      const missing = [...prod.missing];
      if (!isObj(input.params)) missing.push('params对象');
      if (typeof input.scanning !== 'boolean') missing.push('scanning布尔');
      if (!fin(input.lastScanAt)) missing.push('lastScanAt');
      if (!int(input.scannedCount) || !int(input.denominator)
        || input.scannedCount > input.denominator)
        missing.push('scannedCount<=denominator(显式分母)');
      if (envelopeBad(input) || missing.length)
        return reject('R15', [...new Set(missing)]);
      const rec = { strategyId: str(input.strategyId),
        params: { ...input.params }, scanning: input.scanning,
        lastScanAt: input.lastScanAt,
        scannedCount: input.scannedCount,
        denominator: input.denominator };
      const prev = book.R15.get(rec.strategyId);
      if (prev && rec.lastScanAt < prev.lastScanAt)
        return reject('R15', ['lastScanAt早于已落账(旧状态不覆盖)']);
      if (!prev || JSON.stringify(prev) !== JSON.stringify(rec)) {
        book.R15.set(rec.strategyId, rec); revision++;
      }
      return ok('R15', { strategyId: rec.strategyId,
        idempotent: Boolean(prev)
          && JSON.stringify(prev) === JSON.stringify(rec) });
    },
    readR15(strategyId, opts = {}) {
      const rec = str(strategyId) && book.R15.get(str(strategyId));
      if (!rec) return noRecord('R15', strategyId);
      return read('R15', clone(rec), [], opts);
    },

    // R18 每日信号账本：逐信号落账（id 唯一、hit 三态），分母=
    // 落账全集派生；hit 未判定不计未命中、整日 undetermined；
    // 空集显式落账才算零信号日（命中率 null，不报 0%）。
    recordR18(input = {}) {
      const day = day10(input.day);
      const missing = [];
      if (!day) missing.push('day');
      if (!Array.isArray(input.signals)) missing.push('signals数组');
      const seen = new Map();
      if (Array.isArray(input.signals))
        for (const [i, s] of input.signals.entries()) {
          const id = isObj(s) ? str(s.id) : null;
          if (!id || !code6(s?.code)
            || !(s.hit === true || s.hit === false || s.hit === null))
            missing.push(`signals[${i}].id/code/hit三态`);
          else if (seen.has(id)
            && JSON.stringify(seen.get(id)) !== JSON.stringify(s))
            missing.push(`signals[${i}]同id冲突`);
          else seen.set(id, { id, code: s.code, hit: s.hit });
        }
      if (envelopeBad(input) || missing.length)
        return reject('R18', missing);
      const signals = [...seen.values()];
      const prev = book.R18.get(day);
      if (prev && JSON.stringify(prev) !== JSON.stringify(signals))
        return reject('R18', ['同日信号账已落账且不同(冲突不覆盖)']);
      if (!prev) { book.R18.set(day, signals); revision++; }
      return ok('R18', { day, signalCount: signals.length,
        idempotent: Boolean(prev) });
    },
    readR18(dayIn) {
      const day = day10(dayIn);
      const signals = day && book.R18.get(day);
      if (!signals) return noRecord('R18', dayIn);
      const undetermined = signals.filter(s => s.hit === null).length;
      const hitCount = signals.filter(s => s.hit === true).length;
      const payload = { day, signalCount: signals.length, hitCount,
        claimedHitRate: undetermined ? null
          : ratePct(hitCount, signals.length),
        sampleState: signals.length === 0 ? 'insufficient-samples'
          : undetermined ? 'undetermined' : 'sampled' };
      const missing = [...(undetermined
        ? [`hit未判定${undetermined}条`] : []),
        ...(signals.length === 0 ? ['insufficient-samples(零信号日)']
          : [])];
      // 零信号/未判定日提取器本就非 ready，如实 undetermined。
      return read('R18', payload, missing, { day });
    },

    coverage() {
      const recorded = Object.fromEntries(P1A_LEDGER7_IDS.map(id =>
        [id, book[id].size]));
      return { ids: [...P1A_LEDGER7_IDS], total: 7, recorded,
        withRecords: P1A_LEDGER7_IDS.filter(id => book[id].size).length,
        revision, isolated: true, countsAsReal: false,
        formallyAcceptedNew: 0,
        note: '隔离账本落账≠真实回包/正式入口/签收；无落账回读'
          + 'undetermined，不填零' };
    },
    // 快照/恢复：指纹不符拒绝恢复（防串账/篡改冒充），恢复后
    // revision 续接；仅隔离内存账本，不写盘不冒充持久化后端。
    snapshot() {
      const data = Object.fromEntries(P1A_LEDGER7_IDS.map(id =>
        [id, [...book[id].entries()]]));
      const body = JSON.stringify({ data, revision });
      return { kind: 'p1a-ledger7', revision, data,
        fingerprint: fingerprint(body), countsAsReal: false };
    },
    restore(snap) {
      if (!isObj(snap) || snap.kind !== 'p1a-ledger7'
        || !isObj(snap.data) || !int(snap.revision)
        || snap.fingerprint !== fingerprint(JSON.stringify(
          { data: snap.data, revision: snap.revision })))
        return reject('LEDGER7', ['snapshot指纹/形状无效，拒绝恢复']);
      for (const id of P1A_LEDGER7_IDS) {
        if (!Array.isArray(snap.data[id]))
          return reject('LEDGER7', [`snapshot.${id}无效`]);
        book[id] = new Map(clone(snap.data[id]));
      }
      revision = snap.revision;
      return ok('LEDGER7', { restored: true });
    },
  });
}
