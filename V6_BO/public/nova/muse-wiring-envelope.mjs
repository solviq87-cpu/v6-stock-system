import { retiredOwnerItem } from './muse-wiring-permissions.mjs';
// 回包信封 schema 单一真源（架构收敛第二/三轮）。
// 根因：各模块各自猜回包形态——标量/数组/矛盾信封（ok:true+error）/
// 类型错位（items 是对象、total 与行数矛盾、时间垃圾）都被当正常数据。
// 统一入口校验：形态不对 = invalid，业务拒绝 = rejected，缺失 = missing，
// 三者都不报正常。业务字段本身不在此校验（归 semantics 逐项语义）。
import { payloadRejection, simulatedMarker, isStrictDateString, isTruthyFlag, isExplicitFalseFlag,
  normalizeEnvelopeKey, hasRevokedRow, hasAccessorProperty, nativeFourteenReview, fourteenAvailableAt } from './muse-wiring-state.mjs';
import { stripValidatedCollisions } from './muse-envelope-collision-table.mjs';

const isPlain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) &&
  (Object.getPrototypeOf(v) === Object.prototype || Object.getPrototypeOf(v) === null);
const normKey = normalizeEnvelopeKey;

const ENVELOPE_TYPES = {
  ok: ['boolean', 'number', 'string'],
  success: ['boolean', 'number', 'string'],
  allowed: ['boolean', 'number', 'string'],
  locked: ['boolean', 'number', 'string'],
  stale: ['boolean', 'number', 'string'],
  expired: ['boolean', 'number', 'string'],
  simulated: ['boolean'],
  dryrun: ['boolean', 'number', 'string'],
  noop: ['boolean', 'number', 'string'],
  applied: ['boolean', 'number', 'string'],
  changed: ['boolean', 'number', 'string'],
  status: ['string', 'number'],
  state: ['string'],
  code: ['string', 'number'],
  httpstatus: ['number', 'string'],
  statuscode: ['number', 'string'],
  errno: ['number', 'string'],
  total: ['number'],
  count: ['number'],
  revision: ['number'],
};
const COLLECTION_KEYS = ['items', 'rows', 'list', 'results', 'holdings', 'positions',
  'devices', 'pending', 'alerts', 'watchlist', 'members', 'bars'];
const DATE_KEYS = ['at', 'timestamp', 'generatedat', 'tradedate', 'date', 'asof', 'updatedat', 'createdat'];
// batch79: 生成/更新时点在未来(超5分钟时钟偏差)此前信封 ok;
// 业务日期(tradedate/date/asof)归各业务板判定,不在此误杀。
const GEN_TIME_KEYS = ['generatedat', 'updatedat', 'createdat', 'timestamp'];
const isFutureGenTime = (nk, v) => {
  if (!GEN_TIME_KEYS.includes(nk) || typeof v !== 'string' || v === '') return false;
  const t = Date.parse(v.includes('T') || v.includes(' ') ? v : v + 'T00:00:00+08:00');
  return Number.isFinite(t) && t > Date.now() + 5 * 60000;
};
// Archived FD138 close rows carry a vendor timestamp in epoch ms.
// Validate it against the Shanghai trading date and receipt. Keep strict
// date strings everywhere else, including the outer envelope.
function archivedIndexTime(row, at) {
  if (row.priceType !== 'close' || typeof row.key !== 'string' ||
      !/^(sh|sz)\d{6}$/.test(row.key) || !Number.isSafeInteger(at) ||
      at < 1e12 || at >= 1e13 || !Number.isSafeInteger(row.receivedAt) ||
      row.receivedAt < at || row.receivedAt > Date.now() + 300000) return false;
  const day = new Date(at + 8 * 3600000).toISOString().slice(0, 10);
  return row.date === day && row.tradeDay === day &&
    (row.tradeDate === undefined || row.tradeDate === day);
}
// /api/analyze has field-specific wire formats. Validate the exact
// node, original market date and receipt before accepting either format.
function analysisDate(payload,node,parentKey,key,value,seen) {
  const {code,asOf,brief,algo,fourteenReview:r}=payload;
  if(payload.ok!==true || typeof code!=='string' || !/^\d{6}$/.test(code) ||
     typeof asOf!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(asOf) || !isStrictDateString(asOf))return false;
  if(key==='generatedAt'&&parentKey==='stockresearch'&&node===payload.stockResearch){
    return node.code===code&&node.day===asOf&&payload.historyThrough===asOf&&
      node.researchOnly===true&&node.canTrade===false&&node.canTrain===false&&node.canNotify===false&&
      node.snapshotId===(payload.closeSnapshotId??null)&&Array.isArray(node.lines)&&
      (node.snapshotId===null||typeof node.snapshotId==='string'&&/^[a-f0-9]{24}$/.test(node.snapshotId)&&
       payload.historicalOnly===true&&payload.canTrade===false&&payload.canNotify===false)&&
      Number.isSafeInteger(payload.historyReceivedAt)&&payload.historyReceivedAt>=Date.parse(asOf+'T15:00:00+08:00')&&
      Number.isSafeInteger(value)&&value>=payload.historyReceivedAt&&value<=Date.now();
  }
  if(key==='date' && typeof value==='string' && /^\d{8}$/.test(value)){
    const date=value.slice(0,4)+'-'+value.slice(4,6)+'-'+value.slice(6);
    if(!isStrictDateString(date))return false;
    if(node===brief && parentKey==='brief')return date===asOf;
    return date<=asOf && ['buy','t','lock'].includes(parentKey) && Array.isArray(algo?.[parentKey]) &&
      seen.has(algo[parentKey]) && algo[parentKey].includes(node);
  }
  if(key!=='at'||parentKey!=='items'||!nativeFourteenReview(r)||r.code!==code||
     !seen.has(r.items)||!r.items.includes(node)||r.tradeDate!==asOf||
     !Number.isSafeInteger(value)||value<1e12||value>=1e13||
     !Number.isSafeInteger(r.evaluatedAt)||value>r.evaluatedAt||r.evaluatedAt>Date.now()+300000)return false;
  if(r.delayedReceipt===true)return value===r.availableAt&&value===fourteenAvailableAt(r)&&
    [r.receivedAt,r.historyReceivedAt].every(t=>Number.isSafeInteger(t)&&t>=Date.parse(asOf+'T00:00:00+08:00')+86400000)&&
    Number.isSafeInteger(r.quoteAt)&&r.quoteAt<value&&r.quoteAt>=Date.parse(asOf+'T15:00:00+08:00')&&
    new Date(r.quoteAt+28800000).toISOString().slice(0,10)===asOf;
  return value===([1,2].includes(node.i)?r.receivedAt:[5,9,11].includes(node.i)?r.board?.receivedAt:r.historyReceivedAt)&&
    new Date(value+28800000).toISOString().slice(0,10)===asOf;
}
const WRAPPER_KEYS = ['data', 'result', 'meta'];

function wrapperNodes(payload, depth = 0, out = []) {
  if (!isPlain(payload) || depth > 4) return out;
  out.push(payload);
  for (const k of Object.keys(payload)) {
    if (WRAPPER_KEYS.includes(normKey(k)) && isPlain(payload[k]))
      wrapperNodes(payload[k], depth + 1, out);
  }
  return out;
}
// 任意嵌套统一扫描（第四轮）：信封/模拟/身份判定不再限定包装键名，
// detail/info/meta2 等任意嵌套层同口径；深度由 validateEnvelope 先行 fail-closed。
function allNodes(payload, depth = 0, out = [], seen = new WeakSet()) {
  if (!payload || typeof payload !== 'object' || depth > 12 || seen.has(payload)) return out;
  seen.add(payload);
  if (isPlain(payload)) out.push(payload);
  for (const v of Object.values(payload))
    if (v && typeof v === 'object') allNodes(v, depth + 1, out, seen);
  seen.delete(payload);
  return out;
}
const nodeView = (node) => {
  const view = Object.create(null);
  for (const k of Object.keys(node)) {
    const nk = normKey(k);
    if (nk && !(nk in view)) view[nk] = node[k];
  }
  return view;
};
const PENDING_STATUS = new Set(['pending', 'queued', 'queue', 'waiting', 'wait',
  'processing', 'in-progress', 'inprogress', 'accepted-pending', 'accepted',
  'submitted', 'draft', '处理中', '等待中', '排队中', '待处理',
  '已受理', '受理中', '待确认', '进行中']);
const TERMINAL_OK_STATUS = new Set(['done', 'completed', 'complete', 'success',
  'succeeded', 'ok', 'applied', 'finished', '成功', '已完成', '完成', '已生效']);
