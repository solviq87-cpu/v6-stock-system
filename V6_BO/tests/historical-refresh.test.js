'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {refreshHistorical}=require('../src/strategy/historical-refresh');
const {adaptCachedKline}=require('../src/strategy/cached-kline-adapter');
const server=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const test=require('node:test');
let n=0;const ok=x=>{assert.ok(x);n++;};
const date=new Date(Date.now()-86400000).toISOString().slice(0,10);
const bars=Array.from({length:35},(_,i)=>({date:new Date(Date.now()-(35-i)*86400000).toISOString().slice(0,10),
 open:10,high:10.5,low:9.5,close:10,volume:10000}));
(async()=>{
 const calls=[];
 const r=await refreshHistorical({codes:['000001','000001','000002'],adapt:adaptCachedKline,
  fetchKline:async code=>{calls.push(code);return code==='000002'?null:{rows:bars,name:'TEST'};}});
 ok(r.requested===2);ok(r.success===1);ok(calls.length===2);ok(r.items[0].stock.bars.length===35);
 ok(r.items[1].ok===false);ok(r.verifiedLive===false);ok(r.warning.includes('不是交易所认证'));
 for(const codes of [[],Array(21).fill('000001'),['../bad']]){
  await assert.rejects(()=>refreshHistorical({codes,adapt:adaptCachedKline,fetchKline:async()=>null}));n++;
 }
 ok(server.includes("p==='/api/research/history-refresh'"));
 ok(server.includes('if(!requireEditor(res,req.__tok,req))return;'));
 ok(server.includes('klineSet(x.code,x.kline)'));
 ok(server.includes('verifiedLive:false,source:batch.source'));
 ok(server.includes('codes.length>20'));
 console.log('PASS '+n+' historical refresh assertions');
})().catch(e=>{console.error(e);process.exitCode=1});

const now=Date.parse('2026-12-18T11:00:00+08:00');
const lastClosed='2026-12-17';
const isOpen=day=>![0,6].includes(new Date(day).getUTCDay())&&day!=='2026-10-01';
function snapshot(code,count=120,end=lastClosed){
 const rows=[];
 for(let day=Date.parse(end);rows.length<count;day-=86400000){
  const date=new Date(day).toISOString().slice(0,10);
  if(isOpen(date))rows.push({date,open:10,high:10.5,low:9.5,close:10,volume:10000});
 }
 return {code,src:'em',adjust:'qfq',frequency:'1d',receivedAt:Date.parse(end+'T16:00:00+08:00'),rows:rows.reverse(),
  volumeUnit:'lots',sharesPerLot:100,amountUnit:'CNY',amountMethod:'reported'};
}

test('history refresh reuses only cache covering every closed session with original research evidence',async()=>{
 const complete=snapshot('000001'),sparse=snapshot('000002',121),older=snapshot('000003');
 sparse.rows.splice(50,1);
 older.receivedAt-=3*86400000;
 const unfinished=snapshot('000004');
 unfinished.receivedAt=Date.parse(lastClosed+'T14:10:00+08:00');
 const otherBasis={...snapshot('000005'),adjust:'hfq'};
 const otherSource={...snapshot('000006'),src:'unknown'};
 const entries=new Map([complete,sparse,older,unfinished,otherBasis,otherSource].map(k=>[k.code,k]));
 const calls=[];
 const result=await refreshHistorical({codes:[...entries.keys()],now,isOpen,
  readCached:code=>[entries.get(code)],adapt:adaptCachedKline,fetchKline:async code=>{calls.push(code);return null;}});
 assert.deepEqual(calls.sort(),['000002','000003','000004','000005','000006']);
 assert.equal(result.items[0].cacheHit,true);
 assert.equal(result.items[0].receivedAt,complete.receivedAt);
 assert.equal(result.items[0].startedAt,null);
 assert.deepEqual(result.items[0].attempts,[]);
 assert.equal(result.source,'existing-cache-and-external-history-fetch-unverified');
});

