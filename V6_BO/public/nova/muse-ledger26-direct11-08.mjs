// 08再下一波：账本26 中 11 条未登记路由的宿主直供形状预埋
// （2026-12-19，本地源草稿 PR #1149，未推送/未合并/未部署）。
// 背景：EV09/EV10/R14/R15/R18/REVIEW09/REVIEW11/REVIEW13/R20/
// REVIEW12/C26 在 p1aSourceRouteFor 无登记路由，路由表注入
// （{ '/api/...': 回包 }）无从解包（p1a-closeout 如实 missing
// 'sourceRoute:未登记路由'）。主工程若不登记路由、改走宿主直供
// 载荷，此前没有形状契约可对：供什么字段、缺什么、落哪个入口
// 全靠口头。本模块预埋直供形状：
//  1) DIRECT11_SHAPES：逐条必填/可选字段与类型，denominator/
//     threshold/sampleExport/entry 直接取 LEDGER26_HANDOFF 单一
//     真源，不另抄一份防漂移；
//  2) validateDirect11：直供载荷预检，缺字段逐项列 missing、
//     有字段但形状/约束不对列 invalid，绝不补默认值/借旧日/
//     减法补齐；信封拒绝（payloadRejection）与模拟标记
//     （simulatedMarker）同既有判定真源口径；
//  3) supplyDirect11：宿主以 { EV09: {...}, ... } 直供 map 供数，
//     仅 ready 条目调用既有 c1 落账入口（recordLedger7 /
//     recordReview* / recordR20 / archiveC26），missing/invalid
//     条目不调用、不落账、不造数；路由表键（/api/...）对这
//     11 条一律忽略并列明，不拿别的路由回包冒充。
// 权限边界：本模块不自建账本、不绕写门。调用方须传入正式入口
// ledger26Supply() 的 c1 面（edit 会话门控，见 muse-live-entry
// writeGate='edit-session-only'）；传入什么面就用什么面，未供给
// c1 如实 missing。形状预检通过≠真实供数已到≠转完整：
// countsAsReal 恒 false、formallyAcceptedNew 恒 0，真实回包/
// 全集导出/正式阈值/中央裁决仍在外部。
import { payloadRejection, simulatedMarker }
  from './muse-wiring-state.mjs';
import { LEDGER26_HANDOFF }
  from './muse-p1a-p1b-ledger26-supply.mjs';

export const DIRECT11_IDS = Object.freeze([
  'EV09', 'EV10', 'R14', 'R15', 'R18', 'REVIEW09', 'REVIEW11',
  'REVIEW13', 'R20', 'REVIEW12', 'C26']);

// 直供落账方法（既有 c1 入口，不新增第二套落账逻辑）。
const METHOD = Object.freeze({
  EV09: 'recordLedger7', EV10: 'recordLedger7',
  R14: 'recordLedger7', R15: 'recordLedger7',
  R18: 'recordLedger7', REVIEW09: 'recordReview09',
  REVIEW11: 'recordReview11', REVIEW13: 'recordReview13',
  R20: 'recordR20', REVIEW12: 'recordReview12',
  C26: 'archiveC26' });

