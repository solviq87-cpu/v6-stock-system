// 第十批专用读数 + 423条首轮审查整改（C10/C12/C29/EV02/EV03/FD006/UI07）。
// 纯函数：不发请求、不造数据，缺失如实（null/unknown），unknown 优先于 ok。
import { safeDisplay, classifyRequestError } from './muse-wiring-batch12.mjs';
import { payloadRejection, observationSimulated, simulatedMarker, rowRejection, hasRevokedRow, nativeFourteenReview, fourteenAvailableAt } from './muse-wiring-state.mjs';
import { stripSensitive, redactText } from './muse-wiring-sensitive.mjs';
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export { safeDisplay, classifyRequestError };

// C01/C12/FD006：/api/diag 可能 HTTP 200 且 ok=false。仅当 financial.error
// 明确可识别时按部分失败分区展示；ok=false 无分区错误整体异常，不吞身份/网络错误。
// 逐项展开标量，缺字段显 —，绝不 undefined/[object Object]/仅条数。
export function diagView(p, opts = {}) {
  if (!isObj(p)) return { ok: false, state: 'missing', financialError: null, sections: [], note: '诊断无数据，如实显示' };
  // batch23 H5：模拟/吊销诊断不 ready、清业务分区（不走 financial 部分失败路径）
  if (simulatedMarker(p))
    return { ok: false, state: 'simulated', financialError: null, sections: [],
      note: '诊断为模拟数据（非真实），不报正常' };
  if (hasRevokedRow(p) ||
      ['revoked', 'banned', 'deactivated', 'invalidated'].some((k) => p[k] === true))
    return { ok: false, state: 'error', financialError: null, sections: [],
      note: '诊断回包已吊销/封禁，不报正常' };
  const keys = ['backoff', 'dayGuard', 'financial', 'notificationArchive'];
  const sections = keys.map(key => {
    const value = own(p, key) ? p[key] : null;
    const rows = isObj(value)
      ? Object.entries(value).slice(0, 12).map(([field, v]) => ({
          field, display: safeDisplay(v, field), missing: v == null,
        }))
      : value == null ? [] : [{ field: key, display: safeDisplay(value, key), missing: false }];
    return {
      key,
      present: own(p, key) && p[key] != null,
      rows,
      error: key === 'financial' ? (p.financial?.error ?? null) : null,
    };
  });
  const financialError = p.financial?.error ?? null;
  if (opts.expectDay && p.day != null && String(p.day).slice(0, 10) !== String(opts.expectDay).slice(0, 10)) {
    return { ok: false, state: 'stale', financialError, sections,
      note: '诊断日期与期望日不一致，不报正常' };
  }
  if (Object.is(p.allowed, false)) {
    return { ok: false, state: 'permission', financialError, sections, note: '无访问权限' };
  }
  if (payloadRejection(p) && !(financialError && Object.is(p.ok, false) && p.error == null && !p.locked && !p.stale)) {
    return {
      ok: false,
      state: financialError ? 'partial' : 'error',
      financialError,
      sections,
      note: financialError
        ? '诊断部分失败：财务区错误单列，其余分区逐项可读（身份/网络错误不走此路径）'
        : '诊断 ok=false 且无明确分区错误，整体按异常显示，不冒充部分可用',
    };
  }
  const presentCount = sections.filter(x => x.present).length;
  if (financialError) {
    return { ok: false, state: 'partial', financialError, sections,
      note: '诊断财务区错误单列，其余分区逐项可读' };
  }
  if (p.ok !== true) {
    return { ok: false, state: presentCount ? 'partial' : 'missing', financialError, sections,
      note: '诊断 ok 未明确为 true，不报正常' };
  }
  if (presentCount === 0) {
    return { ok: false, state: 'missing', financialError, sections,
      note: '诊断 ok=true 但四分区全缺失，不报正常' };
  }
  return { ok: true, state: presentCount < sections.length ? 'partial' : 'ready',
    financialError, sections,
    note: presentCount < sections.length ? '诊断分区不完整' : null };
}

// 诊断请求抛错分类：身份(401/403)与网络错误原样上抛展示，不降级为部分失败。
export function diagErrorView(e) {
  const c = classifyRequestError(e);
  return { state: 'error', kind: c.kind, label: c.label, message: c.message, retryable: c.retryable,
    note: c.kind === 'identity' ? '身份失效：清除旧身份内容后重新登录，不展示旧诊断'
      : c.kind === 'network' ? '网络错误：未取得诊断，不展示旧结果' : '诊断查询失败，原错误保留' };
}

