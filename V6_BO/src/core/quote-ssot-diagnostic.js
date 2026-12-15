'use strict';

// Batch41 #1: read-only diagnostic entry over the batch40 quote SSOT audit.
// It reports the three view snapshots (card / detail / opportunity-pool)
// with each view's asOf and observed sources, and raises an alert ONLY for
// same-instant price conflicts. time-skew and unknown are reported, never
// alerted and never judged wrong. This module never feeds the decision
// chain, repairs a price, or sends any notification by itself; the health
// consumer (operational-health-failures) only surfaces a fixed label.
const {auditQuoteSsot} = require('./quote-ssot-audit');

function buildQuoteSsotDiagnostic(views, {codes, now} = {}) {
  if (now !== undefined && (!Number.isSafeInteger(now) || now <= 0)) {
    throw TypeError('quote SSOT diagnostic now must be a positive millisecond instant');
  }
  const report = auditQuoteSsot(views, codes === undefined ? {} : {codes});
  // Per-view sources actually observed on rows (not declared metadata), so a
  // reader can tell which provider each snapshot came from before comparing.
  const sourcesByView = new Map(report.views.map(view => [view.view, new Set()]));
  for (const row of report.rows) {
    for (const [view, observation] of Object.entries(row.observations)) {
      for (const source of observation.sources || []) sourcesByView.get(view)?.add(source);
      if (observation.source) sourcesByView.get(view)?.add(observation.source);
    }
  }
  const conflictCodes = report.rows.filter(row => row.status === 'conflict').map(row => row.code);
  return {
    schemaVersion: 1,
    kind: 'quote-ssot-diagnostic',
    diagnosticOnly: true,
    canTrade: false,
    decisionChain: false,
    generatedAt: now === undefined ? null : now,
    views: report.views.map(view => ({...view, sources: [...(sourcesByView.get(view.view) || [])].sort()})),
    summary: report.summary,
    // conflict is the only alerting status; time-skew/unknown stay report-only.
    alert: conflictCodes.length
      ? {level: 'alert', reason: 'same-quote-at-price-conflict', conflictCodes}
      : {level: 'none', reason: null, conflictCodes: []},
    rows: report.rows,
  };
}

module.exports = {buildQuoteSsotDiagnostic};
