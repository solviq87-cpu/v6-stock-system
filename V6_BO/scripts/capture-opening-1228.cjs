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
const dayArg = process.argv.indexOf('--day');
const day = dayArg < 0 ? '2026-12-28' : process.argv[dayArg+1];
if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    !require('../src/core/a-share-calendar').isAShareCalendarDate(day)) {
  throw Error('opening target must be an explicit valid YYYY-MM-DD market date');
}
const codes = ['600000','000001'];
const cutoff = Date.parse(day+'T09:25:00+08:00'), start = cutoff-600000, end = cutoff+300000;

function receipt(source, bytes, receivedAt) {
  return {source, receivedAt, sha256:createHash('sha256').update(bytes).digest('hex'), body:bytes.toString('base64')};
}
function indicator(q, knownAt, expected=q?.code) {
  const bar=q?.bars?.at(-1);
  const provider=q?.quoteSource==='eastmoney-auction'?'eastmoney':q?.quoteSource==='tencent-auction'?'tencent':null;
  if (!bar || !provider || q.code!==expected || !validWireRow(q,provider) || !validWireRow(bar,provider) ||
      knownAt>=cutoff || knownAt<start) return null;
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
  // The 15-second deadline is inclusive, but never crosses a session boundary.
  const boundary=row.quoteAt<cutoff?cutoff:end;
  const instantValidThrough=Math.min(row.quoteAt+QUOTE_NOTIFY_MAX_AGE_MS,boundary-1);
  return {...row,ageMs,instantValidThrough,within15s:ageMs>=0 && now<=instantValidThrough};
}
async function readIndicator(event,save,clock=Date.now,read=em.fetchAuctionTicks,wire=requestResearchBytes) {
  const {code}=event;
  // The shared adapter strips envelope metadata as it normalizes the tape.
  // Retain even refused bytes, but never infer permission from a parsed price.
  const refused=new Set();
  event.response=await read(code,day,(source,bytes,receivedAt)=>{
    save(source,bytes,receivedAt);
    const text=bytes.toString('utf8');
    const packet=JSON.parse(text.match(/^\w*\((.*)\);?\s*$/s)?.[1]??text);
    if (!eligibleTape(source,packet,code)) refused.add(source+'-auction');
  });
  const observed=clock();
  const row=refused.has(event.response?.quoteSource)?null:indicator(event.response,observed,code);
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
  const packet=JSON.parse(raw);
  if(!eligibleTape('tencent',packet,code))return null;
  event.backup=em.parseTxAuctionMinute(packet,code,day,receivedAt);
  const knownAt=clock(), recovered=indicator(event.backup,knownAt);
  return recovered ? age(recovered,knownAt) : null;
}
// The paired adapter can reuse a parsed result or receive multiple packets
// from one provider. A provider name alone cannot tie a symbol to its bytes.
// Preserve every packet; only project a uniquely matching observation.
function originalOpening(row,packets) {
  if (!['tencent','eastmoney'].includes(row.quoteSource) || row.volumeUnit!=='lots' ||
      row.amountUnit!=='CNY' || row.priceBasis!=='unadjusted') return null;
  const matches=[];
  for(const {source,bytes,receivedAt} of packets){
    if(source!==row.quoteSource || !Number.isSafeInteger(receivedAt) ||
       receivedAt<row.quoteAt || receivedAt>row.receivedAt)continue;
    try{
      if(source==='tencent'){
        // The original Tencent reader stamps the bytes and row together.
        if(row.receivedAt!==receivedAt)continue;
        const {parse,decodeQuote}=require('../src/core/public-market');
        const symbol=(row.code.startsWith('6')?'sh':'sz')+row.code;
        const lines=Array.from(decodeQuote(source,bytes).matchAll(/v_(sh|sz|bj)(\d{6})="([^"\r\n]*)"/g))
          .filter(m=>m[1]+m[2]===symbol);
        if(lines.length!==1)continue;
        const fields=lines[0][3].split('~'),quote=parse('tencent',lines[0][0],row.code);
        if(fields.length<46 || !/^\d+(?:\.\d+)?$/.test(fields[37]) ||
           quote.timestamp!==row.quoteAt || quote.price!==row.price || quote.previousClose!==row.preClose ||
           +fields[5]!==row.open || quote.volume!==row.volume*100 || Number(fields[37]+'e4')!==row.amount)continue;
      }else{
        const packet=JSON.parse(bytes.toString('utf8'));
        if(!validWireRow(packet,source,receivedAt) || !validWireRow(packet.data,source,receivedAt) ||
           !Array.isArray(packet.data.diff))continue;
        const items=packet.data.diff.filter(v=>v?.f12===row.code);
        if(items.length!==1)continue;
        const [item]=items;
        if(String(item.f13)!==emId(row.code)[0] || !validWireRow(item,source,receivedAt) ||
           item.f124*1000!==row.quoteAt || item.f2!==row.price || item.f17!==row.open ||
           item.f18!==row.preClose || item.f5!==row.volume || item.f6!==row.amount)continue;
      }
      matches.push({receivedAt,wireSha256:createHash('sha256').update(bytes).digest('hex')});
    }catch{ /* A malformed attempt is retained in raw but cannot prove a quote. */ }
  }
  return matches.length===1?matches[0]:null;
}
function openingFields(event,now,receipts) {
  const eligible=now>=cutoff&&now<end?auctionSourceRows(event.response,3,now):[];
  event.missing={};
  event.baseOnly=[];
  const result=[];
  for (const code of codes) {
    const row=eligible.find(r=>r.code===code);
    if (!row) {
      event.missing[code]=event.response.some(r=>r.code===code)?'ineligible-opening-field':'missing-quote';
      continue;
    }
    const wire=receipts&&originalOpening(row,receipts);
    if(receipts && (!wire || !auctionSourceRows([{...row,...wire}],3,now).length)){
      event.missing[code]='missing-wire-receipt';
      continue;
    }
    const timed=age({...row,...wire},now);
    const observation={...timed,knownAt:now,canTrade:false,canNotify:false};
    if (!timed.within15s) {
      event.missing[code]='stale-at-publication';
      event.baseOnly.push(observation);
    } else result.push(observation);
  }
  return result;
}
async function printAfterOpen(code, save, wire, clock) {
  const id=(code.startsWith('6')?'sh':'sz')+code;
  const read=async (type,url)=>{
    const {raw}=await wire(url,{timeoutMs:4500,processTimeoutMs:5500,maxBytes:256*1024});
    const receivedAt=clock();
    save(type,raw,receivedAt);
    return {raw,receivedAt};
  };
  const detail=await read('tencent-detail','https://stock.gtimg.cn/data/index.php?appn=detail&action=data&c='+id+'&p=0');
  const minute=await read('tencent-minute','https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+id);
  const packet=JSON.parse(minute.raw),receivedAt=minute.receivedAt;
  if(!eligibleTape('tencent',packet,code)||!Number.isSafeInteger(detail.receivedAt)||
     detail.receivedAt<end||detail.receivedAt>receivedAt)return null;
  // Validate supplier clocks against receipt, not the later parsing time.
  const row=openingPrint(code,day,detail.raw.toString('ascii'),packet,receivedAt);
  const knownAt=clock();
  if(!row||!Number.isSafeInteger(knownAt)||knownAt<receivedAt)return null;
  return age({...row,receivedAt,knownAt,canTrade:false,canNotify:false},knownAt);
}
// Single-feed routes must not call em.fetchAuctionTicks or fetchBatchSnapshot:
// either composite can implicitly contact a second family after an error.
const {toStock}=require('../src/core/eastmoney-market-snapshot');
const emId=code=>(code.startsWith('6')?'1.':'0.')+code;
function validWireRow(row,provider,receivedAt) {
  return !!row && !em.invalidSpotPayload(row,provider,receivedAt);
}
// Eastmoney minute parser is internal to em.js. Match its trends2 contract
// on this one day: f51 time, f53 price, preClose on the response envelope.
function eligibleTape(provider,packet,code) {
  if(!validWireRow(packet,provider)||!validWireRow(packet.data,provider))return false;
  if(provider==='eastmoney'){
    const market=emId(code)[0],layers=[packet,packet.data];
    return packet.data.code===code &&
      (packet.data.market==null || String(packet.data.market)===market) &&
      layers.every(row=>(row.day==null||row.day===day)&&(row.tradeDate==null||row.tradeDate===day)&&
        (row.eastmoneyMarketId==null||row.eastmoneyMarketId===market||row.eastmoneyMarketId===Number(market))) &&
      require('../src/strategy/kline-bar-validation').barOwnersMatch({code,feed:{source:provider}},layers);
  }
  const series=packet.data[(code.startsWith('6')?'sh':'sz')+code];
  return provider==='tencent' && validWireRow(series,provider) &&
    validWireRow(series.data,provider) && validWireRow(series.qt,provider);
}
function emIndicator(packet,code,receivedAt) {
  const d=packet?.data;
  if (!eligibleTape('eastmoney',packet,code) || !Array.isArray(d.trends)) return null;
  const positive=x=>typeof x==='number'&&Number.isFinite(x)&&x>0 ? x :
    typeof x==='string'&&/^\d+(?:\.\d+)?$/.test(x)&&Number.isFinite(+x)&&+x>0 ? +x : null;
  const preClose=positive(d.preClose);
  if (!preClose) return null;
  const bars=[],seen=new Set();
  for(const line of d.trends) {
    if(typeof line!=='string')continue;
    const [stamp,,value]=line.split(',');
    if (!stamp.startsWith(day+' ') || !/^09:(1[5-9]|2[0-4])$/.test(stamp.slice(11))) continue;
    const quoteAt=Date.parse(stamp.replace(' ','T')+':00+08:00'),price=positive(value);
    if (!price || !Number.isSafeInteger(quoteAt) || quoteAt>receivedAt) continue;
    if (seen.has(quoteAt)) return null;
    seen.add(quoteAt);
    bars.push({quoteAt,price});
  }
  bars.sort((a,b)=>a.quoteAt-b.quoteAt);
  if(!bars.length||!require('../src/core/public-market').auctionPacketMatches('eastmoney',packet,code,day,
      receivedAt,bars.at(-1).quoteAt)) return null;
  return {code,tradeDate:day,quoteSource:'eastmoney-auction',receivedAt,preClose,bars};
}
async function singleRead(provider,url,save,wire,clock) {
  const {raw}=await wire(url,{timeoutMs:4500,processTimeoutMs:5500,maxBytes:256*1024});
  const receivedAt=clock();
  save(provider,raw,receivedAt);
  return {packet:JSON.parse(raw),receivedAt};
}
async function singleIndicator(provider,code,save,wire,clock) {
  if (provider==='tencent') {
    const id=(code.startsWith('6')?'sh':'sz')+code;
    const {packet,receivedAt}=await singleRead(provider,
      'https://web.ifzq.gtimg.cn/appstock/app/minute/query?code='+id,save,wire,clock);
    return eligibleTape(provider,packet,code)?em.parseTxAuctionMinute(packet,code,day,receivedAt):null;
  }
  if (provider!=='eastmoney') throw Error('permission-pending');
  const url='https://push2his.eastmoney.com/api/qt/stock/trends2/get?secid='+emId(code)+
    '&fields1=f1,f2,f3,f4,f5,f6,f7,f8,f9,f10,f11,f12,f13&fields2=f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61&iscr=1&ndays=1';
  const {packet,receivedAt}=await singleRead(provider,url,save,wire,clock);
  return emIndicator(packet,code,receivedAt);
}
async function emOpen(save,wire,clock) {
  const url='https://push2.eastmoney.com/api/qt/ulist.np/get?secids='+codes.map(emId).join(',')+
    '&fltt=2&invt=2&np=1&fields=f12,f13,f14,f2,f3,f5,f6,f17,f18,f124';
  const {packet,receivedAt}=await singleRead('eastmoney',url,save,wire,clock);
  if (!validWireRow(packet,'eastmoney') || !validWireRow(packet.data,'eastmoney') || !Array.isArray(packet.data.diff)) return [];
  return packet.data.diff.flatMap(item=>{
    if (!validWireRow(item,'eastmoney',receivedAt) || !codes.includes(item.f12) || String(item.f13)!==emId(item.f12)[0] ||
        !['f2','f5','f6','f17','f18'].every(k=>Number.isFinite(item[k]))) return [];
    const q=toStock(item);
    return q?[{code:q.code,name:q.name,quoteSource:'eastmoney',eastmoneyMarketId:Number(item.f13),
      quoteAt:q.vendorQuoteAt,receivedAt,priceBasis:'unadjusted',price:q.latestPrice,open:q.open,
      preClose:q.preClose,volume:q.volumeLots,volumeUnit:'lots',amount:q.amount,amountUnit:'CNY'}]:[];
  });
}
async function route(event, save, allowed, {clock=Date.now,wire=requestResearchBytes,
    adapter=em,matched=printAfterOpen}={}) {
  const tx=allowed.includes('tencent'), east=allowed.includes('eastmoney');
  if (!tx && !east) throw Error('permission-pending');
  if(event.stage==='indicative') {
    if(tx && east) return readIndicator(event,save,clock,adapter.fetchAuctionTicks,wire);
    event.response=await singleIndicator(tx?'tencent':'eastmoney',event.code,save,wire,clock);
    const knownAt=clock(),row=indicator(event.response,knownAt);
    return row?age(row,knownAt):null;
  }
  if(event.stage==='opening-field') {
    const receipts=[];
    const recordBytes=(source,bytes,receivedAt)=>{
      save(source,bytes,receivedAt);
      if(allowed.includes(source))receipts.push({source,bytes:Buffer.from(bytes),receivedAt});
    };
    event.response=tx && east ? await adapter.fetchBatchSnapshot(codes,{recordBytes}) :
      tx ? await adapter.fetchBatchSnapshotTx(codes,{recordBytes}) : await emOpen(recordBytes,wire,clock);
    return openingFields(event,clock(),receipts);
  }
  if(event.stage!=='matched-print' || !tx) {
    event.reason='tencent-matched-print-permission-pending';
    return null;
  }
  return matched(event.code,save,wire,clock);
}
async function observe(out,stage,code) {
  const event={stage, code, startedAt:Date.now(), raw:[], canTrade:false, canNotify:false};
  const save=(...args)=>event.raw.push(receipt(...args));
  try {
    event.allowed=approvedSources();
    event.result=await route(event,save,event.allowed);
    if(!event.result || event.result.length===0) event.reason??='missing-or-ineligible-'+stage;
  } catch(e) {
    event.reason=e.code==='MARKET_RESTRICTED'?'restricted':
      /^market HTTP \d{3}$/.test(e.message)?e.message:e.response?.status || em.classifyNetErr(e.message||'');
  }
  event.completedAt=Date.now();
  fs.writeFileSync(out,JSON.stringify(event)+'\n');
  fs.fsyncSync(out);
}
function eligibleSources(catalog) {
  if (catalog?.schemaVersion!==1 || catalog.scope!=='private-research' || !Array.isArray(catalog.sources)) return [];
  return ['eastmoney','tencent'].filter(id=>{
    const rows=catalog.sources.filter(r=>r?.id===id);
    return rows.length===1 && rows[0].upstream===id && rows[0].adapter==='public-quotes' &&
      rows[0].access==='enabled-private-research';
  });
}
function approvedSources() {
  const file=require('node:path').join(__dirname,'../config/data-source-catalog.json');
  const allowed=fs.lstatSync(file).isFile()?eligibleSources(JSON.parse(fs.readFileSync(file))):[];
  if (!allowed.length) throw Error('permission-pending');
  return allowed;
}
async function main() {
  approvedSources();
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
      const t=Date.now(), before=t<cutoff;
      await observe(out,before?'indicative':'opening-field',before?codes[Math.floor((t-start)/30000)%codes.length]:null);
      await sleep(Math.max(0,Math.min(before?cutoff:end,t+(before?30000:5000))-Date.now()));
    }
    for(const code of codes) if(Date.now()>=end && Date.now()<end+60000) {
      await observe(out,'matched-print',code);
    }
  } finally { fs.closeSync(out); }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={indicator,receipt,readIndicator,openingFields,eligibleSources,route};
