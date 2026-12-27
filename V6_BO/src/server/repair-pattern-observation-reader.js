'use strict';

// Read the original public-stock-history observations. This adapter has no
// collector, timer, archive writer or authority to promote research to trading.
const {readBoundedEvidenceBytes} = require('../core/bounded-evidence-json');
const path = require('node:path');
const crypto = require('node:crypto');
const {readObservedStock} = require('../core/stock-observation-store');
const {privateRoot, digest} = require('../core/research-workspace-store');
const {readResearchCalendar} = require('../core/research-calendar-source');
const {assessDailyBarFinality, isAShareCalendarDate} = require('../core/a-share-calendar');

const MIN_BARS = 40, MAX_BARS = 240, CACHE_TTL_MS = 30000, MAX_CACHE_ENTRIES = 256;
const ENDPOINTS = {
  eastmoney: 'https://push2his.eastmoney.com/api/qt/stock/kline/get',
  tencent: 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get'
};
const MAPPINGS = {
  eastmoney: ['https://github.com/akfamily/akshare/blob/main/akshare/stock/quote/stock_hist_em.py',
    'https://github.com/akfamily/akshare/blob/main/docs/data/stock/stock_quote.md#stock_zh_a_hist'],
  tencent: ['https://github.com/akfamily/akshare/blob/main/akshare/stock/quote/stock_hist_tx.py',
    'https://github.com/akfamily/akshare/blob/main/akshare/index/index_stock_zh.py#L335-L345']
};
const finite = value => typeof value === 'number' && Number.isFinite(value);
const timeOk = value => Number.isSafeInteger(value) && value > 0 && value < 8e15;
const hashOk = value => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const clone = value => JSON.parse(JSON.stringify(value));
const market = code => code.startsWith('6') ? 'sh' : /^(?:0|3)/.test(code) ? 'sz' : 'bj';
const numeric = value => finite(value) ? value : typeof value === 'string' && /^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value) ? Number(value) : null;

function readPrivateFile(file, maximum) {
  privateRoot(path.dirname(file));
  const {raw, stat} = readBoundedEvidenceBytes(file, {maxBytes: maximum, minBytes: 1});
  // Keep the original private-mode policy, including owner-read-only 0400.
  if ((stat.mode & 0o077n) !== 0n) throw Error('原观察档案权限或容量无效');
  return raw;
}

function declaredManual(value, depth = 0) {
  if (!value || typeof value !== 'object') return false;
  if (depth > 16) return true;
  if (['manual', 'manualData', 'manualInput', 'userProvided'].some(key => [true, 1, 'true', '1'].includes(value[key]))) return true;
  if (['source', 'sourceType', 'dataOrigin', 'ingestion', 'mode'].some(key =>
    typeof value[key] === 'string' && /^(?:manual|user[-_ ](?:input|provided)|hand[-_ ]entered|人工|手工)$/i.test(value[key]))) return true;
  // The existing public collector's trigger is literally 'manual-research'.
  // It denotes who requested collection, not manually entered market data.
  return Object.values(value).some(item => declaredManual(item, depth + 1));
}

function verifyRequest(evidence, provider, code) {
  if (evidence.endpoint !== ENDPOINTS[provider] || evidence.fieldMappingSource !== MAPPINGS[provider][0] ||
      evidence.unitMappingSource !== MAPPINGS[provider][1]) throw Error('原公开日线映射证据缺失');
  const url = new URL(evidence.requestUrl);
  if (url.origin + url.pathname !== ENDPOINTS[provider] || url.username || url.password || url.hash || url.port) throw Error('原公开日线地址不一致');
  const keys = [...url.searchParams.keys()];
  if (new Set(keys).size !== keys.length) throw Error('原公开日线参数重复');
  if (provider === 'eastmoney') {
    if (url.searchParams.get('secid') !== (market(code) === 'sh' ? '1.' : '0.') + code ||
        url.searchParams.get('fqt') !== '0' || url.searchParams.get('klt') !== '101') throw Error('原公开日线并非同证券未复权日线');
  } else if (!new RegExp('^' + market(code) + code + ',day,,,\\d+,$').test(url.searchParams.get('param') || '') ||
      code.startsWith('688') || market(code) === 'bj') throw Error('原腾讯日线身份或单位未经核验');
}