// C03 通用查询与 poolBoard 共用状态判断：先锁定、缺档、未就绪，最后真实空池。
export function poolGenericState(p, opts = {}) {
  if (p == null) return { state: 'missing', label: '缺档（无数据，不计0）', count: null };
  if (Array.isArray(p)) {
    if (simulatedMarker(p))
      return { state: 'simulated', label: '模拟数据（非真实，不计0）', count: null };
    const rejArr = payloadRejection(p);
    if (rejArr)
      return { state: rejArr === 'locked' ? 'locked' : rejArr === 'stale' ? 'stale' : 'error',
        label: '查询业务失败（不计0）', count: null };
    const good = p.filter((r) => !simulatedMarker(r) && !rowRejection(r));
    if (p.length && !good.length)
      return { state: 'error', label: '行数据拒绝（不计0）', count: null };
    return good.length
      ? { state: 'ready', label: '正常', count: good.length }
      : { state: 'empty', label: '真实空池', count: 0 };
  }
  if (!isObj(p)) return { state: 'missing', label: '缺档（格式未知，不计0）', count: null };
  // batch23 H1：对象形池与数组形同口径查模拟（此前对象分支不查，
  // simulated 池 ready 透传）
  if (simulatedMarker(p))
    return { state: 'simulated', label: '模拟数据（非真实，不计0）', count: null };
  const rej10 = payloadRejection(p);
  if (rej10) {
    return { state: rej10 === 'locked' ? 'locked' : rej10 === 'stale' ? 'stale' : 'error',
      label: rej10 === 'locked' ? '无权限（非空池）' : '查询业务失败（不计0）', count: null };
  }
  if (Object.is(p.allowed, false)) return { state: 'locked', label: '无权限（非空池）', count: null };
  const pState = String(p.state ?? p.status ?? '').toLowerCase();
  if (['missing', 'unknown', 'not-run', 'not_run', 'unjudged', 'unavailable'].includes(pState)) {
    return { state: 'missing', label: '未运行/未判定（不计0）', count: null };
  }
  if (opts.expectDay) {
    const day = p.tradeDate ?? p.day ?? p.snapshotDay ?? null;
    if (day == null) return { state: 'missing', label: '日期缺失（不计0）', count: null };
    if (String(day).slice(0, 10) !== String(opts.expectDay).slice(0, 10)) {
      return { state: 'stale', label: '日期不一致（不计0）', count: null };
    }
  }
  if (p.locked === true) return { state: 'locked', label: '已锁定（非空池）', count: null };
  if (p.freezeUnavailable === true || p.unavailable === true || Object.is(p.ready, false)) {
    return { state: 'missing', label: '缺档/未就绪（不计0）', count: null };
  }
  if (/simulat|mock|demo|模拟|演示/.test(pState))
    return { state: 'simulated', label: '模拟数据（非真实，不计0）', count: null };
  const rows = ['rows', 'items', 'candidates', 'list', 'pool']
    .map(k => p[k]).find(Array.isArray);
  if (!rows) return { state: 'missing', label: '缺档（无行数据，不计0）', count: null };
  // batch23 H1：行拒绝/模拟行过滤计数，全坏不 ready 不计 0
  const good = rows.filter((r) =>
    !(r && typeof r === 'object' && (simulatedMarker(r) || rowRejection(r))));
  if (rows.length && !good.length)
    return { state: 'error', label: '行数据拒绝（不计0）', count: null };
  return good.length
    ? { state: 'ready', label: '正常', count: good.length }
    : { state: 'empty', label: '真实空池', count: 0 };
}

