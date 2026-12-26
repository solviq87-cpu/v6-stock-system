'use strict';

const assert = require('node:assert/strict');
const { bridgeExistingMarketSector } = require('../../src/core/sector-breadth-market-bridge');
const { freezeSectorMemberIdentity } = require('../../src/core/sector-member-identity-proof');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
function fixture(count = 24, groups = 3) {
  const tradeDates = [];
  for (let ms = Date.parse('2026-09-01T00:00:00Z'); tradeDates.length < count; ms += 86400000) {
    const d = new Date(ms);
    if (![0, 6].includes(d.getUTCDay())) tradeDates.push(d.toISOString().slice(0, 10));
  }
  const entries = tradeDates.map((date, index) => {
    const end = Date.parse(date + 'T10:03:00+08:00');
    const sectors = Array.from({ length: groups }, (_, j) => ({ category: 'industry', code: 'BS_GROUP_' + j,
      name: '行业' + j, memberCount: 5, members: Array.from({ length: 5 }, (_, i) => String(600001 + j * 100 + i)) }));
    const membership = { schemaVersion: 1, source: 'imported', provider: 'baostock:query_stock_industry',
      classificationVersion: 'baostock-csrc-frozen-v1', tradeDate: date, observedAt: end - 120000,
      sectors, provenance: { classificationDate: '2026-08-31', collectionMode: 'current-provider-snapshot',
        historicalMembershipVerified: false }, canTrade: false };
    const snapshot = { source: 'eastmoney-clist-unverified-live', date, universeSize: groups * 5,
      startedAt: new Date(end - 60000).toISOString(), retrievedAt: new Date(end).toISOString(), verifiedLive: false,
      stocks: sectors.flatMap((s, j) => s.members.map((code, i) => ({ code, vendorQuoteAt: end - 5000,
        pctChange: Math.sin(index * .4 + j) * 3 + Math.cos(index * .7) + i * .1 }))) };
    const data = bridgeExistingMarketSector(snapshot, membership, { asOf: end });
    assert.equal(data.status, 'imported-unverified');
    const archive = { schemaVersion: 1, mode: 'dated-sector-research-only', status: data.status,
      reason: null, tradeDate: date, observedAt: end, data,
      memberIdentity: freezeSectorMemberIdentity(membership), verifiedLive: false, canTrade: false, weightsChanged: false };
    return { snapshot, membership, archive };
  });
  return { entries, calendar: { source: 'imported', tradeDates }, asOf: entries.at(-1).archive.observedAt + 60000 };
}
function disk(f) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sector-relation-capture-')), captureRoot = path.join(dir, 'captures'), calendarFile = path.join(dir, 'calendar.json');
  fs.writeFileSync(calendarFile, JSON.stringify(f.calendar));
  for (const e of f.entries) for (const [folder, value] of [['snapshots', e.snapshot], ['members', e.membership], ['sector-archive', e.archive]]) {
    const directory = path.join(captureRoot, folder, e.archive.tradeDate);
    fs.mkdirSync(directory, { recursive: true }); fs.writeFileSync(path.join(directory, e.archive.observedAt + '.json'), JSON.stringify(value));
  }
  return { dir, captureRoot, calendarFile, asOf: f.asOf };
}
module.exports={fixture,disk};