function exactShares(value) {
  const text = finite(value) ? String(value) : value;
  if (typeof text !== 'string' || text.length > 64 || !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) throw Error('原始成交量无效');
  const [whole, fraction = ''] = text.split('.');
  if (/[^0]/.test(fraction.slice(2))) throw Error('原始成交量不能精确换算整股');
  const shares = BigInt(whole || '0') * 100n + BigInt((fraction + '00').slice(0, 2));
  if (shares > BigInt(Number.MAX_SAFE_INTEGER)) throw Error('原始成交量超限');
  return Number(shares);
}

function sourceRows(raw, provider, code) {
  const text = raw.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(raw)) throw Error('原始响应编码无效');
  const json = JSON.parse(text), key = market(code) + code;
  let rows;
  if (provider === 'eastmoney') {
    if (json.rc !== 0 || json.data?.code !== code || json.data?.market !== (market(code) === 'sh' ? 1 : 0)) throw Error('原始响应证券身份不一致');
    rows = json.data.klines;
  } else {
    if (json.code !== 0 || !json.data?.[key]) throw Error('原始响应证券身份不一致');
    const quote = json.data[key].qt?.[key];
    if (quote !== undefined && (!Array.isArray(quote) || quote[2] !== code)) throw Error('原始响应快照证券身份不一致');
    rows = json.data[key].day;
  }
  if (!Array.isArray(rows) || rows.length > 2000) throw Error('原始响应行数无效');
  const byDate = new Map(); let previous = '';
  for (const rawRow of rows) {
    const row = provider === 'eastmoney' && typeof rawRow === 'string' ? rawRow.split(',') : rawRow;
    if (!Array.isArray(row) || (provider === 'eastmoney' ? row.length !== 11 : row.length < 6) ||
        !isAShareCalendarDate(row[0]) || row[0] < previous) throw Error('原始响应日期或字段无效');
    const signature = JSON.stringify(row), prior = byDate.get(row[0]);
    if (prior && prior.signature !== signature) throw Error('原始响应同日冲突');
    previous = row[0];
    const values = row.slice(1, 5).map(numeric);
    if (values.some(value => !finite(value) || value <= 0)) throw Error('原始响应价格无效');
    const [open, close, high, low] = values, reportedAmount = provider === 'eastmoney' ? numeric(row[6]) : null;
    if (low > Math.min(open, close) || high < Math.max(open, close) || high < low) throw Error('原始响应OHLC范围无效');
    byDate.set(row[0], {signature, date: row[0], open, close, high, low,
      volume: exactShares(row[5]), amount: finite(reportedAmount) && reportedAmount >= 0 ? reportedAmount : null});
  }
  return byDate;
}

function readRevision(root, code, provider, asOf, reference, expected) {
  const file = path.join(root, code, digest([provider, 'unadjusted']), String(reference.revision).padStart(6, '0') + '.json');
  const latest = JSON.parse(readPrivateFile(file, 512 * 1024).toString('utf8'));
  const {observationHash, ...body} = latest;
  // readObservedStock validates the entire original chain. Re-reading context
  // must still match that exact immutable revision, including a racing change.
  if (!hashOk(observationHash) || observationHash !== reference.observationHash || digest(body) !== observationHash ||
      (expected && digest(latest.stock) !== digest(expected)) || latest.revision !== reference.revision ||
      latest.observedAt !== reference.observedAt || latest.recordedAt !== reference.recordedAt) throw Error('原观察版本不一致');
  const stock = latest.stock, original = latest.rawStock, context = latest.context;
  const evidence = context?.sourceEvidence, rawEvidence = context?.rawEvidence, units = context?.units;
  if (stock.symbol !== code || stock.source !== provider || stock.provider !== provider || stock.priceBasis !== 'unadjusted' ||
      original.symbol !== code || original.source !== provider || original.provider !== provider || original.priceBasis !== 'unadjusted' ||
      !timeOk(stock.observedAt) || stock.observedAt !== latest.observedAt || original.observedAt !== stock.observedAt ||
      stock.observedAt > asOf || latest.recordedAt > asOf || declaredManual(original) || declaredManual(context)) throw Error('原观察来源或时点无效');
  if (!evidence || evidence.source !== provider || evidence.provider !== provider ||
      evidence.retrievedAt !== stock.observedAt || evidence.firstObservedAt !== stock.observedAt ||
      evidence.hashBasis !== 'raw-response-bytes' || evidence.sourceTimestamp !== null ||
      !hashOk(evidence.rawHash) || evidence.rawHash !== rawEvidence?.sha256 ||
      !Number.isSafeInteger(rawEvidence?.byteLength) || rawEvidence.byteLength !== evidence.rawByteLength ||
      units?.price !== 'CNY' || units.volume !== 'shares' || units.sourceVolume !== (provider === 'sina' ? 'shares' : 'lots-of-100-shares') ||
      units.volumeMultiplier !== (provider === 'sina' ? 1 : 100) || units.amount !== (provider === 'eastmoney' ? 'CNY' : null)) throw Error('原观察证据或单位缺失');
  if (provider !== 'sina') verifyRequest(evidence, provider, code);
  const raw = readPrivateFile(path.join(root, 'source-responses', rawEvidence.sha256 + '.json'), 2 * 1024 * 1024);
  if (raw.length !== rawEvidence.byteLength || crypto.createHash('sha256').update(raw).digest('hex') !== rawEvidence.sha256) throw Error('原响应档案哈希不一致');
  const response = provider === 'sina' ? require('../research/public-history-fallback').archivedSinaRows(code, evidence, raw) :
    sourceRows(raw, provider, code);
  return {stock, original, response, units, observationHash};
}