const normStatus = (v) => String(v).trim().toLowerCase()
  .replace(/[_\s]+/g, '-').replace(/[!。.:：]+$/, '');

export function validateEnvelope(payload, { kind = 'any', structuralOnly = false } = {}) {
  if (payload == null) return { ok: false, state: 'missing', reason: '回包缺失' };
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '回包信封必须是普通对象' };
  // batch26a/27a：原型污染键（__proto__/constructor.prototype）任意嵌套层
  // （含数组行/data 包装）信封不可信，下游深合并不得写进原型链。
  {
    const seenP = new WeakSet(); let polluted = false; let oversize = false;
    const scanProto = (v, d) => {
      if (polluted || oversize || !v || typeof v !== 'object' || d > 12 || seenP.has(v)) return;
      seenP.add(v);
      try {
        if (Array.isArray(v)) {
          if (v.length > 200000) { oversize = true; return; }
          for (const el of v) scanProto(el, d + 1);
          return;
        }
        for (const k of Object.keys(v)) {
          const nk = normKey(k);
          if (nk === 'proto' || (nk === 'constructor' && isPlain(v[k]) &&
              Object.keys(v[k]).some((x) => normKey(x) === 'prototype'))) {
            polluted = true; return;
          }
          scanProto(v[k], d + 1);
        }
      } finally { seenP.delete(v); }
    };
    scanProto(payload, 0);
    if (polluted || oversize)
      return { ok: false, state: 'invalid',
        reason: oversize ? '回包集合超大，判定不可信' : '回包含原型污染键，判定不可信' };
  }
  // batch24a H3：访问器属性校验后翻转（TOCTOU），structuralOnly 亦拒绝
  if (hasAccessorProperty(payload))
    return { ok: false, state: 'invalid', reason: '回包含访问器属性，判定不可信' };
  let keys;
  try { keys = Object.keys(payload); } catch { return { ok: false, state: 'invalid', reason: '回包不可读' }; }
  for (const k of keys) {
    let v; try { v = payload[k]; } catch { return { ok: false, state: 'invalid', reason: `字段 ${k} 读取异常` }; }
    const nk = normKey(k);
    const types = Object.prototype.hasOwnProperty.call(ENVELOPE_TYPES, nk) ? ENVELOPE_TYPES[nk] : null;
    if (types && v != null && !types.includes(typeof v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 类型应为 ${types.join('/')}` };
    if (['total', 'count', 'revision'].includes(nk) && v != null &&
        (!Number.isSafeInteger(v) || v < 0))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是非负整数` };
    if (COLLECTION_KEYS.includes(nk) && v != null && !Array.isArray(v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 必须是数组` };
    if (DATE_KEYS.includes(nk) && v != null &&
        (typeof v !== 'string' || (v !== '' && !isStrictDateString(v))))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 不是严格日期` };
    if (isFutureGenTime(nk, v))
      return { ok: false, state: 'invalid', reason: `信封字段 ${k} 时点在未来` };
    if (nk === 'error' && v != null && typeof v !== 'string' && !isPlain(v) && !Object.is(v, false) && v !== 0)
      return { ok: false, state: 'invalid', reason: '信封字段 error 类型非法' };
  }
  const seenNorm = new Map();
  for (const k of keys) {
    const nk = normKey(k);
    if (!nk) continue;
    if (seenNorm.has(nk) && JSON.stringify(seenNorm.get(nk)) !== JSON.stringify(payload[k]))
      return { ok: false, state: 'invalid', reason: `信封归一化重复键 ${nk} 值矛盾` };
    seenNorm.set(nk, payload[k]);
  }
  const deep = (v, d, seen) => {
    if (!v || typeof v !== 'object') return false;
    if (d > 12) return true;
    if (seen.has(v)) return false;
    seen.add(v);
    const r = Object.values(v).some((x) => deep(x, d + 1, seen));
    seen.delete(v);
    return r;
  };
  if (deep(payload, 0, new WeakSet()))
    return { ok: false, state: 'invalid', reason: '回包嵌套过深，拒绝不可见' };
  const view = nodeView(payload);
  for (const dk of ['total', 'count']) {
    if (view[dk] == null) continue;
    for (const ak of COLLECTION_KEYS) {
      if (Array.isArray(view[ak]) && view[dk] < view[ak].length)
        return { ok: false, state: 'invalid', reason: `信封 ${dk} 小于 ${ak} 行数` };
    }
  }
  // batch21 B-H2/中风险：嵌套信封全校验——非行节点（根/包装/任意嵌套对象）
  // 同顶层口径：类型、revision/total/count 非负整数、total<行数、coverage
  // 越界、归一重复键矛盾、包装链同键（revision/date/total/count）矛盾。
  // 数组行只查集合/日期/数值域（行 status 业务字段不按信封类型误杀，
  // 但 status:{} 空对象行亦 invalid）。
  {
    const WRAP = new Set(['data','result','meta','detail','info','payload',
      'response','content','body','envelope','wrapper','output','reply',
      'document','root','outcome']);
    let bad = null;
    const indexRows = payload.dashboard?.indices ?? payload['/api/state']?.dashboard?.indices;
    const walkEnv = (node, parentKey, inRow, ancestors, seen) => {
      if (bad || !node || typeof node !== 'object' || seen.has(node)) return;
      seen.add(node);
      try {
        if (Array.isArray(node)) {
          for (const el of node) walkEnv(el, parentKey, true, ancestors, seen);
          return;
        }
        if (!isPlain(node)) return;
        const nv = nodeView(node);
        const seenNorm2 = new Map();
        for (const k of Object.keys(node)) {
          const nk = normKey(k); const v = node[k];
          if (nk && seenNorm2.has(nk) &&
              JSON.stringify(seenNorm2.get(nk)) !== JSON.stringify(v)) {
            bad = `信封归一化重复键 ${nk} 值矛盾`; return;
          }
          if (nk) seenNorm2.set(nk, v);
          if (COLLECTION_KEYS.includes(nk) && v != null && !Array.isArray(v)) {
            bad = `信封字段 ${k} 必须是数组`; return;
          }
          if (DATE_KEYS.includes(nk) && v != null &&
              !(kind==='analyze' && analysisDate(payload,node,parentKey,k,v,seen)) &&
              !(inRow && parentKey === 'indices' && k === 'at' &&
                Array.isArray(indexRows) && seen.has(indexRows) && archivedIndexTime(node, v)) &&
              (typeof v !== 'string' || (v !== '' && !isStrictDateString(v)))) {
            bad = `信封字段 ${k} 不是严格日期`; return;
          }
          if (!inRow && isFutureGenTime(nk, v)) {
            bad = `信封字段 ${k} 时点在未来`; return;
          }
          if (['total','count','revision'].includes(nk) && v != null &&
              (!Number.isSafeInteger(v) || v < 0)) {
            bad = `信封字段 ${k} 必须是非负整数`; return;
          }
          if (!inRow) {
            const types = Object.prototype.hasOwnProperty.call(ENVELOPE_TYPES, nk)
              ? ENVELOPE_TYPES[nk] : null;
            if (types && v != null && !types.includes(typeof v)) {
              bad = `信封字段 ${k} 类型应为 ${types.join('/')}`; return;
            }
            if (['coverage','completeness'].includes(nk) && v != null) {
              const num = typeof v === 'number' && Number.isFinite(v) ? v
                : (typeof v === 'string' && /^\s*\d+(\.\d+)?\s*%?\s*$/.test(v)
                    ? Number(v.replace('%','')) : null);
              if (num !== null && (num < 0 || num > 100)) {
                bad = `信封字段 ${k} 越界（>100）`; return;
              }
              // batch28a：coverage:{pct:50}/[50] 对象包装低覆盖不放行，
              // 完整性只认标量数值/百分比串，对象形一律类型非法。
              if (num === null) {
                bad = `信封字段 ${k} 类型非法`; return;
              }
            }
          } else if (['status','state'].includes(nk) && v != null &&
              typeof v === 'object' && Object.keys(v).length === 0) {
            bad = `信封字段 ${k} 空对象非法`; return;
          }
        }
        if (!inRow) {
          for (const dk of ['total','count']) {
            if (nv[dk] == null) continue;
            for (const ak of COLLECTION_KEYS)
              if (Array.isArray(nv[ak]) && nv[dk] < nv[ak].length) {
                bad = `信封 ${dk} 小于 ${ak} 行数`; return;
              }
          }
          // 包装链矛盾：祖先与本层同键 revision/date/total/count 不一致
          for (const ck of ['revision','total','count', ...DATE_KEYS]) {
            if (nv[ck] == null || nv[ck] === '') continue;
            for (const anc of ancestors) {
              if (anc[ck] != null && anc[ck] !== '' &&
                  String(anc[ck]) !== String(nv[ck])) {
                bad = `信封 ${ck} 包装链矛盾（${anc[ck]} ≠ ${nv[ck]}）`; return;
              }
            }
          }
        }
        const nextAnc = (!inRow && (ancestors.length === 0 || WRAP.has(parentKey)))
          ? [...ancestors, nv] : ancestors;
        for (const k of Object.keys(node)) {
          const v = node[k];
          if (v && typeof v === 'object')
            walkEnv(v, normKey(k), inRow && !WRAP.has(normKey(k)) ? true : inRow,
              WRAP.has(normKey(k)) ? nextAnc : [], seen);
          if (bad) return;
        }
      } finally { seen.delete(node); }
    };
    walkEnv(payload, '', false, [], new WeakSet());
    if (bad) return { ok: false, state: 'invalid', reason: bad };
  }
  if (!structuralOnly && simulatedMarker(payload))
    return { ok: false, state: 'invalid', reason: '模拟/干跑数据不作真实回包' };
  // batch23 M4：ack 明确 false（ack:'false' 等）不作成功确认；
  // data 内吊销行（revoked/banned 行）不因业务行形态放行。
  if (!structuralOnly && hasRevokedRow(payload))
    return { ok: false, state: 'rejected', reason: '回包含吊销/封禁行，不报正常' };
  if (!structuralOnly) {
    for (const node of allNodes(payload)) {
      const nv = nodeView(node);
      // batch28a：ack:0n/Symbol/{}/[] 非标量确认不放行（ack 只认
      // 明确标量真值/否定词表，对象包装不可信）。
      if ('ack' in nv && nv.ack != null &&
          (isExplicitFalseFlag(nv.ack) ||
           (typeof nv.ack === 'bigint' && nv.ack <= 0n) ||
           typeof nv.ack === 'symbol' || typeof nv.ack === 'function' ||
           (typeof nv.ack === 'object')) &&
          (kind === 'ack' || 'data' in nv || 'result' in nv ||
           'ok' in nv || 'success' in nv))
        return { ok: false, state: 'invalid', reason: 'ack 明确未确认，不报成功' };
    }
  }
  let rejection = structuralOnly ? null : payloadRejection(payload);
  if (rejection && kind === 'ack') {
    // M2：ack 业务 state（running/paused/acked/stopped 等实体状态）不是
    // 信封弱状态，剥离后复核拒绝；pending/failed 等仍由 ack 段/原判定拒绝。
    const BIZ_STATE = new Set(['running','started','on','stopped','off','paused',
      'resumed','acked','acknowledged','dismissed','resolved','closed','open',
      'active','idle','enabled','disabled']);
    const sanitize = (v, seen = new WeakSet()) => {
      if (!v || typeof v !== 'object' || seen.has(v)) return v;
      seen.add(v);
      const out = Array.isArray(v) ? v.map((x) => sanitize(x, seen)) : {};
      if (!Array.isArray(v)) for (const k of Object.keys(v)) {
        const nk = normKey(k);
        if (['state','status'].includes(nk) && typeof v[k] === 'string' &&
            BIZ_STATE.has(normStatus(v[k]))) continue;
        out[k] = sanitize(v[k], seen);
      }
      seen.delete(v);
      return out;
    };
    if (!payloadRejection(sanitize(payload))) rejection = null;
  }
  if (rejection) return { ok: false, state: 'rejected', reason: `业务拒绝：${rejection}`, rejection };
  if (kind === 'ack') {
    let positive = false;
    // 正向证据只认信封层（顶层与 data/result 实体包装，第八轮）：无关
    // 嵌套（detail.user.id、meta.revision、items/history 行 id/revision、
    // 任意深层 ok/status）不证明本次写入生效。负向标志仍全嵌套扫描，
    // 任一层模拟/未生效/非终态 status 都 fail-closed。
    const ackPositiveNodes = new Set();
    const collectAck = (node, depth = 0) => {
      if (!isPlain(node) || depth > 4 || ackPositiveNodes.has(node)) return;
      ackPositiveNodes.add(node);
      for (const k of Object.keys(node))
        if (['data', 'result'].includes(normKey(k))) collectAck(node[k], depth + 1);
    };
    collectAck(payload);
    for (const node of allNodes(payload)) {
      const v = nodeView(node);
      if (isTruthyFlag(v.simulated) || isTruthyFlag(v.dryrun) || isTruthyFlag(v.noop) ||
          isExplicitFalseFlag(v.applied) || isExplicitFalseFlag(v.changed))
        return { ok: false, state: 'invalid', reason: '写确认是模拟/未生效，不报成功' };
      for (const sk of ['status', 'state']) {
        if (v[sk] == null || v[sk] === '') continue;
        if (typeof v[sk] === 'number') {
          if (!(v[sk] >= 200 && v[sk] <= 299))
            return { ok: false, state: 'invalid', reason: '写确认状态码非成功终态，不报成功' };
          if (ackPositiveNodes.has(node)) positive = true; continue;
        }
        const st = normStatus(v[sk]);
        if (PENDING_STATUS.has(st) || PENDING_STATUS.has(st.replace(/-/g, '')))
          return { ok: false, state: 'invalid', reason: '写确认仍在处理中，不报成功' };
        // batch70：服务端写终态 verified（apply+服务端回读核对成功）
        // 是合法 ack 终态，但仅当同节点 ok 严格 ===true；ok 缺失/1/'true'
        // 的 verified 不作正向证据（防伪造终态词绕过 ok 判定）。
        if (st === 'verified') {
          if (ackPositiveNodes.has(node)) {
            if (v.ok !== true)
              return { ok: false, state: 'invalid',
                reason: '写确认 state=verified 但 ok 非严格 true，不报成功' };
            positive = true;
          }
          continue;
        }
        if (TERMINAL_OK_STATUS.has(st)) {
          if (ackPositiveNodes.has(node)) positive = true;
          continue;
        }
        // M2 业务 state（acked/running/paused/stopped 等）不 invalid，
        // 亦不作正向证据；信封层未知状态仍 invalid，业务嵌套未知状态忽略。
        const BIZ = ['running','started','on','stopped','off','paused','resumed',
          'acked','acknowledged','dismissed','resolved','closed','open','active',
          'idle','enabled','disabled'];
        if (BIZ.includes(st)) continue;
        if (ackPositiveNodes.has(node))
          return { ok: false, state: 'invalid', reason: `写确认状态 ${v[sk]} 非成功终态，不报成功` };
      }
      // M1 ack 正向须 ok/success/allowed 明确真值（或上方终态 status）；
      // id/revision 单独存在不证明本次写入生效。
      if (ackPositiveNodes.has(node) &&
          (v.ok === true || v.success === true || v.allowed === true ||
          v.ok === 1 || v.success === 1 ||
          (typeof v.ok === 'string' && ['true','1','yes','ok','success'].includes(normStatus(v.ok))) ||
          (typeof v.success === 'string' && ['true','1','yes','ok','success'].includes(normStatus(v.success)))))
        positive = true;
    }
    if (!positive) return { ok: false, state: 'invalid', reason: '写确认无正向证据，不报成功' };
  }
  return { ok: true, state: 'ok' };
}

const ENV_KEYS = new Set(['ok', 'success', 'allowed', 'locked', 'islocked', 'stale', 'isstale',
  'expired', 'isexpired', 'error', 'status', 'state', 'result', 'code', 'httpstatus', 'statuscode',
  'errno', 'errcode', 'errorcode', 'ret', 'denied', 'isdenied', 'failed', 'isfail', 'isfailed',
  'hasfailed', 'failedflag', 'failure', 'iserror', 'haserror', 'errorflag', 'unauthorized',
  'isunauthorized', 'forbidden', 'isforbidden', 'blocked', 'isblocked', 'permissiondenied',
  'accessdenied', 'rejected', 'isrejected', 'simulated', 'dryrun']);
const IDENTITY_KEYS = new Set(['id', 'bindingid', 'taskid', 'itemid', 'binding', 'recordid']);
// 嵌套集合数组（items/data/detail 等任意键下）内的信封拒绝/串项同样不进
// handler：元素强信封标志（ok/success/error/locked/stale/denied）或强拒绝
// status（error/failed/locked/unauthorized 等）或身份 id 与任务不一致即拒。
// 业务行弱状态（pending/queued/warning/unknown 等行字段）不在此误杀，
// 与 payloadRejection 业务行 status 豁免口径一致。
const STRONG_ROW_STATUS = /(^|-)(error|errors|failed|failure|fail|rejected|denied|locked|frozen|suspended|disabled|unauthorized|unauthenticated|forbidden|blocked|invalid|exception|unavailable|offline|down|revoked|banned|fatal|crashed)(-|$|:)/;
// 第八轮：rows/members/history 及同类集合键同口径——集合行内的强信封
// 拒绝/身份串项不因键名不同绕过 gate；业务行弱状态与行 id 仍不误杀
// （见 nestedArrayRejection 强信号/信封形判定）。
const NESTED_COLLECTION_KEYS = new Set(['items','data','detail','rows','members',
  'history','list','results','alerts','holdings','positions','devices','pending',
  'watchlist','bars','records','picks','stocks','candidates','audit','ops','log']);
// 业务集合（rows/members/history 等）行内 locked/stale/expired/frozen/
// disabled 是行状态数据（如 MD05 rows stale 率、成员锁定态），不是信封
// 拒绝，不误杀；ok/error/denied/failed/unauthorized 等强信封拒绝与
// 身份串项仍拒。items/data/detail 信封集合维持原强口径。
const BUSINESS_COLLECTION_KEYS = new Set([...NESTED_COLLECTION_KEYS]
  .filter((k) => !['items', 'data', 'detail'].includes(k)));
const STRONG_BUSINESS_ROW_STATUS = /(^|-)(error|errors|failed|failure|fail|rejected|denied|unauthorized|unauthenticated|forbidden|blocked|invalid|exception|unavailable|offline|down|fatal|crashed|revoked|banned|deactivated|invalidated)(-|$|:)/;
function nestedArrayRejection(id, v, depth = 0, seen = new WeakSet(),
  inCollection = false, businessCollection = false, explicitBusiness = false) {
  if (!v || typeof v !== 'object' || depth > 12 || seen.has(v)) return null;
  seen.add(v);
  try {
    if (Array.isArray(v)) {
      // batch22 H8：任意数组（rules/evidence 等业务数组）强拒绝行同口径；
      // 业务数组用 business 强信号集（弱状态/行 id 不误杀），
      // items/data/detail 信封集合维持原强口径。
      if (!inCollection) businessCollection = true;
      for (const el of v) {
        if (isPlain(el)) {
          const view = nodeView(el);
          // id 串项：binding/task 类身份键任意形态都核；通用 id 仅信封形
          // 元素（键全是信封/身份键）核，{id:'c1',value,threshold} 业务行
          // 的行 id 不是任务身份不误杀。
          const ENVELOPE_SHAPE_KEYS = new Set([...ENV_KEYS, ...IDENTITY_KEYS,
            'message', 'reason', 'detail', 'data', 'meta']);
          const envelopeShaped = Object.keys(el)
            .every((k) => ENVELOPE_SHAPE_KEYS.has(normKey(k)));
          for (const k of Object.keys(el)) {
            const nk = normKey(k);
            if (IDENTITY_KEYS.has(nk) && el[k] != null &&
                (nk !== 'id' || (envelopeShaped && !explicitBusiness)) &&
                (typeof el[k] !== 'string' || el[k] !== String(id)))
              return `嵌套数组身份 ${k}=${el[k]} 与任务 ${id} 不一致，串项拒绝`;
          }
          const layer = {};
          for (const k of Object.keys(el)) if (!Array.isArray(el[k])) layer[k] = el[k];
          const rej = payloadRejection(layer);
          if (rej) {
            // 行内弱 status（pending 等）不算信封拒绝：仅当拒绝源于强标志/
            // 强 status/code/http 等才拒。payloadRejection 已判拒时再核强信号。
            const statusRe = businessCollection
              ? STRONG_BUSINESS_ROW_STATUS : STRONG_ROW_STATUS;
            const strongKeys = businessCollection
              ? ['ok','success','error','denied','failed','failure','unauthorized',
                'forbidden','blocked','rejected','allowed','httpstatus',
                'statuscode','errno','errcode','errorcode']
              : ['ok','success','error','locked','islocked','stale','isstale',
                'expired','denied','failed','failure','unauthorized','forbidden',
                'blocked','rejected','allowed','httpstatus','statuscode',
                'errno','errcode','errorcode'];
            // batch23 H3：revoked/banned/deactivated/invalidated 标志行
            // 在任意业务数组（rules/items/evidence/holdings）均强拒绝；
            // 合法 rules 行（enabled/generic id）无此标志不误杀。
            const revokedFlag = Object.entries(view).some(([k, v]) =>
              isTruthyFlag(v) &&
              /(revoked|banned|deactivated|invalidated)/.test(k) &&
              !/(notrevoked|unbanned)/.test(k));
            const strong = revokedFlag || strongKeys
              .some((k) => k in view && view[k] !== undefined &&
                !(k === 'error' && (view[k] == null || view[k] === false || view[k] === ''))) ||
              ['status','state','result'].some((k) => typeof view[k] === 'string' &&
                statusRe.test(String(view[k]).trim().toLowerCase()
                  .replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[_\s]+/g, '-'))) ||
              (typeof view.code === 'string' && statusRe.test(
                view.code.trim().toLowerCase().replace(/_/g, '-')));
            if (strong) return `嵌套数组信封拒绝：${rej}`;
          }
        }
        const r = nestedArrayRejection(id, el, depth + 1, seen, true,
          businessCollection, explicitBusiness);
        if (r) return r;
      }
      return null;
    }
    for (const [k, val] of Object.entries(v)) {
      const nk = normKey(k);
      const r = nestedArrayRejection(id, val, depth + 1, seen,
        inCollection || NESTED_COLLECTION_KEYS.has(nk),
        businessCollection || BUSINESS_COLLECTION_KEYS.has(nk),
        BUSINESS_COLLECTION_KEYS.has(nk));
      if (r) return r;
    }
    return null;
  } finally { seen.delete(v); }
}
// 非枚举/Symbol/原型链键直探（batch21 B-H2）：Object.keys 看不见的
// ok/id 等信封/身份键不得让 gate 判 empty 放行。
function probeAllKeys(obj) {
  const out = []; const seenK = new Set(); const seenS = new Set();
  try {
    let node = obj;
    while (node && node !== Object.prototype) {
      for (const k of Object.getOwnPropertyNames(node))
        if (!seenK.has(k)) { seenK.add(k); out.push(k); }
      for (const sym of Object.getOwnPropertySymbols(node)) {
        const d = sym.description ?? '';
        if (d && !seenS.has(d)) { seenS.add(d); out.push(sym); }
      }
      node = Object.getPrototypeOf(node);
    }
  } catch { return null; }
  return out;
}
export function semanticsEntryGate(id, payload) {
  if (retiredOwnerItem(id)) return {ok:false,state:'retired',reason:'原共享条件已取消，不计通过'};
  // batch73 信封重名单一真源：编号+顶层精确字段+值域合法才剔除
  // （FN080 failed 计数、EV10 invalidatedCount 等 21 编号），其余照常全量。
  payload = stripValidatedCollisions(id, payload).payload;
  // batch70 窄豁免：仅对应编号顶层业务字段与信封/身份词表同名冲突，
  // 剔除后其余字段照常全量过 gate；被豁免字段由各条 handler 严校验。
  const GATE_EXEMPT = { SYS07:['recordId'], SYS35:['bindingId'], SYS26:['decision'],
    STATE07:['denied','trace'], REPORT13:['items'], REPORT14:['testStats','evidence','version','commit'],
    STATE03:['trace','injectedState'], STATE04:['trace','injectedState'],
    STATE05:['trace','injectedState'], STATE06:['trace','injectedState'],
    STATE08:['trace','injectedState'], STATE01:['trace','injectedState'],
    STATE02:['trace','injectedState'] };
  if (payload && typeof payload==='object' && !Array.isArray(payload) && GATE_EXEMPT[id]) {
    payload = { ...payload };
    for (const k of GATE_EXEMPT[id]) delete payload[k];
  }
  if (payload == null) return { ok: true, empty: true };
  if (Array.isArray(payload)) {
    // batch28a：空数组命名属性（denied/ok=false/simulated/error）与
    // 非空同口径，先查拒绝/模拟再判 empty，不因 length=0 绕过。
    if (!payload.length) {
      if (simulatedMarker(payload) || payloadRejection(payload))
        return { ok: false, state: 'rejected',
          reason: '空数组载荷命名属性含信封拒绝/模拟，不进 handler' };
      return { ok: true, empty: true };
    }
    // batch26a H1：数组载荷模拟判定与对象形同口径（此前只查拒绝/身份，
    // [{simulated:true}] 直达 handler 判真实通过）
    if (simulatedMarker(payload))
      return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
    if (payloadRejection(payload))
      return { ok: false, state: 'rejected', reason: '数组载荷含信封拒绝，不进 handler' };
    for (const el of payload) {
      if (!isPlain(el)) continue;
      for (const k of Object.keys(el)) {
        if (IDENTITY_KEYS.has(normKey(k)) && el[k] != null &&
            (typeof el[k] !== 'string' || el[k] !== String(id)))
          return { ok: false, state: 'rejected', reason: `数组载荷身份 ${k}=${el[k]} 与任务 ${id} 不一致，串项拒绝` };
      }
    }
    const nestedTop = nestedArrayRejection(id, payload, 0, new WeakSet(), true);
    if (nestedTop) return { ok: false, state: 'rejected', reason: nestedTop };
    const envArr = validateEnvelope({ items: payload }, { structuralOnly: true });
    if (!envArr.ok)
      return { ok: false, state: envArr.state === 'rejected' ? 'rejected' : 'invalid',
        reason: `信封校验拒绝：${envArr.reason}` };
    return { ok: true, empty: false };
  }
  if (!isPlain(payload)) return { ok: false, state: 'invalid', reason: '载荷必须是普通对象' };
  const probeKeys = probeAllKeys(payload);
  if (probeKeys === null)
    return { ok: false, state: 'invalid', reason: '载荷不可读，fail-closed' };
  if (probeKeys.length === 0) return { ok: true, empty: true };
  // 全信封校验单一真源（batch21 B-H2）：total/items/date/revision 矛盾、
  // 嵌套 status{}/coverage 越界等一律 invalid，不靠 shallow 层漏检。
  {
    const envFull = validateEnvelope(payload, { structuralOnly: true });
    if (!envFull.ok)
      return { ok: false, state: envFull.state === 'rejected' ? 'rejected' : 'invalid',
        reason: `信封校验拒绝：${envFull.reason}` };
  }
  // 任意嵌套对象层扫描（detail/info 等），但业务数组行是数据不是信封，不深扫行内字段
  const scanNodes = [];
  const collect = (v, d = 0, seen = new WeakSet()) => {
    if (!isPlain(v) || d > 12 || seen.has(v)) return;
    seen.add(v); scanNodes.push(v);
    for (const val of Object.values(v)) if (isPlain(val)) collect(val, d + 1, seen);
    seen.delete(v);
  };
  collect(payload);
  for (const node of scanNodes) {
    for (const k of probeAllKeys(node) ?? Object.keys(node)) {
      const nk = normKey(typeof k === 'symbol' ? (k.description ?? '') : k);
      let kv; try { kv = node[k]; } catch {
        return { ok: false, state: 'invalid', reason: '载荷字段读取异常，fail-closed' };
      }
      if (IDENTITY_KEYS.has(nk) && kv != null &&
          (typeof kv !== 'string' || kv !== String(id)))
        return { ok: false, state: 'rejected', reason: `载荷身份 ${String(k)}=${kv} 与任务 ${id} 不一致，串项拒绝` };
      // 非枚举/Symbol 信封拒绝键直探（ok:false 不可见亦拒绝）
      if (ENV_KEYS.has(nk)) {
        const layer2 = { [nk]: kv };
        if (payloadRejection(layer2))
          return { ok: false, state: 'rejected', reason: `载荷信封键 ${String(k)} 拒绝` };
      }
    }
    const layer = {};
    for (const k of Object.keys(node)) if (!Array.isArray(node[k])) layer[k] = node[k];
    const rej = payloadRejection(layer);
    if (rej) return { ok: false, state: 'rejected', reason: `业务拒绝：${rej}` };
  }
  const nested = nestedArrayRejection(id, payload);
  if (nested) return { ok: false, state: 'rejected', reason: nested };
  if (simulatedMarker(payload))
    return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  const shallow = {};
  for (const k of Object.keys(payload)) {
    const nk = normKey(k);
    if (ENV_KEYS.has(nk) || /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(nk))
      shallow[k] = payload[k];
  }
  for (const wk of Object.keys(payload)) {
    if (!WRAPPER_KEYS.includes(normKey(wk))) continue;
    const w = payload[wk];
    if (isPlain(w) && Object.keys(w).some((k) => ENV_KEYS.has(normKey(k)) ||
        /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(normKey(k))))
      shallow[wk] = w;
  }
  const env = validateEnvelope(shallow);
  if (!env.ok) return env;
  // 深层包装（data.meta 等）逐层同口径，不靠顶层 shallow 漏检
  for (const node of scanNodes) {
    const layer = {};
    for (const k of Object.keys(node)) {
      const nk = normKey(k);
      if (ENV_KEYS.has(nk) || /(error|fail|denied|blocked|unauthor|forbidden|locked|stale|expired)/.test(nk))
        layer[k] = node[k];
    }
    const layerEnv = validateEnvelope(layer);
    if (!layerEnv.ok) return layerEnv;
    const lv = nodeView(node);
    if (isTruthyFlag(lv.simulated) || isTruthyFlag(lv.dryrun))
      return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  }
  const view = nodeView(payload);
  if (isTruthyFlag(view.simulated) || isTruthyFlag(view.dryrun))
    return { ok: false, state: 'rejected', reason: '模拟载荷不判真实通过' };
  return { ok: true, empty: false };
}

