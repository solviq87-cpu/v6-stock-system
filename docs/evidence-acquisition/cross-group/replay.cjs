'use strict';

const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const assert = require('node:assert/strict');
const [core, samples, e1, e2, e3] = process.argv.slice(2);
const fromCore = name => require(path.join(core, name));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const checks = require('../provider-checks.json');
const official = checks.issuerDocument;
// Conservative availability bound for this local copy, not an upstream disclosure timestamp.
const asOf = Date.parse('2026-12-01T13:13:00Z');

function bytes(file, digest) {
  const raw = fs.readFileSync(path.join(samples, file));
  assert.equal(sha(raw), digest);
  return raw;
}

function inspectDirectory() {
  const permission = JSON.parse(fs.readFileSync(path.join(samples, 'review-only.json'), 'utf8'));
  assert.equal(permission.permissionScope, 'inspect-once');
  assert.equal(permission.catalogueSha256, official.catalogResponseSha256);
  assert.equal(permission.pdfSha256, official.sha256);
  assert.equal(permission.url, official.url);
  const catalog = bytes('announcements.raw', official.catalogResponseSha256);
  const query = {code: permission.code, start: '2026-10-29', end: '2026-11-02', now: asOf};
  const pages = [{page: 1, receivedAt: asOf, bytes: catalog}];
  const directory = fromCore('fayo-e3-cninfo-intake').prepareCninfoEvidence(pages, query);
  const target = directory.documents.find(row => row.id === permission.announcementId);
  assert.equal(directory.coverage.acceptedDocuments, 4);
  assert.equal(target.sourceUrl, official.url);
  const review = fromCore('fayo-e3-evidence-bridge').reviewCninfoTitle({pages, query,
    id: target.id, maxAgeMs: 40 * 86400000}, {});
  assert.equal(review.bridgeStatus, 'e1-reviewed');
  assert.equal(review.reason, 'SOURCE_TIME_OR_VALUE_UNQUALIFIED');
  assert.equal(review.assessment.admittedCount, 0);
  assert.equal(review.dispatchAllowed, false);
  return {rawSha256: sha(catalog), rows: directory.coverage.returnedRows,
    accepted: directory.coverage.acceptedDocuments, documentId: target.id,
    publicationPrecision: target.publicationPrecision, publishedAt: target.publishedAt,
    bridgeStatus: review.bridgeStatus, reason: review.reason, e1State: review.assessment.status,
    e1Grade: review.assessment.grade, e1Records: review.assessment.admittedCount,
    operatingFactConfirmed: review.operatingFactConfirmed};
}

function occurrences(pages, value) {
  const locations = [];
  for (const page of pages) {
    let from = 0;
    let start;
    while ((start = page.text.indexOf(value, from)) !== -1) {
      locations.push({page: page.pageNumber, sha256: page.textHash, start, end: start + value.length});
      from = start + value.length;
    }
  }
  return locations;
}

function inspectAmount(parsed, amount, label, heading) {
  const cell = amount.toLocaleString('en-US', {maximumFractionDigits: 2, minimumFractionDigits: 2});
  const locations = occurrences(parsed.pages, cell);
  assert.ok(locations.length > 0, 'Amount must be present in decoded PDF');
  const page = parsed.pages.find(row => row.pageNumber === locations.at(-1).page);
  const title = parsed.pages.filter(row => row.pageNumber <= page.pageNumber && row.text.includes(heading)).at(-1);
  assert.ok(title && title.pageNumber < page.pageNumber, 'Table header is on a preceding page');
  function span(text) {
    const start = page.text.indexOf(text);
    return start < 0 ? null : {start, end: start + text.length, text};
  }
  const table = {scope: span(heading), currency: span('人民币'), unit: span('元'),
    period: {kind: 'interval', start: '2026-01-01', end: '2026-09-30', header: span('2026 年 1—9 月')},
    rows: [{label: span(label), value: span(cell)}]};
  const extractor = fromCore('fayo-e3-financial-table').extractFinancialTable;
  assert.throws(() => extractor({pageText: page.text, pageNumber: page.pageNumber, pageTextHash: page.textHash,
    source: parsed.source, asOf, table}), {message: 'UNBOUND_TABLE_CELL'});
  return {locations, headingPage: title.pageNumber, valuePage: page.pageNumber, rows: 0, reason: 'UNBOUND_TABLE_CELL'};
}