function readProvider(root, code, provider, asOf, openDates, saved) {
  const observed = saved || readObservedStock(root, code, {provider, priceBasis: 'unadjusted', asOf});
  if (!observed.stock || !observed.observations.length) return null;
  const reference = observed.observations.at(-1);
  const revision = ref => readRevision(root, code, provider, asOf, ref,
    ref === reference ? observed.stock : null);
  const current = revision(reference);
  const {stock, units, observationHash} = current;
  const projected = new Map(stock.bars.map(row => [row.date, row]));
  const classes = new Map(observed.sampleClassification.rows.map(row => [row.date, row.status]));
  // A small append is not a complete window. Only recover its prefix from
  // contiguous, independently checked originals in this exact revision chain.
  const selected = [];
  const dates = [...openDates];
  let offset = stock.bars.length;
  for (let i = observed.observations.length - 1; i >= 0 && selected.length < MIN_BARS; --i) {
    const part = i === observed.observations.length - 1 ? current : revision(observed.observations[i]);
    const segment = part.original.bars.slice(selected.length - MAX_BARS);
    if (part !== current || segment.length < MIN_BARS) {
      if (!segment.length || segment.length > offset ||
          !segment.every((bar, j) => bar.date === stock.bars[offset - segment.length + j].date)) return null;
      if (selected.length && dates[dates.indexOf(segment.at(-1).date) + 1] !== selected[0].bar.date) return null;
    }
    selected.unshift(...segment.map(bar => ({bar, rawBar: part.response.get(bar.date), received: part.stock.observedAt})));
    offset -= segment.length;
  }
  if (selected.length < MIN_BARS) return null;
  let previous = null;
  const rows = selected.map(({bar, rawBar, received}) => {
    const stored = projected.get(bar.date);
    if (!rawBar || !stored || classes.get(bar.date) === 'nonstandard' || !openDates.has(bar.date) ||
        !assessDailyBarFinality(bar.date, {observedAt: received, now: asOf}).usable ||
        ['open', 'high', 'low', 'close', 'volume'].some(key => rawBar[key] !== bar[key] || stored[key] !== bar[key]) ||
        (bar.amount ?? null) !== rawBar.amount || !timeOk(stored.knownAt) || stored.knownAt > received ||
        stored.source !== provider || stored.provider !== provider || stored.priceBasis !== 'unadjusted') throw Error('原观察K线来源、日期或字段不一致');
    const out = {date: bar.date, open: bar.open, high: bar.high, low: bar.low, close: bar.close,
      volume: bar.volume, amount: bar.amount ?? null, pct: previous === null ? null : (bar.close / previous - 1) * 100,
      knownAt: stored.knownAt, availableAt: stored.knownAt, firstObservedAt: stored.firstObservedAt,
      priceKnownAt: stored.priceKnownAt, complete: true, source: provider, provider, priceBasis: 'unadjusted'};
    previous = bar.close;
    return out;
  });
  return {rows, readMeta: {snapshot: {source: provider, provider, priceBasis: 'unadjusted',
    receivedAt: stock.observedAt, volumeUnit: 'shares', amountUnit: units.amount,
    amountMethod: units.amount === 'CNY' ? 'reported' : 'unknown', observationHash,
    supplierFinalityConfirmed: false, originalArchive: true}}, observationHash,
    researchOnly: true, verifiedLive: false, canTrade: false, canNotify: false};
}