test('history refresh route reuses disk through repeated requests and retains a longer cache on refresh',async()=>{
 const start=server.indexOf("  if(p==='/api/research/history-refresh'){");
 const code=server.slice(start,server.indexOf('  // Cached OHLCV research',start));
 const complete=snapshot('000001'),longer=snapshot('000002',150);
 longer.rows.splice(-30,1);
 const disk=new Map([[complete.code,complete],[longer.code,longer]]),memory=new Map(),calls=[];
 class FixtureDate extends Date {static now(){return now;}}
 const execute=new Function('p','req','res','body','json','requireEditor','require','path','KLINE_CACHE',
  'S','_klineAt','configuredTradingCalendar','V6HistoricalRefresh','V6AdaptCache','V6MemoryResearch','klineSet','em','Date','isEditorReq','isReplica','u',code);
 const request=(codes,allowed=true,query='')=>execute('/api/research/history-refresh',{method:'POST'},{},JSON.stringify({codes}),
  (_res,result)=>result,()=>allowed!==false,name=>{
   if(name==='node:util')return require(name);
   if(name==='./src/research/shortline-notice-scheduler')return {noticeAuthorityVersion:()=>1};
   if(name==='./src/server/research-read-reply')return {createResearchReadReply:()=>((status,value)=>value)};
   assert.equal(name,'./src/core/bounded-evidence-json');
   return {readBoundedJson:filename=>disk.get(path.basename(filename,'.json'))};
  },path,'/isolated-history',{klines:memory},new Map(),{isOpen},
  options=>refreshHistorical({...options,now}),
  (symbol,k,options)=>adaptCachedKline(symbol,k,{...options,now}),
  (symbol,k,options)=>require('../src/strategy/cached-kline-adapter').adaptMemoryResearch(symbol,k,{...options,now}),
  (symbol,k)=>memory.set(symbol,k),{fetchKline:async (symbol,n)=>{calls.push([symbol,n]);return snapshot(symbol);}} ,FixtureDate,()=>typeof allowed==='function'?allowed():allowed,()=>false,new URL('http://localhost/'+query));
 assert.equal(await request(['000001'],false),undefined);
 for(const bad of [[1],[['000001']],['000001','000001']])assert.equal((await request(bad)).ok,false);
 let grants=0;
 assert.equal((await request(['000001'],()=>++grants===1)).ok,false);
 assert.equal(memory.size,0);
 const race=await request(['000001'],()=>{if(++grants===4)disk.delete('000001');return true;});
 assert.match(race.rejected[0].reason,/磁盘历史变更/);
 assert.equal(memory.size,0);
 disk.set(complete.code,complete);
 for(let i=0;i<2;i++){
  const result=await request(['000001']);
  assert.equal(result.success,0);
  assert.equal(result.reused,1);
  assert.equal(result.source,'existing-history-cache');
  assert.equal(result.accepted[0].reusedCache,true);
  assert.equal(result.accepted[0].promotedFromDisk,i===0);
  assert.equal(result.accepted[0].memoryReady,true);
  assert.equal(result.accepted[0].sourceReceivedAt,complete.receivedAt);
 }
 assert.deepEqual(calls,[]);
 for(const query of ['?codes=000002','?token=a&token=b','?token=wrong'])
  assert.equal((await request(['000001'],true,query)).ok,false);
 const changed=snapshot('000001');
 changed.rows.at(-1).volume+=1000;
 disk.set('000001',changed);
 disk.set('000004',snapshot('000004'));
 const mixed=await request(['000001','000004']);
 assert.equal(mixed.source,'existing-history-cache');
 assert.deepEqual(mixed.accepted.map(x=>x.code),['000004']);
 assert.match(mixed.rejected[0].reason,/历史缓存不一致/);
 assert.equal(memory.get('000001'),complete);
 assert.equal(disk.get('000001'),changed);
 assert.deepEqual(calls,[]);
 const result=await request(['000002']);
 assert.deepEqual(calls,[['000002',120]]);
 assert.equal(result.success,0);
 assert.match(result.rejected[0].reason,/保留既有长窗/);
 assert.equal(memory.size,2);
 assert.equal(memory.get('000001'),complete);
 grants=0;
 const concurrent=await request(['000003'],()=>{
  if(++grants===3)disk.set('000003',{...snapshot('000003'),receivedAt:complete.receivedAt+1});
  return true;
 });
 assert.match(concurrent.rejected[0].reason,/已有更新的磁盘日线/);
 assert.equal(memory.has('000003'),false);
 assert.equal(disk.get('000002'),longer);
});