// 必填字段形状（path=宿主直供载荷字段路径，type=类型口径）。
// 与各 record* 落账校验对齐且不宽于交接清单 sampleExport：
// 交接清单列明而 record 允许省略者（REVIEW09.batchId、
// C26 rows[].day/close、REVIEW12 watch 行 score）在此按清单
// 必填——缺供报 missing，不以 day 冒充 batchId 等方式造数。
const F = (path, type) => Object.freeze({ path, type });
const REQUIRED = Object.freeze({
  EV09: [F('poolId', '13|14（可带 POOL 前缀）'),
    F('day', '日期 yyyy-mm-dd|yyyymmdd'),
    F('modelVersion', '非空字符串'),
    F('learningProfileDay', '日期且<=day')],
  EV10: [F('day', '日期'),
    F('inputCodes', '六位代码数组（非空、去重）'),
    F('keptCodes', '六位代码数组（去重）'),
    F('invalidatedCodes', '六位代码数组（去重）')],
  R14: [F('runId', '非空字符串'),
    F('startedAt', 'epoch ms'),
    F('lines', '非空数组'),
    F('lines[].at', 'epoch ms 且单调不减、>=startedAt'),
    F('lines[].level', '非空字符串'),
    F('lines[].text', '非空字符串')],
  R15: [F('strategyId', '非空字符串'),
    F('params', '对象（标量值、非敏感键；threshold 待主工程定版）'),
    F('scanning', '布尔'),
    F('lastScanAt', 'epoch ms'),
    F('scannedCount', '非负整数'),
    F('denominator', '非负整数且>=scannedCount（显式分母）')],
  R18: [F('day', '日期'),
    F('signals', '数组（空集=显式零信号日，须宿主明示）'),
    F('signals[].id', '非空字符串（同日唯一）'),
    F('signals[].code', '六位代码'),
    F('signals[].hit', 'true|false|null（null=未判定，不计未命中）')],
  REVIEW09: [F('day', '日期'), F('batchId', '非空字符串'),
    F('rows', '非空数组'),
    F('rows[].code', '六位代码（同批同股只一行）'),
    F('rows[].selected', '布尔'),
    F('rows[].hit', '布尔且 hit 仅 selected 可 true')],
  REVIEW11: [F('day', '日期'), F('strategyId', '非空字符串'),
    F('rows', '非空数组'),
    F('rows[].id', '非空字符串（唯一）'),
    F('rows[].win|returnPct', 'win 布尔或 returnPct 有限数，'
      + '两者同给须符号一致')],
  REVIEW13: [F('day', '日期'),
    F('archiveDay', '日期且<=day'),
    F('source', '非空字符串'), F('archiveId', '非空字符串'),
    F('rows', '非空数组'),
    F('rows[].id', '非空字符串（唯一）'),
    F('rows[].code', '六位代码')],
  R20: [F('rows', '非空数组'),
    F('rows[].id', '非空字符串（唯一）'),
    F('rows[].strategyId', '非空字符串'),
    F('rows[].returnPct', '有限数'),
    F('rows[].day', '日期（样本日）')],
  REVIEW12: [F('day', '日期'),
    F('planDay', '日期且>day'),
    F('planSource', '非空字符串'),
    F('rows', '非空数组'),
    F('rows[].code', '六位代码'),
    F('rows[].watch', '布尔'),
    F('rows[].score', 'watch 行必填有限数（门槛待主工程定版）')],
  C26: [F('code', '六位代码'), F('provider', '非空字符串'),
    F('rows', '非空数组'),
    F('rows[].id', '非空字符串（唯一）'),
    F('rows[].day', '日期'),
    F('rows[].close', '有限数且>0')],
});
const OPTIONAL = Object.freeze({
  EV09: [], EV10: [],
  R14: [F('source/kind', '不得为 push-log/pushLog（通知日志不冒充）')],
  R15: [], R18: [],
  REVIEW09: [F('rows[].id', '行身份，缺省以 code 为行键')],
  REVIEW11: [],
  REVIEW13: [F('rows[].returnPct', '有限数')],
  R20: [],
  REVIEW12: [F('noWatch', '无 watch 行时须明示 true；有 watch 行不得 true'),
    F('rows[].score', '非 watch 行可选有限数')],
  C26: [F('rows[].code', '给则须与顶层 code 一致（防串股）')],
});

const handoffOf = id => LEDGER26_HANDOFF.find(i => i.id === id);
export const DIRECT11_SHAPES = Object.freeze(DIRECT11_IDS.map(id => {
  const h = handoffOf(id);
  return Object.freeze({
    id, hostKey: id, route: null,
    routeStatus: h?.routeStatus
      ?? '未登记:主工程登记路由或直供载荷/账本证据',
    method: METHOD[id], entry: h?.entry ?? null,
    denominatorBasis: h?.denominatorBasis ?? null,
    threshold: h?.threshold ?? null,
    sampleExport: h?.sampleExport ?? Object.freeze([]),
    required: REQUIRED[id], optional: OPTIONAL[id],
    countsAsReal: false, formallyAcceptedNew: 0 });
}));
export function direct11Shapes() {
  return { total: DIRECT11_SHAPES.length, items: DIRECT11_SHAPES,
    hostSupplyShape: '{ EV09: {...}, EV10: {...}, ... } 按编号直供；'
      + '缺条目/缺字段逐项 missing，不造数；路由表键对这11条无效',
    countsAsReal: false, formallyAcceptedNew: 0,
    note: '形状预埋≠真实供数已到：真实回包/全集/正式阈值未到前'
      + '11条不转完整、不计签收' };
}

