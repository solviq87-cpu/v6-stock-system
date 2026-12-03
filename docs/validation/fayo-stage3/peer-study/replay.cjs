'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const protocol = require('./protocol.json');
const { fetchPublicStockHistory } = require('../../../../V6_BO/src/core/public-stock-history');
const { readResearchCalendar } = require('../../../../V6_BO/src/core/research-calendar-source');
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const mean = xs => xs.reduce((a, b) => a + b, 0) / xs.length;

async function loadStock(dir, { code, name }) {
  const data = JSON.parse(fs.readFileSync(path.join(dir, code + '.json')));
  const raw = Buffer.from(data.rawEvidence.data, 'base64');
  assert.equal(hash(raw), data.rawHash);
  const result = await fetchPublicStockHistory({ symbol: code, provider: 'tencent', historyDays: 120 }, {
    now: data.retrievedAt, requestJson: async url => {
      assert.equal(url, data.provenance.requestUrl);
      return { raw };
    }
  });
  assert.equal(result.status, 'observed-unverified');
  assert.deepEqual(result.stock, data.stock);
  assert.equal(result.stock.name, name);
  assert.equal(result.units.volume, 'shares');
  assert.equal(result.priceBasis, 'unadjusted');
  const bars = result.stock.bars;
  assert.ok(bars.every(bar => bar.volume > 0 && bar.knownAt === result.retrievedAt));
  const calendar = readResearchCalendar({ symbol: code, asOf: result.retrievedAt });
  const dates = calendar.tradeDates.filter(day => day >= bars[0].date && day <= bars.at(-1).date);
  assert.deepEqual(bars.map(b => b.date), dates);
  assert.ok(protocol.classification.publicationDate < dates[0]);
  const returns = bars.map((bar, i) => i ? Math.log(bar.close / bars[i - 1].close) : null);
  return { code, bars, returns, meta: {
    code, name, firstDate: dates[0], lastDate: dates.at(-1), count: bars.length,
    retrievedAt: result.retrievedAt, sourceTimestamp: result.sourceTimestamp,
    rawSha256: result.rawHash, endpoint: result.provenance.requestUrl,
    supplierFinalityConfirmed: result.provenance.supplierFinalityConfirmed,
    calendarSha256: calendar.metadata.sha256
  } };
}

function correlation(x, y) {
  const mx = mean(x), my = mean(y);
  let xx = 0, yy = 0, xy = 0;
  for (let i = 0; i < x.length; i++) {
    const dx = x[i] - mx, dy = y[i] - my;
    xy += dx * dy; xx += dx ** 2; yy += dy ** 2;
  }
  return xx > 0 && yy > 0 ? xy / Math.sqrt(xx * yy) : null;
}

function metrics(stock, i) {
  const { bars, returns } = stock;
  const sumAbs = returns.slice(i - 4, i + 1).reduce((s, r) => s + Math.abs(r), 0);
  const change = h => 100 * (bars[i].close / bars[i - h].close - 1);
  return { stock, five: change(5), twenty: change(20), changes: returns.slice(i - 19, i + 1),
    efficiency: sumAbs ? Math.abs(Math.log(bars[i].close / bars[i - 5].close)) / sumAbs : null,
    relativeVolume: bars[i].volume / mean(bars.slice(i - 5, i).map(b => b.volume)),
    later: bars[i + 5] ? 100 * (bars[i + 5].close / bars[i].close - 1) : null };
}

const outcomes = () => ({ unavailable: 0, tiedMetric: 0, pending: 0, higherLater: 0, equalLater: 0, lowerLater: 0 });
function compareOutcome(tally, a, b, field) {
  if (a[field] === null || b[field] === null) { tally.unavailable++; return; }
  if (Math.abs(a[field] - b[field]) < 1e-12) { tally.tiedMetric++; return; }
  if (a.later === null || b.later === null) { tally.pending++; return; }
  const delta = (a.later - b.later) * Math.sign(a[field] - b[field]);
  if (Math.abs(delta) < 1e-12) tally.equalLater++;
  else if (delta > 0) tally.higherLater++;
  else tally.lowerLater++;
}

