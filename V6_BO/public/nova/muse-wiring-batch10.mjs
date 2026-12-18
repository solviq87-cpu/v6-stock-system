// 第十批专用读数 + 423条首轮审查整改（C10/C12/C29/EV02/EV03/FD006/UI07）。
// 纯函数：不发请求、不造数据，缺失如实（null/unknown），unknown 优先于 ok。
import { safeDisplay, classifyRequestError } from './muse-wiring-batch12.mjs';
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);
const fin = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
export { safeDisplay, classifyRequestError };

// C01/C12/FD006：/api/diag 可能 HTTP 200 且 ok=false。仅当 financial.error
// 明确可识别时按部分失败分区展示；ok=false 无分区错误整体异常，不吞身份/网络错误。
// 逐项展开标量，缺字段显 —，绝不 undefined/[object Object]/仅条数。
export function diagView(p) {
  if (!isObj(p)) return { ok: false, state: 'missing', financialError: null, sections: [], note: '诊断无数据，如实显示' };
  const keys = ['backoff', 'dayGuard', 'financial', 'notificationArchive'];
  const sections = keys.map(key => {
    const value = own(p, key) ? p[key] : null;
    const rows = isObj(value)
      ? Object.entries(value).slice(0, 12).map(([field, v]) => ({
          field, display: safeDisplay(v), missing: v == null,
        }))
      : value == null ? [] : [{ field: key, display: safeDisplay(value), missing: false }];
    return {
      key,
      present: own(p, key) && p[key] != null,
      value,
      rows,
      error: key === 'financial' ? (p.financial?.error ?? null) : null,
    };
  });
  const financialError = p.financial?.error ?? null;
  if (p.ok === false) {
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
  return { ok: p.ok === true, state: p.ok === true ? 'ready' : 'missing', financialError, sections, note: null };
}

// 诊断请求抛错分类：身份(401/403)与网络错误原样上抛展示，不降级为部分失败。
export function diagErrorView(e) {
  const c = classifyRequestError(e);
  return { state: 'error', kind: c.kind, label: c.label, message: c.message, retryable: c.retryable,
    note: c.kind === 'identity' ? '身份失效：清除旧身份内容后重新登录，不展示旧诊断'
      : c.kind === 'network' ? '网络错误：未取得诊断，不展示旧结果' : '诊断查询失败，原错误保留' };
}

// C03 通用查询与 poolBoard 共用状态判断：先锁定、缺档、未就绪，最后真实空池。
export function poolGenericState(p) {
  if (p == null) return { state: 'missing', label: '缺档（无数据，不计0）', count: null };
  if (Array.isArray(p)) {
    return p.length
      ? { state: 'ready', label: '正常', count: p.length }
      : { state: 'empty', label: '真实空池', count: 0 };
  }
  if (!isObj(p)) return { state: 'missing', label: '缺档（格式未知，不计0）', count: null };
  if (p.locked === true) return { state: 'locked', label: '已锁定（非空池）', count: null };
  if (p.freezeUnavailable === true || p.unavailable === true || p.ready === false) {
    return { state: 'missing', label: '缺档/未就绪（不计0）', count: null };
  }
  const rows = ['rows', 'items', 'candidates', 'list', 'pool']
    .map(k => p[k]).find(Array.isArray);
  if (!rows) return { state: 'missing', label: '缺档（无行数据，不计0）', count: null };
  return rows.length
    ? { state: 'ready', label: '正常', count: rows.length }
    : { state: 'empty', label: '真实空池', count: 0 };
}

// C06/EV02：fourteenReview 逐项证据（观察值/阈值/单位/时点/来源/原因/失效条件），
// unknown 优先于 ok；标注收盘复算。缺字段 null 显 —，不猜。
export function fourteenView(p) {
  const r = isObj(p) ? p.fourteenReview : null;
  if (!isObj(r)) {
    return { state: 'missing', status: null, items: [], judged: 0, total: 0, note: 'fourteenReview 缺失，如实显示' };
  }
  const items = (Array.isArray(r.items) ? r.items : []).map((x, idx) => {
    if (!isObj(x)) return { i: idx + 1, name: null, val: null, note: null, unknown: true, label: '未判定',
      threshold: null, unit: null, source: null, at: null, reason: '条目格式未知', invalidation: null };
    const unknown = x.unknown === true || x.status === 'unknown' || x.val == null;
    const ev = isObj(x.evidence) ? x.evidence : {};
    return {
      i: x.i ?? idx + 1,
      name: x.name ?? null,
      val: unknown ? null : x.val,
      note: x.note ?? null,
      unknown,
      label: unknown ? '未判定' : (x.ok === true ? '满足' : x.ok === false ? '未满足' : '已判定'),
      threshold: x.threshold ?? null,
      op: x.op ?? null,
      unit: x.unit ?? ev.unit ?? null,
      source: x.source ?? ev.source ?? null,
      at: x.at ?? x.observedAt ?? ev.observedAt ?? ev.availableAt ?? r.evaluatedAt ?? null,
      reason: typeof x.reason === 'string' ? x.reason
        : typeof x.missing === 'string' ? x.missing
        : unknown ? (x.note ?? '证据不足，未判定') : null,
      invalidation: x.invalidation ?? ev.invalidation ?? null,
    };
  });
  return {
    state: r.status === 'available' ? 'ready' : 'missing',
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
export function strategy36View(p) {
  if (!isObj(p)) return { state: 'missing', catalog: [], catalogCount: 0, evaluations: [], counts: null, note: '无数据' };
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
      pass: c?.pass === true ? true : c?.pass === false ? false : null,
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
    total: evaluations.length,
  };
  return {
    state: evaluations.length ? 'ready' : catalog.length ? 'not_run' : 'missing',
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
  const paper = isObj(paperPayload) ? paperPayload.paper : null;
  const ledger = isObj(ledgerPayload) ? ledgerPayload.paper : null;
  return ['pool', 'pre'].map(key => {
    const acct = isObj(paper) ? paper[key] : null;
    const led = isObj(ledger) ? ledger[key] : null;
    const base = { key, name: acct?.name ?? null, accountId: acct?.accountId ?? null,
      positions: null, positionsCount: null, availableCash: null, reservedCash: null,
      cash: null, equity: null, marketValue: null, totalPnl: null, totalPct: null,
      initial: acct?.initial ?? acct?.accounting?.initialCash ?? null,
      day: null, checkedAt: null, revision: null, fingerprint: null,
      cashEvidenceStatus: null, conflicts: [], missing: [], eventCount: led?.eventCount ?? null,
      pxBasis: acct?.pxBasis ?? null, trades: [] };
    if (!isObj(acct)) return { ...base, state: 'missing', note: '账户数据缺失，如实显示不补零' };
    if (!isObj(led)) {
      const why = opts.ledgerError ? `账本查询失败（${safeDisplay(opts.ledgerError?.message ?? opts.ledgerError)}），未对账`
        : '账本缺失，未对账';
      return { ...base, state: 'partial', missing: ['ledger'], note: why + '；金额与持仓不合并展示' };
    }
    const a = paperSide(acct), b = paperSide(led);
    const conflicts = [], missing = [];
    const cmp = (field, va, vb, valid) => {
      if (va == null || vb == null) { missing.push(field); return; }
      if (valid && (!valid(va) || !valid(vb))) { conflicts.push(field); return; }
      if (String(va) !== String(vb)) conflicts.push(field);
    };
    cmp('accountId', a.accountId, b.accountId);
    cmp('day', a.day, b.day, v => /^\d{4}-\d{2}-\d{2}$/.test(String(v)));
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
    for (const f of ['availableCash', 'reservedCash']) {
      if (a[f] == null || b[f] == null) missing.push(f);
      else if (Math.round(a[f] * 100) !== Math.round(b[f] * 100)) conflicts.push(f);
    }
    let positions = null;
    if (!a.positions || !b.positions) missing.push('positions');
    else {
      const norm = rows => rows.map(r => `${r?.code ?? r?.symbol ?? ''}:${r?.shares ?? r?.quantity ?? ''}`).sort().join('|');
      if (norm(a.positions) !== norm(b.positions)) conflicts.push('positions');
      else positions = a.positions;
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
      totalPnl: fin(acct.totalPnl), totalPct: fin(acct.totalPct),
      positions, positionsCount: positions.length,
      trades: Array.isArray(acct.trades) ? acct.trades : [],
      note: '同账户同日同版本对账一致' };
  });
}

// 通用字段行：逐项展开标量，缺失显 —；数组/对象展开内容不只报条数。
export function scalarRows(payload, limit = 30) {
  if (!isObj(payload)) return [];
  const rows = [];
  for (const [key, value] of Object.entries(payload)) {
    if (rows.length >= limit) break;
    rows.push({ field: key, display: safeDisplay(value), missing: value == null });
  }
  return rows;
}