// ---- 校验工具（与 ledger26-supply 同口径的日期/代码/时点）----
const isObj = v => v !== null && typeof v === 'object'
  && !Array.isArray(v);
const get = (o, k) => { try { return isObj(o) ? o[k] : undefined; }
  catch { return undefined; } };
const str = v => typeof v === 'string' && v.trim() ? v.trim() : null;
const fin = v => typeof v === 'number' && Number.isFinite(v);
const int = v => Number.isSafeInteger(v) && v >= 0;
const code6 = v => typeof v === 'string' && /^\d{6}$/.test(v) ? v : null;
const day10 = v => {
  const s = str(v)?.replace(/^(\d{4})(\d{2})(\d{2})$/, '$1-$2-$3');
  if (!s || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const dt = new Date(`${s}T00:00:00Z`);
  return Number.isFinite(dt.getTime())
    && dt.toISOString().slice(0, 10) === s ? s : null;
};
const dayOfAt = at => fin(at) && at > 0
  ? new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai',
      year: 'numeric', month: '2-digit', day: '2-digit' })
      .format(new Date(at)) : null;
const SECRET_KEY = new RegExp('^(password|passwd|pwd|token|secret|'
  + 'credential|private|api[-_]?key|access[-_]?key)$', 'i');
const BASE = { isolated: true, countsAsReal: false,
  formallyAcceptedNew: 0 };

// 逐字段核查器：absent→missing，present 但不对→invalid。
function checker(payload, at) {
  const missing = [], invalid = [], warnings = [];
  const anchorDay = dayOfAt(at);
  const absent = v => v === undefined || v === null;
  return {
    missing, invalid, warnings,
    reqStr(o, k, path = k) {
      const v = get(o, k);
      if (absent(v)) missing.push(path);
      else if (!str(v)) invalid.push(path);
      return str(v);
    },
    reqDay(o, k, { future = true, path = k } = {}) {
      const v = get(o, k);
      if (absent(v)) { missing.push(path); return null; }
      const d = day10(v);
      if (!d) invalid.push(path);
      else if (future && anchorDay && d > anchorDay)
        invalid.push(`${path}(未来日)`);
      return d;
    },
    reqEpoch(o, k, path = k) {
      const v = get(o, k);
      if (absent(v)) missing.push(path);
      else if (!fin(v) || v <= 0) invalid.push(path);
      return fin(v) && v > 0 ? v : null;
    },
    reqBool(o, k, path = k) {
      const v = get(o, k);
      if (absent(v)) missing.push(path);
      else if (typeof v !== 'boolean') invalid.push(path);
      return typeof v === 'boolean' ? v : null;
    },
    reqInt(o, k, path = k) {
      const v = get(o, k);
      if (absent(v)) missing.push(path);
      else if (!int(v)) invalid.push(path);
      return int(v) ? v : null;
    },
    reqRows(o, k = 'rows', { allowEmpty = false } = {}) {
      const v = get(o, k);
      if (absent(v)) { missing.push(k); return null; }
      if (!Array.isArray(v) || (!allowEmpty && !v.length)) {
        invalid.push(`${k}(须${allowEmpty ? '' : '非空'}数组)`);
        return null;
      }
      return v;
    },
    codeArr(o, k) {
      const v = get(o, k);
      if (absent(v)) { missing.push(k); return null; }
      if (!Array.isArray(v)
          || v.some(c => !code6(c))
          || new Set(v).size !== v.length) {
        invalid.push(`${k}(六位/去重代码集)`); return null;
      }
      return v;
    },
    dupCheck(values, path) {
      const seen = new Set();
      for (const v of values) {
        if (v && seen.has(v)) invalid.push(`${path}(重复:${v})`);
        if (v) seen.add(v);
      }
    },
  };
}