async function run(dir) {
  const stocks = await Promise.all(protocol.symbols.map(s => loadStock(dir, s)));
  const dates = stocks[0].bars.map(b => b.date);
  for (const stock of stocks) assert.deepEqual(stock.bars.map(b => b.date), dates);
  const grouping = { days: 0, positiveCandidateOccurrences: 0, similarEdges: 0,
    disjointPairs: 0, daysWithPairs: 0, slotsAfterGrouping: 0, omittedStocks: 0, edgesByPair: {} };
  const matched = { possiblePairDays: 0, withinFiveSessionTolerance: 0, matchedPairDays: 0,
    distinctDays: 0, byPair: {}, pathEfficiency: outcomes(), relativeVolume: outcomes() };
  const matchDays = new Set();
  for (let i = protocol.correlationLookback; i < dates.length; i++) {
    const row = stocks.map(s => metrics(s, i));
    const basketMean = mean(row.map(r => r.twenty));
    for (const r of row) r.relativeStrength = r.twenty - basketMean;
    const positives = row.filter(r => r.five > 0).length;
    const eligibleEdges = [];
    for (let j = 0; j < row.length - 1; j++) for (let k = j + 1; k < row.length; k++) {
      const a = row[j], b = row[k];
      const pair = [a.stock.code, b.stock.code].sort().join('/');
      const r = correlation(a.changes, b.changes);
      if (a.five > 0 && b.five > 0 && r !== null && r >= protocol.strongPairMinCorrelation) {
        eligibleEdges.push({ pair, r, j, k });
        grouping.edgesByPair[pair] = (grouping.edgesByPair[pair] || 0) + 1;
      }
      matched.possiblePairDays++;
      if (Math.abs(a.five - b.five) > protocol.sameStrengthMaxDifferencePp) continue;
      matched.withinFiveSessionTolerance++;
      if (Math.abs(a.relativeStrength - b.relativeStrength) > protocol.sameBasketRelative20SessionMaxDifferencePp) continue;
      matched.matchedPairDays++;
      matchDays.add(dates[i]);
      matched.byPair[pair] = (matched.byPair[pair] || 0) + 1;
      compareOutcome(matched.pathEfficiency, a, b, 'efficiency');
      compareOutcome(matched.relativeVolume, a, b, 'relativeVolume');
    }
    const paired = new Set(), groups = [];
    eligibleEdges.sort((a, b) => b.r - a.r || a.pair.localeCompare(b.pair));
    for (const edge of eligibleEdges) {
      if (paired.has(edge.j) || paired.has(edge.k)) continue;
      paired.add(edge.j); paired.add(edge.k);
      groups.push([row[edge.j].stock.code, row[edge.k].stock.code]);
    }
    for (let j = 0; j < row.length; j++)
      if (row[j].five > 0 && !paired.has(j)) groups.push([row[j].stock.code]);
    const complete = row.filter(r => r.five > 0).map(r => r.stock.code).sort();
    assert.deepEqual(groups.flat().sort(), complete);
    const pairs = paired.size / 2;
    grouping.days++; grouping.positiveCandidateOccurrences += positives;
    grouping.similarEdges += eligibleEdges.length; grouping.disjointPairs += pairs;
    grouping.daysWithPairs += Number(pairs > 0);
    grouping.slotsAfterGrouping += groups.length;
  }
  matched.distinctDays = matchDays.size;
  assert.equal(grouping.slotsAfterGrouping + grouping.disjointPairs, grouping.positiveCandidateOccurrences);
  for (const tally of [matched.pathEfficiency, matched.relativeVolume])
    assert.equal(Object.values(tally).reduce((a, b) => a + b, 0), matched.matchedPairDays);
  return { protocolSha256: hash(fs.readFileSync(path.join(__dirname, 'protocol.json'))),
    source: stocks.map(s => s.meta), sessionsWithAllInputsReportedBefore1530: dates.slice(protocol.correlationLookback).filter(day =>
      stocks.every(s => s.meta.retrievedAt <= Date.parse(day + 'T15:30:00+08:00'))).length,
    grouping, matched, independentProfitOrDeliverySampleCount: 0 };
}

run(process.argv[2]).then(r => process.stdout.write(JSON.stringify(r, null, 2) + '\n'))
  .catch(error => { console.error(error); process.exitCode = 1; });
