// 第十一批：对齐主工程 20:13 C29 换手证据契约（FN089）。
// 只读展示、无编辑入口；证据导入须编辑显式转原实验台，不自动调用。
// 身份/标的歧义、撤回与未来证据、断源未运行均如实区分，不造数。
const isObj = v => v && typeof v === 'object' && !Array.isArray(v);
const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);

export function turnoverEvidenceView(payload, expect = {}) {
  const p = isObj(payload) ? payload : {};
  const r = isObj(p.result) ? p.result : null;
  const err = typeof p.error === 'string' ? p.error : '';
  if (p.ok === false || (!r && /source|unavailable/i.test(err))) {
    return { state: 'not_run', label: '未运行（断源）', canEdit: false, importAction: null, turnoverEvidence: [], satisfiedCount: null, turnoverCalc: null };
  }
  const codeOk = /^\d{6}$/.test(expect.code || '') && r?.code === expect.code;
  if (!codeOk) return { state: 'identity_mismatch', label: '标的歧义：不展示判定', canEdit: false, importAction: null, turnoverEvidence: [], satisfiedCount: null, turnoverCalc: null };
  if (expect.date && r.tradeDate !== expect.date) {
    return { state: 'date_mismatch', label: '日期不一致：不展示判定', canEdit: false, importAction: null, turnoverEvidence: [], satisfiedCount: null, turnoverCalc: null };
  }
  const checks = (Array.isArray(r.evaluations) ? r.evaluations : [])
    .flatMap(e => (Array.isArray(e?.checks) ? e.checks.map(c => ({ ...c, ruleId: e.id ?? null })) : []));
  const turnoverEvidence = checks
    .filter(c => /turnover|换手|float/i.test(String(c.field || '')))
    .map(c => {
      const ev = isObj(c.evidence) ? c.evidence : null;
      const evDate = c.evidenceDate ?? ev?.evidenceDate ?? ev?.date ?? null;
      const revoked = c.revoked === true || c.withdrawn === true || ev?.revoked === true || ev?.withdrawn === true
        || /^(revoked|withdrawn)$/i.test(String(c.status || ev?.status || ''));
      const future = typeof evDate === 'string' && typeof expect.date === 'string' && evDate.slice(0, 10) > expect.date;
      return {
        ruleId: c.ruleId, field: c.field ?? null, value: c.value ?? null,
        threshold: c.threshold ?? null, pass: c.pass === true ? true : c.pass === false ? false : null,
        evidence: c.evidence ?? null, evidenceDate: evDate,
        excluded: revoked || future,
        exclusionReason: revoked ? '已撤回' : future ? '未来证据' : null,
      };
    });
  const evRoot = isObj(r.evidence) ? r.evidence : {};
  const tRoot = isObj(evRoot.turnover) ? evRoot.turnover : {};
  const volume = num(evRoot.volumeShares ?? evRoot.tradedShares ?? tRoot.volumeShares ?? tRoot.tradedShares);
  const floatShares = num(evRoot.floatShares ?? tRoot.floatShares);
  const turnoverCalc = volume !== null && floatShares !== null && floatShares > 0
    ? (volume / floatShares) * 100 : null;
  return {
    state: 'ready', label: '收盘换手证据（只读）',
    code: r.code, tradeDate: r.tradeDate ?? null,
    turnoverEvidence,
    satisfiedCount: turnoverEvidence.filter(x => !x.excluded && x.pass === true).length,
    pendingCount: turnoverEvidence.filter(x => !x.excluded && x.pass === null).length,
    volumeShares: volume, floatShares,
    turnoverCalc, turnoverCalcNote: turnoverCalc === null ? '缺成交股数或流通股本，不复算' : '深交所流通股本复算（%）',
    canEdit: false,
    importAction: expect.role === 'editor' ? { explicit: true, auto: false, note: '显式转原实验台导入同日证据' } : null,
  };
}