const VALIDATE = {
  EV09(p, c) {
    const poolRaw = get(p, 'poolId');
    const poolNo = str(poolRaw)?.replace(/^POOL/i, '').padStart(2, '0');
    if (poolRaw === undefined || poolRaw === null)
      c.missing.push('poolId');
    else if (!['13', '14'].includes(poolNo)) c.invalid.push('poolId(13|14)');
    const day = c.reqDay(p, 'day');
    c.reqStr(p, 'modelVersion');
    const profile = c.reqDay(p, 'learningProfileDay', { future: false });
    if (day && profile && profile > day)
      c.invalid.push('learningProfileDay(>day,未来档案)');
  },
  EV10(p, c) {
    c.reqDay(p, 'day');
    const input = c.codeArr(p, 'inputCodes');
    const kept = c.codeArr(p, 'keptCodes');
    const inv = c.codeArr(p, 'invalidatedCodes');
    if (input && !input.length) c.invalid.push('inputCodes(空集)');
    if (input && kept && inv) {
      const keptSet = new Set(kept), invSet = new Set(inv);
      if (kept.some(x => invSet.has(x)))
        c.invalid.push('keptCodes∩invalidatedCodes');
      const unaccounted = input.filter(x => !keptSet.has(x)
        && !invSet.has(x));
      const extra = [...keptSet, ...invSet]
        .filter(x => !input.includes(x));
      if (unaccounted.length)
        c.invalid.push(`kept∪invalidated≠input(未交代${unaccounted.length}只)`);
      if (extra.length)
        c.invalid.push(`kept/invalidated含input外代码${extra.length}只`);
    }
  },
  R14(p, c) {
    c.reqStr(p, 'runId');
    const startedAt = c.reqEpoch(p, 'startedAt');
    if (get(p, 'source') === 'push-log' || get(p, 'kind') === 'pushLog')
      c.invalid.push('source/kind(通知日志不冒充运行日志)');
    const lines = c.reqRows(p, 'lines');
    let lastAt = startedAt;
    lines?.forEach((l, i) => {
      if (!isObj(l)) { c.invalid.push(`lines[${i}]`); return; }
      const at = c.reqEpoch(l, 'at', `lines[${i}].at`);
      c.reqStr(l, 'level', `lines[${i}].level`);
      c.reqStr(l, 'text', `lines[${i}].text`);
      if (Object.keys(l).some(k => SECRET_KEY.test(k)))
        c.invalid.push(`lines[${i}](敏感键禁止落账)`);
      if (at && lastAt && at < lastAt)
        c.invalid.push(`lines[${i}].at(时点非单调)`);
      if (at) lastAt = Math.max(lastAt ?? at, at);
    });
  },
  R15(p, c) {
    c.reqStr(p, 'strategyId');
    const params = get(p, 'params');
    if (params === undefined || params === null) c.missing.push('params');
    else if (!isObj(params)) c.invalid.push('params(对象)');
    else {
      for (const [k, v] of Object.entries(params)) {
        if (SECRET_KEY.test(k)) c.invalid.push(`params.${k}(敏感键)`);
        else if (v !== null && typeof v === 'object')
          c.invalid.push(`params.${k}(只收标量)`);
      }
      if (!('threshold' in params))
        c.warnings.push('params.threshold未供给(正式值待主工程定版,本层不自定)');
    }
    c.reqBool(p, 'scanning');
    c.reqEpoch(p, 'lastScanAt');
    const scanned = c.reqInt(p, 'scannedCount');
    const denominator = c.reqInt(p, 'denominator');
    if (scanned !== null && denominator !== null
        && scanned > denominator)
      c.invalid.push('scannedCount>denominator');
  },
  R18(p, c) {
    c.reqDay(p, 'day');
    const signals = c.reqRows(p, 'signals', { allowEmpty: true });
    if (signals && !signals.length)
      c.warnings.push('signals空集=显式零信号日(命中率未判定,不报0%)');
    const ids = [];
    let undetermined = 0;
    signals?.forEach((s, i) => {
      if (!isObj(s)) { c.invalid.push(`signals[${i}]`); return; }
      ids.push(c.reqStr(s, 'id', `signals[${i}].id`));
      const code = get(s, 'code');
      if (code === undefined || code === null)
        c.missing.push(`signals[${i}].code`);
      else if (!code6(code)) c.invalid.push(`signals[${i}].code(六位)`);
      const hit = get(s, 'hit');
      if (hit === undefined) c.missing.push(`signals[${i}].hit`);
      else if (!(hit === true || hit === false || hit === null))
        c.invalid.push(`signals[${i}].hit(true|false|null)`);
      else if (hit === null) undetermined++;
    });
    c.dupCheck(ids, 'signals[].id');
    if (undetermined)
      c.warnings.push(`hit未判定${undetermined}条(整日回读undetermined)`);
  },
  REVIEW09(p, c) {
    c.reqDay(p, 'day');
    c.reqStr(p, 'batchId');
    const rows = c.reqRows(p, 'rows');
    const codes = [];
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      const code = get(r, 'code');
      if (code === undefined || code === null)
        c.missing.push(`rows[${i}].code`);
      else if (!code6(code)) c.invalid.push(`rows[${i}].code(六位)`);
      else codes.push(code);
      const selected = c.reqBool(r, 'selected', `rows[${i}].selected`);
      const hit = c.reqBool(r, 'hit', `rows[${i}].hit`);
      if (hit === true && selected === false)
        c.invalid.push(`rows[${i}].hit(未selected不得hit)`);
    });
    c.dupCheck(codes, 'rows[].code(同批同股)');
  },
  REVIEW11(p, c) {
    c.reqDay(p, 'day');
    c.reqStr(p, 'strategyId');
    const rows = c.reqRows(p, 'rows');
    const ids = [];
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      ids.push(c.reqStr(r, 'id', `rows[${i}].id`));
      const win = get(r, 'win'), ret = get(r, 'returnPct');
      if (win === undefined && ret === undefined)
        c.missing.push(`rows[${i}].win|returnPct`);
      else {
        if (win !== undefined && typeof win !== 'boolean')
          c.invalid.push(`rows[${i}].win(布尔)`);
        if (ret !== undefined && !fin(ret))
          c.invalid.push(`rows[${i}].returnPct(有限数)`);
        if (typeof win === 'boolean' && fin(ret)
            && win !== (ret > 0))
          c.invalid.push(`rows[${i}].win与returnPct符号不一致`);
      }
    });
    c.dupCheck(ids, 'rows[].id');
    c.warnings.push('样本量门槛待主工程定版(形状不自定门槛)');
  },
  REVIEW13(p, c) {
    const day = c.reqDay(p, 'day');
    const archiveDay = c.reqDay(p, 'archiveDay', { future: false });
    if (day && archiveDay && archiveDay > day)
      c.invalid.push('archiveDay(>day,未来档案)');
    c.reqStr(p, 'source');
    c.reqStr(p, 'archiveId');
    const rows = c.reqRows(p, 'rows');
    const ids = [];
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      ids.push(c.reqStr(r, 'id', `rows[${i}].id`));
      const code = get(r, 'code');
      if (code === undefined || code === null)
        c.missing.push(`rows[${i}].code`);
      else if (!code6(code)) c.invalid.push(`rows[${i}].code(六位)`);
      const ret = get(r, 'returnPct');
      if (ret !== undefined && !fin(ret))
        c.invalid.push(`rows[${i}].returnPct(有限数)`);
    });
    c.dupCheck(ids, 'rows[].id');
  },
  R20(p, c) {
    const rows = c.reqRows(p, 'rows');
    const ids = [];
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      ids.push(c.reqStr(r, 'id', `rows[${i}].id`));
      c.reqStr(r, 'strategyId', `rows[${i}].strategyId`);
      const ret = get(r, 'returnPct');
      if (ret === undefined || ret === null)
        c.missing.push(`rows[${i}].returnPct`);
      else if (!fin(ret)) c.invalid.push(`rows[${i}].returnPct(有限数)`);
      c.reqDay(r, 'day', { path: `rows[${i}].day` });
    });
    c.dupCheck(ids, 'rows[].id');
    c.warnings.push('排行/样本量门槛待主工程定版(形状不自定门槛)');
  },
  REVIEW12(p, c) {
    const day = c.reqDay(p, 'day');
    const planDay = c.reqDay(p, 'planDay', { future: false });
    if (day && planDay && planDay <= day)
      c.invalid.push('planDay(须>day)');
    c.reqStr(p, 'planSource');
    const rows = c.reqRows(p, 'rows');
    const codes = [];
    let watchCount = 0;
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      const code = get(r, 'code');
      if (code === undefined || code === null)
        c.missing.push(`rows[${i}].code`);
      else if (!code6(code)) c.invalid.push(`rows[${i}].code(六位)`);
      else codes.push(code);
      const watch = c.reqBool(r, 'watch', `rows[${i}].watch`);
      const score = get(r, 'score');
      if (watch === true) {
        watchCount++;
        if (score === undefined || score === null)
          c.missing.push(`rows[${i}].score(watch行必填)`);
        else if (!fin(score)) c.invalid.push(`rows[${i}].score(有限数)`);
      } else if (score !== undefined && score !== null && !fin(score))
        c.invalid.push(`rows[${i}].score(有限数)`);
    });
    c.dupCheck(codes, 'rows[].code(同计划同股)');
    const noWatch = get(p, 'noWatch');
    if (rows && !watchCount && noWatch !== true)
      c.missing.push('noWatch(无watch行须明示true)');
    if (watchCount && noWatch === true)
      c.invalid.push('noWatch(与watch行自相矛盾)');
    c.warnings.push('watch score门槛待主工程定版(形状不自定门槛)');
  },
  C26(p, c) {
    const code = get(p, 'code');
    if (code === undefined || code === null) c.missing.push('code');
    else if (!code6(code)) c.invalid.push('code(六位)');
    c.reqStr(p, 'provider');
    const rows = c.reqRows(p, 'rows');
    const ids = [];
    rows?.forEach((r, i) => {
      if (!isObj(r)) { c.invalid.push(`rows[${i}]`); return; }
      ids.push(c.reqStr(r, 'id', `rows[${i}].id`));
      const rowCode = get(r, 'code');
      if (rowCode !== undefined && rowCode !== code)
        c.invalid.push(`rows[${i}].code(串股)`);
      c.reqDay(r, 'day', { path: `rows[${i}].day` });
      const close = get(r, 'close');
      if (close === undefined || close === null)
        c.missing.push(`rows[${i}].close`);
      else if (!fin(close) || close <= 0)
        c.invalid.push(`rows[${i}].close(>0)`);
    });
    c.dupCheck(ids, 'rows[].id');
  },
};