// 写后置条件：权威集合口径（顶层集合键/data·result 包装内集合/顶层实体），
// ops/history/audit 历史节点不冒充权威集合。
function authoritative(back) {
  const collections = [];
  const entities = [];
  const collectFrom = (node, depth) => {
    if (Array.isArray(node)) { collections.push(node); return; }
    if (!isPlain(node) || depth > 2) return;
    let found = false;
    for (const k of Object.keys(node)) {
      // bars（K线）/members（池成员）不是写后置的权威集合：holdings/alerts/
      // paper 不得靠 bars/members 行冒充 verified。
      if (COLLECTION_KEYS.includes(normKey(k)) &&
          !['bars', 'members'].includes(normKey(k)) && Array.isArray(node[k])) {
        collections.push(node[k]); found = true;
      }
    }
    for (const k of Object.keys(node)) {
      if (['data', 'result'].includes(normKey(k))) collectFrom(node[k], depth + 1);
    }
    if (!found && collections.length === 0) entities.push(node);
    for (const k of Object.keys(node)) {
      if (['paper', 'account', 'entity', 'item', 'receiver'].includes(normKey(k)) && isPlain(node[k]))
        entities.push(node[k]);
    }
  };
  collectFrom(back, 0);
  const rows = collections.length
    ? collections.flatMap((c) => c.filter((x) => isPlain(x)))
    : entities;
  return { collections, entities, rows, hasCollection: collections.length > 0 };
}
const numEq = (a, b) => a != null && b != null && typeof a !== 'boolean' && typeof b !== 'boolean' && typeof a !== 'bigint' && typeof b !== 'bigint' && Number.isFinite(Number(a)) && Number(a) === Number(b);
const strEq = (a, b) => a != null && b != null && String(a) === String(b);
// batch28a：缺席判定 id 规范形——行 id:1 与 body id:'01' 是同一标识的
// 数字形态，仍在集合即未删除，不因字符串形态差异报已移除（虚假成功）。
// 仅缺席/存在匹配用 idEqCanon，字段一致性仍用 strEq 严格口径。
const idCanon = (v) => {
  if (typeof v === 'bigint') return 'n:' + v;
  if (typeof v === 'number' && Number.isSafeInteger(v)) return 'n:' + BigInt(v);
  if (typeof v === 'string' && /^[+-]?\d+$/.test(v.trim()))
    try { return 'n:' + BigInt(v.trim()); } catch { /* fallthrough */ }
  return 's:' + String(v);
};
const idEqCanon = (a, b) => a != null && b != null && idCanon(a) === idCanon(b);
const safeJson = (v) => { try { return JSON.stringify(v); } catch { return undefined; } };

