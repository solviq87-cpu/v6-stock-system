'use strict';
// A two-symbol observation only. No account, screen, forecast or qualifying pool.
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {setTimeout: sleep} = require('node:timers/promises');
const em = require('../em');
const {QUOTE_NOTIFY_MAX_AGE_MS} = require('../src/core/quote-observation-view');
const {auctionSourceRows} = require('../src/core/auction-source-rows');
const {openingPrint} = require('../src/research/auction-display');
const {requestResearchBytes} = require('../src/core/research-curl-bytes');
const day = '2026-12-28', codes = ['600000','000001'];
const cutoff = Date.parse(day+'T09:25:00+08:00'), start = cutoff-600000, end = cutoff+300000;

function receipt(source, bytes, receivedAt) {
  return {source, receivedAt, sha256:createHash('sha256').update(bytes).digest('hex'), body:bytes.toString('base64')};
}
function indicator(q, knownAt) {
  const bar=q?.bars?.at(-1);
  if (!bar || knownAt>=cutoff || knownAt<start) return null;
  const row={day:q.tradeDate, code:q.code, price:bar.price, quoteAt:bar.quoteAt,
    receivedAt:q.receivedAt, knownAt, preClose:q.preClose, preCloseQuoteAt:q.preCloseQuoteAt,
    openPct:Math.round((bar.price/q.preClose-1)*10000)/100,
    source:({'eastmoney-auction':'东方财富竞价分时','tencent-auction':'腾讯竞价分时'})[q.quoteSource]};
  const rows=auctionSourceRows([],knownAt<cutoff-300000?1:2,knownAt,{day,indicativeObserved:[row]});
  return rows.length ? row : null;
}
// Indicative minutes have a separate two-minute display lifetime. A
// minute tick must never be mistaken for a fresh instantaneous quote.
function age(row, now) {
  const ageMs=now-row.quoteAt;
  return {...row,ageMs,within15s:ageMs>=0 && ageMs<=QUOTE_NOTIFY_MAX_AGE_MS};
}
async function readIndicator(event,save,clock=Date.now,read=em.fetchAuctionTicks,wire=requestResearchBytes) {
  const {code}=event;
  event.response=await read(code,day,save);
  const observed=clock();
  const row=indicator(event.response,observed);
  if (row) return age(row,observed);
  // The adapter already attempts Tencent for a null/failed primary. Only
  // recover a *parsed*, unusable Eastmoney series, never repeat a backup.
  if (event.response?.quoteSource!=='eastmoney-auction' || observed>=cutoff ||
      observed<start || event.raw.some(r=>r.source==='tencent')) return null;
  event.primaryRejected='missing-or-ineligible-indicative';
  const symbol=(code.startsWith('6')?'sh':'sz')+code;
  const {raw}=await wire('https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+symbol,
    {timeoutMs:4500,processTimeoutMs:5500,maxBytes:256*1024});
  const receivedAt=clock();
  save('tencent',raw,receivedAt);
  event.backup=em.parseTxAuctionMinute(JSON.parse(raw),code,day,receivedAt);
  const knownAt=clock(), recovered=indicator(event.backup,knownAt);
  return recovered ? age(recovered,knownAt) : null;
}
function openingFields(event,now) {
  const eligible=auctionSourceRows(event.response,3,now);
  event.missing={};
  event.baseOnly=[];
  const result=[];
  for (const code of codes) {
    const row=eligible.find(r=>r.code===code);
    if (!row) {
      event.missing[code]=event.response.some(r=>r.code===code)?'ineligible-opening-field':'missing-quote';
      continue;
    }
    const timed=age(row,now);
    const observation={...timed,knownAt:now,canTrade:false,canNotify:false};
    if (!timed.within15s) {
      event.missing[code]='stale-at-publication';
      event.baseOnly.push(observation);
    } else result.push(observation);
  }
  return result;
}
async function printAfterOpen(code, save) {
  const id=(code.startsWith('6')?'sh':'sz')+code;
  const read=async (type,url)=>{
    const {raw}=await requestResearchBytes(url,{timeoutMs:4500,processTimeoutMs:5500,maxBytes:256*1024});
    save(type,raw,Date.now());
    return raw;
  };
  const detail=await read('tencent-detail','https://stock.gtimg.cn/data/index.php?appn=detail&action=data&c='+id+'&p=0');
  const minute=await read('tencent-minute','https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+id);
  return openingPrint(code,day,detail.toString('ascii'),JSON.parse(minute),Date.now());
}
async function observe(out,stage,code) {
  const event={stage, code, startedAt:Date.now(), raw:[], canTrade:false, canNotify:false};
  const save=(...args)=>event.raw.push(receipt(...args));
  try {
    if(stage==='indicative') {
      event.result=await readIndicator(event,save);
    } else if(stage==='opening-field') {
      event.response=await em.fetchBatchSnapshot(codes);
      event.result=openingFields(event,Date.now());
    } else event.result=await printAfterOpen(code,save);
    if(!event.result || event.result.length===0) event.reason='missing-or-ineligible-'+stage;
  } catch(e) {
    event.reason=e.code==='MARKET_RESTRICTED'?'restricted':
      /^market HTTP \d{3}$/.test(e.message)?e.message:e.response?.status || em.classifyNetErr(e.message||'');
  }
  event.completedAt=Date.now();
  fs.writeFileSync(out,JSON.stringify(event)+'\n');
  fs.fsyncSync(out);
}
function permitted(catalog) {
  if (catalog?.schemaVersion!==1 || catalog.scope!=='private-research' || !Array.isArray(catalog.sources)) return false;
  return ['tencent','eastmoney'].every(id=>{
    const rows=catalog.sources.filter(r=>r?.id===id);
    return rows.length===1 && rows[0].upstream===id && rows[0].adapter==='public-quotes' &&
      rows[0].access==='enabled-private-research';
  });
}
function requirePermission() {
  const file=require('node:path').join(__dirname,'../config/data-source-catalog.json');
  if (!fs.lstatSync(file).isFile() || !permitted(JSON.parse(fs.readFileSync(file)))) throw Error('permission-pending');
}
async function main() {
  requirePermission();
  const now=Date.now();
  if(now<start || now>=end || !process.env.V6_MARKET_REQUEST_STATE_DIR) throw Error('outside opening window or missing governor');
  const segment=process.argv[2]||'opening.jsonl';
  if (!/^opening(-[0-9]{19})?\.jsonl$/.test(segment)) throw Error('invalid evidence file');
  const out=fs.openSync(segment,'wx',0o600);
  try {
    if(segment!=='opening.jsonl'){
      const interval=now<cutoff?30000:5000;
      await sleep(interval-(now-start)%interval);
    }
    while(Date.now()>=start && Date.now()<end) {
      requirePermission();
      const t=Date.now(), before=t<cutoff;
      await observe(out,before?'indicative':'opening-field',before?codes[Math.floor((t-start)/30000)%codes.length]:null);
      await sleep(Math.max(0,Math.min(before?cutoff:end,t+(before?30000:5000))-Date.now()));
    }
    for(const code of codes) if(Date.now()>=end && Date.now()<end+60000) {
      requirePermission();
      await observe(out,'matched-print',code);
    }
  } finally { fs.closeSync(out); }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={indicator,receipt,readIndicator,openingFields,permitted};
