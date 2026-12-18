// 第十批：主工程 19:09 优先项专用读数（C01/C12 诊断负结果、C03 通用缺档、
// C06 fourteenReview、C24/C40 mode/date、C29 strategy36、C10/C27 双账户）。
// 纯函数：不发请求、不造数据，缺失如实（null/unknown），unknown 优先于 ok。
const own = (o, k) => o != null && Object.prototype.hasOwnProperty.call(o, k);
const isObj = v => v !== null && typeof v === 'object' && !Array.isArray(v);

// C01/C12：/api/diag 可能 HTTP 200 且 ok=false。仅当 financial.error 明确时
// 分区显示错误与其他可读信息，绝不全局吞错（其他路由不走此函数）。
export function diagView(p) {
  if (!isObj(p)) return { ok: false, state: 'missing', financialError: null, sections: [] };
  const keys = ['backoff', 'dayGuard', 'financial', 'notificationArchive'];
  const sections = keys.map(key => ({
    key,
    present: own(p, key) && p[key] != null,
    value: own(p, key) ? p[key] : null,
    error: key === 'financial' ? (p.financial?.error ?? null) : null,
  }));
  const financialError = p.financial?.error ?? null;
  if (p.ok === false) {
    return {
      ok: false,
      state: financialError ? 'partial' : 'error',
      financialError,
      sections,
      note: financialError
        ? '诊断负结果：财务区错误单列，其余分区照常可读'
        : '诊断 ok=false 且无明确分区错误，整体按异常显示',
    };
  }
  return { ok: p.ok === true, state: p.ok === true ? 'ready' : 'missing', financialError, sections, note: null };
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

// C06 FN013：fourteenReview 逐项，unknown 优先于 ok；标注收盘复算。
export function fourteenView(p) {
  const r = isObj(p) ? p.fourteenReview : null;
  if (!isObj(r)) {
    return { state: 'missing', status: null, items: [], note: 'fourteenReview 缺失，如实显示' };
  }
  const items = (Array.isArray(r.items) ? r.items : []).map((x, idx) => {
    if (!isObj(x)) return { i: idx + 1, name: null, val: null, note: null, unknown: true, label: '未判定' };
    const unknown = x.unknown === true || x.status === 'unknown' || x.val == null;
    return {
      i: x.i ?? idx + 1,
      name: x.name ?? null,
      val: unknown ? null : x.val,
      note: x.note ?? null,
      unknown,
      label: unknown ? '未判定' : (x.ok === true ? '满足' : x.ok === false ? '未满足' : '已判定'),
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

// C29 RT087：strategy36 目录与逐条判定分开展示，insufficient_data=未判定。
export function strategy36View(p) {
  if (!isObj(p)) return { state: 'missing', catalog: [], evaluations: [], note: '无数据' };
  const catalog = Array.isArray(p.catalog?.strategies) ? p.catalog.strategies : [];
  const r = isObj(p.result) ? p.result : null;
  const evaluations = (Array.isArray(r?.evaluations) ? r.evaluations : []).map(e => ({
    id: e?.id ?? null,
    name: e?.name ?? null,
    version: e?.version ?? null,
    status: e?.status ?? null,
    label: e?.status === 'insufficient_data' ? '未判定（证据不足）'
      : e?.status === 'matched' ? '命中'
      : e?.status === 'not_matched' ? '未命中' : '未判定',
    checks: Array.isArray(e?.checks) ? e.checks.map(c => ({
      field: c?.field ?? null, op: c?.op ?? null, threshold: c?.threshold ?? null,
      unit: c?.unit ?? null, value: c?.value ?? null,
      pass: c?.pass === true ? true : c?.pass === false ? false : null,
      evidence: c?.evidence ?? null, missing: c?.missing ?? null,
    })) : [],
    support: e?.support ?? null,
    opposition: e?.opposition ?? null,
    missing: e?.missing ?? null,
  }));
  return {
    state: catalog.length || evaluations.length ? 'ready' : 'missing',
    catalogCount: catalog.length,
    catalog: catalog.map(s => ({ id: s?.id ?? null, name: s?.name ?? null })),
    code: r?.code ?? null,
    tradeDate: r?.tradeDate ?? null,
    quoteRecordId: r?.quoteRecordId ?? null,
    asOf: r?.asOf ?? null,
    catalogVersion: r?.catalogVersion ?? null,
    evidence: r?.evidence ?? null,
    evaluations,
    note: '研究只读：不用于通知、自动入池或训练；换股换日清空判定',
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

// C10/C27：双模拟账户。仅 accounting status=reconciled 且 accountId 一致时
// 核对 checkedAt/revision/fingerprint；副本或缺对账金额留空并显 reason。
export function paperView(paperPayload, ledgerPayload) {
  const paper = isObj(paperPayload) ? paperPayload.paper : null;
  const ledger = isObj(ledgerPayload) ? ledgerPayload.paper : null;
  return ['pool', 'pre'].map(key => {
    const acct = isObj(paper) ? paper[key] : null;
    const led = isObj(ledger) ? ledger[key] : null;
    if (!isObj(acct)) {
      return { key, state: 'missing', name: null, note: '账户数据缺失，如实显示不补零' };
    }
    const acc = isObj(led) ? led.accounting : null;
    const reconciled = acc?.status === 'reconciled'
      && acc?.accountId != null && acct.accountId != null
      && String(acc.accountId) === String(acct.accountId);
    return {
      key,
      state: reconciled ? 'ready' : 'partial',
      name: acct.name ?? null,
      accountId: acct.accountId ?? null,
      initial: acct.initial ?? null,
      cash: reconciled ? (acct.cash ?? acc.availableCash ?? null) : null,
      availableCash: reconciled ? (acc.availableCash ?? null) : null,
      reservedCash: reconciled ? (acc.reservedCash ?? null) : null,
      equity: acct.equity ?? null,
      marketValue: acct.marketValue ?? null,
      totalPnl: acct.totalPnl ?? null,
      totalPct: acct.totalPct ?? null,
      positions: Array.isArray(acct.positions) ? acct.positions : [],
      trades: Array.isArray(acct.trades) ? acct.trades : [],
      pxBasis: acct.pxBasis ?? null,
      checkedAt: reconciled ? (acc.checkedAt ?? null) : null,
      revision: reconciled ? (acc.revision ?? null) : null,
      fingerprint: reconciled ? (acc.fingerprint ?? null) : null,
      eventCount: led?.eventCount ?? null,
      note: reconciled ? '账本对账一致' : (acc?.reason ?? '缺完整对账，金额留空'),
    };
  });
}

// 通用字段行补映射：无字段契约的卡从实际 payload 顶层标量生成专用读数，
// 不把字段缺失显示成成功；数组只报行数不展开造数。
export function scalarRows(payload, limit = 30) {
  if (!isObj(payload)) return [];
  const rows = [];
  for (const [key, value] of Object.entries(payload)) {
    if (rows.length >= limit) break;
    if (value == null) rows.push({ field: key, display: '—', missing: true });
    else if (typeof value === 'number' || typeof value === 'boolean' || typeof value === 'string') {
      rows.push({ field: key, display: String(value), missing: false });
    } else if (Array.isArray(value)) {
      rows.push({ field: key, display: `${value.length} 行`, missing: false });
    } else if (isObj(value)) {
      const sub = Object.entries(value)
        .filter(([, v]) => v == null || ['number', 'boolean', 'string'].includes(typeof v))
        .slice(0, 6)
        .map(([k, v]) => `${k}=${v ?? '—'}`).join(' · ');
      rows.push({ field: key, display: sub || '（对象，见专用区）', missing: !sub });
    }
  }
  return rows;
}
