// 任务E（2026-12-19）：C1 P1-A17 + B1 P1-B9 共 26 条账本/对账供数层。
// 根因（fayo-rootcause-zero-complete）：判定层齐备（ledger7 落账、
// internal-closure 步序、p1a43 提取、recon-health9 复算、manifest
// 三指纹、双读回读），但无人供数——闭环10 无落账存储、分母多为
// 声称计数无行级派生与指纹绑定、B1 只有 loadRows 注入点无行集
// 积累/导出组装。本模块只补供数与真实计算链，不改判定真源：
//  1) C1 闭环10 行级账本：逐行落账（同 id 同内容幂等、异内容冲突
//     拒绝、只追加）→ 分母/分子/比率/排行/计划由行派生（不收声称
//     计数）→ payload+steps 喂 dispatchP1a（提取+闭环判定）；
//     C31/C39 在隔离存储内真实执行写→回读摘要比对，C22/C26 步序
//     由实际登记动作派生（取消≠停止、只读不执行采集/导入写）。
//  2) 分母指纹链：每条分母行集经既有 buildSampleManifest 签发
//     三指纹 manifest，verify 时以当前行集复算 verifySampleManifest；
//     行集变化后旧 manifest 必 mismatch（分母停显），不静默缩小。
//     账本7 经本层 recordLedger7 落账时同步登记分母行集（直用
//     ledger7 实例落账不登记指纹，如实标注 not-registered）。
//  3) B1 对账供数仓：逐编号行集积累（串数据集 meta 拒绝）→
//     buildSampleExport 组装 {rows,manifest,claimed?,ctx?} →
//     loadRows(id,query,phase) 直插既有双读 handler；verify 走
//     verifyReadbackPair+严格 manifest，并交叉核对 manifest 分母
//     =行集全集、复算分母口径（全集/通过集/可判命中集/可判机会集）与行集一致。
// 铁律：空仓如实 undetermined/unknown 不填零；合成/隔离行只证明
// 计算链自洽，countsAsReal 恒 false、正式签收新增恒 0；真实全集
// 导出、正式阈值、真实回包、中央裁决仍在外部，不冒充转完整。
import { createP1aLedger7, P1A_LEDGER7_IDS }
  from './muse-p1a-ledger7.mjs';
import { INTERNAL_CLOSURE_IDS, crossCheck }
  from './muse-p1a-internal-closure.mjs';
import { dispatchP1a, P1A17_IDS, p1aSourceRouteFor }
  from './muse-p1a-closeout.mjs';
import { buildSampleManifest, buildSampleExport,
  verifySampleManifest } from './muse-p1b-manifest.mjs';
import { RECON_HEALTH9_IDS, recalcReconHealth9, observedBuyFill }
  from './muse-p1b-recon-health-recalc.mjs';
import { verifyReadbackPair, rowsFingerprint }
  from './muse-p1b-recon-health-readback.mjs';
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';
import { sha256Hex } from './muse-p3bc21-authority.mjs';

export const LEDGER26_C1_IDS = P1A17_IDS;
export const LEDGER26_B1_IDS = RECON_HEALTH9_IDS;
export const LEDGER26_IDS = Object.freeze(
  [...P1A17_IDS, ...RECON_HEALTH9_IDS]);
// B1 复算分母口径：11.b=通过过滤集、13.a=可判命中集，40.a=可判机会集，其余=行集全集。
// manifest 分母恒为行集全集，两者交叉核对防分母被偷换。
export const RECON_DENOMINATOR_BASIS = Object.freeze({
  '11.a': 'rows', '11.b': 'passed', '13.a': 'known-hits', '30.d': 'rows',
  '30.f': 'rows', '30.g': 'rows', '40.a': 'known-opportunities', STR04: 'rows',
  STR09: 'rows' });

const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const fin = v => typeof v === 'number' && Number.isFinite(v);
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v) ? v : null;
const day10 = v => {
  const s = str(v)?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const dt = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(dt.getTime())
    && dt.toISOString().slice(0, 10) === s ? s : null;
};
const clone = v => v === undefined ? undefined
  : JSON.parse(JSON.stringify(v));
const canon = v => Array.isArray(v) ? `[${v.map(canon).join(',')}]`
  : isObj(v) ? `{${Object.keys(v).sort()
      .map(k => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`
  : JSON.stringify(v) ?? 'undefined';
const nowOf = v => fin(v) && v > 0 ? v : Date.now();
// wave08:账本日不得晚于落账时点(上海日历日);planDay 等未来
// 计划日不在此列。at 缺失时不臆造时点、不做未来判定。
const dayOfAt = at => fin(at) && at > 0
  ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai',
      year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(at)) : null;
const futureDay = (day, at) => { const d = dayOfAt(at);
  return Boolean(day && d && day > d); };
const BASE = { isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0 };

// 分母证据：行集→manifest 签发；复算核对走既有 verifySampleManifest。
function denominatorEvidence(datasetId, rows, revision, asOf) {
  const built = buildSampleManifest(rows, { datasetId,
    source: 'ledger26-supply', window: datasetId,
    exportRevision: revision, asOf: asOf ?? null });
  if (!built.ok) return { state: 'unbuildable', errors: built.errors,
    denominator: null, manifest: null, ...BASE };
  const v = verifySampleManifest({ rows, manifest: built.manifest,
    expected: { datasetId, exportRevision: revision } });
  return { state: v.state, denominator: v.denominator,
    excludedCount: v.excludedCount, duplicateCount: v.duplicateCount,
    fingerprints: v.fingerprints, manifest: built.manifest,
    revision, ...BASE };
}
// 旧 manifest 对当前行集复算：行集已变（追加/篡改）必 mismatch。
export function verifyDenominatorManifest(rows, manifest, expected) {
  const v = verifySampleManifest({ rows, manifest, expected });
  return { state: v.state, ok: v.ok, reason: v.reason ?? null,
    denominator: v.state === 'verified' ? v.denominator : null,
    differences: v.differences ?? [], ...BASE };
}

// 行集账本（只追加）：同 id 同内容幂等、同 id 异内容冲突拒绝。
function createRowBook() {
  const sets = new Map(); // key -> {rows:Map, revision, meta}
  const get = key => sets.get(key) ?? null;
  function append(key, rows, meta = {}) {
    if (!Array.isArray(rows) || !rows.length)
      return { state: 'undetermined', missing: ['rows非空数组'] };
    let set = sets.get(key);
    if (!set) { set = { rows: new Map(), revision: 0, meta: {} };
      sets.set(key, set); }
    for (const k of ['datasetId', 'source', 'window'])
      if (meta[k] != null && set.meta[k] != null
          && canon(meta[k]) !== canon(set.meta[k]))
        return { state: 'undetermined',
          missing: [`meta.${k}与已落账不一致(串数据集)`] };
    const missing = [];
    const staged = [];
    for (const [i, r] of rows.entries()) {
      // 只拒模拟标记：outcome='rejected' 等域内字段会被通用信封门
      // 误杀，行级合法性由各条提取/复算严校验（同 manifest 口径）。
      if (!isObj(r) || !str(r.sampleId) || simulatedMarker(r)) {
        missing.push(`rows[${i}].sampleId/模拟标记`); continue;
      }
      const prev = set.rows.get(r.sampleId)
        ?? staged.find(s => s.sampleId === r.sampleId);
      if (prev && canon(prev) !== canon(r))
        missing.push(`rows[${i}]同sampleId异内容冲突`);
      else if (!prev) staged.push(clone(r));
    }
    if (missing.length) return { state: 'undetermined', missing };
    for (const r of staged) set.rows.set(r.sampleId, r);
    if (staged.length) set.revision++;
    for (const k of ['datasetId', 'source', 'window'])
      if (meta[k] != null) set.meta[k] = meta[k];
    if (fin(meta.asOf)) set.meta.asOf = meta.asOf;
    return { state: 'recorded', added: staged.length,
      idempotent: staged.length === 0, revision: set.revision,
      rowCount: set.rows.size };
  }
  return { get, append,
    rows: key => { const s = sets.get(key);
      return s ? [...s.rows.values()].map(clone) : null; } };
}