// C06/EV02：fourteenReview 逐项证据（观察值/阈值/单位/时点/来源/原因/失效条件），
// unknown 优先于 ok；标注收盘复算。缺字段 null 显 —，不猜。
// Native comparisons are ORs of ANDs. Preserve the unrounded operands in
// the explanation and project the number of matching branches to the scalar
// evidence pipeline. A missing alternative is not a confirmed miss.
const compare14={'>=':(a,b)=>a>=b,'>':(a,b)=>a>b,'<=':(a,b)=>a<=b,'<':(a,b)=>a<b,'==':(a,b)=>a===b};
const shapes14=[null,['2'],['1'],['322'],['2'],['11'],['4'],['1'],['4'],['3'],['1','2'],['1'],['1'],['2'],['2']];
export function lateReviewClock(x,r){
  return r.delayedReceipt===true && Number.isSafeInteger(r.evaluatedAt) &&
    x.at===r.availableAt && r.availableAt===fourteenAvailableAt(r) &&
    x.at<=r.evaluatedAt && r.evaluatedAt<=Date.now() &&
    [r.receivedAt,r.historyReceivedAt].every(t=>Number.isSafeInteger(t)&&t<8e15&&t>0&&
      new Date(t+28800000).toISOString().slice(0,10)>r.tradeDate) &&
    Number.isSafeInteger(r.quoteAt) && r.quoteAt>0 && r.quoteAt<r.receivedAt &&
    new Date(r.quoteAt+28800000).toISOString().slice(0,10)===r.tradeDate &&
    r.quoteAt>=Date.parse(r.tradeDate+'T15:00:00+08:00');
}
export function nativeComparison(x,r) {
  if (x.unknown || typeof x.source!=='string' || !x.source.trim() || !Number.isSafeInteger(x.at) || x.at>r.evaluatedAt ||
      x.at<1 || x.at>8e15 || !Number.isSafeInteger(r.evaluatedAt) ||
      (r.delayedReceipt===true?!lateReviewClock(x,r):new Date(x.at+28800000).toISOString().slice(0,10)!==r.tradeDate) ||
      !Array.isArray(x.branches)||x.branches.length>3||
      !shapes14[x.i]?.includes(x.branches.map(b=>Array.isArray(b)&&b.length<=4?b.length:'?').join(''))) return null;
  const results=[], descriptions=[];
  for (const branch of x.branches) {
    const values=[], notes=[];
    for (const c of branch) {
      if (!c || !Number.isFinite(c.threshold) || typeof c.op!=='string' || !own(compare14,c.op) ||
          typeof c.field!=='string' || typeof c.unit!=='string' || rowRejection(c)) return null;
      if (!Number.isFinite(c.val) && c.val!==null) return null;
      values.push(c.val===null?null:compare14[c.op](c.val,c.threshold));
      notes.push(c.field+' '+(c.val??'未知')+' '+c.op+' '+c.threshold+' '+c.unit);
    }
    results.push(values.includes(false)?false:values.includes(null)?null:true);
    descriptions.push(notes.join(' 且 '));
  }
  if (!results.includes(true) && results.includes(null)) return null;
  const scalar=x.branches.length===1 && x.branches[0].length===1;
  const {val,op,threshold,unit}=scalar?x.branches[0][0]:{val:results.filter(Boolean).length,op:'>=',threshold:1,unit:'个满足分支'};
  return {val,op,threshold,unit,
    reason:(r.delayedReceipt?'事后取得，仅复盘。':'')+descriptions.join(' 或 '), pass:results.includes(true) };
}