export function writePostcondition(route, body = {}, back, opts = {}) {
  const fail = (reason) => ({ ok: false, reason });
  if (typeof route==='string' && (route.startsWith('/api/lock/pending-') ||
      route==='/api/settings/feishu' || route==='/api/feishu/probe'))
    return fail('该写入口已撤销，不接受历史回读');
  const pass = (checked, sufficient = true) => ({ ok: true, checked, sufficient });
  if (!isPlain(back) && !Array.isArray(back)) return fail('回读缺失，后置条件无从核对');
  const env = validateEnvelope(Array.isArray(back) ? { items: back } : back);
  if (!env.ok) return fail(`回读信封不通过：${env.reason}`);
  const auth = authoritative(back);
  // 权威集合矛盾：顶层 stale items 有行而 data 包装集合为空（或反之），
  // 两集合口径不一致不证明生效，不取对自己有利的一份。
  if (auth.collections.length > 1 &&
      auth.collections.some((c) => c.length === 0) &&
      auth.collections.some((c) => c.length > 0))
    return fail('回读权威集合互相矛盾（空集合与有行集合并存），不证明生效');
  // echo 回读（实体字段全是写入字段+信封/时间键、无服务端新增业务字段）
  // 不证明生效：echo+ts/timestamp 同样只是回声加时间戳。
  if (!auth.hasCollection && body && typeof body === 'object') {
    const bodyKeys = new Set(Object.keys(body).map(normKey));
    const envKeys = new Set(['ok', 'success', 'error', 'ts', 'timestamp', 'at',
      'time', 'updatedat', 'createdat', 'generatedat']); // state/status 是服务端实体字段，不算 echo
    auth.rows = auth.rows.filter((n) => {
      const ks = Object.keys(n);
      const echo = ks.length > 0 &&
        ks.every((k) => bodyKeys.has(normKey(k)) || envKeys.has(normKey(k))) &&
        ks.some((k) => bodyKeys.has(normKey(k)) &&
          JSON.stringify(n[k]) === JSON.stringify(body[k]));
      return !echo;
    });
  }
  const absenceOk = (checked) => auth.hasCollection ? pass(checked)
    : fail('回读无权威集合，目标缺席不能证明已删除');
  switch (route) {
    case '/api/holdings': {
      const codeEq = (n) => strEq(n.code ?? n.symbol, body.code);
      const idEq = (n) => strEq(n.id ?? n.holdingId, body.id);
      if (body.action === 'remove') {
        if (body.code == null && body.id == null) return fail('remove 缺 code/id，无从核对');
        const remaining = auth.rows.filter((n) =>
          (body.id != null ? idEqCanon(n.id ?? n.holdingId, body.id) : codeEq(n)) &&
          (body.accountId == null || n.accountId == null || strEq(n.accountId, body.accountId)));
        return remaining.length === 0 ? absenceOk('持仓已移除')
          : fail('权威集合仍含该持仓，删除未生效');
      }
      const ackId = isPlain(opts.ack) ? (opts.ack.id ?? opts.ack.holdingId ??
        opts.ack.data?.id ?? opts.ack.result?.id) : null;
      if (ackId != null && !auth.rows.some((n) => strEq(n.id ?? n.holdingId, ackId)))
        return fail('回读权威集合无 ack 绑定 id，旧行不冒充本次写入');
      // batch22 P3：同代码同账户重复行字段矛盾不忽略
      {
        const dup = auth.rows.filter((n) => codeEq(n) &&
          String(n.action ?? '') !== 'removed' &&
          (body.accountId == null || n.accountId == null ||
           strEq(n.accountId, body.accountId)));
        const sig = (n) => JSON.stringify([
          n.qty ?? n.quantity ?? n.shares ?? null,
          n.price ?? n.cost ?? null, n.name ?? null, n.date ?? null]);
        if (dup.length > 1 && new Set(dup.map(sig)).size > 1)
          return fail('回读同持仓重复行字段矛盾，不 verified');
      }
      let rows = auth.rows.filter((n) => codeEq(n) && String(n.action ?? '') !== 'removed');
      if (ackId != null) rows = rows.filter((n) => strEq(n.id ?? n.holdingId, ackId));
      if (body.id != null) rows = rows.filter(idEq);
      if (body.accountId != null) rows = rows.filter((n) => strEq(n.accountId, body.accountId));
      if (!rows.length)
        return fail(body.accountId != null
          ? '权威集合无本账户该持仓，串户/无绑定不算生效' : '权威集合无该持仓，写入未生效');
      const qty = body.qty ?? body.quantity ?? body.shares;
      const price = body.price ?? body.cost;
      for (const n of rows) {
        if (qty != null && !numEq(n.qty ?? n.quantity ?? n.shares, qty))
          return fail('回读持仓数量与写入不一致或矛盾');
        if (price != null && !numEq(n.price ?? n.cost, price))
          return fail('回读持仓价格/成本与写入不一致或缺失');
        if (body.name != null && !strEq(n.name, body.name))
          return fail('回读持仓名称与写入不一致或缺失');
        if (body.date != null && !strEq(n.date, body.date))
          return fail('回读持仓日期与写入不一致或缺失');
      }
      const checkedAny = ackId != null || body.id != null || body.accountId != null;
      if (!checkedAny)
        return { ok: false, reason: '持仓回读无 ack/账户绑定，旧行不证明本次写入', bindingRequired: true };
      return pass('持仓存在且字段一致', checkedAny);
    }
    case '/api/fast-stock-moves/watch': {
      if (typeof body.enabled !== 'boolean') return fail('关注开关写入非布尔，无从核对');
      const rows = auth.rows.filter((n) => strEq(n.code ?? n.symbol, body.code) &&
        typeof n.enabled === 'boolean');
      if (!rows.length || rows.some((n) => n.enabled !== (body.enabled === true)))
        return fail('权威集合关注开关与写入不一致或矛盾');
      return pass('关注开关一致');
    }
    case '/api/paper': {
      const want = { start: ['running', 'started', 'on'], stop: ['stopped', 'off'],
        pause: ['paused'], resume: ['running', 'resumed'] }[body.action];
      let nodes = auth.rows.filter((n) => n.state != null || n.status != null || n.accountId != null);
      if (body.accountId != null) {
        nodes = nodes.filter((n) => strEq(n.accountId, body.accountId));
        if (!nodes.length) return fail('权威回读无本账户模拟盘状态，串账不算生效');
      }
      if (!nodes.length) return fail('权威回读无模拟盘状态');
      if (!want) {
        const known = ['running', 'started', 'on', 'stopped', 'off', 'paused', 'resumed'];
        if (!nodes.some((n) => known.includes(String(n.state ?? n.status ?? '').toLowerCase())))
          return fail('toggle 回读无已知模拟盘状态');
        return pass('paper toggle 实体与状态存在（严格回读核对）', false);
      }
      const states = nodes.map((n) => String(n.state ?? n.status ?? '').toLowerCase()).filter(Boolean);
      if (!states.length || states.some((s) => !want.includes(s)))
        return fail(`权威回读模拟盘状态不在期望 ${want.join('/')} 内或矛盾`);
      return pass('模拟盘状态一致');
    }
    case '/api/opportunity-radar/receiver': {
      const prefs = body.prefs ?? body.preferences;
      let checked = false;
      if (prefs != null && (!isPlain(prefs) || Object.keys(prefs).length === 0))
        return fail('接收偏好写入为空 prefs，无可核对内容，不 verified');
      if (prefs != null) {
        const match = auth.rows.some((n) => {
          const rp = n.prefs ?? n.preferences;
          // batch28a：prefs 循环/BigInt/Symbol 不抛错崩溃，safeJson
          // undefined 即不可核对 fail-closed（Symbol 两侧均 undefined
          // 不得判一致，须原始值严格相等才算）。
          return isPlain(rp) && Object.entries(prefs).every(([k, v]) => {
            const a = safeJson(rp[k]); const b = safeJson(v);
            return a !== undefined && b !== undefined ? a === b : rp[k] === v &&
              typeof v !== 'object' && typeof v !== 'symbol' &&
              typeof v !== 'bigint' && typeof v !== 'function';
          });
        });
        if (!match) return fail('权威回读接收偏好与写入不一致或缺失');
        checked = true;
      }
      if (body.revision != null) {
        const revs = auth.rows.filter((n) => Number.isSafeInteger(n.revision)).map((n) => n.revision);
        if (!revs.some((r) => r > body.revision)) return fail('回读 revision 未推进，偏好未生效');
        checked = true;
      }
      if (!checked && !auth.rows.some((n) => n.prefs != null || n.preferences != null ||
          n.enabled != null || n.revision != null))
        return fail('权威回读无接收偏好实体');
      return pass(checked ? '接收偏好已核对' : '接收偏好以严格回读核对', checked);
    }
    case '/api/risk-workbench/alerts': {
      if (['ack', 'acknowledge', 'dismiss', 'resolve'].includes(body.action)) {
        if (body.id == null || body.id === '') return fail('提醒 ack 缺 id，无从核对');
        const rows = auth.rows.filter((n) => idEqCanon(n.id ?? n.alertId, body.id));
        const done = ['acked', 'acknowledged', 'dismissed', 'resolved', 'closed'];
        if (rows.length)
          return rows.every((n) => done.includes(String(n.state ?? n.status ?? '').toLowerCase()))
            ? pass('提醒状态已处理') : fail('权威回读提醒状态未转为已处理');
        return absenceOk('提醒已移除');
      }
      if (body.action === 'update' && (body.id == null || body.id === ''))
        return fail('提醒 update 缺 id，无从核对');
      const ackId = isPlain(opts.ack) ? (opts.ack.id ?? opts.ack.alertId ??
        opts.ack.data?.id ?? opts.ack.result?.id) : null;
      if (body.action === 'create' && ackId == null && body.id == null)
        return { ok: false, reason: '提醒创建回读无 ack id 绑定，旧提醒不证明本次创建', bindingRequired: true };
      if (ackId != null && !auth.rows.some((n) => strEq(n.id ?? n.alertId, ackId)))
        return fail('回读权威集合无 ack 绑定 id，旧提醒不冒充本次创建');
      // batch22 P3：同 id 重复提醒行字段矛盾不忽略
      {
        const targetId = ackId ?? body.id;
        if (targetId != null) {
          const dup = auth.rows.filter((n) => strEq(n.id ?? n.alertId, targetId));
          const sig = (n) => JSON.stringify([n.code ?? n.symbol ?? null,
            n.level ?? null, n.note ?? null]);
          if (dup.length > 1 && new Set(dup.map(sig)).size > 1)
            return fail('回读同提醒重复行字段矛盾，不 verified');
          if (dup.some((n) =>
              (body.code != null && !strEq(n.code ?? n.symbol, body.code)) ||
              (body.level != null && !strEq(n.level, body.level)) ||
              (body.note != null && !strEq(n.note, body.note))))
            return fail('回读提醒字段与写入矛盾，不 verified');
        }
      }
      const rows = auth.rows.filter((n) =>
        (ackId != null ? strEq(n.id ?? n.alertId, ackId)
          : body.id != null ? strEq(n.id ?? n.alertId, body.id)
          : strEq(n.code ?? n.symbol, body.code)) &&
        (body.level == null || strEq(n.level, body.level)) &&
        (body.note == null || strEq(n.note, body.note)));
      if (!auth.hasCollection || !rows.length)
        return fail('权威集合无该提醒，创建/更新未生效');
      return pass('提醒存在且字段一致');
    }
    case '/api/lock/revoke': {
      if (body.id == null || body.id === '') return fail('撤销缺 id，无从核对');
      const rows = auth.rows.filter((n) => idEqCanon(n.id ?? n.deviceId, body.id));
      return rows.length === 0 ? absenceOk('设备已撤销') : fail('权威集合仍含该设备，撤销未生效');
    }
    case '/api/lock/devices': {
      if (!auth.hasCollection) return fail('回读无权威设备集合，清理无从核对');
      const bad = auth.rows.some((n) => n.id == null && n.deviceId == null);
      return bad ? fail('设备集合含非设备行（疑似 echo），不报成功')
        : pass('设备集合为权威集合（严格回读核对）', false);
    }
    case '/api/backtest': {
      const neg = (v) => typeof v === 'string' && /failed|failure|error|失败|错误/i.test(v);
      const metricsOf = (n) => {
        const m = n.result ?? n.metrics;
        return isPlain(m) && Object.values(m).some((v) =>
          (typeof v === 'number' && Number.isFinite(v)) ||
          (isPlain(v) && Object.values(v).some((x) => typeof x === 'number' && Number.isFinite(x))));
      };
      const candidates = auth.rows.filter((n) => !neg(n.summary) && metricsOf(n));
      if (!candidates.length) return fail('权威回读无回测结果指标');
      const ack = opts.ack;
      const bindOf = (o) => o?.runId ?? o?.jobId ?? o?.id;
      const ackBind = isPlain(ack) ? bindOf(ack) : null;
      if (ackBind != null) {
        if (!candidates.some((n) => strEq(bindOf(n), ackBind) || strEq(n.runId ?? n.jobId, ackBind)))
          return fail('回测结果与本次运行标识不绑定（疑似旧结果）');
        return pass('回测结果存在且绑定本次运行');
      }
      return pass('回测结果存在（无运行绑定，严格回读核对）', false);
    }
    default:
      return fail('未知写路由，无后置条件定义，不报成功');
  }
}

