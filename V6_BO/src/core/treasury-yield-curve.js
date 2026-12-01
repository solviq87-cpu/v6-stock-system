'use strict';
// U.S. Treasury daily nominal par yields. An observation day is not a vintage.
const {parseCsv} = require('./ecb-fx-daily');
const {boundedQuoteBody} = require('./public-market');
const provider = 'us-treasury-yield-curve';
const limit = 128 * 1024;
const localDate = new Intl.DateTimeFormat('sv-SE', {timeZone: 'America/New_York',
  year: 'numeric', month: '2-digit', day: '2-digit'});
function address(year) {
  if (!Number.isSafeInteger(year) || year < 1990 || year > 2099) throw Error('Treasury year out of bounds');
  return 'https://home.treasury.gov/resource-center/data-chart-center/interest-rates/daily-treasury-rates.csv/' +
    year + '/all?type=daily_treasury_yield_curve&field_tdr_date_value=' + year + '&page&_format=csv';
}
function rate(text) {
  if (text === '' || text === 'N/A') return null;
  if (!/^-?\d{1,3}(?:\.\d{1,4})?$/.test(text)) throw Error('Invalid Treasury yield');
  return Number(text);
}
function project(raw, {year}, observedAt) {
  const sourceUrl = address(year);
  if (!Number.isSafeInteger(observedAt) || observedAt <= 0 || !Buffer.isBuffer(raw) ||
      !raw.length || raw.length > limit) throw Error('Invalid Treasury receipt');
  const latest = localDate.format(observedAt);
  const [columns, ...records] = parseCsv(new TextDecoder('utf-8', {fatal:true}).decode(raw));
  if (!columns || new Set(columns).size !== columns.length || !records.length || records.length > 366 ||
      !['Date','3 Mo','2 Yr','10 Yr'].every(name => columns.includes(name))) throw Error('Invalid nominal curve schema');
  const seen = new Set();
  const rows = records.map(record => {
    if (record.length !== columns.length) throw Error('Incomplete Treasury record');
    const get = name => record[columns.indexOf(name)];
    const parts = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(get('Date'));
    if (!parts || Number(parts[3]) !== year) throw Error('Wrong Treasury series year');
    const date = parts[3] + '-' + parts[1] + '-' + parts[2];
    const day = Date.parse(date + 'T00:00:00Z');
    if (!Number.isFinite(day) || new Date(day).toISOString().slice(0, 10) !== date ||
        date > latest || seen.has(date)) throw Error('Invalid or duplicate Treasury observation date');
    seen.add(date);
    const value = rate(get('10 Yr')), twoYearPct = rate(get('2 Yr'));
    return {date, value, unit: '% (10Y nominal par yield)', twoYearPct,
      spread10y2yBps: value === null || twoYearPct === null ? null : Number(((value - twoYearPct) * 100).toFixed(4))};
  }).sort((a,b) => a.date.localeCompare(b.date));
  if (!rows.some(row => row.value !== null)) throw Error('Missing ten-year Treasury yields');
  return {provider, upstreamGroup: 'us-treasury', sourceUrl, attribution: 'U.S. Department of the Treasury',
    year, observedAt, rows, sourcePublishedAt: null, sourceRevisionKnown:false, verifiedLive:false,
    pointInTimeBacktestReady:false, canTrade:false, canNotify:false};
}
async function collect({year,archiveRoot,fetchImpl=globalThis.fetch,clock=Date.now}={}) {
  const url = address(year), requestStartedAt = clock();
  if (!Number.isSafeInteger(requestStartedAt) || requestStartedAt <= 0 || year > Number(localDate.format(requestStartedAt).slice(0,4)))
    throw Error('Invalid Treasury request clock or future year');
  const response = await fetchImpl(url, {redirect:'error',signal:AbortSignal.timeout(10000),headers:{Accept:'text/csv'}});
  if (!response.ok || response.status !== 200 || response.redirected || response.url && response.url !== url ||
      !/^text\/csv(?:;|$)/i.test(response.headers.get('content-type') || '') || response.headers.has('content-range'))
    throw Error('Treasury CSV unavailable or incomplete (HTTP ' + response.status + ')');
  const raw = await boundedQuoteBody(response, limit), observedAt = clock();
  if (observedAt < requestStartedAt) throw Error('Treasury receipt clock regressed');
  const result = {...project(raw,{year},observedAt),requestStartedAt};
  return archiveRoot === undefined ? result : require('./market-data-evidence').archiveBackgroundResult(result,
    {root:archiveRoot,raw,byteBasis:'response-body',scope:{year}});
}
module.exports = {address,project,collect};