export function fourteenView(p, expect = {}) {
  // batch23 H5：模拟/吊销十四条件不 ready、清判定项
  if (isObj(p) && observationSimulated('/api/analyze',p))
    return { state: 'simulated', status: null, tradeDate: null,
      quoteRecordId: null, quoteAt: null, receivedAt: null, evaluatedAt: null,
      evaluatorVersion: null, items: [], judged: 0, total: 0,
      note: '模拟数据（非真实），不判十四条件' };
  if (isObj(p) && hasRevokedRow(p))
    return { state: 'error', status: null, tradeDate: null,
      quoteRecordId: null, quoteAt: null, receivedAt: null, evaluatedAt: null,
      evaluatorVersion: null, items: [], judged: 0, total: 0,
      note: '十四条件含吊销行，不判正常' };
  const r = isObj(p) ? p.fourteenReview : null;
  if (!isObj(r)) {
    return { state: 'missing', status: null, items: [], judged: 0, total: 0, note: 'fourteenReview 缺失，如实显示' };
  }
  const native = nativeFourteenReview(r);
  const items = (Array.isArray(r.items) ? r.items : []).map((x, idx) => {
    if (!isObj(x)) return { i: idx + 1, name: null, val: null, note: null, unknown: true, label: '未判定',
      threshold: null, unit: null, source: null, at: null, reason: '条目格式未知', invalidation: null };
    const check=native?nativeComparison(x,r):null;
    const recomputed=native?(check?.pass??null):
      (Number.isFinite(x.val)&&Number.isFinite(x.threshold)&&own(compare14,x.op))?compare14[x.op](x.val,x.threshold):null;
    const row=native?{...x}:x;
    if(native)delete row.ok;
    const rejected=rowRejection(row);
    const unknown = x.unknown === true || x.status === 'unknown' || recomputed===null || !!rejected ||
      (native && x.ok!==recomputed);
    if(native)x={...x,...check,at:x.at??null};
    const ev = isObj(x.evidence) ? x.evidence : {};
    return {
      i: x.i ?? idx + 1,
      name: x.name ?? null,
      val: unknown ? null : x.val,
      note: x.note ?? null,
      unknown,
      label: unknown ? '未判定' : (recomputed ? '满足' : '未满足'),
      conflict: recomputed!==null&&typeof x.ok==='boolean'&&x.ok!==recomputed,
      threshold: x.threshold ?? null,
      op: x.op ?? null,
      unit: x.unit ?? ev.unit ?? null,
      source: x.source ?? ev.source ?? null,
      at: native ? x.at : x.at ?? x.observedAt ?? ev.observedAt ?? ev.availableAt ?? r.evaluatedAt ?? null,
      reason: typeof x.reason === 'string' ? x.reason
        : typeof x.missing === 'string' ? x.missing
        : unknown ? (x.note ?? '证据不足，未判定') : null,
      invalidation: x.invalidation ?? ev.invalidation ?? null,
    };
  });
  const identityBad =
    (expect.code && (r.code ?? p.code) != null && String(r.code ?? p.code) !== String(expect.code)) ||
    (expect.code && (r.code ?? p.code) == null && p.code == null && expect.requireCode) ||
    (expect.date && r.tradeDate != null && String(r.tradeDate).slice(0, 10) !== String(expect.date).slice(0, 10));
  const incomplete = items.length !== 14 || items.some(x => x.unknown) ||
    !r.tradeDate || !/^\d{4}-\d{2}-\d{2}$/.test(String(r.tradeDate));
  return {
    state: payloadRejection(p) ? 'error'
      : identityBad ? 'identity_mismatch'
      : r.status !== 'available' ? 'missing'
      : incomplete ? 'partial' : 'ready',
    status: r.status ?? null,
    tradeDate: r.tradeDate ?? null,
    quoteRecordId: r.quoteRecordId ?? null,
    quoteAt: r.quoteAt ?? null,
    receivedAt: r.receivedAt ?? null,
    evaluatedAt: r.evaluatedAt ?? null,
    evaluatorVersion: r.evaluatorVersion ?? null,
    items,
    judged: items.filter(x => !x.unknown).length,
    total: items.length,
    note: '收盘复算口径；原始筛选用同日 state.myrules',
  };
}

