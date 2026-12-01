'use strict';

// A descriptive, offline audit of two original public source receipts.
// It cannot synthesize a point-in-time archive, price eligibility or an effect sample.
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {inspectRetainedDailyResponse} = require('../server/repair-pattern-observation-reader');
const {isAShareCalendarDate, assessDailyBarFinality} = require('../core/a-share-calendar');
const SINA = 'docs/validation/fayo-strategy-comparison-20261128/';
const TX = 'docs/validation/fayo-intelligence-quality-20261130/live-intake/';
const CODE = '600000';
const sha = raw => createHash('sha256').update(raw).digest('hex');
const instant = v => Number.isSafeInteger(v) && v > 0 && v < 8e15;
const fields = ['open','high','low','close','volume'];
// Bound memory and reject non-regular files before reading untrusted archives.
// An extra byte and a second stat catch growth, truncation and ordinary writes
// while reading. The original response/receipt hashes still establish identity.
function readBoundedResearchFile(file, maximum) {
  ensure(Number.isSafeInteger(maximum) && maximum > 0 && maximum <= 30 * 1024 * 1024, 'retained-read-budget');
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NONBLOCK || 0));
  try {
    const before = fs.fstatSync(fd);
    ensure(before.isFile(), 'retained-response-not-regular-file');
    ensure(before.size > 0 && before.size <= maximum, 'retained-response-size');
    const raw = Buffer.alloc(before.size + 1);
    let offset = 0;
    while (offset < raw.length) {
      const count = fs.readSync(fd, raw, offset, raw.length - offset, null);
      if (!count) break;
      offset += count;
    }
    const after = fs.fstatSync(fd);
    ensure(offset === before.size && after.size === before.size &&
      after.mtimeMs === before.mtimeMs && after.ctimeMs === before.ctimeMs, 'retained-response-changed-during-read');
    return raw.subarray(0, offset);
  } finally { fs.closeSync(fd); }
}
function bytes(root, file) {
  return readBoundedResearchFile(path.join(root, file), 2 * 1024 * 1024);
}
const json = raw => {
  const text = raw.toString('utf8');
  if (!Buffer.from(text,'utf8').equals(raw)) throw Error('retained-response-encoding');
  return JSON.parse(text);
};
function ensure(ok, reason) { if (!ok) throw Error(reason); }
function originalTime(at, asOf) {
  ensure(instant(at) && instant(asOf) && at <= asOf,'retained-receipt-time');
  return at;
}
function finalized(rows, at, asOf) {
  ensure(Array.isArray(rows) && rows.length >= 1 && rows.length <= 2000,'retained-row-count');
  let prior = '';
  for (const row of rows) {
    ensure(isAShareCalendarDate(row.date) && row.date > prior &&
      assessDailyBarFinality(row.date,{observedAt:at,now:asOf}).usable,'retained-row-date');
    prior = row.date;
    ensure(fields.slice(0,4).every(k=>Number.isFinite(row[k])&&row[k]>0) &&
      row.high>=Math.max(row.open,row.close) && row.low<=Math.min(row.open,row.close) &&
      Number.isSafeInteger(row.volume)&&row.volume>=0,'retained-row-fields');
  }
  // A later receipt proves only the date when the whole response was obtained.
  return rows.map(row=>({...row,knownAt:at,amount:null}));
}
function sameRows(a,b) {
  return Array.isArray(a)&&a.length===b.length&&a.every((row,i)=>
    row.date===b[i].date&&row.knownAt===b[i].knownAt&&fields.every(k=>row[k]===b[i][k]));
}
function sourceSummary(source, rows, at, rawHash, paths, fileHashes) {
  return {source,code:CODE,priceBasis:'unadjusted',volumeUnit:'shares',amountUnit:null,
    rawHash,retrievedAt:at,paths,fileHashes,bars:rows.length,firstDate:rows[0].date,lastDate:rows.at(-1).date,
    pointInTimeEvidence:false,independentEffectEligible:false};
}
function readSina(root,asOf) {
  const hp=SINA+'history.json',rp=SINA+'source-receipt.json',hb=bytes(root,hp),rb=bytes(root,rp);
  const h=json(hb),r=json(rb),s=r.stock,at=originalTime(r.retrievedAt,asOf);
  ensure(r.schemaVersion===1&&r.status==='observed-unverified'&&r.source==='sina'&&r.provider==='sina'&&
    r.priceBasis==='unadjusted'&&r.sourceTimestamp===null&&r.researchOnly===true&&r.canTrade===false&&r.canNotify===false&&
    h.source==='sina'&&h.provider==='sina'&&h.priceBasis==='unadjusted'&&h.sourceTimestamp===null&&
    h.retrievedAt===at&&h.rawHash===r.rawHash&&Array.isArray(h.stocks)&&h.stocks.length===1&&
    [s,h.stocks[0]].every(x=>x?.symbol===CODE&&x.provider==='sina'&&x.source==='sina'&&x.priceBasis==='unadjusted'&&x.observedAt===at),
    'sina-receipt-identity');
  ensure(r.units?.price==='CNY'&&r.units.volume==='shares'&&r.units.sourceVolume==='shares'&&
    r.units.volumeMultiplier===1&&r.units.amount===null,'sina-receipt-unit');
  const p=r.provenance, url=new URL(p?.requestUrl);
  ensure(p.source==='sina'&&p.provider==='sina'&&p.retrievedAt===at&&p.firstObservedAt===at&&
    p.sourceTimestamp===null&&p.rawHash===r.rawHash&&p.hashBasis==='raw-response-bytes'&&
    url.origin+url.pathname==='https://quotes.sina.cn/cn/api/openapi.php/CN_MarketDataService.getKLineData'&&
    !url.username&&!url.password&&!url.hash&&url.searchParams.get('symbol')==='sh'+CODE&&url.searchParams.get('scale')==='240'&&
    url.searchParams.get('ma')==='no'&&new Set(url.searchParams.keys()).size===[...url.searchParams.keys()].length,
    'sina-receipt-provenance');
  const e=r.rawEvidence;
  ensure(e?.encoding==='base64'&&typeof e.data==='string'&&e.data.length<3*1024*1024&&
    /^[a-f0-9]{64}$/.test(r.rawHash||'')&&e.sha256===r.rawHash,'sina-raw-reference');
  const raw=Buffer.from(e.data,'base64');
  ensure(raw.toString('base64')===e.data&&raw.length===e.byteLength&&sha(raw)===r.rawHash,'sina-raw-hash');
  const body=json(raw);
  ensure(body.result?.status?.code===0&&Array.isArray(body.result.data),'sina-raw-shape');
  const rows=finalized(body.result.data.map(x=>{
    ensure(fields.every(k=>typeof x[k]==='string'&&/^\d+(?:\.\d+)?$/.test(x[k])),'sina-raw-field');
    return {date:x.day,...Object.fromEntries(fields.map(k=>[k,Number(x[k])]))};
  }),at,asOf);
  ensure(sameRows(s.bars,rows)&&sameRows(h.stocks[0].bars,rows),'sina-normalized-rows-conflict');
  return {summary:sourceSummary('sina',rows,at,r.rawHash,[hp,rp],[sha(hb),sha(rb)]),rows};
}
function readTencent(root,asOf) {
  const hp=TX+'history-response.json',rp=TX+'receipt.json',raw=bytes(root,hp),rb=bytes(root,rp);
  const r=json(rb),h=r.history,at=originalTime(h?.retrievedAt,asOf);
  ensure(r.schemaVersion===1&&r.ok===true&&r.scope==='one-symbol-existing-public-research-worker'&&
    r.symbol===CODE&&r.requestedProvider==='tencent'&&r.canTrade===false&&r.canNotify===false&&
    r.verifiedLive===false&&r.externalMessagesSent===0&&
    h?.status==='observed-unverified'&&h.source==='tencent'&&h.provider==='tencent'&&h.priceBasis==='unadjusted'&&h.sourceTimestamp===null,
    'tencent-receipt-identity');
  ensure(instant(r.startedAt)&&instant(r.finishedAt)&&r.startedAt<=at&&at<=r.finishedAt&&r.finishedAt<=asOf,
    'tencent-receipt-time');
  const matches=Array.isArray(h.attempts)?h.attempts.filter(x=>x.provider==='tencent'&&x.status==='observed-unverified'&&x.rawHash===h.rawHash):[];
  ensure(matches.length===1&&matches[0].retrievedAt===at,'tencent-receipt-provenance');
  const rows=finalized(inspectRetainedDailyResponse({raw,provider:'tencent',code:CODE,evidence:matches[0],units:h.units}),at,asOf);
  return {summary:sourceSummary('tencent',rows,at,h.rawHash,[hp,rp],[sha(raw),sha(rb)]),rows};
}
function auditRetainedHistorySources(root,{asOf=Date.now()}={}) {
  ensure(instant(asOf),'invalid-audit-clock');
  const verified=[],rejected=[];
  for (const [source,read] of [['sina',readSina],['tencent',readTencent]]) {
    try { verified.push(read(root,asOf)); }
    catch(error){rejected.push({source,status:error.code==='ENOENT'?'missing':'rejected',reason:error.code==='ENOENT'?'retained-source-not-present':String(error.message).slice(0,160)});}
  }
  const dates=new Set(verified.flatMap(x=>x.rows.map(r=>x.summary.code+':'+r.date)));
  const symbols=new Set(verified.map(x=>x.summary.code));
  const comparison={overlapDates:0,exactOhlcDates:0,exactVolumeDates:0,volumeWithin50SharesDates:0,
    maxAbsoluteVolumeDifferenceShares:null,priceConflicts:[],volumeDifferencesAbove50Shares:[]};
  if (verified.length===2) {
    const byDate=new Map(verified[0].rows.map(r=>[r.date,r]));
    for(const r of verified[1].rows){
      const s=byDate.get(r.date);if(!s)continue;
      comparison.overlapDates++;
      const different=fields.slice(0,4).filter(k=>r[k]!==s[k]);
      if(different.length)comparison.priceConflicts.push({date:r.date,fields:different});else comparison.exactOhlcDates++;
      const delta=r.volume-s.volume,absolute=Math.abs(delta);
      if(!absolute)comparison.exactVolumeDates++;
      if(absolute<=50)comparison.volumeWithin50SharesDates++;
      else comparison.volumeDifferencesAbove50Shares.push({date:r.date,differenceShares:delta});
      comparison.maxAbsoluteVolumeDifferenceShares=Math.max(comparison.maxAbsoluteVolumeDifferenceShares??0,absolute);
    }
  }
  return {schemaVersion:1,asOf,status:verified.length===2?'compared':verified.length?'partial':'unavailable',
    verifiedSources:verified.map(x=>x.summary),rejectedSources:rejected,
    actualPublicStocks:symbols.size,uniqueStockDates:dates.size,providerRows:verified.reduce((n,x)=>n+x.rows.length,0),
    comparison,volumeComparisonMeaning:'absolute differences in shares; 50-share bucket is descriptive, not an admission tolerance or proof of rounding',
    researchOnly:true,effectVerified:false,independentEffectSamples:0,wholeUniverseScans:0,canTrade:false,canNotify:false,
    limitations:['同一证券的重叠日期不构成独立样本','原采集时间不能回填为每个历史交易日已知时点',
      '成交额、历史股本、证券状态与公司行为原时点仍缺失','双源核对不证明供应商最终确认、真实性认证或选股效果']};
}
module.exports={auditRetainedHistorySources,readBoundedResearchFile};