// executor 会话信任（第三轮）：登记权收归服务端权威对象（闭包 WeakMap 快照），
// 公开 registerTrustedSession 自登记已废弃；登记后改 role/sub 视为篡改拒绝。
const sessionAuthorities = new WeakSet();
const sessionField = (session, key) => Object.getOwnPropertyDescriptor(session, key)?.value;
export function createSessionTrustAuthority() {
  const snapshots = new WeakMap();
  let owner = null;
  const authority = Object.freeze({
    register(session) {
      if (!isPlain(session)) throw new Error('session-authority: 会话必须是普通对象');
      const sub = sessionField(session, 'sub');
      if (typeof sub !== 'string' || !sub.trim() || sub !== sub.trim() || (owner !== null && sub !== owner))
        throw new Error('session-authority: 本人身份不一致');
      if (sessionField(session, 'role') !== 'edit')
        throw new Error('session-authority: 仅接受本人会话');
      if (!Number.isFinite(session.expiresAt))
        throw new Error('session-authority: 会话缺过期时间');
      // accountIds（服务端会话归属账户清单，第五轮）：登记时快照冻结，
      // 登记后增删账户视为篡改；缺失=null（未声明归属，集成义务另行核对）。
      let accountIds = null;
      if (session.accountIds != null) {
        // batch26b：先查长度再展开/遍历，稀疏大数组不致 DoS（与 auth 同口径）
        if (!Array.isArray(session.accountIds) ||
            session.accountIds.length > 1000 ||
            session.accountIds.some((a) => typeof a !== 'string' || !a || a.trim() !== a))
          throw new Error('session-authority: accountIds 必须是无空白字符串数组');
        accountIds = Object.freeze([...new Set(session.accountIds)]);
      }
      snapshots.set(session, Object.freeze({
        sub, role: 'edit', sid: session.sid ?? null,
        expiresAt: session.expiresAt, accountIds,
      }));
      owner = sub;
      return session;
    },
    revoke(session) { snapshots.delete(session); },
    gate({ role, session, now = Date.now() } = {}) {
      if (typeof now !== 'number' || !Number.isFinite(now))
        return { ok: false, reason: '会话核验时间非法（now 非有限数），fail-closed' };
      if (!session || typeof session !== 'object' || Array.isArray(session))
        return { ok: false, reason: '会话形态非法' };
      const snap = snapshots.get(session);
      if (!snap) return { ok: false, reason: '会话未经服务端权威登记，不可信' };
      if (sessionField(session, 'role') !== snap.role || sessionField(session, 'sub') !== snap.sub ||
          ((session.sid ?? null) !== snap.sid))
        return { ok: false, reason: '会话登记后被篡改，拒绝执行' };
      // batch26b：登记后 accountIds 被换成稀疏大数组时先查长度，
      // 不展开致 DoS（auth snapshotRecord 已同口径，gate 曾漏）。
      const curAccounts = session.accountIds == null ? null
        : Array.isArray(session.accountIds) && session.accountIds.length <= 1000
          ? [...new Set(session.accountIds)] : 'invalid';
      if (JSON.stringify(curAccounts) !== JSON.stringify(snap.accountIds))
        return { ok: false, reason: '会话账户归属登记后被篡改，拒绝执行' };
      if (isTruthyFlag(session.revoked)) return { ok: false, reason: '会话已吊销' };
      const exp = Number.isFinite(session.expiresAt)
        ? Math.min(snap.expiresAt, session.expiresAt) : snap.expiresAt;
      if (exp <= now) return { ok: false, reason: '会话已过期' };
      if (role != null && role !== snap.role)
        return { ok: false, reason: '自报角色与会话角色不一致，拒绝执行' };
      // trusted 恒 false：本对象可在任何 JS 环境自建自登记，代码层无法
      // 证明它由服务端持有；registered 只证明登记后未篡改。服务端授权
      // 真源是 auth 实例签发记录 + token 验签，不是本标记。
      return { ok: true, role: snap.role, trusted: false, registered: true,
        sub: snap.sub, accountIds: snap.accountIds };
    },
  });
  sessionAuthorities.add(authority);
  return authority;
}
/** 已废弃：公开自登记等于无信任。保留导出仅为旧导入 fail-closed 报错。 */
export function registerTrustedSession() {
  throw new Error('registerTrustedSession 已废弃：须由服务端 createSessionTrustAuthority 登记');
}
export function executorSessionGate(input = {}) {
  // batch94: null 入参解构 TypeError 掩盖 fail-closed;authority
  // 抛错/返回弱 ok('yes') 此前直通,统一收紧为严格判定。
  const { role, session, authority,
    now = Date.now() } =
    input && typeof input === 'object' && !Array.isArray(input)
      ? input : {};
  if (typeof now !== 'number' || !Number.isFinite(now))
    return { ok: false, reason: '会话核验时间非法（now 非有限数），fail-closed' };
  if (session == null) return { ok: false, reason: '无服务端会话，自报角色不执行' };
  if (!sessionAuthorities.has(authority))
    return { ok: false, reason: '会话无登记核验，不可信' };
  let verdict;
  try { verdict = authority.gate({ role, session, now }); }
  catch { return { ok: false, reason: '服务端权威核验异常，fail-closed' }; }
  if (!verdict || typeof verdict !== 'object' ||
      verdict.ok !== true || verdict.role !== 'edit' || verdict.registered !== true)
    return { ok: false,
      reason: typeof verdict?.reason === 'string' ? verdict.reason
        : '服务端权威核验未严格通过，fail-closed' };
  return verdict;
}