// 单条直供载荷预检。payload 缺失/非对象 → 全部必填 missing；
// opts.at（epoch ms）为未来日判定锚点，未给不臆造时点、
// 不做未来判定（futureCheck 如实标注 skipped）。
export function validateDirect11(id, payload, opts = {}) {
  const key = typeof id === 'string' ? id.trim().toUpperCase() : '';
  if (!DIRECT11_IDS.includes(key))
    return { id: id ?? null, state: 'invalid', missing: [],
      invalid: [`未知直供编号:${id ?? ''}(仅11条未登记路由)`],
      warnings: [], ...BASE };
  const at = isObj(opts) && fin(opts.at) ? opts.at : null;
  if (!isObj(payload))
    return { id: key, state: 'missing',
      missing: REQUIRED[key].map(f => f.path), invalid: [],
      warnings: ['宿主未直供该条(缺供,不造数)'],
      futureCheck: at ? 'anchored' : 'skipped-no-at-anchor', ...BASE };
  const c = checker(payload, at);
  // 信封/模拟标记同判定真源；EV10.invalidatedCodes 为域内字段
  // 豁免（与 ledger7 envelopeBad 同口径，防 invalidated 误判）。
  const probe = { ...payload };
  if (key === 'EV10') delete probe.invalidatedCodes;
  if (payloadRejection(probe) !== null)
    c.invalid.push('envelope(回包信封拒绝,不落账)');
  if (simulatedMarker(payload))
    c.invalid.push('simulated(模拟标记不落账)');
  VALIDATE[key](payload, c);
  const state = c.invalid.length ? 'invalid'
    : c.missing.length ? 'missing' : 'ready';
  return { id: key, state, missing: [...new Set(c.missing)],
    invalid: [...new Set(c.invalid)],
    warnings: [...new Set(c.warnings)],
    futureCheck: at ? 'anchored' : 'skipped-no-at-anchor', ...BASE };
}