// C29/EV03：strategy36 目录与逐条判定分列。research_candidate=研究候选（非正式入池），
// 与 not_matched（未命中）、insufficient_data（证据不足未判定）、disabled（停用）分开计数。
function compare36(c){
  if (!c || c.missing || typeof c.op!=='string')return null;
  const a=c.value,b=c.threshold;
  if(c.op==='eq'&&typeof a==='boolean'&&typeof b==='boolean')return a===b;
  if(!Number.isFinite(a))return null;
  if(c.op==='between')return Array.isArray(b)&&b.length===2&&Number.isFinite(b[0])&&
    Number.isFinite(b[1])&&b[0]<=b[1]?a>=b[0]&&a<=b[1]:null;
  const aliases={gte:'>=',gt:'>',lte:'<=',lt:'<',eq:'=='};
  const op=own(aliases,c.op)?aliases[c.op]:c.op;
  return Number.isFinite(b)&&own(compare14,op)?compare14[op](a,b):null;
}
export function strategy36View(p, expect = {}) {
  if (!isObj(p)) return { state: 'missing', catalog: [], catalogCount: 0, evaluations: [], counts: null, note: '无数据' };
  // batch23 H5：模拟/吊销 36 规则不 ready、清目录与判定
  if (simulatedMarker(p)) {
    return { state: 'simulated', catalog: [], catalogCount: 0, evaluations: [],
      counts: null, note: '模拟数据（非真实），不判36规则' };
  }
  if (hasRevokedRow(p)) {
    return { state: 'error', catalog: [], catalogCount: 0, evaluations: [],
      counts: null, note: '36规则含吊销行，不判正常' };
  }
  if (!!payloadRejection(p)) {
    return { state: 'error', catalog: [], catalogCount: 0, evaluations: [], counts: null,
      note: safeDisplay(p.error ?? p.message) };
  }
  const catalog = Array.isArray(p.catalog?.strategies) ? p.catalog.strategies : [];
  const r = isObj(p.result) ? p.result : null;
  const evaluations = (Array.isArray(r?.evaluations) ? r.evaluations : []).map(e => ({
    id: e?.id ?? null,
    name: e?.name ?? null,
    version: e?.version ?? null,
    status: e?.status ?? null,
    label: e?.status === 'insufficient_data' ? '未判定（证据不足）'
      : e?.status === 'research_candidate' ? '研究候选（非正式入池）'
      : e?.status === 'not_matched' ? '未命中'
      : e?.status === 'disabled' ? '已停用'
      : e?.status === 'matched' ? '命中（旧状态，非正式入池）' : '未判定',
    checks: Array.isArray(e?.checks) ? e.checks.map(c => ({
      field: c?.field ?? null, op: c?.op ?? null, threshold: c?.threshold ?? null,
      unit: c?.unit ?? null, value: c?.value ?? null,
      // 05路:op='constructor'取继承函数假过,只认自有op
      pass: compare36(c),
      evidence: c?.evidence ?? null, missing: c?.missing ?? null,
      reason: typeof c?.reason === 'string' ? c.reason
        : typeof c?.missing === 'string' ? c.missing
        : c?.missing ? '证据缺失' : null,
      invalidation: c?.invalidation ?? e?.invalidation ?? null,
    })) : [],
    support: e?.support ?? null,
    opposition: e?.opposition ?? null,
    missing: e?.missing ?? null,
    invalidation: e?.invalidation ?? null,
  }));
  const counts = {
    researchCandidate: evaluations.filter(e => e.status === 'research_candidate').length,
    notMatched: evaluations.filter(e => e.status === 'not_matched').length,
    insufficient: evaluations.filter(e => e.status === 'insufficient_data').length,
    disabled: evaluations.filter(e => e.status === 'disabled').length,
    matched: evaluations.filter(e => e.status === 'matched').length,
    total: evaluations.length,
  };
  // 05路:缺code/非法日历日不得ready;期望身份时缺失即不匹配
  const dateOk36 = s => { const d = String(s ?? '').slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    const t = new Date(d + 'T00:00:00Z');
    return Number.isFinite(t.getTime()) && t.toISOString().slice(0, 10) === d; };
  const identityBad =
    (expect.code && String(r?.code ?? '') !== String(expect.code)) ||
    (expect.date && (!dateOk36(expect.date) ||
      String(r?.tradeDate ?? '').slice(0, 10) !== String(expect.date).slice(0, 10)));
  const identityIncomplete = !/^\d{6}$/.test(String(r?.code ?? '')) || !dateOk36(r?.tradeDate);
  // 状态与checks复算冲突:候选/命中却有未过项,或未命中却全过
  for (const e of evaluations) {
    const ps = e.checks.map(c => c.pass);
    e.conflict = ps.length > 0 && ps.every(x => x === true || x === false) &&
      ((['research_candidate', 'matched'].includes(e.status) && ps.some(x => x === false)) ||
       (e.status === 'not_matched' && ps.every(x => x === true)));
    if (e.conflict) e.label = '未判定（状态与证据冲突）';
  }
  const anyConflict = evaluations.some(e => e.conflict);
  const unknownStatus = evaluations.some(e =>
    !['research_candidate', 'not_matched', 'insufficient_data', 'disabled', 'matched'].includes(e.status));
  return {
    state: identityBad ? 'identity_mismatch'
      : evaluations.length ? (unknownStatus || identityIncomplete || anyConflict ? 'partial' : 'ready')
      : catalog.length ? 'not_run' : 'missing',
    catalogCount: catalog.length,
    catalog: catalog.map(s => ({ id: s?.id ?? null, name: s?.name ?? null })),
    code: r?.code ?? null,
    tradeDate: r?.tradeDate ?? null,
    scope: r?.scope ?? null,
    quoteRecordId: r?.quoteRecordId ?? null,
    asOf: r?.asOf ?? null,
    catalogVersion: r?.catalogVersion ?? null,
    evidence: r?.evidence ?? null,
    evaluations,
    counts,
    note: '研究只读：研究候选不等于正式入池，不用于通知、自动入池或训练；换股换日清空判定',
  };
}