// 前端幂等键保留：同意图重试复用同一键；成功终态后释放，失败/未知保留 30 分钟。
const IDEM_RETENTION_MS = 30 * 60 * 1000;
const retainedKeys = new Map();
const _fnIds = new WeakMap(); const _symIds = new Map(); let _idSeq = 0;
const _identityId = (v) => {
  const store = typeof v === 'function' ? _fnIds : _symIds;
  if (!store.has(v)) store.set(v, ++_idSeq);
  return store.get(v);
};
export function idempotencyScope(actor, route, body) {
  // canonical 编码类型域隔离（batch21 M4）：每类值带类型标签，
  // {__num:'-0'} 普通对象与 -0、"1"与1、[1]与{0:1}、Map/Set/Date/
  // RegExp/Error/undefined/null 互不碰撞；同意图（键序不同）仍同键。
  // batch28a：共享 DAG/深嵌防 DoS——节点预算+深度上限，超限抛受控
  // 错误 fail-closed（不产出可碰撞的截断键、不栈溢出崩溃）；
  // 数组命名属性/Symbol 键/非枚举键纳入 canon，不同意图不同键。
  let budget = 20000;
  const canon = (v, seen = new WeakMap(), depth = 0) => {
    if (--budget < 0 || depth > 64)
      throw new Error('idempotency-scope: 载荷过大/过深，fail-closed');
    if (v === null) return ['null'];
    if (v === undefined) return ['undef'];
    if (typeof v === 'number') return ['num', Object.is(v, -0) ? '-0' : String(v)];
    if (typeof v === 'string') return ['str', v];
    if (typeof v === 'boolean') return ['bool', v];
    if (typeof v === 'bigint') return ['bigint', String(v)];
    if (typeof v === 'function') return ['fn', _identityId(v)];
    if (typeof v === 'symbol') return ['sym', _identityId(v)];
    if (v instanceof Date) return ['date', Number.isFinite(v.getTime()) ? v.toISOString() : 'invalid'];
    if (v instanceof RegExp) return ['regexp', String(v)];
    if (v instanceof Error) return ['error', v.name, v.message];
    if (seen.has(v)) return ['cycle'];
    seen.set(v, true);
    try {
      if (Array.isArray(v)) {
        const named = Reflect.ownKeys(v)
          .filter((k) => k !== 'length' &&
            !(typeof k === 'string' && /^(0|[1-9]\d*)$/.test(k) && +k < v.length))
          .map((k) => [typeof k === 'symbol' ? ['symkey', _identityId(k)] : ['key', k],
            canon(v[k], seen, depth + 1)]);
        return ['arr', v.map((x) => canon(x, seen, depth + 1)), named];
      }
      if (v instanceof Map) {
        const entries = [...v.entries()].map(([k, val]) =>
          [canon(k, seen, depth + 1), canon(val, seen, depth + 1)]);
        entries.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        return ['map', entries];
      }
      if (v instanceof Set) {
        const items = [...v].map((x) => canon(x, seen, depth + 1));
        items.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
        return ['set', items];
      }
      const keys = Reflect.ownKeys(v).sort((a, b) =>
        String(a.description ?? a).localeCompare(String(b.description ?? b)));
      return ['obj', keys.map((k) => [
        typeof k === 'symbol' ? ['symkey', _identityId(k)] : ['key', k],
        canon(v[k], seen, depth + 1)])];
    } finally { seen.delete(v); }
  };
  return JSON.stringify([canon(actor ?? null), canon(route ?? null), canon(body ?? {})]);
}
// batch70：显式幂等键与服务端同一格式预检（8–128 字符，字母/数字/
// 点/下划线/连字符）；格式非法在 POST 前拒绝，不发必然被服务端 400
// 的请求、更不静默换成自动键掩盖调用方意图。
export const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9._-]{8,128}$/;
export const isValidIdempotencyKey = (v) =>
  typeof v === 'string' && IDEMPOTENCY_KEY_RE.test(v);