// 宿主直供 map 预检：{ EV09: {...}, ... } 或 { direct11: {...} }。
// 路由表键（/api/...）与未知键列明忽略，不冒充直供。
export function direct11FromHost(host, opts = {}) {
  const map = isObj(host) && isObj(get(host, 'direct11'))
    ? get(host, 'direct11') : isObj(host) ? host : {};
  const keys = Object.keys(map);
  const items = DIRECT11_IDS.map(id =>
    validateDirect11(id, get(map, id), opts));
  return { total: DIRECT11_IDS.length, items,
    readyIds: items.filter(i => i.state === 'ready').map(i => i.id),
    missingIds: items.filter(i => i.state === 'missing')
      .map(i => i.id),
    invalidIds: items.filter(i => i.state === 'invalid')
      .map(i => i.id),
    ignoredRouteKeys: keys.filter(k => k.startsWith('/api/')),
    ignoredUnknownKeys: keys.filter(k => !k.startsWith('/api/')
      && !DIRECT11_IDS.includes(k)),
    ...BASE,
    note: '缺供条目逐项missing不造数;ready仅形状齐备,落账与'
      + '真实性仍以c1回读/中央裁决为准' };
}

// 宿主直供落账桥：仅 ready 条目调用既有 c1 入口；missing/
// invalid 不调用。c1 须为正式入口 ledger26Supply() 的 edit
// 门控面（或同形状实例），本桥不自建账本、不绕权限门。
// opts.at 为调用方明示锚点：载荷未带 at 时随附（落账未来日
// 判定用），不臆造业务字段。
export function supplyDirect11(c1, host, opts = {}) {
  const report = direct11FromHost(host, opts);
  const map = isObj(host) && isObj(get(host, 'direct11'))
    ? get(host, 'direct11') : isObj(host) ? host : {};
  const at = isObj(opts) && fin(opts.at) ? opts.at : null;
  const results = report.items.map(item => {
    if (item.state !== 'ready')
      return { ...item, recorded: false,
        note: item.state === 'missing'
          ? '缺供未落账(不造数)' : '形状无效未落账' };
    const method = METHOD[item.id];
    const fn = c1 && typeof c1[method] === 'function'
      ? c1[method] : null;
    if (!fn)
      return { ...item, state: 'missing', recorded: false,
        missing: [`c1.${method}入口未供给(须正式入口edit门控面)`] };
    const payload = { ...get(map, item.id) };
    if (at && payload.at === undefined) payload.at = at;
    let r;
    try {
      r = method === 'recordLedger7'
        ? fn.call(c1, item.id, payload) : fn.call(c1, payload);
    } catch (e) {
      return { ...item, state: 'invalid', recorded: false,
        invalid: [`c1.${method}抛错:${String(e?.message ?? e).slice(0, 120)}`] };
    }
    return { id: item.id, method,
      state: r?.state ?? 'undetermined',
      recorded: r?.state === 'recorded',
      missing: r?.missing ?? [], warnings: item.warnings,
      denominator: r?.denominator ?? null, ...BASE };
  });
  return { total: DIRECT11_IDS.length, results,
    recordedIds: results.filter(r => r.recorded).map(r => r.id),
    missingIds: results.filter(r => r.state === 'missing')
      .map(r => r.id),
    invalidIds: results.filter(r => r.state === 'invalid')
      .map(r => r.id),
    ignoredRouteKeys: report.ignoredRouteKeys,
    ignoredUnknownKeys: report.ignoredUnknownKeys, ...BASE,
    note: '直供落账≠真实回包/转完整/签收;缺供不造数,真实性'
      + '待真实全集+中央裁决' };
}