// ---- C1 P1-A17 供数账本 ----
export function createP1aSupplyLedger() {
  const ledger7 = createP1aLedger7();
  const book = createRowBook();
  const metaOf = new Map(); // bookKey -> {id, meta, at}
  const denom7 = new Map(); // `${id}|${key}` -> {rows, revision}
  const c22 = new Map(), c31 = new Map(), c26 = new Map();
  let c39 = null;
  const und = (id, missing, extra = {}) => ({ id,
    state: 'undetermined', missing, ...BASE, ...extra });
  const rec = (id, extra = {}) => ({ id, state: 'recorded',
    ...BASE, ...extra });

  // 账本7 分母行集登记：由落账输入派生（不收声称分母指纹）。
  function denomRows7(id, input) {
    if (id === 'C03' && Array.isArray(input.pools))
      return input.pools.map(p => ({ sampleId: p.route,
        denominator: p.denominator, codes: p.codes ?? [],
        state: p.state }));
    if (id === 'EV10' && Array.isArray(input.inputCodes))
      return input.inputCodes.map(c => ({ sampleId: c,
        kept: (input.keptCodes ?? []).includes(c) }));
    if (id === 'R18' && Array.isArray(input.signals))
      return input.signals.map(s => ({ sampleId: s.id, code: s.code,
        hit: s.hit }));
    if (id === 'R15')
      return [{ sampleId: String(input.strategyId),
        scannedCount: input.scannedCount,
        denominator: input.denominator }];
    if (id === 'EV09')
      return [{ sampleId: `${input.poolId}|${input.day}`,
        modelVersion: input.modelVersion ?? null }];
    if (id === 'C04')
      return [{ sampleId: `${input.code}|${input.auctionDay ?? input.day}`,
        archived: Boolean(input.frozenSignal) }];
    if (id === 'R14' && Array.isArray(input.lines))
      return input.lines.map((l, i) => ({
        sampleId: `${input.runId}#${l.at}#${i}`, at: l.at }));
    return null;
  }
  const key7 = (id, input) => id === 'C03' || id === 'EV10'
      || id === 'R18' ? day10(input.day)
    : id === 'EV09' ? `${input.poolId}|${day10(input.day)}`
    : id === 'C04' ? `${input.code}|${day10(input.auctionDay ?? input.day)}`
    : id === 'R14' ? str(input.runId) : str(input.strategyId);
  const CALL7 = { C03: 'recordC03', EV09: 'recordEV09',
    EV10: 'recordEV10', C04: 'recordC04', R14: 'appendR14',
    R15: 'recordR15', R18: 'recordR18' };

  function recordLedger7(id, input = {}) {
    if (!P1A_LEDGER7_IDS.includes(id) || !isObj(input)
        || simulatedMarker(input))
      return und(id ?? null, ['账本7编号/input/模拟标记']);
    const r = ledger7[CALL7[id]](clone(input));
    if (r.state !== 'recorded') return { ...r, denominator: null };
    const rows = denomRows7(id, input);
    const key = key7(id, input);
    // R14 只追加：分母行集累积；其余同键覆盖登记（内容冲突已被
    // ledger7 拒绝，幂等重放登记同内容无副作用）。
    const regKey = `${id}|${key}`;
    const prev = denom7.get(regKey);
    // wave08:R14 幂等重放/重叠追加按 sampleId+内容去重,分母
    // 行集不因重放膨胀(duplicateCount 冒充新行)。
    let merged = rows;
    if (id === 'R14' && prev) {
      const seen = new Set(prev.rows.map(x => canon(x)));
      merged = [...prev.rows,
        ...(rows ?? []).filter(x => !seen.has(canon(x)))];
    }
    const grew = !prev || (merged?.length ?? 0)
      !== (prev.rows?.length ?? 0)
      || canon(merged) !== canon(prev.rows);
    denom7.set(regKey, { rows: merged,
      revision: (prev?.revision ?? 0) + (grew ? 1 : 0) });
    return { ...r, denominator: merged
      ? denominatorEvidence(regKey, merged,
          denom7.get(regKey).revision, null)
      : { state: 'not-registered', denominator: null, ...BASE } };
  }
  function denominator7(id, key) {
    const reg = denom7.get(`${id}|${key}`);
    if (!reg) return { state: 'not-registered', denominator: null,
      note: '未经供数层落账或无落账，分母指纹未登记', ...BASE };
    return denominatorEvidence(`${id}|${key}`, reg.rows,
      reg.revision, null);
  }

  // 闭环10 通用落账：meta 身份钉住 + 行集只追加。
  function recordRows(id, key, meta, rows, at) {
    const bookKey = `${id}|${key}`;
    const prev = metaOf.get(bookKey);
    if (prev && canon(prev.meta) !== canon(meta))
      return und(id, ['meta身份与已落账不一致(串批次/串日)']);
    const r = book.append(bookKey, rows,
      { datasetId: bookKey, source: 'ledger26-supply',
        window: bookKey, asOf: fin(at) ? at : undefined });
    if (r.state !== 'recorded') return und(id, r.missing);
    metaOf.set(bookKey, { id, meta, at: nowOf(at) });
    return rec(id, { key, added: r.added, idempotent: r.idempotent,
      revision: r.revision, rowCount: r.rowCount,
      denominator: denominatorEvidence(bookKey, book.rows(bookKey),
        r.revision, fin(at) ? at : null) });
  }
  const rowsOf = (id, key) => book.rows(`${id}|${key}`);
  const metaFor = (id, key) => metaOf.get(`${id}|${key}`) ?? null;
  function produced(id, key, payload, steps, opts = {}) {
    const rows = rowsOf(id, key) ?? [];
    const set = book.get(`${id}|${key}`);
    const dispatch = dispatchP1a(id, clone(payload),
      { ...opts, steps: clone(steps) });
    const ok = dispatch.state === 'ready'
      && dispatch.closure?.closure === 'closed';
    return { id, key, state: ok ? 'produced' : 'undetermined',
      payload, steps, dispatch,
      missing: ok ? [] : [...(dispatch.missing ?? []),
        ...(dispatch.closure?.missingSteps ?? [])],
      conflicts: dispatch.conflicts ?? [],
      denominator: denominatorEvidence(`${id}|${key}`, rows,
        set?.revision ?? 0, metaFor(id, key)?.at ?? null),
      ...BASE };
  }
  const snap = (id, key, identity) => [{ kind: 'snapshot',
    at: metaFor(id, key)?.at ?? Date.now(), ...identity }];

  const api = {
    ledger7, ids: P1A17_IDS, recordLedger7, denominator7,
    // 账本7 只读门面（08下一波正式入口挂载）：dispatchP1a 的
    // opts.p1aLedger7 只需 read* 回读；原始实例含 record* 直写
    // 面不外露给入口，落账只能经 recordLedger7 入持久化日志。
    ledger7Read: Object.freeze({
      ids: P1A_LEDGER7_IDS,
      readC03: (...a) => ledger7.readC03(...a),
      readEV09: (...a) => ledger7.readEV09(...a),
      readEV10: (...a) => ledger7.readEV10(...a),
      readC04: (...a) => ledger7.readC04(...a),
      readR14: (...a) => ledger7.readR14(...a),
      readR15: (...a) => ledger7.readR15(...a),
      readR18: (...a) => ledger7.readR18(...a),
      coverage: () => ledger7.coverage(),
    }),
    // 账本7 派发：空载荷+注入实例回读（既有 dispatchP1a 真源）。
    dispatchLedger7(id, opts = {}) {
      const r = dispatchP1a(id, {}, { ...opts, p1aLedger7: ledger7 });
      if (!r) return und(id ?? null, ['未知编号']);
      // wave08:回读随附分母指纹证据;直用 ledger7 落账未登记者
      // 如实 not-registered,提取 ready 不冒充指纹已验。
      const key = P1A_LEDGER7_IDS.includes(id) ? key7(id, opts) : null;
      return { ...r, countsAsReal: false, formallyAcceptedNew: 0,
        denominator: key ? denominator7(id, key)
          : { state: 'not-registered', denominator: null, ...BASE } };
    },

    // C37 决策账本：逐行 outcome/arrived，分母与到账由行派生。
    recordC37(input = {}) {
      const { decisionId, batchId, version, day, rows, at } = input;
      const d = day10(day);
      if (!str(decisionId) || !str(batchId) || !str(version) || !d
          || futureDay(d, at)
          || !Array.isArray(rows) || payloadRejection(input))
        return und('C37', ['decisionId/batchId/version/day(非未来)/rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        if (!isObj(r) || simulatedMarker(r) || !code6(r.code)
            || !['selected', 'rejected', 'pending'].includes(r.outcome)
            || typeof r.arrived !== 'boolean'
            || (r.arrived && r.outcome !== 'selected'))
          missing.push(`rows[${i}].code/outcome/arrived`);
        else norm.push({ sampleId: str(r.id) ?? r.code, code: r.code,
          outcome: r.outcome, arrived: r.arrived });
      }
      // wave08:同批同股只计一次(含跨追加),防分母双计数/同股
      // 双 outcome 自相矛盾。
      const codes = new Map((rowsOf('C37', batchId) ?? [])
        .map(r => [r.code, r]));
      for (const r of norm) {
        const prevRow = codes.get(r.code);
        // 同行幂等重放放行;同股异行(异 id/outcome)拒绝。
        if (prevRow && canon(prevRow) !== canon(r))
          missing.push(`同批同股重复:${r.code}`);
        codes.set(r.code, r);
      }
      if (missing.length) return und('C37', missing);
      return recordRows('C37', batchId,
        { decisionId, batchId, version, day: d }, norm, at);
    },
    readC37(batchId, opts = {}) {
      const m = metaFor('C37', batchId), rows = rowsOf('C37', batchId);
      if (!m || !rows) return und('C37', [`ledger:C37|${batchId}无落账`]);
      const n = o => rows.filter(r => r.outcome === o).length;
      return produced('C37', batchId, { ...m.meta,
        denominator: rows.length, selected: n('selected'),
        rejected: n('rejected'), pending: n('pending'),
        arrived: rows.filter(r => r.arrived).length },
        snap('C37', batchId, m.meta), { ...opts, day: m.meta.day });
    },

    // REVIEW09 选股复盘：分母=落账行全集，selected/hit 由行派生；
    // batchId 联结键随载荷供 crossCheck 与 C37 对账。
    recordReview09(input = {}) {
      const { day, batchId, rows, at } = input;
      const d = day10(day);
      if (!d || futureDay(d, at) || !Array.isArray(rows)
          || payloadRejection(input))
        return und('REVIEW09', ['day(非未来)/rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        if (!isObj(r) || simulatedMarker(r) || !code6(r.code)
            || typeof r.selected !== 'boolean'
            || typeof r.hit !== 'boolean' || (r.hit && !r.selected))
          missing.push(`rows[${i}].code/selected/hit`);
        else norm.push({ sampleId: str(r.id) ?? r.code, code: r.code,
          selected: r.selected, hit: r.hit });
      }
      const codes09 = new Map((rowsOf('REVIEW09', batchId ?? d) ?? [])
        .map(r => [r.code, r]));
      for (const r of norm) {
        const prevRow = codes09.get(r.code);
        // 同行幂等重放放行;同股异行(异 id/outcome)拒绝。
        if (prevRow && canon(prevRow) !== canon(r))
          missing.push(`同批同股重复:${r.code}`);
        codes09.set(r.code, r);
      }
      if (missing.length) return und('REVIEW09', missing);
      return recordRows('REVIEW09', batchId ?? d,
        { day: d, batchId: str(batchId) }, norm, at);
    },
    readReview09(key, opts = {}) {
      const m = metaFor('REVIEW09', key), rows = rowsOf('REVIEW09', key);
      if (!m || !rows)
        return und('REVIEW09', [`ledger:REVIEW09|${key}无落账`]);
      return produced('REVIEW09', key, { day: m.meta.day,
        ...(m.meta.batchId ? { batchId: m.meta.batchId } : {}),
        denominator: rows.length,
        selected: rows.filter(r => r.selected).length,
        hitCount: rows.filter(r => r.hit).length },
        snap('REVIEW09', key, { day: m.meta.day }),
        { ...opts, day: m.meta.day });
    },

    // REVIEW11 策略胜率：逐样本 win/returnPct，样本量与胜率派生。
    recordReview11(input = {}) {
      const { day, strategyId, rows, at } = input;
      const d = day10(day);
      if (!d || futureDay(d, at) || !str(strategyId)
          || !Array.isArray(rows) || payloadRejection(input))
        return und('REVIEW11', ['day(非未来)/strategyId/rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        const win = isObj(r) && typeof r.win === 'boolean' ? r.win
          : isObj(r) && fin(r.returnPct) ? r.returnPct > 0 : null;
        if (!isObj(r) || simulatedMarker(r) || !str(r.id) || win === null
            || (typeof r.win === 'boolean' && fin(r.returnPct)
              && r.win !== (r.returnPct > 0)))
          missing.push(`rows[${i}].id/win|returnPct`);
        else norm.push({ sampleId: r.id, win,
          ...(fin(r.returnPct) ? { returnPct: r.returnPct } : {}) });
      }
      if (missing.length) return und('REVIEW11', missing);
      return recordRows('REVIEW11', `${strategyId}|${d}`,
        { day: d, strategyId }, norm, at);
    },
    readReview11(strategyId, day, opts = {}) {
      const key = `${strategyId}|${day10(day)}`;
      const m = metaFor('REVIEW11', key), rows = rowsOf('REVIEW11', key);
      if (!m || !rows)
        return und('REVIEW11', [`ledger:REVIEW11|${key}无落账`]);
      const winCount = rows.filter(r => r.win).length;
      return produced('REVIEW11', key, { ...m.meta,
        sampleSize: rows.length, winCount,
        claimedWinRate: rows.length ? winCount / rows.length * 100
          : null },
        snap('REVIEW11', key, m.meta), { ...opts, day: m.meta.day });
    },

    // R20 策略历史排行：逐样本 returnPct 按策略聚合均值再排名，
    // 样本期由行日期派生；不收声称排行。
    recordR20(input = {}) {
      const { rows, at } = input;
      if (!Array.isArray(rows) || payloadRejection(input))
        return und('R20', ['rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        const d = isObj(r) ? day10(r.day) : null;
        if (!isObj(r) || simulatedMarker(r) || !str(r.id)
            || !str(r.strategyId) || !fin(r.returnPct) || !d
            || futureDay(d, at))
          missing.push(`rows[${i}].id/strategyId/returnPct/day`);
        else norm.push({ sampleId: r.id, strategyId: r.strategyId,
          returnPct: r.returnPct, day: d });
      }
      if (missing.length) return und('R20', missing);
      return recordRows('R20', 'avgReturnPct',
        { rankedBy: 'avgReturnPct' }, norm, at);
    },
    readR20(opts = {}) {
      const rows = rowsOf('R20', 'avgReturnPct');
      if (!rows?.length) return und('R20', ['ledger:R20无落账']);
      const by = new Map();
      for (const r of rows) {
        const g = by.get(r.strategyId) ?? [];
        g.push(r.returnPct); by.set(r.strategyId, g);
      }
      const ranked = [...by.entries()].map(([strategyId, vs]) => ({
        strategyId, value: vs.reduce((s, x) => s + x, 0) / vs.length,
        sampleCount: vs.length }))
        .sort((a, b) => b.value - a.value
          || (a.strategyId < b.strategyId ? -1 : 1));
      const days = rows.map(r => r.day).sort();
      const meta = { rankedBy: 'avgReturnPct',
        sampleFrom: days[0], sampleTo: days.at(-1) };
      return produced('R20', 'avgReturnPct', { ...meta,
        rows: ranked.map((r, i) => ({ rank: i + 1, ...r })) },
        snap('R20', 'avgReturnPct', meta), opts);
    },

    // REVIEW12 明日计划：候选行 watch 标记生成计划（score 降序），
    // planDay 须晚于 day（交易日历不臆造，由调用方给 planDay）。
    recordReview12(input = {}) {
      const { day, planDay, planSource, rows, noWatch, at } = input;
      const d = day10(day), pd = day10(planDay);
      if (!d || futureDay(d, at) || !pd || pd <= d || !str(planSource)
          || !Array.isArray(rows) || payloadRejection(input))
        return und('REVIEW12', ['day(非未来)<planDay/planSource/rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        if (!isObj(r) || simulatedMarker(r) || !code6(r.code)
            || typeof r.watch !== 'boolean'
            || (r.score !== undefined && !fin(r.score)))
          missing.push(`rows[${i}].code/watch/score`);
        else norm.push({ sampleId: r.code, code: r.code,
          watch: r.watch, score: fin(r.score) ? r.score : null });
      }
      if (missing.length) return und('REVIEW12', missing);
      if (!norm.some(r => r.watch) && noWatch !== true)
        return und('REVIEW12', ['watchCodes空且未明示noWatch']);
      if (norm.some(r => r.watch) && noWatch === true)
        return und('REVIEW12', ['watch行与noWatch明示自相矛盾']);
      return recordRows('REVIEW12', `${d}|${pd}`,
        { day: d, planDay: pd, planSource, noWatch: noWatch === true },
        norm, at);
    },
    readReview12(day, planDay, opts = {}) {
      const key = `${day10(day)}|${day10(planDay)}`;
      const m = metaFor('REVIEW12', key), rows = rowsOf('REVIEW12', key);
      if (!m || !rows)
        return und('REVIEW12', [`ledger:REVIEW12|${key}无落账`]);
      const watchCodes = rows.filter(r => r.watch)
        .sort((a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity)
          || (a.code < b.code ? -1 : 1)).map(r => r.code);
      return produced('REVIEW12', key, { day: m.meta.day,
        planDay: m.meta.planDay, watchCodes,
        planSource: m.meta.planSource, claimedPlan: true,
        ...(watchCodes.length ? {} : { noWatch: true }) },
        snap('REVIEW12', key,
          { day: m.meta.day, planDay: m.meta.planDay }),
        { ...opts, day: m.meta.day });
    },

    // REVIEW13 历史档案：档案行落账，rowCount/分母指纹由行派生；
    // 未来档案拒绝，当前快照不冒充（snapshot 恒 false 明示）。
    recordReview13(input = {}) {
      const { day, archiveDay, source, archiveId, rows, at } = input;
      const d = day10(day), ad = day10(archiveDay);
      if (!d || futureDay(d, at) || !ad || ad > d || !str(source)
          || !str(archiveId) || !Array.isArray(rows)
          || payloadRejection(input))
        return und('REVIEW13',
          ['day/archiveDay<=day/source/archiveId/rows']);
      const norm = [], missing = [];
      for (const [i, r] of rows.entries()) {
        if (!isObj(r) || simulatedMarker(r) || !str(r.id)
            || (r.code !== undefined
            && !code6(r.code)))
          missing.push(`rows[${i}].id/code`);
        else norm.push({ sampleId: r.id,
          ...(r.code ? { code: r.code } : {}),
          ...(fin(r.returnPct) ? { returnPct: r.returnPct } : {}) });
      }
      if (missing.length) return und('REVIEW13', missing);
      return recordRows('REVIEW13', archiveId,
        { day: d, archiveDay: ad, source, archiveId }, norm, at);
    },
    readReview13(archiveId, opts = {}) {
      const m = metaFor('REVIEW13', archiveId);
      const rows = rowsOf('REVIEW13', archiveId);
      if (!m || !rows)
        return und('REVIEW13', [`ledger:REVIEW13|${archiveId}无落账`]);
      return produced('REVIEW13', archiveId, { ...m.meta,
        rowCount: rows.length, snapshot: false, claimedArchive: true },
        snap('REVIEW13', archiveId,
          { day: m.meta.day, archiveDay: m.meta.archiveDay }),
        { ...opts, day: m.meta.day });
    },

    // C22 回测任务账本：步序由实际登记动作派生，取消查询不产生
    // stopped 证据；resultCount 由结果行派生并登记分母指纹。
    startC22(input = {}) {
      const taskId = str(input.taskId), at = nowOf(input.at);
      if (!taskId) return und('C22', ['taskId']);
      const prev = c22.get(taskId);
      if (prev) return rec('C22', { taskId, idempotent: true });
      c22.set(taskId, { taskId, steps: [{ kind: 'started', at, taskId }],
        results: null, cancelQueried: false, stoppedAt: null });
      return rec('C22', { taskId });
    },
    resultC22(input = {}) {
      const t = c22.get(str(input.taskId));
      if (!t) return und('C22', ['taskId未started(串任务/无落账)']);
      if (t.stoppedAt) return und('C22', ['后台已停止后结果不落账']);
      if (fin(input.at) && input.at < t.steps[0].at)
        return und('C22', ['result时点早于started']);
      if (!Array.isArray(input.rows) || payloadRejection(input))
        return und('C22', ['rows']);
      const r = book.append(`C22|${t.taskId}`, input.rows.map((x, i) =>
        isObj(x) ? { sampleId: str(x.id) ?? `${t.taskId}#${i}`, ...x }
          : x), { datasetId: `C22|${t.taskId}` });
      if (r.state !== 'recorded') return und('C22', r.missing);
      if (!t.results) t.steps.push({ kind: 'result',
        at: nowOf(input.at), taskId: t.taskId,
        resultTaskId: t.taskId });
      t.results = book.rows(`C22|${t.taskId}`);
      metaOf.set(`C22|${t.taskId}`,
        { id: 'C22', meta: { taskId: t.taskId }, at: nowOf(input.at) });
      return rec('C22', { taskId: t.taskId, resultCount: t.results.length,
        revision: r.revision });
    },
    cancelQueryC22(input = {}) {
      const t = c22.get(str(input.taskId));
      if (!t) return und('C22', ['taskId未started']);
      if (!t.cancelQueried) {
        t.cancelQueried = true;
        t.steps.push({ kind: 'cancel-query', at: nowOf(input.at),
          taskId: t.taskId });
      }
      return rec('C22', { taskId: t.taskId, cancelQueried: true,
        claimedStopped: Boolean(t.stoppedAt) });
    },
    stoppedC22(input = {}) {
      const t = c22.get(str(input.taskId));
      const stoppedAt = fin(input.stoppedAt) ? input.stoppedAt
        : nowOf(input.at);
      if (!t) return und('C22', ['taskId未started']);
      if (stoppedAt < t.steps[0].at)
        return und('C22', ['stoppedAt早于started']);
      if (input.status !== 'stopped')
        return und('C22', ['status=stopped回读证据']);
      if (!t.stoppedAt) {
        t.stoppedAt = stoppedAt;
        t.steps.push({ kind: 'stopped-readback', at: stoppedAt,
          status: 'stopped', stoppedAt, taskId: t.taskId });
      }
      return rec('C22', { taskId: t.taskId, stoppedAt: t.stoppedAt });
    },
    readC22(taskId, opts = {}) {
      const t = c22.get(str(taskId));
      if (!t) return und('C22', [`ledger:C22|${taskId}无落账`]);
      return produced('C22', t.taskId, { taskId: t.taskId,
        resultTaskId: t.results ? t.taskId : null,
        cancelQueried: t.cancelQueried,
        claimedStopped: Boolean(t.stoppedAt),
        ...(t.stoppedAt ? { status: 'stopped',
          stoppedAt: t.stoppedAt } : {}),
        resultCount: t.results?.length ?? null },
        t.steps, opts);
    },

    // C31 缓存账本：隔离 KV 真实执行 scan→confirm→write→readback，
    // 摘要由写入内容计算、回读重算比对；未确认不写、旧值保留历史。
    executeC31(input = {}) {
      const key = str(input.key), at = nowOf(input.at);
      if (!key || input.content === undefined
          || simulatedMarker(input.content)
          || payloadRejection(input))
        return und('C31', ['key/content']);
      if (input.confirmed !== true)
        return und('C31', ['confirm(未确认不写盘,原状态保留)'],
          { persisted: false, priorStateKept: true });
      const digest = rowsFingerprint(
        [{ sampleId: key, content: input.content }]);
      const prior = c31.get(key) ?? null;
      const store = { key, content: clone(input.content), digest,
        history: prior ? [...prior.history,
          { content: prior.content, digest: prior.digest }] : [],
        steps: [
          { kind: 'scan', at },
          { kind: 'confirm', at },
          { kind: 'write', at, digest },
        ] };
      // 回读：从存储重读内容重算摘要，与写入摘要比对（真执行）。
      const readDigest = rowsFingerprint(
        [{ sampleId: key, content: clone(store.content) }]);
      store.readbackOk = readDigest === digest;
      store.steps.push({ kind: 'readback', at, digest: readDigest,
        readbackOk: store.readbackOk });
      c31.set(key, store);
      // wave08:每次写入独立行,二次写分母指纹随新摘要更新,
      // 不停留在旧摘要 verified。
      book.append(`C31|${key}`,
        [{ sampleId: `${key}#${store.history.length}`, digest,
          readbackOk: store.readbackOk }],
        { datasetId: `C31|${key}` });
      metaOf.set(`C31|${key}`, { id: 'C31', meta: { key }, at });
      return rec('C31', { key, digest, readbackOk: store.readbackOk,
        persisted: store.readbackOk });
    },
    readC31(key, opts = {}) {
      const s = c31.get(str(key));
      if (!s) return und('C31', [`ledger:C31|${key}无落账`]);
      // 每次回读重算当前存储摘要：内容被改则与写入摘要不一致，
      // 闭环判 conflict，不沿用旧成功。
      const cur = rowsFingerprint(
        [{ sampleId: s.key, content: clone(s.content) }]);
      const steps = s.steps.map(st => st.kind === 'readback'
        ? { ...st, digest: cur, readbackOk: cur === s.digest } : st);
      return produced('C31', s.key, { scanState: 'done',
        cacheState: 'ready', persisted: cur === s.digest,
        writeConfirmed: true, readbackOk: cur === s.digest,
        priorStateKept: true }, steps, opts);
    },

    // C39 助手账本：预览/保存/送达分离登记，configHash 由配置内容
    // 计算、保存回读重算；历史由登记条目派生，不显示假空历史。
    previewC39(input = {}) {
      // wave08b:预览须绑定被预览配置哈希;无配置预览/预览A保存B
      // 不得形成 preview->save 步序证据。
      if (!isObj(input.config) || simulatedMarker(input.config)
          || payloadRejection(input))
        return und('C39', ['config对象/模拟标记(预览须绑配置)']);
      if (!c39) c39 = { config: null, configHash: null, steps: [],
        history: [], delivery: null };
      const configHash = rowsFingerprint(
        [{ sampleId: 'config', config: input.config }]);
      c39.steps.push({ kind: 'preview', at: nowOf(input.at),
        configHash });
      return rec('C39', { mode: 'preview', configHash });
    },
    saveC39(input = {}) {
      if (!isObj(input.config) || simulatedMarker(input.config)
          || payloadRejection(input))
        return und('C39', ['config对象/模拟标记']);
      const at = nowOf(input.at);
      const configHash = rowsFingerprint(
        [{ sampleId: 'config', config: input.config }]);
      // wave08:未真实预览不伪造 preview 步(步序证据须实际发生);
      // wave08b:最近一次预览须与保存配置同哈希,预览A保存B拒绝。
      const previews = c39?.steps.filter(s => s.kind === 'preview')
        ?? [];
      if (!previews.length)
        return und('C39', ['preview未登记,保存不伪造预览步']);
      if (previews[previews.length - 1].configHash !== configHash)
        return und('C39', ['preview配置与保存配置不一致(串配置)']);
      c39.config = clone(input.config);
      c39.configHash = configHash;
      c39.steps.push({ kind: 'save', at, configHash });
      const readHash = rowsFingerprint(
        [{ sampleId: 'config', config: clone(c39.config) }]);
      c39.steps.push({ kind: 'save-readback', at, configHash: readHash });
      c39.history.push({ sampleId: `save#${c39.history.length}`,
        kind: 'save', at, configHash });
      book.append('C39|assistant', c39.history.slice(-1),
        { datasetId: 'C39|assistant' });
      metaOf.set('C39|assistant', { id: 'C39', meta: {}, at });
      return rec('C39', { configHash, readbackOk: readHash === configHash });
    },
    deliverC39(input = {}) {
      const receiptId = str(input.receiptId), at = nowOf(input.at);
      if (!c39?.config) return und('C39', ['config未保存,预览不冒充送达']);
      if (!receiptId) return und('C39', ['receiptId(送达回执身份)']);
      // wave08b:送达回执绑定当前配置哈希;同配置异回执不覆盖,
      // 配置已变更时旧回执不冒充新配置送达,须新回执。
      if (c39.delivery?.receiptId === receiptId
          && c39.delivery.configHash === c39.configHash)
        return rec('C39', { receiptId, idempotent: true });
      if (c39.delivery
          && c39.delivery.configHash === c39.configHash)
        return und('C39', ['已有送达回执,异回执不覆盖']);
      c39.delivery = { receiptId, at, configHash: c39.configHash };
      c39.steps.push({ kind: 'delivery', at, receiptId,
        configHash: c39.configHash });
      c39.history.push({ sampleId: `delivery#${receiptId}`,
        kind: 'delivery', at, receiptId });
      book.append('C39|assistant', c39.history.slice(-1),
        { datasetId: 'C39|assistant' });
      // 送达后重读历史（分页/旧结论失效口径：history 步在 delivery 后）
      c39.steps.push({ kind: 'history', at,
        receiptIds: c39.history.filter(h => h.receiptId)
          .map(h => h.receiptId) });
      metaOf.set('C39|assistant', { id: 'C39', meta: {}, at });
      return rec('C39', { receiptId });
    },
    readC39(opts = {}) {
      if (!c39) return und('C39', ['ledger:C39无落账(历史不可用不显空)']);
      const saved = Boolean(c39.config);
      return produced('C39', 'assistant', {
        mode: saved ? 'config-save' : 'preview',
        historyAvailable: true,
        historyShownEmpty: c39.history.length === 0,
        deliveredClaimed: Boolean(c39.delivery
          && c39.delivery.configHash === c39.configHash),
        deliveryReceiptId: c39.delivery
          && c39.delivery.configHash === c39.configHash
          ? c39.delivery.receiptId : null,
        paginationChanged: false, configSaved: saved },
        c39.steps, opts);
    },

    // C26 档案账本：只读档案落账+完整性核对；capture/import 写动作
    // 本层不执行（显式触发/授权后仍归外部执行），如实 blocked。
    archiveC26(input = {}) {
      const code = code6(input.code), provider = str(input.provider);
      if (!code || !provider || !Array.isArray(input.rows)
          || payloadRejection(input))
        return und('C26', ['code六位/provider/rows']);
      const norm = [], missing = [];
      for (const [i, r] of input.rows.entries()) {
        if (!isObj(r) || simulatedMarker(r) || !str(r.id)
            || (r.code !== undefined && r.code !== code)
            || (r.close !== undefined && !(fin(r.close) && r.close > 0))
            || (r.day !== undefined && (!day10(r.day)
              || futureDay(day10(r.day), input.at))))
          missing.push(`rows[${i}].id/code(串股)/close>0/day(非未来)`);
        else norm.push({ sampleId: r.id, code,
          ...(fin(r.close) ? { close: r.close } : {}),
          ...(day10(r.day) ? { day: day10(r.day) } : {}) });
      }
      if (missing.length) return und('C26', missing);
      const prev = c26.get(code);
      if (prev && prev.provider !== provider)
        return und('C26', ['provider与已落账不一致']);
      const r = recordRows('C26', code, { code, provider },
        norm, input.at);
      if (r.state === 'recorded')
        c26.set(code, { code, provider, at: nowOf(input.at) });
      return r;
    },
    requestC26Write(input = {}) {
      const mode = str(input.mode);
      if (!['capture', 'import'].includes(mode))
        return und('C26', ['mode=capture|import']);
      return { id: 'C26', state: 'blocked', mode,
        missing: [...(input.explicitTrigger === true
            ? [] : ['explicitTrigger']),
          ...(input.authorized === true ? [] : ['authorized']),
          '采集/导入执行归外部授权通道,本层不执行写动作'],
        writeExecuted: false, ...BASE };
    },
    readC26(code, opts = {}) {
      const a = c26.get(code6(code));
      const rows = a ? rowsOf('C26', a.code) : null;
      if (!a || !rows) return und('C26', [`ledger:C26|${code}无落账`]);
      // impactChecked 由档案指纹复核派生：行集与 manifest 自洽才 true。
      const ev = denominatorEvidence(`C26|${a.code}`, rows,
        book.get(`C26|${a.code}`)?.revision ?? 0, a.at);
      return produced('C26', a.code, { code: a.code,
        provider: a.provider, mode: 'read-archive',
        impactChecked: ev.state === 'verified' },
        [{ kind: 'read-archive', at: a.at, code: a.code,
          provider: a.provider, writeExecuted: false }],
        { ...opts, code: a.code });
    },

    // 跨项对账（既有 crossCheck 真源）：以当前落账载荷联结。
    crossCheckSupplied(payloadById) {
      return crossCheck(payloadById);
    },
    coverage() {
      const supplied = INTERNAL_CLOSURE_IDS.filter(id =>
        [...metaOf.values()].some(m => m.id === id));
      return { ids: [...P1A17_IDS], total: 17,
        ledger7: ledger7.coverage(),
        closure10Supplied: supplied,
        closure10Missing: INTERNAL_CLOSURE_IDS
          .filter(id => !supplied.includes(id)),
        ...BASE,
        note: '供数落账≠真实回包/正式入口/签收；无落账回读undetermined' };
    },
  };
  return Object.freeze(api);
}

// ---- B1 P1-B9 对账供数仓 ----
export function createReconSupplyStore() {
  const book = createRowBook();
  const ctxOf = new Map(); // id -> ctx（阈值/窗口，调用方定版注入）
  const und = (id, missing, extra = {}) => ({ id,
    state: 'undetermined', missing, ...BASE, ...extra });

  function appendRows(id, rows, meta = {}) {
    if (!RECON_HEALTH9_IDS.includes(id))
      return und(id ?? null, ['B1编号(11.a/11.b/13.a/30.d/30.f/30.g/40.a/STR04/STR09)']);
    if (meta.ctx !== undefined && !isObj(meta.ctx))
      return und(id, ['ctx对象']);
    const prevCtx = ctxOf.get(id);
    if (prevCtx && meta.ctx && canon(prevCtx) !== canon(meta.ctx))
      return und(id, ['ctx与已落账不一致(阈值/窗口串版)']);
    const r = book.append(id, rows, {
      datasetId: meta.datasetId ?? `recon:${id}`,
      source: meta.source, window: meta.window,
      asOf: fin(meta.asOf) ? meta.asOf : undefined });
    if (r.state !== 'recorded') return und(id, r.missing);
    if (meta.ctx) ctxOf.set(id, clone(meta.ctx));
    return { id, state: 'recorded', added: r.added,
      idempotent: r.idempotent, revision: r.revision,
      rowCount: r.rowCount, ...BASE,
      denominator: denominatorEvidence(id, book.rows(id),
        r.revision, fin(meta.asOf) ? meta.asOf : null) };
  }

  // 导出组装：严格 manifest 随行签发；claimed 只透传调用方声称，
  // 不由本仓自算冒充外部声称（无 claimed 时复算 unclaimed 如实）。
  function exportRows(id, extra = {}) {
    const rows = book.rows(id), set = book.get(id);
    if (!rows?.length) return null;
    const built = buildSampleExport(rows, {
      datasetId: set.meta.datasetId ?? `recon:${id}`,
      source: set.meta.source ?? null,
      window: set.meta.window ?? null,
      exportRevision: set.revision,
      asOf: set.meta.asOf ?? null },
      { ...(extra.claimed !== undefined
          ? { claimed: extra.claimed } : {}),
        ctx: extra.ctx ?? ctxOf.get(id) ?? {} });
    return built.ok ? built.export : null;
  }
  // 直插既有双读 handler 的 loadRows(id,query,phase)：两次读同一
  // 落账快照；读间追加行集则 revision/指纹漂移被双读判停。
  const loadRows = async (id, query = {}) =>
    exportRows(id, { claimed: query.claimed, ctx: query.ctx });

  // 全链核对：双读一致 + 严格 manifest verified + 分母口径交叉：
  // manifest 分母=行集全集；复算分母按 basis 由行集派生核对。
  async function verify(id, opts = {}) {
    if (!RECON_HEALTH9_IDS.includes(id))
      return und(id ?? null, ['B1编号']);
    const first = exportRows(id, opts);
    if (!first) return { id, ok: false, state: 'unknown',
      reason: 'sample-export-missing(空仓不填零)', ...BASE };
    const second = exportRows(id, opts);
    const pair = verifyReadbackPair(id, first, second, {
      requireStrictManifest: true,
      expected: { datasetId: first.manifest.datasetId,
        exportRevision: first.manifest.exportRevision },
      ...(opts.manifestOpts ?? {}),
      thresholdOpts: opts.thresholdOpts });
    const rows = first.rows;
    const basis = RECON_DENOMINATOR_BASIS[id];
    // 从原行及生效的门槛独立取计数，不能拿复算返回的分母给自身背书。
    // 资格不满足的机会已知不可执行，达标但缺价量/触限的机会才是未知。
    const hits = basis === 'known-hits';
    const opportunities = basis === 'known-opportunities';
    const pool = hits ? rows.filter(r => r.hit === true)
      : basis === 'passed' ? rows.filter(r => r.passedFilter === true) : rows;
    const threshold = pair.thresholdConfig?.appliedValues?.maxParticipationPct
      ?? first.ctx?.maxParticipationPct;
    const unknownCount = !hits && !opportunities ? 0 : pool.filter(r => {
      if (opportunities && r.plannedAmount / r.avgDailyAmount * 100 > threshold)
        return false;
      return observedBuyFill(r, [], hits) === null;
    }).length;
    const basisCount = pool.length - unknownCount;
    const metrics = pair.computed?.metrics;
    const coverageMatches = hits
      ? metrics?.hitCount === pool.length && metrics?.unknownFillHitCount === unknownCount
        && metrics?.knownFillHitCount === basisCount
      : !opportunities || metrics?.totalCount === pool.length
        && metrics?.unknownCount === unknownCount && metrics?.knownCount === basisCount;
    const manifestDenominator = pair.manifestStrict?.denominator
      ?? null;
    const computedDenominator = pair.computed?.denominator ?? null;
    const denominatorChain = {
      basis, rowCount: rows.length, manifestDenominator,
      computedDenominator, basisCount, poolCount: pool.length, unknownCount, coverageMatches,
      manifestEqualsRows: manifestDenominator === rows.length,
      computedEqualsBasis: computedDenominator === basisCount && coverageMatches,
      fingerprints: first.manifest ? {
        sampleIdHash: first.manifest.sampleIdHash,
        denominatorIdHash: first.manifest.denominatorIdHash,
        contentHash: first.manifest.contentHash } : null };
    const chainOk = denominatorChain.manifestEqualsRows
      && denominatorChain.computedEqualsBasis;
    if (pair.ok === true && chainOk && unknownCount > 0 && basisCount === 0)
      return { ...pair, ok: false, state: 'unknown', reason: 'no-known-fill-observations',
        denominatorChain, ...BASE };
    return { ...pair, ok: pair.ok === true && chainOk,
      state: pair.ok === true && !chainOk
        ? 'denominator-chain-mismatch' : pair.state,
      denominatorChain, ...BASE };
  }
  // 声称值派生（供调用方对照，不自动注入导出防自证）：以当前行集
  // 复算 numerator/denominator/ratePct，标注 derived。
  function derivedClaimed(id) {
    const rows = book.rows(id);
    if (!rows?.length) return null;
    const r = recalcReconHealth9(id,
      { rows, ctx: ctxOf.get(id) ?? {} });
    return r.computed ? { denominator: r.computed.denominator,
      numerator: r.computed.numerator, ratePct: r.computed.ratePct,
      derived: true, recalcStatus: r.status } : null;
  }
  return Object.freeze({ ids: RECON_HEALTH9_IDS, appendRows,
    exportRows, loadRows, verify, derivedClaimed,
    rows: id => book.rows(id),
    coverage: () => ({ ids: [...RECON_HEALTH9_IDS], total: 9,
      supplied: RECON_HEALTH9_IDS.filter(id => book.rows(id)?.length),
      missing: RECON_HEALTH9_IDS.filter(id => !book.rows(id)?.length),
      ...BASE }) });
}

// ---- 26 条供数汇总（可转完整候选判定，不自报转完整）----
// 输入为已实跑结果：c1Results/b1Results 为 {id: read/verify 结果}。
// 候选条件（开发侧）：供数 produced/ok + 分母指纹 verified +
// 闭环 closed（C1）/双读一致（B1）；仍须真实回包/正式入口/中央
// 裁决/全量回归，故只标 candidate-pending-external，不转分布。
export function ledger26Report(input = {}) {
  // batch92:null 入参/c1/b1 此前解构与读编号抛错，降为空供数
  // 如实 not-supplied。
  const isObj26 = (v) => v && typeof v === 'object'
    && !Array.isArray(v);
  const c1 = isObj26(input?.c1) ? input.c1 : {};
  const b1 = isObj26(input?.b1) ? input.b1 : {};
  const items = [];
  for (const id of P1A17_IDS) {
    const r = c1[id] ?? null;
    const supplied = r?.state === 'produced'
      || r?.state === 'ready';
    // wave08:候选须分母指纹真 verified(直用 ledger7 未登记者
    // 不再凭 ledger produced 冒充)+闭环/落账证据齐备;最小
    // 伪造 {state,denominator} 不成候选。
    const denomOk = r?.denominator?.state === 'verified';
    const evidenceOk = r?.state === 'produced'
      ? r?.dispatch?.state === 'ready'
        && r?.dispatch?.closure?.closure === 'closed'
      : r?.ledger?.state === 'produced';
    items.push({ id, group: 'C1', supplied,
      denominatorVerified: Boolean(denomOk),
      state: r?.state ?? 'not-supplied',
      candidate: supplied && denomOk && evidenceOk
        ? 'candidate-pending-external' : 'not-candidate',
      blockers: supplied && denomOk && evidenceOk
        ? ['真实回包逐卡', '正式入口挂载', '中央裁决登记', '全量回归+CI']
        : ['账本供数未落账/分母指纹未验/闭环证据不齐'] });
  }
  for (const id of RECON_HEALTH9_IDS) {
    const r = b1[id] ?? null;
    const supplied = r?.ok === true;
    const denomOk = r?.manifestStrict?.state === 'verified'
      && r?.denominatorChain?.manifestEqualsRows === true
      && r?.denominatorChain?.computedEqualsBasis === true;
    items.push({ id, group: 'B1', supplied,
      denominatorVerified: Boolean(denomOk),
      state: r?.state ?? 'not-supplied',
      candidate: supplied && denomOk
        ? 'candidate-pending-external' : 'not-candidate',
      blockers: supplied && denomOk
        ? ['真实全集样本导出', '正式阈值定版', '正式入口集成',
          '中央裁决登记', '全量回归+CI']
        : ['对账行集未供数/样本不足/分母指纹未验'] });
  }
  const cand = items.filter(i => i.candidate
    === 'candidate-pending-external');
  return { total: 26, items,
    candidatePendingExternal: cand.map(i => i.id),
    candidateCount: cand.length,
    notCandidate: items.filter(i => i.candidate === 'not-candidate')
      .map(i => i.id),
    formallyAcceptedNew: 0, countsAsReal: false,
    note: '候选≠转完整：真实回包/全集导出/正式入口/中央裁决/'
      + '全量回归未齐前不转分布、不计签收' };
}

// ---- 08 持久化闭环（2026-12-19）：账本26 此前纯内存，重启全丢、
// C31 自称 persisted 实为 Map。本层按 p1b82 既有口径补日志持久化：
// 成功写操作（state=recorded）以方法+钉死时点的入参+收据入
// SHA-256 哈希链日志，落盘成功才报 persisted；重启读日志→验链→
// 逐条重放重建 C1/B1 状态并比对收据，损坏/篡改/重放不一致
// fail-closed 毒化，绝不静默清空。双实例同 storage 分歧（另一
// 实例已写/外部改动）写前拒绝覆盖。落盘失败毒化实例，须以存储
// 重建（重建状态=最后成功落盘点，未落盘写不冒充已持久）。
// 未注入适配器明示 memory-only，不冒充跨重启。敏感键入参拒绝
// 执行（不落盘也不先执行后丢弃）。countsAsReal 恒 false：本地
// 持久化不证明服务端账本/真实全集/正式入口。
export const LEDGER26_MUTATORS = Object.freeze({
  c1: Object.freeze(['recordLedger7', 'recordC37', 'recordReview09',
    'recordReview11', 'recordR20', 'recordReview12', 'recordReview13',
    'startC22', 'resultC22', 'cancelQueryC22', 'stoppedC22',
    'executeC31', 'previewC39', 'saveC39', 'deliverC39',
    'archiveC26']),
  recon: Object.freeze(['appendRows']),
});
// 入参含 at 语义的方法：缺省时钉死落账时点入日志，保证重放确定。
const LEDGER26_AT_PINNED = new Set(['recordC37', 'recordReview09',
  'recordReview11', 'recordR20', 'recordReview12', 'recordReview13',
  'startC22', 'resultC22', 'cancelQueryC22', 'stoppedC22',
  'executeC31', 'previewC39', 'saveC39', 'deliverC39', 'archiveC26']);
// 整键/后缀匹配：子串匹配会误杀 passedFilter（含 pass）等业务
// 字段，致 11.b 经持久化入口永远落不了账（08全链复跑实证）。
const isSecretKey = k => {
  const n = k.toLowerCase().replace(/[^a-z]/g, '');
  return ['password', 'passwd', 'token', 'secret', 'credential',
    'credentials', 'private', 'privatekey', 'apikey'].includes(n)
    || /(password|token|secret|apikey|privatekey)$/.test(n);
};
const hasSecretKey = v => Array.isArray(v) ? v.some(hasSecretKey)
  : isObj(v) ? Object.entries(v).some(([k, x]) =>
      isSecretKey(k) || hasSecretKey(x)) : false;

export function createLedger26MemoryStorage() {
  const m = new Map();
  return { getItem: k => m.has(k) ? m.get(k) : null,
    setItem: (k, v) => { m.set(k, String(v)); },
    removeItem: k => { m.delete(k); } };
}

export function createPersistentLedger26(rawOpts = {}) {
  const opts = isObj(rawOpts) ? rawOpts : {};
  const storage = opts.storage ?? null;
  const injected = storage && typeof storage.getItem === 'function'
    && typeof storage.setItem === 'function';
  if (storage && !injected)
    throw new Error('ledger26-storage-adapter-invalid');
  const store = injected ? storage : createLedger26MemoryStorage();
  const storageKey = (str(opts.storageKey)?.slice(0, 128))
    ?? 'fayo-ledger26-supply-v1';
  const maxEntries = Number.isSafeInteger(opts.maxEntries)
    && opts.maxEntries > 0 ? Math.min(opts.maxEntries, 50000) : 5000;
  const persistence = injected ? 'injected-storage' : 'memory-only';
  const c1 = createP1aSupplyLedger();
  const recon = createReconSupplyStore();
  const targets = { c1, recon };
  let journal = [], corrupt = null, poisoned = null, lastRaw = null;
  const PBASE = { isolated: true, countsAsReal: false,
    formallyAcceptedNew: 0, persistence,
    proof: 'local-persisted-isolated' };
  const reject = (id, error, extra = {}) => ({ id: id ?? null,
    state: 'rejected', ok: false, persisted: false, error,
    ...PBASE, ...extra });
  const fpOf = v => sha256Hex(canon(v));

  (function restore() {
    let raw;
    try { raw = store.getItem(storageKey); }
    catch { corrupt = 'storage-read-failed'; return; }
    lastRaw = raw ?? null;
    if (raw === null || raw === undefined || raw === '') return;
    let doc;
    try { doc = JSON.parse(raw); } catch {
      corrupt = 'journal-not-json'; return; }
    if (!isObj(doc) || doc.version !== 1
        || !Array.isArray(doc.entries)) {
      corrupt = 'journal-shape-invalid'; return; }
    let prevHash = 'genesis';
    for (const [i, e] of doc.entries.entries()) {
      const { hash, ...rest } = e ?? {};
      if (!isObj(e) || e.seq !== i + 1 || e.prevHash !== prevHash
          || fpOf(rest) !== hash
          || !LEDGER26_MUTATORS[e.target]?.includes(e.method)
          || !Array.isArray(e.args)) {
        corrupt = `journal-chain-invalid:${i + 1}`; return; }
      const got = targets[e.target][e.method](...clone(e.args));
      if (got?.state !== 'recorded'
          || canon(clone(got)) !== canon(clone(e.receipt))) {
        corrupt = `journal-replay-mismatch:${e.seq}`; return; }
      prevHash = hash;
      journal.push(e);
    }
  })();

  const diverged = () => {
    try { return (store.getItem(storageKey) ?? null) !== lastRaw; }
    catch { return true; }
  };
  function guard(id) {
    if (corrupt) return reject(id, 'ledger26-journal-corrupt',
      { corruptReason: corrupt });
    if (poisoned) return reject(id,
      'persistence-failed-instance-poisoned',
      { reason: '落盘失败/分歧后实例已毒化，须以存储重建实例' });
    if (diverged()) {
      poisoned = 'journal-diverged-external-write';
      return reject(id, 'ledger26-journal-diverged',
        { reason: '存储已被另一实例/外部改动，拒绝覆盖丢账' });
    }
    return null;
  }
  function mutate(target, method, args) {
    const id = target === 'recon' ? args[0] ?? null
      : method === 'recordLedger7' ? args[0] ?? null : null;
    const blocked = guard(id);
    if (blocked) return blocked;
    if (hasSecretKey(args))
      return reject(id, 'ledger26-secret-field-refused',
        { reason: '敏感字段不执行不落盘' });
    if (journal.length >= maxEntries)
      return reject(id, 'ledger26-journal-full',
        { reason: '日志已达上限，拒绝无界增长' });
    const pinned = clone(args);
    if (LEDGER26_AT_PINNED.has(method) && isObj(pinned[0])
        && !fin(pinned[0].at)) pinned[0].at = Date.now();
    const receipt = targets[target][method](...clone(pinned));
    if (receipt?.state !== 'recorded')
      return { ...receipt, persisted: false, persistence };
    const entry = { seq: journal.length + 1, target, method,
      args: pinned, receipt: clone(receipt),
      prevHash: journal.length
        ? journal[journal.length - 1].hash : 'genesis' };
    entry.hash = fpOf(entry);
    journal.push(entry);
    try {
      const raw = JSON.stringify({ version: 1, entries: journal });
      store.setItem(storageKey, raw);
      lastRaw = raw;
    } catch {
      journal.pop();
      poisoned = 'storage-write-failed';
      return reject(receipt.id ?? id, 'persistence-write-failed',
        { reason: '写已在内存生效但未落盘，实例毒化；'
          + '以存储重建后该写不存在，不冒充已持久' });
    }
    return { ...receipt, persisted: true, persistence,
      journalSeq: entry.seq, journalHash: entry.hash };
  }
  const wrap = target => {
    const src = targets[target], out = {};
    for (const [k, v] of Object.entries(src)) {
      if (k === 'ledger7') continue; // 原始实例直写绕日志，不外露
      if (k === 'ledger7Read') {
        // 只读门面同样过 corrupt/poisoned/diverged 守卫：日志
        // 损坏时回读不冒充 produced（fail-closed 同口径）。
        const facade = {};
        for (const [rk, rv] of Object.entries(v))
          facade[rk] = typeof rv !== 'function' ? rv
            : (...args) => {
                const blocked = guard(null);
                return blocked ?? rv(...args);
              };
        out[k] = Object.freeze(facade);
        continue;
      }
      out[k] = typeof v !== 'function' ? v
        : LEDGER26_MUTATORS[target].includes(k)
          ? (...args) => mutate(target, k, args)
          : (...args) => {
              const blocked = guard(null);
              return blocked ?? v(...args);
            };
    }
    return Object.freeze(out);
  };
  return Object.freeze({
    c1: wrap('c1'), recon: wrap('recon'),
    status: () => ({ ...PBASE, storageKey,
      state: corrupt ? 'corrupt' : poisoned ? 'poisoned' : 'ready',
      corruptReason: corrupt, poisonedReason: poisoned,
      journalEntries: journal.length, maxEntries,
      journalHead: journal.length
        ? journal[journal.length - 1].hash : null }),
  });
}

// ---- 08再下一波：账本26解锁清单（主工程交接格式，机器可读）----
// 逐项：登记路由（C1 取 p1aSourceRouteFor 单一真源，null=未登记
// 须主工程登记路由或直供载荷；B1 为 loadRows 注入+回读路由）/
// 分母口径与三指纹要求 / 阈值（正式值未定版者明示待主工程定版，
// 本层不自定）/ 样本导出字段 / 本地落账入口。真实回包按此供数
// 落账复跑即可逐项转候选；清单本身不证明真实供数已到。
const FP26 = 'manifest三指纹(sampleIdHash/denominatorIdHash/'
  + 'contentHash)+rowCount/denominator/excludedCount/'
  + 'duplicateCount+datasetId/source/window/exportRevision/asOf；'
  + '排除行须inDenominator=false+exclusionReason，禁静默缩分母；'
  + '行集变更旧manifest必mismatch停显';
const B1_COMMON = ['sampleId', 'source', 'firstKnownAt(epoch ms)',
  'decisionAt(epoch ms,>=firstKnownAt)'];
const h26 = (id, group, entry, denominatorBasis, threshold,
  sampleExport, extra = {}) => Object.freeze({ id, group,
  route: group === 'C1' ? p1aSourceRouteFor(id)
    : `/api/research/recon-health-readback?id=${id}`,
  routeStatus: group === 'B1' ? 'loadRows注入(主工程供全集导出)'
    : p1aSourceRouteFor(id) ? '已登记'
      : '未登记:主工程登记路由或直供载荷/账本证据',
  entry, denominatorBasis, fingerprint: FP26, threshold,
  sampleExport: Object.freeze(sampleExport),
  unlock: '真实回包/全集导出按sampleExport供数→entry落账→'
    + '分母指纹verified+闭环/双读一致→candidate-pending-external'
    + '→中央裁决+全量回归后才可转完整',
  countsAsReal: false, ...extra });
export const LEDGER26_HANDOFF = Object.freeze([
  h26('C03', 'C1', 'c1.recordLedger7(C03)', '七池路由行集(每池1行)',
    '无正式阈值;七池route/state/denominator齐备判定',
    ['day', 'pools[].route(七池)', 'pools[].state',
      'pools[].denominator', 'pools[].codes[]']),
  h26('EV09', 'C1', 'c1.recordLedger7(EV09)', 'poolId|day单行',
    '无正式阈值;学习档案时点不得未来',
    ['poolId', 'day', 'modelVersion', 'learningProfileDay']),
  h26('EV10', 'C1', 'c1.recordLedger7(EV10)', 'inputCodes全集',
    '无正式阈值;kept+invalidated须与input对账',
    ['day', 'inputCodes[]', 'keptCodes[]', 'invalidatedCodes[]']),
  h26('C04', 'C1', 'c1.recordLedger7(C04)', 'code|auctionDay单行',
    '无正式阈值;冻结信号哈希/时点须齐',
    ['code', 'auctionDay', 'frozenSignal{signal,hash,frozenAt}',
      'tradingDays[]']),
  h26('R14', 'C1', 'c1.recordLedger7(R14)', '运行日志行集(去重)',
    '无正式阈值;通知日志不冒充运行日志',
    ['runId', 'startedAt', 'lines[].at', 'lines[].level',
      'lines[].text']),
  h26('R15', 'C1', 'c1.recordLedger7(R15)', 'strategyId单行+显式denominator',
    '策略params.threshold由主工程定版(本层不自定);scannedCount<=denominator',
    ['strategyId', 'params{}', 'scanning', 'lastScanAt',
      'scannedCount', 'denominator']),
  h26('R18', 'C1', 'c1.recordLedger7(R18)', '当日信号集',
    '无正式阈值;hit三态(true/false/null未判定)',
    ['day', 'signals[].id', 'signals[].code', 'signals[].hit']),
  h26('C22', 'C1', 'c1.startC22→resultC22→stoppedC22',
    '回测结果行集', '无正式阈值;取消≠停止,停止须status=stopped回读',
    ['taskId', 'startedAt', 'rows[].id', 'rows[].returnPct',
      'stoppedAt', 'status']),
  h26('C31', 'C1', 'c1.executeC31(confirmed)', '每次写入1行(key#n)',
    '无正式阈值;未确认不写,写后回读摘要须一致',
    ['key', 'content', 'confirmed=true', 'at']),
  h26('C37', 'C1', 'c1.recordC37', '批次逐股行集(同批同股禁双计)',
    '无正式阈值;arrived仅selected可true,账本日非未来',
    ['decisionId', 'batchId', 'version', 'day', 'rows[].code',
      'rows[].outcome', 'rows[].arrived']),
  h26('C39', 'C1', 'c1.previewC39→saveC39→deliverC39',
    '保存/送达历史行集', '无正式阈值;预览须绑configHash,送达回执绑配置不覆盖',
    ['config', 'receiptId(真实送达回执)', 'at']),
  h26('REVIEW09', 'C1', 'c1.recordReview09', '批次逐股行集',
    '无正式阈值;hit仅selected可true',
    ['day', 'batchId', 'rows[].code', 'rows[].selected',
      'rows[].hit']),
  h26('REVIEW11', 'C1', 'c1.recordReview11', 'strategyId|day样本行集',
    '样本量门槛待主工程定版;win与returnPct符号须一致',
    ['day', 'strategyId', 'rows[].id', 'rows[].win|returnPct']),
  h26('REVIEW13', 'C1', 'c1.recordReview13', '档案行集',
    '无正式阈值;archiveDay非未来',
    ['day', 'archiveDay', 'source', 'archiveId', 'rows[].id',
      'rows[].code']),
  h26('R20', 'C1', 'c1.recordR20', '逐样本行集(按strategy派生排行)',
    '排行/样本量门槛待主工程定版;样本日非未来',
    ['rows[].id', 'rows[].strategyId', 'rows[].returnPct',
      'rows[].day']),
  h26('REVIEW12', 'C1', 'c1.recordReview12', '明日计划行集',
    'watch score门槛待主工程定版;day<planDay,空watch须明示noWatch',
    ['day', 'planDay', 'planSource', 'rows[].code',
      'rows[].watch', 'rows[].score', 'noWatch?']),
  h26('C26', 'C1', 'c1.archiveC26(capture/import另需授权)',
    'code档案行集', '无正式阈值;close>0,行日非未来,同股不串',
    ['code', 'provider', 'rows[].id', 'rows[].day',
      'rows[].close']),
  h26('11.a', 'B1', 'recon.appendRows(11.a)', RECON_DENOMINATOR_BASIS['11.a'],
    'ctx.panicThresholdPct<0+ctx.tradeDate+ctx.minSamples(默认30)待主工程定版',
    [...B1_COMMON, 'code', 'tradeDate', 'sector', 'selected',
      'returnPct|buyPrice+sellPrice']),
  h26('11.b', 'B1', 'recon.appendRows(11.b)', RECON_DENOMINATOR_BASIS['11.b'],
    'ctx.minSamples(默认30,分母=passed集)待主工程定版;单策略exposure合计<=100%',
    [...B1_COMMON, 'strategy', 'code', 'passedFilter', 'wrongPick',
      'exposurePct']),
  h26('13.a', 'B1', 'recon.appendRows(13.a)', RECON_DENOMINATOR_BASIS['13.a'],
    'ctx.tradeDate;千股涨停=limitUpCount>=1000(描述口径非正式阈值)',
    [...B1_COMMON, 'code', 'tradeDate', 'atLimitUp', 'hit',
      'price/limitUp/limitDown/volume或独立fillable回执']),
  h26('30.d', 'B1', 'recon.appendRows(30.d)', RECON_DENOMINATOR_BASIS['30.d'],
    '无正式阈值;recoverDate>=troughDate',
    [...B1_COMMON, 'sector', 'troughDate', 'recovered',
      'recoverDate?', 'drawdownPct?']),
  h26('30.f', 'B1', 'recon.appendRows(30.f)', RECON_DENOMINATOR_BASIS['30.f'],
    '无正式阈值;仅isCore=true入分母',
    [...B1_COMMON, 'code', 'isCore=true', 'troughDate',
      'recovered', 'recoverDate?']),
  h26('30.g', 'B1', 'recon.appendRows(30.g)', RECON_DENOMINATOR_BASIS['30.g'],
    '无正式阈值;recoverDate>=troughDate',
    [...B1_COMMON, 'strategy', 'troughDate', 'recovered',
      'recoverDate?']),
  h26('40.a', 'B1', 'recon.appendRows(40.a)', RECON_DENOMINATOR_BASIS['40.a'],
    'ctx.maxParticipationPct∈(0,100]+ctx.minSamples(默认30)待主工程定版',
    [...B1_COMMON, 'code', 'plannedAmount', 'avgDailyAmount',
      'floatMarketCap?', 'price/limitUp/limitDown/volume（缺失则成交性未知）']),
  h26('STR04', 'B1', 'recon.appendRows(STR04)', RECON_DENOMINATOR_BASIS.STR04,
    'ctx.minSamples(默认30/层)+regime>=2待主工程定版',
    [...B1_COMMON, 'regime', 'returnPct|buyPrice+sellPrice']),
  h26('STR09', 'B1', 'recon.appendRows(STR09)', RECON_DENOMINATOR_BASIS.STR09,
    'ctx.asOfDay(当时名册时点);退市/停牌不得排除出研究',
    [...B1_COMMON, 'code', 'rosterStatus', 'includedInStudy',
      'listedDate?', 'delistDate?']),
]);
export function ledger26Handoff() {
  return { total: LEDGER26_HANDOFF.length, items: LEDGER26_HANDOFF,
    unregisteredRoutes: LEDGER26_HANDOFF
      .filter(i => i.route === null).map(i => i.id),
    commonExport: 'B1每行另须sampleId/source/firstKnownAt/'
      + 'decisionAt;claimed对照容差0.011;单批rows<=50000须分片;'
      + 'meta{datasetId,source,window,asOf,ctx}串版拒绝',
    countsAsReal: false, formallyAcceptedNew: 0,
    note: '解锁清单≠已解锁:真实回包/全集/正式阈值未到前26条'
      + '不转完整、不计签收' };
}