// C24/C40：mode 与 date 传参契约。templates 不传 symbol；
// evidence-gaps 传 symbol；信号证据 code+date 各传一次。
export function evidenceUrl(mode, symbol, date) {
  const code = typeof symbol === 'string' ? symbol.trim() : '';
  if (mode === 'templates') {
    return { ok: true, url: '/api/research/evidence-workbench?mode=templates' };
  }
  if (mode === 'evidence-gaps') {
    if (!/^\d{6}$/.test(code)) return { ok: false, reason: 'symbol 须为6位代码' };
    return { ok: true, url: `/api/research/evidence-workbench?mode=evidence-gaps&symbol=${code}` };
  }
  if (mode === 'signals') {
    if (!/^\d{6}$/.test(code)) return { ok: false, reason: 'code 须为6位代码' };
    if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) return { ok: false, reason: 'date 须为 YYYY-MM-DD' };
    return { ok: true, url: `/api/signals/evidence?code=${code}&date=${date}` };
  }
  if (mode === 'observations') {
    if (!/^\d{6}$/.test(code)) return { ok: false, reason: 'symbol 须为6位代码' };
    return { ok: true, url: `/api/research/stock-observations?symbol=${code}&provider=tencent` };
  }
  return { ok: false, reason: `未知 mode:${String(mode)}` };
}

