'use strict';
const {fixture,stats,write,wait}=require('./app.cjs');
const fs=require('node:fs'),assert=require('node:assert/strict');
const guard=String.raw`
;(()=>{
 const proto=require('node:http').Server.prototype,emit=proto.emit;
 proto.emit=function(event,...args){
  if(event==='request'&&args[0].method==='GET'){
   const t=process.hrtime.bigint(),key=args[0].url.split('?')[0];
   args[1].once('finish',()=>{
    const duration=Number(process.hrtime.bigint()-t)/1e6;
    require('node:fs').appendFileSync(__dirname+'/local-bench',JSON.stringify([key,duration])+'\n');
   });
  }
  return emit.call(this,event,...args);
 }
})();
`;
const urls=['/api/state','/api/mobile-digest','/api/search?q=600000','/api/analyze?code=600000','/api/kline?code=600000&n=600','/api/kline?code=600000&period=minute&day=2026-12-29','/api/diag','/api/quant-picks?board=all&max=50','/api/auction-resonance?board=all&max=50','/api/intraday-strong?board=all&max=50'];
const safe=v=>Object.fromEntries(Object.entries(v||{}).filter(([k])=>['asOf','board','count','total','completeForScope','status','note','error','reason','tradeDate','stockSnapshotAt','invalidQuote','ok','code','price'].includes(k)).concat(Array.isArray(v?.items)?[['items',v.items.length?{length:v.items.length}:[]]]:[]));
const round=x=>+x.toFixed(2);
(async()=>{
 const x=await fixture({extraGuard:guard});
 try{
  const file=x.tmp+'/local-bench',measurements=[],noQuotes={};
  for(let i=0;i<15;i++){
   await x.publish();
   for(const url of urls){
    const t=process.hrtime.bigint();
    const r=await x.request(url);
    const total=Number(process.hrtime.bigint()-t)/1e6;
    let rec;
    for(let j=0;j<200;j++){
     const line=fs.readFileSync(file,'utf8').trim().split('\n').at(-1);
     if(line&&(rec=JSON.parse(line))[0]===url.split('?')[0])break;
     await wait(2);
    }
    assert.equal(rec[0],url.split('?')[0]);
    measurements.push({i,url,status:r.status,total:round(total),service:round(rec[1]),bytes:Buffer.byteLength(r.raw),fields:i?undefined:safe(r.body)});
   }
  }
  const summary=urls.map(url=>{const reads=measurements.filter(e=>e.url===url);
   return {url,service:stats(reads.map(e=>e.service)),total:stats(reads.map(e=>e.total)),status:[...new Set(reads.map(e=>e.status))]}});
  assert.ok(!fs.existsSync(x.tmp+'/deny-collection'));
  await x.publish({indices:false,stocks:false,extra:{stocksAt:0,stocksVersion:null,idxRt:{at:0,items:[]},lastIntraday:null}});
  for(const url of urls.slice(-3)){
   const {status,body}=await x.request(url);
   noQuotes[url]={status,fields:safe(body)};
  }
  write('timings/http.json',{measurements,summary,noQuotes,collectionAttempt:fs.existsSync(x.tmp+'/deny-collection')});
  console.log(JSON.stringify(noQuotes),JSON.stringify(summary));
 }finally{await x.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