test('a verified same-source recent suffix fills only the missing sessions and retains old evidence',async()=>{
 const at=Date.now(), china=new Date(at+28800000);
 let day=Date.parse(china.toISOString().slice(0,10));
 if(china.getUTCHours()*60+china.getUTCMinutes()<15*60+10)day-=86400000;
 while(!isOpen(new Date(day).toISOString().slice(0,10)))day-=86400000;
 const end=new Date(day).toISOString().slice(0,10);
 const code='000001',full={...snapshot(code,120,end),receivedAt:at};
 const original=snapshot(code,152,end);
 original.rows.splice(-2);
 original.receivedAt=Date.parse(original.rows.at(-1).date+'T16:00:00+08:00');
 const short={...full,rows:full.rows.slice(-7)};
 const calls=[];
 const refresh=recent=>refreshHistorical({codes:[code],now:at,isOpen,readCached:()=>[original],adapt:adaptCachedKline,
  fetchKline:async (_code,n)=>{calls.push(n);return n===120?full:recent;}});
 const merged=(await refresh(short)).items[0];
 assert.deepEqual(calls,[7]);
 assert.equal(merged.incremental,true);
 assert.equal(merged.kline.rows.length,152);
 assert.deepEqual(merged.kline.rows.slice(0,150),original.rows.map(row=>({...row,receivedAt:original.receivedAt})));
 assert.deepEqual(merged.kline.rows.slice(-2),full.rows.slice(-2));
 assert.equal(original.rows.length,150);
 assert.equal(merged.stock.dataAudit.observedAt,full.receivedAt);

 const revised={...short,rows:short.rows.map((row,i)=>i===2?{...row,high:10.6}:row)};
 const otherSource={...short,src:'tx',amountMethod:'close-times-volume-estimate'};
 const otherVersion={...short,adjustmentVersion:'new-factor-version'};
 const noOverlap={...short,rows:short.rows.slice(-2)};
 for(const failure of [Object.assign(Error('limited'),{code:'MARKET_RESTRICTED'}),Error('行情请求超时')]){
  calls.length=0;
  const unavailable=await refreshHistorical({codes:[code],now:at,isOpen,readCached:()=>[original],adapt:adaptCachedKline,
   fetchKline:async(_code,n)=>{calls.push(n);throw failure;}});
  assert.equal(unavailable.success,0);assert.deepEqual(calls,[7]);
 }
 for(const recent of [revised,otherSource,otherVersion,noOverlap]){
  calls.length=0;
  const item=(await refresh(recent)).items[0];
  assert.deepEqual(calls,[7,120]);
  assert.equal(item.incremental,undefined);
  assert.equal(item.kline,full);
 }
});

test('complete memory does not hide a longer or later disk receipt, conflicts stay isolated',async()=>{
 const code='000001',short=snapshot(code),long=snapshot(code,140);
 let reads=0;
 const run=async (...sources)=>(await refreshHistorical({codes:[code],now,isOpen,adapt:adaptCachedKline,
  readCached:()=>sources,fetchKline:()=>{reads++;}})).items[0];
 assert.equal((await run(short,long)).kline,long);
 assert.equal((await run(long,short)).kline,long);
 const newer={...long,receivedAt:long.receivedAt+1};
 assert.equal((await run(short,newer)).kline,newer);
 const conflict=structuredClone(long);
 conflict.rows.at(-1).close=10.2;
 assert.equal((await run(short,conflict)).cacheConflict,true);
 assert.equal((await run(conflict,short)).cacheConflict,true);
 assert.equal((await run(short,{...long,adjustmentVersion:"other"})).cacheConflict,true);
 assert.equal((await run(short,{...long,code:'000002'})).kline,short);
 assert.equal(reads,0);
});

test('only a reported closing print can be checked against an independent raw archive',()=>{
 const {compareOriginalClose}=require('../src/strategy/historical-refresh');
 const row={date:lastClosed,open:10,close:10,high:11,low:9,reportedVolumeShares:10001,sourceKind:'ths-realhead-close'};
 const k={symbol:'000001',src:'ths',sessionClose:{kind:row.sourceKind},rows:[row]};
 const meta={originalArchive:true,priceBasis:'unadjusted',volumeUnit:'shares',provider:'sina',observationHash:'a',receivedAt:now};
 const last={...row,complete:true,provider:'sina',volume:10001};
 const record={rows:[last],readMeta:{snapshot:meta},researchOnly:true,canTrade:false,canNotify:false,observationHash:'a'};
 assert.equal(compareOriginalClose(k,record).matched,true);
 assert.equal(compareOriginalClose(k,null),null);
 assert.equal(compareOriginalClose({...k,sessionClose:null},record),null);
 assert.equal(compareOriginalClose(k,{...record,observationHash:'b'}),null);
 assert.equal(compareOriginalClose(k,{...record,rows:[{...last,date:'2026-12-16'}]}),null);
 assert.equal(compareOriginalClose(k,{...record,rows:[{...last,volume:10000}]}).matched,false);
 assert.equal(compareOriginalClose(k,{...record,rows:[{...last,close:10.01}]}).matched,false);
});

test('same receipt cannot change first observations or trading status on refresh or gap fill',async()=>{
 const code='000001';
 for(const end of [lastClosed,'2026-12-16']){
  const original=snapshot(code,120,end);
  let calls=0;
  const run=async sources=>(await refreshHistorical({codes:[code],now,isOpen,adapt:adaptCachedKline,
   readCached:()=>sources,fetchKline:async()=>{calls++;return null;}})).items[0];
  for(const change of [{firstObservedAt:original.receivedAt},{tradable:false},{priceKnownAt:original.receivedAt}]){
   const changed=snapshot(code,140,end);
   Object.assign(changed.rows.at(-3),change);
   for(const pair of [[original,changed],[changed,original]]){
    const result=await run(pair);
    assert.equal(result.cacheConflict,true);
    assert.deepEqual(result.attempts,[]);
   }
  }
  assert.equal(calls,0);
 }
});