// batch70：未知终态统一提示——POST 已发出后结果未知时禁止换键重写，
// 只能同键重试查终态（换键绕过服务端去重可重复落库）。
export const UNKNOWN_WRITE_NOTE =
  '结果未知（可能已落库）；保留幂等键，同键重试查终态，禁止换键重写';
// batch70：服务端写终态分类单一真源（executeWrite/writeReadback 共用）。
// error-unknown/in-progress/conflict/readback-* 透传原终态，不压成
// rejected（压平会诱导改参/换键重提）；未知 state fail-closed 为
// error-unknown。仅看顶层 state（服务端 outcome 形态）；业务实体
// state（running/paused/acked 等）与成功终态返回 null 交 ack 信封判定。
const SERVER_PASSTHROUGH_STATES = new Set(['error-unknown', 'in-progress',
  'conflict', 'invalid-ack']);
const SERVER_KNOWN_STATES = new Set([...TERMINAL_OK_STATUS, ...PENDING_STATUS,
  'verified', 'running', 'started', 'on', 'stopped', 'off', 'paused',
  'resumed', 'acked', 'acknowledged', 'dismissed', 'resolved', 'closed',
  'open', 'active', 'idle', 'enabled', 'disabled', 'rejected', 'denied',
  'failed', 'failure', 'error', 'invalid', 'unauthorized', 'forbidden',
  'locked', 'stale', 'expired', 'capacity',
  'read-not-write', 'needs-confirm', 'unconfirmed', 'disabled-write']);