function inspectPdf() {
  const pdf = bytes('issuer-report.pdf', official.sha256);
  const parsed = fromCore('fayo-e3-pdf-pages').parsePdfDocument(pdf, {sourceUrl: official.url,
    rawSha256: official.sha256, receivedAt: asOf, knownAt: asOf, asOf});
  assert.equal(parsed.pages.length, 12, `PDF page extraction ${parsed.status}`);
  return {rawSha256: sha(pdf), bytes: pdf.length, pages: parsed.pages.length, status: parsed.status,
    parserWarnings: parsed.parserWarnings, complete: parsed.completeTextExtraction,
    cash: inspectAmount(parsed, official.yearToDateNetOperatingCashCNY, '经营活动产生的现金流量净额', '合并现金流量表'),
    profit: inspectAmount(parsed, official.yearToDateConsolidatedNetProfitCNY, '净利润', '合并利润表')};
}

async function inspectMarket() {
  const sample = checks.httpSamples.find(row => row.endpoint === 'tencent');
  const raw = bytes('tencent.raw', sample.sha256);
  const probe = fromCore('public-quote-probe');
  let reads = 0;
  const capture = await probe.probePublicQuotes({code: '600000', providers: ['tencent'], clock: () => asOf,
    fetchImpl: async url => {
      assert.equal(String(url), sample.url);
      reads++;
      return new Response(raw, {status: sample.status, headers: {'content-type': sample.type}});
    }});
  assert.equal(reads, 1);
  const projection = probe.projectProbe(capture, asOf);
  const [source] = projection.sources;
  assert.equal(source.status, 'dated-snapshot');
  const quote = source.quote;
  const lowerBound = Date.parse(sample.sampledUtc);
  const audit = fromCore('e2-market-evidence-coverage').auditE2EvidenceCoverage({asOf});
  const requested = audit.items.find(item => item.demand.factKey === 'last-price' && item.demand.market === 'CN');
  assert.ok(requested.candidates.some(candidate => candidate.sourceId === source.id));
  const demand = {...requested.demand, subject: 'CN:' + quote.code};
  const minAge = lowerBound - quote.quoteAt;
  assert.ok(minAge > demand.maxAgeMs);
  // Translate E2's dated status to E1. The local review cannot attest a live archive receipt.
  const live = fromCore('evidence-contract').assessEvidence(demand, [{...demand, recordType: 'observed',
    sourceId: source.id, stale: source.status === 'dated-snapshot', value: quote.price,
    rawSha256: sha(raw), observedAt: quote.quoteAt}], {asOf});
  assert.equal(live.admittedCount, 0);
  assert.equal(live.rejections.NON_OBSERVED_OR_INVALIDATED, 1);
  let requests = 0;
  const afterHours = await fromCore('quote-cross-check').createQuoteCrossCheck({clock: () => asOf,
    isOpenDay: () => {throw Error('Calendar should not be consulted outside market hours');},
    fetchImpl: async () => {requests++; throw Error('Offline test');}})(quote.code);
  assert.equal(afterHours.status, 'session-closed');
  assert.equal(requests, 0);
  return {scope: requested.demand.scope, templateSubject: requested.demand.subject, actualSubject: demand.subject,
    source: source.id, rawSha256: sha(raw), quoteAt: new Date(quote.quoteAt).toISOString(), requestStartedAt: sample.sampledUtc,
    minAgeMsAtRequest: minAge, maxAgeMs: demand.maxAgeMs, sourceEligibleByClass: true, localTransportReads: reads,
    e2ProbeStatus: source.status, realTimeEvidenceCount: live.admittedCount, e1Reasons: live.gapReasons,
    session: afterHours.status, sessionNetworkRequests: requests, e2SupplySummary: audit.summary};
}

async function run() {
  const directory = inspectDirectory();
  const pdf = inspectPdf();
  const market = await inspectMarket();
  console.log(JSON.stringify({asOf: new Date(asOf).toISOString(), inputClockBasis: 'local-availability-bound-only',
    commits: {e1, e2, e3}, node: process.version, directory, pdf, market}, null, 2));
}
run().catch(error => {console.error(error); process.exitCode = 1;});
