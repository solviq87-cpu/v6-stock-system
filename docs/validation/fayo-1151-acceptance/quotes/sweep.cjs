'use strict';
// Run from V6_BO with Node 22. Isolated synthetic wire. Every HTTPS read is
// replaced, and curl, sockets, and dispatch of communications are disabled.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict'),vm=require('node:vm');
const {EventEmitter}=require('node:events'),{Readable}=require('node:stream');
const native=require('node:module').createRequire(path.join(process.cwd(),'server.js'));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-md13-'));
process.env.V6_MARKET_REQUEST_STATE_DIR=path.join(tmp,'rate');
const blocked=[];
for(const [mod,methods] of [['node:net',['connect','createConnection']],['node:child_process',['spawn','execFile','exec','execSync']],['node:https',['request']],['node:http',['get','request']]]){
 for(const method of methods)require(mod)[method]=()=>{blocked.push(mod+'/'+method);throw Error('No external calls')};
}
require('node:net').Socket.prototype.connect=()=>{blocked.push('socket');throw Error('No sockets')};
const money=require('node:https');
const tail=process.argv.includes('--tail'),focusOnly=process.argv.includes('--focus-only');
const latency=[1100,80,900,80,1200,80];
const scenario='full';
const N=5584,day='2026-12-29';
const origin=Date.parse(day+'T10:10:01+08:00');
const mono=performance.now(),time=()=>Math.round((performance.now()-mono)*1000)/1000;
const wall=()=>origin+Math.floor(time());
// The native request governor and the VM must use the same simulated exchange time for dispatch provenance.
if(focusOnly)Date.now=wall;
class Clock extends Date {static now(){return wall()}}
const calls=[],focus=[],broadcasts=[],intervals=[],ids=Array.from({length:N},(_,i)=>String(600000+i));
const roster={day,codes:new Set(ids),sha256:require('node:crypto').createHash('sha256').update('generated:'+N).digest('hex'),receivedAt:origin-60000,identity:{verifiedMembership:true}};
const tick=(f12,f124,hot)=>({f12,f124,f13:1,f14:'受控'+f12,f2:hot?9.9:10.1,f3:hot?-1:1,
 f5:300000,f6:3e8,f8:3,f15:10.4,f16:9.6,f17:10,f18:10,f20:2e10,f21:1e10,f22:1});
money.get=(url,options,cb)=>{
 const u=new URL(url),hot=u.pathname==='/api/qt/ulist.np/get',page=Number(u.searchParams.get('pn'));
 assert.ok(hot||u.pathname==='/api/qt/clist/get','unexpected path '+u.pathname);
 const codes=hot?u.searchParams.get('secids').split(',').map(id=>id.slice(2)):ids.slice((page-1)*100,page*100);
 const req=new EventEmitter(),record={stream:hot?'focus':'base',page:page||null,n:codes.length,dispatchMs:time()};
 calls.push(record);
 const tm=setTimeout(()=>{
  const q=Math.floor(wall()/1000)-1,diff=codes.map(c=>tick(c,q,hot));
  const body=JSON.stringify({rc:0,data:{total:hot?diff.length:N,diff}});
  const res=Readable.from([Buffer.from(body)]);res.statusCode=200;res.headers={};
  record.responseMs=time();record.tick=q*1000;cb(res);
 },focusOnly?latency[calls.length-1]:hot?80:45);
 req.destroy=()=>clearTimeout(tm);
 return req;
};
const base={URL,Date:Clock,Set,Map,WeakMap,Buffer,TextDecoder,process:{env:{}},console:{log(){},warn(){},error(){}},
 clearTimeout,setTimeout,AbortSignal,performance,require:native,__dirname:tmp,module:{exports:{}}};
