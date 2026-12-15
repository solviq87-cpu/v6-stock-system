'use strict';
// 第41批剩余条目只读审计（#3/#4/#7/#8 纯函数 + #11/#12 结论常量）。
// 全部 diagnosticOnly：不写生产数据、不触发通知、不改策略/阈值。

// #3 扫描分母回执持久化：零结果与有结果回执须同等留存且带分母证据。
function auditScanReceiptPersistence(receipts) {
  const rows = Array.isArray(receipts) ? receipts : [];
  const issues = [];
  let zero = 0, nonzero = 0, invalid = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || !Number.isFinite(r.selected)) { invalid++; continue; }
    if (r.selected === 0) zero++; else nonzero++;
    if (r.persisted !== true) issues.push({ id: r.id ?? null, issue: 'receipt-not-persisted' });
    const ev = r.evidence || {};
    if (!Number.isFinite(ev.expectedListed) || !Number.isFinite(ev.uniqueReceived)) {
      issues.push({ id: r.id ?? null, issue: 'denominator-evidence-missing' });
    }
    if (r.selected === 0 && r.status === 'valid-empty' && ev.funnelBalanced !== true) {
      issues.push({ id: r.id ?? null, issue: 'valid-empty-without-balanced-funnel' });
    }
  }
  return { diagnosticOnly: true, total: rows.length, zero, nonzero, invalid, issues, ok: issues.length === 0 && invalid === 0 };
}

// #4 机会池同股多策略身份保留：同代码各策略原身份、首时首价不得被汇聚吞没。
function auditMultiStrategyIdentity(rows) {
  const list = Array.isArray(rows) ? rows : [];
  const byCode = new Map();
  const issues = [];
  for (const r of list) {
    if (!r || !r.code || !r.strategy) { issues.push({ issue: 'identity-field-missing' }); continue; }
    if (!byCode.has(r.code)) byCode.set(r.code, []);
    byCode.get(r.code).push(r);
  }
  let multi = 0;
  for (const [code, group] of byCode) {
    const strategies = new Set(group.map(g => g.strategy));
    if (strategies.size > 1) multi++;
    if (strategies.size !== group.length) issues.push({ code, issue: 'duplicate-strategy-identity' });
    for (const g of group) {
      if (!g.firstSeenAt || !Number.isFinite(g.firstPrice)) issues.push({ code, strategy: g.strategy, issue: 'first-time-or-price-missing' });
    }
  }
  return { diagnosticOnly: true, codes: byCode.size, multiStrategyCodes: multi, issues, ok: issues.length === 0 };
}

// #7 T+ 到期追加手动触发计划：哪个成熟追加哪个，未成熟不提前生成；timer 未启用明示。
const T_PLUS_HORIZONS = [1, 3, 5, 10, 20];
function tPlusManualTriggerPlan(samples, tradingDaysElapsed) {
  const list = Array.isArray(samples) ? samples : [];
  const elapsed = Number.isFinite(tradingDaysElapsed) ? tradingDaysElapsed : 0;
  const due = [], pending = [];
  for (const s of list) {
    const done = new Set(Array.isArray(s?.completedHorizons) ? s.completedHorizons : []);
    for (const h of T_PLUS_HORIZONS) {
      if (done.has(h)) continue;
      if (elapsed >= h) due.push({ id: s?.id ?? null, horizon: h });
      else pending.push({ id: s?.id ?? null, horizon: h, maturesInTradingDays: h - elapsed });
    }
  }
  return { diagnosticOnly: true, trigger: 'manual-only', timerEnabled: false, due, pending };
}

// #8 昨日成绩单完整分母：全部入选（含下跌/缺价/撤回）都进分母，如实分类。
function auditYesterdayDenominator(picks) {
  const list = Array.isArray(picks) ? picks : [];
  const counts = { total: list.length, up: 0, down: 0, flat: 0, missingPrice: 0, withdrawn: 0, invalid: 0 };
  for (const p of list) {
    if (!p || !p.code) { counts.invalid++; continue; }
    if (p.withdrawn === true) { counts.withdrawn++; continue; }
    if (!Number.isFinite(p.changePct)) { counts.missingPrice++; continue; }
    if (p.changePct > 0) counts.up++; else if (p.changePct < 0) counts.down++; else counts.flat++;
  }
  const classified = counts.up + counts.down + counts.flat + counts.missingPrice + counts.withdrawn + counts.invalid;
  return { diagnosticOnly: true, ...counts, denominatorComplete: classified === counts.total };
}

// #11 发布预检结论（只读）：部署/发布归主 Codex，本批不执行。
const RELEASE_PREFLIGHT_CONCLUSION = Object.freeze({
  diagnosticOnly: true, releaseReady: false, deployExecuted: false,
  note: '发布预检清单只读更新；生产部署/发布/回滚归主 Codex，未获授权不执行。',
});

// #12 UI 第二批 #1105 去向结论：内容未进 dev；天枢智策原型已交付，仓库 nova 集成须与界面线对齐后另行立项，避免重复。
const UI_1105_DISPOSITION = Object.freeze({
  diagnosticOnly: true, mergedIntoDev: false, prototypeDelivered: true,
  note: '#1105 内容未进 dev；原型线已交付天枢智策，nova 集成待与界面线对齐后立项，本批不重复开工。',
});

module.exports = { auditScanReceiptPersistence, auditMultiStrategyIdentity, tPlusManualTriggerPlan, auditYesterdayDenominator, T_PLUS_HORIZONS, RELEASE_PREFLIGHT_CONCLUSION, UI_1105_DISPOSITION };
