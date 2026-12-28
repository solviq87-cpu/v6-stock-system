'use strict';
// Explicit, bounded, account-free diagnostic. Never starts a poller or activates a production feed.
const {readBoundedJson}=require('./bounded-evidence-json');
const { createPublicMarket,safeClock,quoteClock,summarizePublicQuoteFailure } = require('./public-market');
const { validateSnapshot } = require('./parallel-market');
const links = require('./stock-provider-links');
const {quoteOrigin}=require('./quote-origin');
const IDS = ['tencent', 'eastmoney', 'sina'];
function options(code, providers) {
  if (typeof code !== 'string' || !/^(?:60|68|00|30)\d{4}$/.test(code) ||
      !Array.isArray(providers) || !providers.length || providers.length > 3 ||
      new Set(providers).size !== providers.length || providers.some(id => !IDS.includes(id))) throw Error('需要沪深A股及唯一公开来源列表');
}
function quote(q, code, now) {
  if (!q || q.code !== code || q.exchange !== (code.startsWith('6') ? 'SH' : 'SZ') ||
      !Number.isSafeInteger(q.timestamp) || q.timestamp <= 0 || q.timestamp > now) throw Error('报价证券或原始时间无效');
  // Structural validation at the quote's own time preserves dated snapshots without calling them live.
  return validateSnapshot({ schemaVersion: 1, provider: 'probe', observedAt: q.timestamp, quotes: [q] }, 'probe', q.timestamp).quotes[0];
}
function projectPublicQuoteSource(source, code, checkedAt, now = checkedAt, envelope) {
  options(code, [source?.id]);
  if (!safeClock(checkedAt) || !safeClock(now) || checkedAt > now ||
      !['ok', 'stale-or-invalid', 'unavailable'].includes(source.status)) throw Error('来源状态或检查时点无效');
  let q = null, receivedAt = null;
  if (source.status === 'ok') {
    const snap = source.snapshot;
    if (!snap || snap.provider !== source.id || snap.schemaVersion !== 1 || !safeClock(snap.observedAt) ||
        snap.observedAt > checkedAt || !Array.isArray(snap.quotes) || snap.quotes.length !== 1) throw Error('快照来源或数量无效');
    q = quote(snap.quotes[0], code, checkedAt);
    if (q.timestamp > snap.observedAt) throw Error('报价时间晚于采集');
    receivedAt = snap.observedAt;
    if (Object.hasOwn(source, 'receivedAt') && source.receivedAt !== receivedAt) throw Error('采集时点声明冲突');
  } else if (source.status === 'stale-or-invalid') {
    q = quote(source.lastQuote, code, checkedAt);
    // Legacy dated snapshots can lack a per-provider receipt.
    if (source.receivedAt != null) {
      if (!safeClock(source.receivedAt) || source.receivedAt < q.timestamp || source.receivedAt > checkedAt) throw Error('历史报价接收时点无效');
      receivedAt = source.receivedAt;
    }
  } else if (source.snapshot || source.lastQuote) throw Error('失败来源不能携带有效报价');
  const original=source.snapshot?.quotes?.[0]??source.lastQuote;
  const origin=q?quoteOrigin(source.id,code,q.timestamp,now,[envelope,source,source.snapshot,original]):{};
  const normalTrading = q?.status === 'normal';
  const fresh = source.status === 'ok' && normalTrading && now - q.timestamp <= 15000;
  return { id: source.id, ...origin, status: !q ? 'unavailable' : fresh ? 'fresh-unverified' : 'dated-snapshot', receivedAt, quote: q ? { ...q,
    status: normalTrading ? 'market-state-unverified' : q.status, quoteAt: q.timestamp,
    quoteTime: new Date(q.timestamp).toISOString(), freshness: fresh ? 'within-15-seconds-unverified' : 'not-realtime' } : null,
    ...(!q ? summarizePublicQuoteFailure(source) : {}) };
}
function projectProbe(input, now = Date.now()) {
  if (!safeClock(now) || !input || input.schemaVersion !== 1 || input.mode !== 'public-quote-probe' ||
      input.probeOnly !== true || input.canTrade !== false || input.verifiedLive !== false || input.paidServicesUsed !== false ||
      !safeClock(input.generatedAt) || input.generatedAt > now ||
      !Array.isArray(input.sources)) throw Error('公开报价检查协议无效');
  options(input.code, input.sources.map(s => s?.id));
  const sources = input.sources.map(source => projectPublicQuoteSource(source, input.code, input.generatedAt, now, input));
  return { schemaVersion: 1, status: now - input.generatedAt > 15000 ? 'check-expired' : sources.some(s => s.status === 'fresh-unverified') ? 'observed-unverified' : sources.some(s => s.quote) ? 'snapshot-only' : 'unavailable',
    code: input.code, checkedAt: input.generatedAt, canTrade: false, verifiedLive: false,
    paidServicesUsed: false, sources, pageLinks: links.links(input.code) };
}
async function probePublicQuotes({ code, providers = ['tencent', 'eastmoney'], timeoutMs = 8000, clock = Date.now, fetchImpl = globalThis.fetch } = {}) {
  options(code, providers);
  const timing=quoteClock(clock);timing.read();const checkedClock=()=>timing.read();
  const first = await createPublicMarket({ code, providers, timeoutMs, clock:checkedClock, fetchImpl }).sync();
  const missing = first.sources.filter(s => s.status === 'unavailable').map(s => s.id);
  let retry = null;
  // Only a transport/format failure is retried once; redirects and HTTP denials are not followed or retried.
  const retryIds = missing.filter(id => {
    const {error,failureKind}=first.sources.find(s => s.id === id);
    return !['cooldown','state-unavailable'].includes(failureKind) &&
      error !== 'redirect-blocked' && !error?.startsWith('HTTP ');
  });
  if (retryIds.length) retry = await createPublicMarket({ code, providers: retryIds, timeoutMs, clock:checkedClock, fetchImpl }).sync();
  const generatedAt = checkedClock();if(timing.failed)throw Error('检查时钟倒退或无效');
  const sources = first.sources.map(initial => {
    const s = retry?.sources.find(x => x.id === initial.id) || initial;
    if (s.status === 'unavailable') return s;
    try {
      projectPublicQuoteSource(s, code, generatedAt);
      return s;
    } catch { return { id: s.id, status: 'unavailable', error: '证券、原始时点或报价结构无效', failureKind: 'invalid-quote-evidence' }; }
  });
  const result = { schemaVersion: 1, mode: 'public-quote-probe', code, generatedAt,
    probeOnly: true, canTrade: false, verifiedLive: false, paidServicesUsed: false,
    sources, attempts: first.sources.map(s => ({ id: s.id, firstStatus: s.status, retried: retryIds.includes(s.id) })),
    warning: '一次性公开地址连通检查；非付费API、持续采集、交易所认证或商业转发许可。旧价格只作带日期快照。' };
  // Reproject after all sources finish, so a slow peer cannot keep earlier quotes falsely fresh.
  projectProbe(result, generatedAt);
  return result;
}
function readPublicQuoteProbe(file, now = Date.now()) {
  const empty = { status: 'unconfigured', canTrade: false, verifiedLive: false, sources: [], pageLinks: [] };
  if (!file) return empty;
  try {
    return projectProbe(readBoundedJson(file,{maxBytes:1024*1024}), now);
  } catch { return { ...empty, status: 'invalid' }; }
}
module.exports = { probePublicQuotes, projectProbe, projectPublicQuoteSource, readPublicQuoteProbe };