const app=fs.readFileSync('server.js','utf8'),emfile=fs.readFileSync('em.js','utf8');
vm.runInNewContext(emfile,base);
const em=base.module.exports;
if(focusOnly)em.setProviderCalendar(d=>d===day);
const S={stocks:[],lastPx:new Map(),candidatePool:[],sectors:[]};
const phases={};
Object.assign(base,{S,STOCKS_SNAP_FILE:path.join(tmp,'stocks_snapshot.json'),_stocksSnapshotRuntime:null,em,
 exchangeRoster:{forDay:()=>roster},supplementMarketListings:async(_,rows)=>rows,
 isReplica:()=>false,isContinuousTrading:()=>true,isTradeDay:()=>true,_radarEvaluatedQuotes:new Map(),
 abMoveCandidate:()=>false,prevTradeDay:()=> '20261228',quantHistoryBatches:()=>new Map(),
 _diskFail:()=>{throw Error('snapshot write failed')},
 sseSend:(name)=>broadcasts.push({name,ms:time()}),
 observePublicRadarQuotes:()=>{phases.beforeRadarMs=time()},
 require:id=>{
  const api=native(id);
  if(id==='./src/core/market-batch-evidence')return {...api,createMarketBatchEvidence(options){
   const w=api.createMarketBatchEvidence(options);
   return {...w,commit(...args){phases.commitStartMs=time();const r=w.commit(...args);phases.commitEndMs=time();return r}};
  }};
  return api;
 }});