function createRepairObservationReader({root, clock = Date.now, closeReview = false} = {}) {
  if (typeof clock !== 'function') throw Error('观察读取时钟无效');
  const cache = new Map(); let highWater = 0;
  function read(code, {asOf = clock(), minimumDate} = {}) {
    try {
      const now = clock();
      if (!timeOk(now) || !timeOk(asOf) || asOf > now || now < highWater ||
          typeof code !== 'string' || !/^(?:(?:600|601|603|605|688|000|001|002|003|300|301)\d{3}|302132|(?:43|83|87|88|92)\d{4})$/.test(code) ||
          minimumDate !== undefined && !isAShareCalendarDate(minimumDate)) return null;
      highWater = now;
      const originalRoot = privateRoot(root), entry = cache.get(code);
      // Historical queries cannot reuse observations first read at a later cut.
      // An advancing minimumDate bypasses even a live cached null result.
      if (entry && now < entry.expiresAt && asOf >= entry.asOf &&
          (entry.value ? !minimumDate || entry.value.rows.at(-1).date >= minimumDate :
            (minimumDate ?? '') === entry.minimumDate)) return entry.value ? clone(entry.value) : null;
      const calendar = readResearchCalendar({asOf, symbol: code});
      if (calendar.status !== 'available') return null;
      const openDates = new Set(calendar.tradeDates), candidates = [];
      for (const provider of (closeReview === true ? ['eastmoney', 'tencent', 'sina'] : ['eastmoney', 'tencent'])) {
        try {
          const value = readProvider(originalRoot, code, provider, asOf, openDates);
          if (value && (!minimumDate || value.rows.at(-1).date >= minimumDate)) candidates.push(value);
        } catch { /* Missing, unproven or damaged source stays unavailable. */ }
      }
      // Prefer the latest eligible original date/receipt; do not splice providers.
      candidates.sort((a, b) => b.rows.at(-1).date.localeCompare(a.rows.at(-1).date) ||
        b.readMeta.snapshot.receivedAt - a.readMeta.snapshot.receivedAt ||
        a.readMeta.snapshot.provider.localeCompare(b.readMeta.snapshot.provider));
      const value = candidates[0] || null;
      cache.delete(code);
      cache.set(code, {asOf, minimumDate: minimumDate ?? '', expiresAt: now + CACHE_TTL_MS, value});
      while (cache.size > MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
      return value ? clone(value) : null;
    } catch { return null; }
  }
  return {read};
}

// Read-only decoder for retained public responses used by the offline source
// audit. It deliberately does not grant runtime archive or trade eligibility.
function inspectRetainedDailyResponse({raw, provider, code, evidence, units} = {}) {
  if (!Buffer.isBuffer(raw) || raw.length < 1 || raw.length > 2 * 1024 * 1024 ||
      !Object.hasOwn(ENDPOINTS, provider) || !/^\d{6}$/.test(code || '') ||
      evidence?.source !== provider || evidence?.provider !== provider ||
      evidence.hashBasis !== 'raw-response-bytes' || evidence.sourceTimestamp !== null ||
      !timeOk(evidence.retrievedAt) || evidence.firstObservedAt !== evidence.retrievedAt ||
      raw.length !== evidence.rawByteLength || !hashOk(evidence.rawHash) ||
      crypto.createHash('sha256').update(raw).digest('hex') !== evidence.rawHash ||
      units?.price !== 'CNY' || units.volume !== 'shares' || units.sourceVolume !== 'lots-of-100-shares' ||
      units.volumeMultiplier !== 100 || units.amount !== (provider === 'eastmoney' ? 'CNY' : null))
    throw Error('原公开响应证据、原字节或单位无效');
  verifyRequest(evidence, provider, code);
  return [...sourceRows(raw, provider, code).values()].map(({signature, ...row}) => row);
}

// C26 may read the exact Sina revision consumed by C29. Do not select
// another provider, silently stretch a short archive or expose the raw bytes.
function verifiedSinaBars(root,code,asOf,stored) {
  const calendar=readResearchCalendar({asOf,symbol:code});
  if(calendar.status!=='available')throw Error('缺少交易日历');
  const value=readProvider(privateRoot(root),code,'sina',asOf,new Set(calendar.tradeDates),stored);
  if(!value||value.observationHash!==stored.observations.at(-1).observationHash)
    throw Error('原日线观察版本不一致');
  return value.rows;
}

module.exports = {verifiedSinaBars,createRepairObservationReader, inspectRetainedDailyResponse, MIN_BARS, MAX_BARS, CACHE_TTL_MS, MAX_CACHE_ENTRIES};