export function classifyServerWriteState(result) {
  if (!result || typeof result !== 'object' || Array.isArray(result))
    return null;
  const raw = result.state;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const st = normStatus(raw);
  if (SERVER_PASSTHROUGH_STATES.has(st) || st.startsWith('readback-'))
    return { state: st, passthrough: true };
  if (SERVER_KNOWN_STATES.has(st) || SERVER_KNOWN_STATES.has(st.replace(/-/g, '')))
    return null;
  // 未知 state：服务端可能已落库而终态词表不认识，fail-closed 未知，
  // 不报成功、不压 rejected 诱导换键。
  return { state: 'error-unknown', passthrough: false, unknownState: raw };
}
export function retainIdempotencyKey(scope, explicitKey) {
  const now = Date.now();
  for (const [k, v] of retainedKeys) if (now - v.at > IDEM_RETENTION_MS) retainedKeys.delete(k);
  if (typeof explicitKey === 'string' && explicitKey) {
    // batch70：显式键同样写入保留表——断链后重试省略键时沿用原显式
    // 键查终态，不生成新键重复落库（旧口径显式键不保留）。
    retainedKeys.set(scope, { key: explicitKey, at: now });
    return explicitKey;
  }
  const hit = retainedKeys.get(scope);
  if (hit) return hit.key;
  const key = 'w-' + now + '-' + Math.random().toString(36).slice(2, 12);
  retainedKeys.set(scope, { key, at: now });
  return key;
}
export function settleIdempotencyKey(scope, done) {
  if (done === true) retainedKeys.delete(scope);
}
