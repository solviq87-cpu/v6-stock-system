'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const {featureObservation} = require('../../../V6_BO/src/strategy/public-factor-features');
const {evaluateLinkedResearch} = require('../../../V6_BO/src/strategy/linked-factor-research');
const {originHashes} = require('./public-kline.json');

const snapshot = fs.readFileSync(process.argv[2]);
const hash = crypto.createHash('sha256').update(snapshot).digest('hex');
if (hash !== originHashes.sh600000) throw Error('腾讯原始响应摘要与已核验日线不符');
const {day} = JSON.parse(snapshot).data.sh600000;
const bars = day.map(([date, open, close, high, low, lots]) => ({
  date, open: Number(open), close: Number(close), high: Number(high),
  low: Number(low), volume: Math.round(Number(lots) * 100)
}));
const date = bars.at(-1).date;
const observedAt = Math.ceil(fs.statSync(process.argv[2]).mtimeMs);
const result = featureObservation({symbol: '600000', bars}, {
  asOf: date, observedAt, includeTrend: true,
  metadata: {source: 'Tencent', datasetVersion: hash, priceAdjustment: 'unadjusted', volumeUnit: 'shares'}
});
// Evaluate only the prefix available in this reconstructed series. Sector membership,
// corporate actions and historical availability are unverified for earlier sessions.
const researchStates = {};
const candidateSessions = [];
for (let count = 31; count <= bars.length; count++) {
  const prefix = bars.slice(0, count);
  const research = evaluateLinkedResearch({symbol: '600000', bars: prefix});
  for (const rule of research.strategies) {
    const states = researchStates[rule.id] ||= {};
    states[rule.status] = (states[rule.status] || 0) + 1;
    if (rule.eligibleForResearch) candidateSessions.push({date: prefix.at(-1).date, id: rule.id, metrics: rule.metrics});
  }
}
console.log(JSON.stringify({symbol: '600000', bars: bars.length, asOf: date, fileReceivedAt: observedAt,
  rawSha256: hash, priceBasis: 'unadjusted', calendarConfirmed: false, vintageAvailable: false,
  factors: result.factors, reasons: result.reasons, descriptivePrefixes: bars.length - 30, researchStates, candidateSessions, formalSignals: 0, verifiedFills: 0}, null, 2));
