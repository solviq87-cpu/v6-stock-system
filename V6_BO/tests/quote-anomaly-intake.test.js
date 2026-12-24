'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createQuoteAnomalyIntake}=require('../src/core/quote-anomaly-intake');
const at=Date.parse('2026-11-20T10:00:00+08:00'), version='a'.repeat(64);
const scope={authority:1,enabled:true};
const row=(code='600001',extra={})=>({code,quoteSource:'tencent',quoteMode:'public-live-unverified',
 priceBasis:'unadjusted',price:10,quoteAt:at-1000,receivedAt:at,tradeDate:'2026-11-20',
 sourceConflict:true,quoteFreshness:'unknown',canTrade:false,canNotify:false,...extra});
const observe=(q,rows,options={})=>q.observe(rows,{publishedAt:at,version,...scope,...options});
const take=(q,now=at,routine=[],options={})=>q.take({now,routine,...scope,...options});
const result=(code,when,startedAt=when)=>({code,mode:'multi-source-price-consensus-research',comparisonStartedAt:startedAt,checkedAt:new Date(when).toISOString(),status:'sources-agree-unverified',referencePrice:11});
const settle=(q,s,r,now=at,options={})=>q.settle(s,r,{now,...scope,...options});
test('L02 only a fresh explicit conflict from an original public publication nominates a symbol',()=>{
 const q=createQuoteAnomalyIntake();
 assert.equal(observe(q,[row('600001',{sourceConflict:false}),row('600002')]),1);
 const s=take(q);assert.equal(s.code,'600002');assert.equal(s.trigger.price,10);
 assert.equal(s.trigger.quoteAt,at-1000);assert.equal(s.trigger.receivedAt,at);
 assert.equal(s.trigger.snapshotVersion,version);assert.equal(s.trigger.canTrade,false);
});
test('L02 rejects wrong source, basis, symbol, future or stale original time and pseudo evidence',()=>{
 const q=createQuoteAnomalyIntake();
 const bad=[{quoteSource:'demo'},{quoteMode:'paper'},{mode:'historical'},{priceBasis:'qfq'},
 {adjustment:'hfq'},{symbol:'600099'},{quoteAt:at+1},{receivedAt:at+1},{quoteAt:at-15001},
 {tradeDate:'2026-11-19'},{fixture:true},{retracted:true},{quoteStatus:'stale'},{sourceConflict:'true'},
 {quoteSource:'tencent',quoteProvider:'eastmoney'},{quoteTimestamp:at},{sourceConflict:false,quoteFreshness:'unknown'}];
 for(const extra of bad)assert.equal(observe(q,[row('600001',extra)]),0,JSON.stringify(extra));
 assert.equal(take(q),null);assert.equal(observe(q,[row()],{version:'wrong'}),0);
});
test('L02 retained intent is detached, deduplicated and shares the existing routine rotation',()=>{
 const q=createQuoteAnomalyIntake(),r=row();assert.equal(observe(q,[r,{...r},row('600002')]),2);
 r.price=99;assert.equal(observe(q,[row()],{publishedAt:at+1}),0);
 const first=take(q,at+1,['600099']);assert.equal(first.code,'600001');assert.equal(first.trigger.price,10);
 const receipt=settle(q,first,result(first.code,at+1),at+1);assert.equal(receipt.originalPriceReplaced,false);
 assert.equal(receipt.confirmsOriginalQuote,false);assert.equal(receipt.canNotify,false);
 assert.equal(take(q,at+30001,['600099']).code,'600099');
 assert.equal(take(q,at+60001,['600099']).code,'600002');
});
test('L02 rate limit, old cache and mismatched code do not fabricate a comparison receipt',()=>{
 const q=createQuoteAnomalyIntake();observe(q,[row()]);
 const s=take(q);
 assert.equal(settle(q,s,{code:s.code,status:'rate-limited'}),null);
 assert.equal(settle(q,s,result(s.code,at-1)),null);
 assert.equal(settle(q,s,result(s.code,at,at-1)),null,'an in-flight check starting before publication is not caused by the new anomaly');
 assert.equal(settle(q,s,result(s.code,at,at+1)),null,'start cannot follow completion');
 const legacy=result(s.code,at);delete legacy.comparisonStartedAt;
 assert.equal(settle(q,s,legacy),null,'a legacy completion clock cannot prove the start');
 assert.equal(settle(q,s,result('600002',at)),null);
 assert.equal(take(q,at+30000).code,s.code);
 assert.equal(settle(q,s,result(s.code,at+30000),at+30000).comparisonCheckedAt,at+30000);
 assert.equal(take(q,at+30001),null);
});
test('L02 expiry, replica or disabled scope, authority replacement and rollback cannot revive an intent',()=>{
 for(const cause of ['expired','disabled','epoch','rollback']){
  const q=createQuoteAnomalyIntake();observe(q,[row()]);const s=take(q);
  if(cause==='expired')assert.equal(take(q,at+90001),null);
  if(cause==='disabled'){assert.equal(take(q,at+1,[],{enabled:false}),null);assert.equal(take(q,at+2),null);}
  if(cause==='epoch'){assert.equal(take(q,at+1,[],{authority:2}),null);assert.equal(settle(q,s,result(s.code,at+1),at+1,{authority:2}),null);}
  if(cause==='rollback'){assert.equal(take(q,at-1),null);assert.equal(take(q,at),null);}
 }
});
test('L02 backlog is bounded and no intent or fallback is selected outside the existing enabled scope',()=>{
 const q=createQuoteAnomalyIntake();
 const many=Array.from({length:80},(_,i)=>row('600'+String(i).padStart(3,'0')));
 assert.equal(observe(q,many),32);
 let n=0,s;while((s=take(q))&&n<81){assert.ok(settle(q,s,result(s.code,at)));n++;}
 assert.equal(n,32);assert.equal(take(q,at,['600001'],{enabled:false}),null);
 assert.equal(observe(q,Array(6001).fill(row())),0);
});
test('L02 original server has one publication intake and one existing cross-check timer',()=>{
 const fs=require('node:fs'),server=fs.readFileSync(require.resolve('../server.js'),'utf8');
 assert.ok(server.includes("if(changed)try{observeQuoteAnomalies(rows,at,version);}"));
 assert.ok(server.includes("await checkStockQuote(selection.code,{selection,authority:scope.authority})"));
 assert.equal((server.match(/tracedInterval\('decision-cross-check',/g)||[]).length,1);
 assert.ok(server.includes("scope.authority===automatic.authority"));
});

test('L02 rejects offline and conflicting price aliases and quote-prefixed invalidation clocks before intake',()=>{
 for(const patch of [{source:'tencent-demo'},{source:'tencent-paper'},{source:'tencent-backtest'},{source:'eastmoney'},{source:'ths'},
  ...['quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].map(k=>({[k]:at-500}))]){
  const q=createQuoteAnomalyIntake();assert.equal(observe(q,[row('600001',patch)]),0,JSON.stringify(patch));assert.equal(take(q),null);
 }
 for(const patch of [{},{source:'tencent-batch'},{source:'eastmoney',fundsSource:'eastmoney'}]){
  const q=createQuoteAnomalyIntake();assert.equal(observe(q,[row('600001',patch)]),1);assert.equal(take(q).code,'600001');
 }
});

// Execute the original full-A projection and committed publication, not just
// the source string or an isolated intake. Only the supplier and comparison
// transports, clock and unrelated consumers are substituted.
test('L02 original durable full-A publication reaches the existing anomaly sampler',async t=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8'),em=fs.readFileSync(require.resolve('../em.js'),'utf8');
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l02-native-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const file=path.join(root,'stocks.json'),load=require('node:module').createRequire(require.resolve('../server.js'));
 let now=at,authority=1,replica=false;
 const DateClock=class extends Date{static now(){return now;}};
 const extract=(source,name)=>{const start=source.indexOf('function '+name+'('),end=source.indexOf('\n}\n',start);assert.ok(start>=0&&end>start,name);return source.slice(start,end+2);};
 const codes=Array.from({length:1000},(_,i)=>String(600001+i));
 const supplier=codes.map((code,i)=>row(code,{sourceConflict:[0,2,3,4].includes(i),
  quoteFreshness:'recent-unverified',canTrade:i!==0,canNotify:i!==0,
  ...(i===2?{quoteAt:at-16000}:i===3?{quoteMode:'public-observation'}:i===4?{priceBasis:'qfq'}:{})}));
 let fetches=0;
 const collect=new Function('require','Date','FULL_MIN_OK','loadUniverse','fetchBatchSnapshotTx',
  extract(em,'batchQuoteAtPublication')+'\nasync '+extract(em,'fetchAllStocksTx')+'\nreturn fetchAllStocksTx;')(
  load,DateClock,1000,()=>[],async requested=>{fetches++;assert.deepEqual(requested,codes);return supplier;});
 const S={candidatePool:[{code:'600099'}],lastPx:new Map()},decisionCrossChecks=new Map(),requests=[],responses=[];
 let pendingTransport=null,ingested=0,useActualCheck=true;
 // Reuse the original comparator and governor for the positive path. Only
 // provider HTTP responses are fixtures; subsequent fault cases retain their
 // existing controlled comparison responses.
 const {createQuoteCrossCheck}=load('./src/core/quote-cross-check');
 const {createMarketRequestGovernor}=load('./src/core/market-request-governor');
 const governor=createMarketRequestGovernor({now:()=>now,minIntervalMs:0}),transportReads=[];
 const actualCheck=createQuoteCrossCheck({clock:()=>now,isOpenDay:()=>true,governor,fetchImpl:async(url,options)=>{
  assert.equal(options.redirect,'manual');const provider=governor.state(url).provider;transportReads.push(provider);
  if(provider==='sina')return new Response(null,{status:403});
  if(provider==='eastmoney')return new Response(JSON.stringify({rc:0,data:{f43:10,f47:12,f57:'600001',f60:9.9,f86:now/1000}}));
  assert.equal(provider,'tencent');const fields=Array(31).fill('');fields[2]='600001';fields[3]=10;fields[4]=9.9;fields[6]=12;
  fields[30]=new Date(now+28800000).toISOString().replace(/[-:T]/g,'').slice(0,14);
  return new Response(`v_sh600001="${fields.join('~')}";`);
 }});
 const freshFlags=[];
 const readStockCrossCheck=async (code,options)=>{requests.push(code);freshFlags.push(options?.freshOnly);if(pendingTransport)await pendingTransport;return useActualCheck?await actualCheck(code,options):responses.shift()||result(code,now);};
 const start=server.indexOf('const checkStockQuote=async (code,automatic=null)=>'),end=server.indexOf('\nfunction marketDisplayState()',start);
 assert.ok(start>=0&&end>start);
 const scopeRequire=name=>name==='./src/research/shortline-notice-scheduler'?{noticeAuthorityVersion:()=>authority}:load(name);
 const sampler=new Function('require','Date','S','decisionCrossChecks','readStockCrossCheck','isReplica','researchPrimary','centerEvidenceEnabled','marketDisplaySession',
  server.slice(start,end)+'\nreturn {observeQuoteAnomalies,sampleDecisionCrossChecks};')(
  scopeRequire,DateClock,S,decisionCrossChecks,readStockCrossCheck,()=>replica,()=>true,()=>true,()=>({trading:true}));
 const createRuntime=filename=>new Function('require','Date','STOCKS_SNAP_FILE','S','em','exchangeRoster','supplementMarketListings','ingestPx','observeQuoteAnomalies','sseSend','_diskFail',
  'let _stocksSnapshotRuntime=null;\n'+extract(server,'marketSweepFocus')+'\n'+extract(server,'marketSnapshotRuntime')+'\nreturn marketSnapshotRuntime();')(
  load,DateClock,filename,S,{fetchAllStocks:()=>collect([],codes.map(code=>({code})))},{forDay:()=>null},(_roster,rows)=>rows,
  ()=>{ingested++;},sampler.observeQuoteAnomalies,()=>{},()=>{});
 const runtime=createRuntime(file),rows=await runtime.refresh();assert.equal(fetches,1);assert.equal(ingested,1);
 const saved=JSON.parse(fs.readFileSync(file,'utf8')),version=crypto.createHash('sha256').update(JSON.stringify({at:saved.at,rows:saved.rows})).digest('hex');
 assert.equal(saved.snapshotVersion,version);assert.equal(S.stocksVersion,version);assert.equal(runtime.status().consumerVersion,version);
 assert.equal(rows[0].quoteFreshness,'unknown');assert.equal(rows[0].canTrade,false);assert.equal(rows[0].canNotify,false);
 await sampler.sampleDecisionCrossChecks();assert.deepEqual(requests,['600001']);
 const compared=decisionCrossChecks.get('600001'),receipt=compared.anomalyTrigger;
 assert.equal(compared.status,'sources-agree-unverified');assert.deepEqual(compared.supportingProviders,['eastmoney','tencent']);
 assert.deepEqual(transportReads.sort(),['eastmoney','sina','tencent']);
 assert.deepEqual(freshFlags,[true]);
 assert.equal(receipt.comparisonStartedAt,at);assert.equal(receipt.comparisonCheckedAt,at);
 useActualCheck=false;
 assert.equal(receipt.snapshotVersion,version);assert.equal(receipt.price,10);assert.equal(receipt.quoteAt,at-1000);
 assert.equal(receipt.receivedAt,at);assert.equal(receipt.originalPriceReplaced,false);assert.equal(receipt.canTrade,false);
 now+=30000;await sampler.sampleDecisionCrossChecks();assert.equal(requests.at(-1),'600099');
 assert.equal(freshFlags.at(-1),false,'routine rotation keeps its original reuse contract');
 now+=30000;await sampler.sampleDecisionCrossChecks();assert.equal(requests.at(-1),'600099','stale, adjusted and observation-only conflicts do not nominate');
 const oldVersion=S.stocksVersion,oldCount=ingested;now+=1000;
 const invalid=createRuntime(path.join(root,'absent','stocks.json'));
 const later=row('600006',{quoteAt:now-1000,receivedAt:now});
 assert.equal(invalid.save([later,...supplier.slice(10,110)]),false);
 assert.equal(S.stocksVersion,oldVersion);assert.equal(ingested,oldCount);
 await sampler.sampleDecisionCrossChecks();assert.equal(requests.at(-1),'600099','failed durable write never nominates its anomaly');
 now+=1000;assert.equal(runtime.save([later,...supplier.slice(10,110)]),true);
 responses.push({code:'600006',status:'rate-limited'});await sampler.sampleDecisionCrossChecks();
 assert.equal(requests.at(-1),'600006');assert.equal(decisionCrossChecks.has('600006'),false);
 now+=30000;await sampler.sampleDecisionCrossChecks();assert.equal(requests.at(-1),'600099');
 now+=30000;responses.push(result('600006',at));await sampler.sampleDecisionCrossChecks();
 assert.equal(requests.at(-1),'600006');assert.equal(decisionCrossChecks.get('600006').anomalyTrigger,undefined);
 now+=1000;assert.equal(runtime.save([row('600007',{quoteAt:now-1000,receivedAt:now}),...supplier.slice(10,110)]),true);
 authority++;now+=1000;await sampler.sampleDecisionCrossChecks();assert.equal(requests.at(-1),'600099');
 now+=1000;assert.equal(runtime.save([row('600008',{quoteAt:now-1000,receivedAt:now}),...supplier.slice(10,110)]),true);
 let release;pendingTransport=new Promise(resolve=>{release=resolve;});
 const running=sampler.sampleDecisionCrossChecks();await Promise.resolve();assert.equal(requests.at(-1),'600008');
 const before=requests.length;await sampler.sampleDecisionCrossChecks();assert.equal(requests.length,before);
 authority++;release();await running;pendingTransport=null;assert.equal(decisionCrossChecks.has('600008'),false);
 replica=true;now+=1000;assert.equal(runtime.save([row('600009',{quoteAt:now-1000,receivedAt:now}),...supplier.slice(10,110)]),true);
 const count=requests.length;await sampler.sampleDecisionCrossChecks();assert.equal(requests.length,count);
 assert.equal(fs.existsSync(file+'.write-pending'),false);
});
