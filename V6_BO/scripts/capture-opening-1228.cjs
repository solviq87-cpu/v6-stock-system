'use strict';
// A two-symbol observation only. No account, screen, forecast or qualifying pool.
const fs = require('node:fs');
const {createHash} = require('node:crypto');
const {setTimeout: sleep} = require('node:timers/promises');
const em = require('../em');
const {auctionSourceRows} = require('../src/core/auction-source-rows');
const {openingPrint} = require('../src/research/auction-display');
const {requestResearchBytes} = require('../src/core/research-curl-bytes');
const day = '2026-12-28', codes = ['600000','000001'];
const cutoff = Date.parse(day+'T09:25:00+08:00'), start = cutoff-600000, end = cutoff+300000;

function receipt(source, bytes, receivedAt) {
  return {source, receivedAt, sha256:createHash('sha256').update(bytes).digest('hex'), body:bytes.toString('base64')};
}
function indicator(q, knownAt) {
  const bar=q?.bars.at(-1);
  if (!bar || knownAt>=cutoff || knownAt<start) return null;
  const row={day:q.tradeDate, code:q.code, price:bar.price, quoteAt:bar.quoteAt,
    receivedAt:q.receivedAt, knownAt, preClose:q.preClose, preCloseQuoteAt:q.preCloseQuoteAt,
    openPct:Math.round((bar.price/q.preClose-1)*10000)/100,
    source:({'eastmoney-auction':'东方财富竞价分时','tencent-auction':'腾讯竞价分时'})[q.quoteSource]};
  const rows=auctionSourceRows([],knownAt<cutoff-300000?1:2,knownAt,{day,indicativeObserved:[row]});
  return rows.length ? row : null;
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
      event.response=await em.fetchAuctionTicks(code,day,save);
      event.result=indicator(event.response,Date.now());
    } else if(stage==='opening-field') {
      event.response=await em.fetchBatchSnapshot(codes);
      const now=Date.now();
      event.result=auctionSourceRows(event.response,3,now).map(r=>({...r,knownAt:now}));
    } else event.result=await printAfterOpen(code,save);
    if(!event.result || event.result.length===0) event.reason='missing-or-ineligible-'+stage;
  } catch(e) {
    event.reason=e.code==='MARKET_RESTRICTED'?'restricted':
      /^market HTTP \d{3}$/.test(e.message)?e.message:e.response?.status || em.classifyNetErr(e.message||'');
  }
  event.completedAt=Date.now();
  fs.writeSync(out,JSON.stringify(event)+'\n');
  fs.fsyncSync(out);
}
async function main() {
  const now=Date.now();
  if(now<start || now>=end || !process.env.V6_MARKET_REQUEST_STATE_DIR) throw Error('outside opening window or missing governor');
  const out=fs.openSync('opening.jsonl','wx',0o600);
  try {
    let cursor=0;
    while(Date.now()>=start && Date.now()<end) {
      const t=Date.now(), before=t<cutoff;
      await observe(out,before?'indicative':'opening-field',before?codes[cursor++%codes.length]:null);
      await sleep(Math.max(0,Math.min(before?cutoff:end,t+(before?30000:5000))-Date.now()));
    }
    for(const code of codes) if(Date.now()>=end && Date.now()<end+60000) await observe(out,'matched-print',code);
  } finally { fs.closeSync(out); }
}
if(require.main===module)main().catch(e=>{console.error(e.message);process.exitCode=1;});
module.exports={indicator,receipt};