function slice(a,b){const p=app.indexOf(a),q=app.indexOf(b,p);assert.ok(p>=0&&q>p);return app.slice(p,q)}
vm.runInNewContext([slice('function setAllStocks(','// 涨跌幅符号'),slice('function ingestPx(rows)','function paperPrices('),slice('function marketDisplaySession(','function sessionAuctionDisplay(')].join('\n'),base);
const ingest=base.ingestPx;base.ingestPx=rows=>{
 const t=time();ingest(rows);if(rows.length===N)phases.fullPriceCacheMs=time()-t;
};
const {baseQuoteEligibility,quoteUseEligibility}=native('./src/core/quote-observation-view');
const {scheduleFocus,REFRESH_LAYERS}=native('./src/core/refresh-cadence');
const {currentMarketRows}=native('./src/core/market-breadth');
function stats(arr){
 const a=arr.map(x=>Math.round(x*1000)/1000).sort((a,b)=>a-b);
 assert.ok(a.every(Number.isFinite));
 if(!a.length)return {n:0,median:null,p95:null,max:null};
 return {n:a.length,min:a[0],median:(a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2,p95:a[Math.ceil(a.length*.95)-1],max:a.at(-1)};
}
let live=true,tm,pending;
async function watch(note){
 const scheduledMs=time();
 let notedMs=null;
 const monitor=focusOnly?{monitor:true,dispatches:new WeakMap(),privateOnly:[],
  noteReceipt:age=>{notedMs=age;note(age)}}:{monitor:true};
 const snaps=await em.fetchBatchSnapshot(ids.slice(0,22),monitor);
 base.ingestPx(snaps);
 focus.push({...(focusOnly?{notedMs}:{}),scheduledMs,receivedMs:time(),rows:snaps.length,quoteAt:snaps[0]?.quoteAt,receivedAt:snaps[0]?.receivedAt,ages:snaps.map(s=>s.receivedAt-s.quoteAt)});
}
const stop=async()=>{live=false;clearTimeout(tm);await pending};
async function main(){
 const start=time();
 scheduleFocus(note=>pending=watch(note),REFRESH_LAYERS.focus.producerMs,
  {later:(fn,delay)=>{if(live)tm=setTimeout(fn,delay)}});
 if(focusOnly){
  try{
   while(focus.length<latency.length){
    assert.ok(time()-start<55000,'monitor did not progress');
    await new Promise(r=>setTimeout(r,75));
   }
   const gaps=k=>stats(focus.slice(1).map((x,i)=>x[k]-focus[i][k]));
   console.log(JSON.stringify({source:'controlled; six public batches of 22, separate from full sweep, noteReceipt enabled',
    node:process.version,latency,blocked,statsMs:{startInterval:gaps('scheduledMs'),receiptInterval:gaps('receivedAt'),
     providerInterval:gaps('quoteAt'),sourceAgeAtReceipt:stats(focus.map(x=>x.ages[0]))},
    focus:focus.map(({ages,...q})=>q)},null,2));
   assert.equal(blocked.length,0);
   assert.ok(focus.every(q=>q.rows===22&&Number.isSafeInteger(q.notedMs)));
   return;
  }finally{await stop()}
 }
 const heartbeat=setInterval(()=>intervals.push(time()),50);
 try{
  const first=base.refreshAllStocks(),second=base.refreshAllStocks();
  const rows=await first,done=time();assert.equal(rows,await second);
  if(tail){
   // Include the next two focus samples beyond the synchronous commit.
   const next=focus.length+2;
   while(focus.length<next){
    assert.ok(time()-done<30000,'focus did not recover after publication');
    await new Promise(r=>setTimeout(r,50));
   }
  }
  await stop();
  const at=tail?origin+Math.floor(done):wall();
  const acquisition=S.marketAcquisition,t=acquisition.batchTimings;
  assert.equal(rows.length,N);assert.equal(t.length,Math.ceil(N/100));assert.equal(acquisition.errors,0);
  assert.equal(blocked.length,0);assert.equal(broadcasts.length,1);
  const cache=[];
  for(let i=0;i<30;i++){const b=time();assert.equal(await base.refreshAllStocks(),rows);cache.push(time()-b)}
  assert.equal(t.length,calls.filter(c=>c.stream==='base').length);
  const stamps=focus.map(q=>q.receivedAt).filter(Number.isFinite),src=focus.map(q=>q.quoteAt).filter(Number.isFinite);
  const gaps=a=>a.slice(1).map((x,i)=>x-a[i]);
  const coverage=[0,16000,300000,600001].map(delta=>{
   const now=at+delta,breadth=currentMarketRows(rows,now);
   return {afterMs:delta,baseEligible:rows.filter(q=>baseQuoteEligibility(q,now).eligible).length,
    notify:rows.filter(q=>quoteUseEligibility(q,now).canNotify).length,displayMoodRows:breadth.rows.length,
    breadthExclusions:breadth.quality.excluded};
  });
  const prices=rows.filter(q=>S.lastPx.get(q.code)?.quoteAt>q.quoteAt);
  const head=prices[0],hot=head&&S.lastPx.get(head.code);
  const statsMs={round:done-start,dispatchToResponse:stats(calls.filter(x=>x.stream==='base').map(x=>x.responseMs-x.dispatchMs)),
   pageWithQueue:stats(t.map(x=>x.attemptEndedAt-x.startedAt)),work:stats(t.map(x=>x.completedAt-x.enqueuedAt)),
   firstDecision:stats(t.filter(x=>x.firstDecisionAt).map(x=>x.firstDecisionAt-x.receivedAt)),
   receiptToMarketBroadcast:stats(t.map(x=>broadcasts[0].ms-(x.receivedAt-origin))),
   srcAgeAtBroadcast:stats(rows.map(q=>origin+broadcasts[0].ms-q.quoteAt)),focusReceiptGap:stats(gaps(stamps)),
   focusTickGap:stats(gaps(src)),focusStartedGap:stats(gaps(focus.map(x=>x.scheduledMs))),
   focusAge:stats(focus.flatMap(x=>x.ages)),focusEndToEnd:stats(focus.map(q=>q.receivedMs-q.scheduledMs)),
   heartbeatGap50:stats(gaps([...intervals.filter(t=>t<done),done])),cache:stats(cache)};
  const report={...(tail?{includesPostCommitFocus:true}:{}),scenario,source:'synthetic only; no network; real Node timers, concurrent governor, pricing parser, batch checks, temporary snapshot commit. History unavailable; no external signals.',node:process.version,origin,N,
    focusMode:true,blocked,statsMs,phases,broadcasts,coverage,
    differentClocks:{baseRowsOlderThanFocus:prices.length,example:head?{code:head.code,base:{price:head.price,at:head.quoteAt},focus:{price:hot.p,at:hot.quoteAt}}:null},
    acquisition:{...Object.fromEntries(['batches','errors','assessedInBatches','completed','insufficient','excluded','cadence','listings','fullMarketCertified'].map(k=>[k,acquisition[k]])),first:t[0],last:t.at(-1)},
    coalesced:base.marketSnapshotRuntime().status().coalescedRequests,
    focus:focus.map(({ages,...r})=>r),batch:t.map(x=>[x.page,x.receivedAt-origin,x.workStartedAt-origin,x.firstDecisionAt?x.firstDecisionAt-origin:null,x.completedAt-origin])};
  process.stdout.write(JSON.stringify(report,null,2)+'\n');
 }finally{clearInterval(heartbeat);await stop()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(tmp,{recursive:true,force:true}));
