import { payloadRejection } from './muse-wiring-state.mjs';
// 第十一批 C29 换手证据 + 423条首轮整改（EV03）：普通收盘与深市换手分查，
// 换手请求带 basis=szse-turnover；只按 result.evidence.capital 核证券/交易日/来源/
// 成交股数/流通股数，不从 evidence 根部猜股数。只读、无编辑入口。
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);

export function strategy36Url(code, date, basis) {
  const c = typeof code === 'string' ? code.trim() : '';
  if (!/^\d{6}$/.test(c)) return { ok: false, reason: 'symbol 须为6位代码' };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(date ?? ''))) return { ok: false, reason: 'date 须为 YYYY-MM-DD' };
  if (basis === 'szse-turnover') {
    if (!/^[03]\d{5}$/.test(c)) return { ok: false, reason: '深市换手仅适用于深市A股（0/3开头）' };
    return { ok: true, scope: 'szse-turnover', url: `/api/research/strategy36?symbol=${c}&date=${date}&basis=szse-turnover` };
  }
  if (basis != null) return { ok: false, reason: `未知 basis:${String(basis)}` };
  return { ok: true, scope: 'market-close', url: `/api/research/strategy36?symbol=${c}&date=${date}` };
}

export function turnoverEvidenceView(payload, expect = {}) {
  const p = isObj(payload) ? payload : {};
  const r = isObj(p.result) ? p.result : null;
  const err = typeof p.error === 'string' ? p.error : '';
  const empty = { canEdit: false, importAction: null, turnoverEvidence: [],
    satisfiedCount: null, pendingCount: null, volumeShares: null, floatShares: null,
    turnoverCalc: null, conflicts: [], missing: [] };
  if (payloadRejection(p) || (!r && /source|unavailable/i.test(err))) {
    return { ...empty, state: 'not_run', label: '未运行（断源）', note: err || '来源不可用' };
  }
  if (!r) return { ...empty, state: 'missing', label: '无结果', missing: ['result'] };
  if (!/^\d{6}$/.test(expect.code || '') || r.code !== expect.code) {
    return { ...empty, state: 'identity_mismatch', label: '标的歧义：不展示判定', conflicts: ['code'] };
  }
  if (expect.date && r.tradeDate !== expect.date) {
    return { ...empty, state: 'date_mismatch', label: '日期不一致：不展示判定', conflicts: ['tradeDate'] };
  }
  const date = expect.date || r.tradeDate;
  const e = isObj(r.evidence) ? r.evidence : null;
  const c = isObj(e?.capital) ? e.capital : null;
  const conflicts = [], missing = [];
  if (r.scope !== 'szse-turnover') conflicts.push('scope');
  if (r.researchOnly !== true) conflicts.push('researchOnly');
  for (const f of ['canTrade', 'canTrain', 'canNotify']) if (r[f] !== false) conflicts.push(f);
  if (!e) missing.push('evidence');
  else {
    if (e.code !== expect.code) conflicts.push('evidence.code');
    if (e.source !== 'tencent') conflicts.push('evidence.source');
    if (e.turnoverStatus !== 'consistent') conflicts.push('evidence.turnoverStatus');
    if (!(typeof e.turnoverPct === 'number' && Number.isFinite(e.turnoverPct) && e.turnoverPct >= 0)) missing.push('evidence.turnoverPct');
  }
  if (!c) missing.push('evidence.capital');
  else {
    if (c.code !== expect.code) conflicts.push('capital.code');
    if (c.tradeDate !== date) conflicts.push('capital.tradeDate');
    if (c.source !== 'szse') conflicts.push('capital.source');
    if (c.scope !== 'szse-a-share-list') conflicts.push('capital.scope');
    if (c.comparison !== 'consistent') conflicts.push('capital.comparison');
    for (const f of ['canTrade', 'canNotify', 'canTrain']) if (c[f] !== false) conflicts.push('capital.' + f);
    if (!/^[a-f0-9]{64}$/.test(String(c.sourceHash ?? ''))) conflicts.push('capital.sourceHash');
    for (const f of ['volumeShares', 'floatShares', 'receivedAt']) {
      if (!(Number.isSafeInteger(c[f]) && c[f] > 0)) missing.push('capital.' + f);
    }
    if (c.availableAt != null && e?.availableAt != null && c.availableAt !== e.availableAt) conflicts.push('capital.availableAt');
  }
  let turnoverCalc = null;
  if (c && Number.isSafeInteger(c.volumeShares) && Number.isSafeInteger(c.floatShares) && c.floatShares > 0) {
    const den = BigInt(c.floatShares);
    const hundredths = Number((BigInt(c.volumeShares) * 10000n + den / 2n) / den);
    turnoverCalc = hundredths / 100;
    if (c.recomputedTurnover !== turnoverCalc) conflicts.push('capital.recomputedTurnover');
    if (e && typeof e.turnoverPct === 'number' && Math.round(e.turnoverPct * 100) !== hundredths) conflicts.push('evidence.turnoverPct');
  }
  const checks = (Array.isArray(r.evaluations) ? r.evaluations : [])
    .flatMap(ev => (Array.isArray(ev?.checks) ? ev.checks.map(x => ({ ...x, ruleId: ev.id ?? null })) : []));
  const turnoverEvidence = checks
    .filter(x => /turnover|换手|float/i.test(String(x.field || '')))
    .map(x => {
      const ev = isObj(x.evidence) ? x.evidence : null;
      const evDate = x.evidenceDate ?? ev?.evidenceDate ?? ev?.date ?? null;
      const revoked = x.revoked === true || x.withdrawn === true || ev?.revoked === true || ev?.withdrawn === true
        || /^(revoked|withdrawn)$/i.test(String(x.status || ev?.status || ''));
      const future = typeof evDate === 'string' && typeof date === 'string' && evDate.slice(0, 10) > date;
      return {
        ruleId: x.ruleId, field: x.field ?? null, value: x.value ?? null,
        threshold: x.threshold ?? null, unit: x.unit ?? null,
        pass: x.pass === true ? true : Object.is(x.pass, false) ? false : null,
        source: ev?.source ?? null, at: ev?.observedAt ?? ev?.availableAt ?? null,
        reason: typeof x.reason === 'string' ? x.reason : x.missing ? '证据缺失' : null,
        invalidation: x.invalidation ?? null,
        evidenceDate: evDate,
        excluded: revoked || future,
        exclusionReason: revoked ? '已撤回' : future ? '未来证据' : null,
      };
    });
  if (conflicts.length) {
    return { ...empty, state: 'conflict', label: '换手证据冲突：不展示判定',
      code: r.code, tradeDate: r.tradeDate ?? null, conflicts: [...new Set(conflicts)], missing,
      note: `冲突字段：${[...new Set(conflicts)].join('、')}` };
  }
  if (missing.length) {
    return { ...empty, state: 'missing_evidence', label: '换手证据缺失：不复算不填零',
      code: r.code, tradeDate: r.tradeDate ?? null, missing,
      turnoverEvidence,
      note: `缺 ${missing.join('、')}（只认 evidence.capital，不从根部猜股数）` };
  }
  return {
    state: 'ready', label: '深市换手证据（只读）',
    code: r.code, tradeDate: r.tradeDate ?? null, scope: r.scope,
    source: c.source, quoteSource: e.source,
    turnoverEvidence,
    satisfiedCount: turnoverEvidence.filter(x => !x.excluded && x.pass === true).length,
    pendingCount: turnoverEvidence.filter(x => !x.excluded && x.pass === null).length,
    volumeShares: c.volumeShares, floatShares: c.floatShares,
    turnoverPct: e.turnoverPct, turnoverCalc,
    turnoverCalcNote: '成交股数÷深交所流通A股×100（%），与腾讯换手率一致',
    conflicts: [], missing: [],
    canEdit: false,
    importAction: (expect.role === 'edit' || expect.role === 'editor') ? { explicit: true, auto: false, note: '显式转原实验台导入同日证据' } : null,
  };
}