// C10/UI07：两次查询（/api/paper 与 /api/paper/ledger）必须核同账户、同日、状态、
// revision、fingerprint 与 cashEvidence 全字段；任一冲突停对账（金额/持仓不合并展示），
// 缺失持仓显未知不显 0，未知余额留空。账本查询失败（只读拒绝/网络）原样保留原因。
function paperSide(acct) {
  if (!isObj(acct)) return null;
  const acc = isObj(acct.accounting) ? acct.accounting : null;
  const ce = isObj(acc?.cashEvidence) ? acc.cashEvidence : null;
  const positions = Array.isArray(acc?.positions) ? acc.positions
    : Array.isArray(acct.positions) ? acct.positions : null;
  return {
    accountId: acct.accountId ?? ce?.accountId ?? acc?.accountId ?? null,
    status: ce?.status ?? acc?.status ?? null,
    day: ce?.day ?? acc?.day ?? null,
    checkedAt: ce?.checkedAt ?? acc?.checkedAt ?? null,
    revision: ce?.revision ?? acc?.revision ?? null,
    fingerprint: ce?.fingerprint ?? acc?.fingerprint ?? null,
    cashEvidence: ce,
    availableCash: fin(acc?.availableCash),
    reservedCash: fin(acc?.reservedCash),
    cash: fin(acc?.cash ?? acct.cash),
    positions,
  };
}
export function paperView(paperPayload, ledgerPayload, opts = {}) {
  // /api/paper enabled controls automatic tracking, not permission to read
  // the account. Only omit this exact field on a bound original snapshot.
  const paper = isObj(paperPayload) ? paperPayload.paper : null;
  let checkedPaper = paperPayload;
  for (const id of ['pool', 'pre']) {
    const account = paper?.[id];
    if (account?.enabled !== false || account.accountId !== id ||
        account.accounting?.cashEvidence?.accountId !== id || !isObj(account.executionPolicy)) continue;
    const {enabled, ...readable} = account;
    checkedPaper = {...checkedPaper, paper:{...checkedPaper.paper, [id]:readable}};
  }
  const ledger = isObj(ledgerPayload) ? ledgerPayload.paper : null;
  return ['pool', 'pre'].map(key => {
    const acct = isObj(paper) ? paper[key] : null;
    const led = isObj(ledger) ? ledger[key] : null;
    const base = { key, name: acct?.name ?? null, accountId: acct?.accountId ?? null,
      positions: null, positionsCount: null, availableCash: null, reservedCash: null,
      cash: null, equity: null, marketValue: null, totalPnl: null, totalPct: null,
      initial: null,
      day: null, checkedAt: null, revision: null, fingerprint: null,
      cashEvidenceStatus: null, conflicts: [], missing: [], eventCount: led?.eventCount ?? null,
      pxBasis: acct?.pxBasis ?? null, trades: [] };
    if (!isObj(acct)) return { ...base, state: 'missing', note: '账户数据缺失，如实显示不补零' };
    if (!isObj(led)) {
      const why = opts.ledgerError ? `账本查询失败（${safeDisplay(opts.ledgerError?.message ?? opts.ledgerError)}），未对账`
        : '账本缺失，未对账';
      return { ...base, state: 'partial', missing: ['ledger'], note: why + '；金额与持仓不合并展示' };
    }
    if (payloadRejection(checkedPaper) || payloadRejection(ledgerPayload) ||
        payloadRejection(checkedPaper.paper[key]) || payloadRejection(led)) {
      return { ...base, state: 'error', note: '模拟盘回包业务失败，不对账不合并展示' };
    }
    const a = paperSide(acct), b = paperSide(led);
    const conflicts = [], missing = [];
    const cmp = (field, va, vb, valid) => {
      if (va == null || vb == null) { missing.push(field); return; }
      if (valid && (!valid(va) || !valid(vb))) { conflicts.push(field); return; }
      if (String(va) !== String(vb)) conflicts.push(field);
    };
    cmp('accountId', a.accountId, b.accountId);
    cmp('day', a.day, b.day, v => /^\d{4}-\d{2}-\d{2}$/.test(String(v))&&!Number.isNaN(Date.parse(String(v)+'T00:00:00Z'))&&new Date(String(v)+'T00:00:00Z').toISOString().slice(0,10)===String(v));
    cmp('status', a.status, b.status);
    cmp('revision', a.revision, b.revision, v => Number.isSafeInteger(v) && v >= 1);
    cmp('fingerprint', a.fingerprint, b.fingerprint, v => /^[a-f0-9]{64}$/.test(String(v)));
    cmp('checkedAt', a.checkedAt, b.checkedAt, v => Number.isSafeInteger(v) && v > 0);
    if (!a.cashEvidence || !b.cashEvidence) missing.push('cashEvidence');
    else {
      for (const f of ['accountId', 'day', 'checkedAt', 'revision', 'fingerprint', 'status']) {
        if (String(a.cashEvidence[f] ?? '') !== String(b.cashEvidence[f] ?? '')) conflicts.push('cashEvidence.' + f);
      }
      if (a.cashEvidence.canTrade === true || b.cashEvidence.canTrade === true) conflicts.push('cashEvidence.canTrade');
    }
    if (a.status !== 'reconciled' || b.status !== 'reconciled') missing.push('reconciledStatus');
    for (const f of ['availableCash', 'reservedCash', 'cash']) {
      if (a[f] == null || b[f] == null) missing.push(f);
      else if (Math.round(a[f] * 100) !== Math.round(b[f] * 100)) conflicts.push(f);
    }
    // 净值/市值/初始资金/交易记录对账字段补全：缺失不 ready，两边不一致冲突
    for (const f of ['equity', 'marketValue', 'initial']) {
      const va = fin(acct[f] ?? acct.accounting?.[f] ?? (f === 'initial' ? acct.accounting?.initialCash : null));
      const vb = fin(led[f] ?? led.accounting?.[f] ?? (f === 'initial' ? led.accounting?.initialCash : null));
      if (va == null || vb == null) missing.push(f);
      else if (Math.round(va * 100) !== Math.round(vb * 100)) conflicts.push(f);
    }
    const tradesA = Array.isArray(acct.trades) ? acct.trades : null;
    const tradesB = Array.isArray(led.trades) ? led.trades : null;
    if (tradesA && tradesB) {
      const normT = rows => rows.map(r => `${r?.id ?? ''}:${r?.code ?? ''}:${r?.shares ?? r?.quantity ?? ''}:${r?.amount ?? ''}`).sort().join('|');
      if (normT(tradesA) !== normT(tradesB)) conflicts.push('trades');
    }
    if (a.cash != null && a.availableCash != null && a.reservedCash != null &&
        Math.round((a.availableCash + a.reservedCash) * 100) !== Math.round(a.cash * 100)) {
      conflicts.push('cashSum');
    }
    let positions = null;
    if (!a.positions || !b.positions) missing.push('positions');
    else {
      const norm = rows => rows.map(r => `${r?.code ?? r?.symbol ?? ''}:${r?.shares ?? r?.quantity ?? ''}:${r?.cost ?? ''}:${r?.available ?? r?.sellable ?? ''}`).sort().join('|');
      if (a.positions.some(r => !(Number.isSafeInteger(r?.shares ?? r?.quantity) && (r?.shares ?? r?.quantity) >= 0)) ||
          b.positions.some(r => !(Number.isSafeInteger(r?.shares ?? r?.quantity) && (r?.shares ?? r?.quantity) >= 0))) {
        conflicts.push('positionsQty');
      }
      if (norm(a.positions) !== norm(b.positions)) conflicts.push('positions');
      else positions = a.positions;
    }
    if (fin(acct.equity)!=null&&fin(acct.cash ?? a.cash)!=null&&fin(acct.marketValue)!=null&&Math.abs((a.cash+acct.marketValue)-acct.equity)>=0.01) conflicts.push('equitySum');
    if (a.checkedAt!=null&&a.checkedAt>Date.now()+300000) conflicts.push('checkedAtFuture');
    // batch82 域冲突：两边一致也不能洗白未来日/负金额/坏持仓代码/重复成交
    const shToday=new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Shanghai',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
    if (typeof a.day==='string'&&a.day>shToday) conflicts.push('dayFuture');
    if (a.checkedAt!=null&&a.checkedAt<Date.UTC(2020,0,1)) conflicts.push('checkedAtAncient');
    for (const f of ['availableCash','reservedCash','cash']) if (a[f]!=null&&a[f]<0) conflicts.push(f+'Negative');
    for (const src of [acct,led]) for (const f of ['equity','marketValue','initial']) {
      const v=fin(src[f]??src.accounting?.[f]??(f==='initial'?src.accounting?.initialCash:null));
      if (v!=null&&v<0) conflicts.push(f+'Negative');
    }
    if (fin(acct.totalPct)!=null&&(acct.totalPct<=-100||acct.totalPct>10000)) conflicts.push('totalPctDomain');
    for (const rows of [a.positions,b.positions]) if (Array.isArray(rows)) {
      if (rows.some(r=>!/^\d{6}$/.test(String(r?.code??r?.symbol??'')))) conflicts.push('positionsCode');
      const seenP=new Set();
      for (const r of rows) { const k=JSON.stringify([r?.code??r?.symbol,r?.shares??r?.quantity,r?.cost??null,r?.available??r?.sellable??null]);
        if (seenP.has(k)) conflicts.push('positionsDup'); seenP.add(k); }
    }
    if ((tradesA&&!tradesB)||(!tradesA&&tradesB)) missing.push('trades');
    for (const rows of [tradesA,tradesB]) if (Array.isArray(rows)) {
      const seenT=new Set();
      for (const r of rows) {
        if (r?.code!=null&&!/^\d{6}$/.test(String(r.code))) conflicts.push('tradesCode');
        if (r?.id!=null) { if (seenT.has(String(r.id))) conflicts.push('tradesDup'); seenT.add(String(r.id)); }
      }
    }
    const uniq = xs => [...new Set(xs)];
    if (conflicts.length) {
      return { ...base, state: 'conflict', conflicts: uniq(conflicts), missing: uniq(missing),
        note: `两次查询冲突（${uniq(conflicts).join('、')}），停止对账，不合并展示` };
    }
    if (missing.length) {
      const reason = led.accounting?.cashEvidence?.reason ?? led.accounting?.reason ?? null;
      return { ...base, state: 'partial', missing: uniq(missing),
        positions, positionsCount: positions ? positions.length : null,
        note: (reason ? safeDisplay(reason) + '；' : '') + `缺 ${uniq(missing).join('、')}，未完整对账，金额留空` };
    }
    return { ...base, state: 'ready', accountId: a.accountId, day: a.day,
      checkedAt: a.checkedAt, revision: a.revision, fingerprint: a.fingerprint,
      cashEvidenceStatus: a.status, cash: a.cash,
      availableCash: a.availableCash, reservedCash: a.reservedCash,
      equity: fin(acct.equity), marketValue: fin(acct.marketValue),
      initial: fin(acct.initial ?? acct.accounting?.initial ?? acct.accounting?.initialCash),
      totalPnl: fin(acct.totalPnl), totalPct: fin(acct.totalPct),
      positions: stripSensitive(positions), positionsCount: positions.length,
      trades: stripSensitive(Array.isArray(acct.trades) ? acct.trades : []),
      note: '同账户同日同版本对账一致' };
  });
}

// 通用字段行：逐项展开标量，缺失显 —；数组/对象展开内容不只报条数。
export function scalarRows(payload, limit = 30) {
  if (!isObj(payload)) return [];
  const rows = [];
  for (const [key, value] of Object.entries(payload)) {
    if (rows.length >= limit) break;
    rows.push({ field: key, display: safeDisplay(value, key), missing: value == null });
  }
  return rows;
}
