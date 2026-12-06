'use strict';
// Read-side projection only: no provider, scheduler, journal write or trading authority.
const {projectRuleBatch}=require('./radar-rule-execution');
const {projectPublicationCoverage}=require('./radar-publication-coverage');
const instant = v => Number.isSafeInteger(v) && v > 0 && v <= 8e15;
const count = v => Number.isSafeInteger(v) && v >= 0;
const dayOf = v => instant(v) ? new Date(v + 28800000).toISOString().slice(0, 10) : null;
const shortText = v => typeof v === 'string' && v.trim() && v.length <= 160;
function projectRadarScan({day, now, work, receipt, items} = {}) {
  const currentDay = dayOf(now);
  const validDay = typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day);
  const current = validDay && day === currentDay;
  const atDay = v => validDay && instant(v) && instant(now) && v <= now && dayOf(v) === day;
  const knownFailure = ['capacity-exceeded', 'observation-failed'].includes(work?.failed);
  const workValid = current && atDay(work?.asOf) && count(work.pending) && work.pending <= 6500 &&
    (work.scope === 'coalesced-original-public-input' || knownFailure) && (!work.failed || knownFailure);
  const pending = workValid ? work.pending : null;
  const recent = workValid && now - work.asOf <= 15000;
  const workStatus = !workValid ? 'unknown' : knownFailure ? 'failed' :
    pending > 0 ? recent ? 'pending-reported' : 'pending-unconfirmed' : 'queue-empty-reported';
  const receiptValid = validDay && receipt?.day === day && atDay(receipt.checkedAt) &&
    receipt.scope === 'original-monitor-input' && receipt.fullMarketCertified === false &&
    count(receipt.received) && count(receipt.qualified) && receipt.qualified <= receipt.received;
  let batch = null;
  if (receiptValid) {
    const timeValid = receipt.qualified > 0 && atDay(receipt.firstQuoteAt) && atDay(receipt.lastQuoteAt) &&
      receipt.firstQuoteAt <= receipt.lastQuoteAt && receipt.lastQuoteAt <= receipt.checkedAt &&
      receipt.spanMs === receipt.lastQuoteAt - receipt.firstQuoteAt;
    batch = {checkedAt: receipt.checkedAt, received: receipt.received, qualified: receipt.qualified,
      firstQuoteAt: timeValid ? receipt.firstQuoteAt : null, lastQuoteAt: timeValid ? receipt.lastQuoteAt : null,
      spanMs: timeValid ? receipt.spanMs : null, scope: 'last-public-observation-batch',
      ruleExecution:projectRuleBatch(receipt.ruleExecution,receipt)};
  }
  const publicationCoverage=workValid&&work.publicationCoverage?.checkedAt<=work.asOf?
    projectPublicationCoverage(work.publicationCoverage,{day,now}):null;
  // Counts are distinct archived securities per exact rule ID and version, not
  // the number scanned, the current number of triggers or a calibrated score.
  const groups = new Map(), verified = new Set(), missing = new Set();
  if (validDay && instant(now) && Array.isArray(items)) for (const row of items) {
    if (typeof row?.code !== 'string' || !/^\d{6}$/.test(row.code)) continue;
    const publicRows = Array.isArray(row.sourceConclusions) ? row.sourceConclusions.filter(s => s?.scope === 'public') : [];
    for (const s of publicRows) {
      let usable = false;
      for (const hit of Array.isArray(s.strategyEvidence) ? s.strategyEvidence : []) {
        if (!shortText(hit?.id) || !shortText(hit.version) || !shortText(hit.source) ||
          !atDay(hit.firstSeenAt) || !atDay(hit.quoteAt)) continue;
        const key = JSON.stringify([hit.id, hit.version]);
        const g = groups.get(key) || {id: hit.id, version: hit.version, labels: new Set(), codes: new Set()};
        if (shortText(hit.label)) g.labels.add(hit.label);
        g.codes.add(row.code); groups.set(key, g); verified.add(row.code); usable = true;
      }
      if (!usable) missing.add(row.code);
    }
  }
  const strategies = [...groups.values()].map(g => ({id:g.id, version:g.version,
    label:g.labels.size === 1 ? [...g.labels][0] : g.id, archivedSecurities:g.codes.size}))
    .sort((a,b) => b.archivedSecurities - a.archivedSecurities || a.id.localeCompare(b.id) || a.version.localeCompare(b.version));
  return {schemaVersion:1, day:validDay ? day : null, scope:'original-public-radar-readout',
    currentDay:current, work:{status:workStatus, pending, reportedAt:workValid ? work.asOf : null,
      failure:workValid && knownFailure ? work.failed : null}, lastBatch:batch, publicationCoverage,
    archive:{scope:'public-archive-observed-strategies', securitiesWithVerifiedHits:verified.size,
      securitiesWithMissingEvidence:missing.size, strategies, available:validDay && instant(now) && Array.isArray(items)},
    progressPercent:null, fullMarketCertified:false, canTrade:false};
}
module.exports = {projectRadarScan};
