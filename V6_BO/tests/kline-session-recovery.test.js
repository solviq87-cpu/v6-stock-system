'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const source=fs.readFileSync(process.env.V6_TEST_KLINE_BASELINE_PATH||require.resolve('../server.js'),'utf8');
function fn(name){let a=source.indexOf('function '+name+'(');assert.ok(a>=0,name);if(source.slice(a-6,a)==='async ')a-=6;return source.slice(a,source.indexOf('\n}\n',a)+2);}
const at=text=>Date.parse(text+'+08:00'),bar=date=>({date,open:10,high:11,low:9,close:10,volume:100});
function harness(start){
 let clock=at(start),calls=0,failed=false;
 class Clock extends Date{constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}}
 const stock={src:'tx',adjust:'qfq',receivedAt:at('2026-12-10T15:30:00'),rows:[bar('2026-12-10')]};
 const c=vm.createContext({Date:Clock,path,console,S:{klines:new Map([['000001',stock]])},_klineAt:new Map([['000001',stock.receivedAt]]),
 _klineFreshGate:new Map(),_klineReadMeta:new Map(),KLINE_CACHE:'/fixture',KLINE_INTRADAY_TTL:300000,
 latestTradeDate:()=>new Date(clock+28800000).toISOString().slice(0,10),klineLastDate:rows=>rows?.at(-1)?.date||'',
 isTradeDay:date=>![0,6].includes(date.getUTCDay())&&date.toISOString().slice(0,10)!=='2026-12-10',
 isMarketOpenNow:()=>{const d=new Date(clock+28800000),m=d.getUTCHours()*60+d.getUTCMinutes();return m>=570&&m<=690||m>=780&&m<=910;},
 fs:{readFileSync(){throw Error('no disk');},writeFileSync(){}},_klineWriteErr(){},
 em:{fetchKline:async()=>{calls++;if(failed)throw Error('isolated unavailable');const day=new Date(clock+28800000).toISOString().slice(0,10);return {src:'tx',adjust:'qfq',receivedAt:clock,rows:[bar(day)]};}},
 klineSet:(code,k)=>c.S.klines.set(code,k)});
 vm.runInContext(fn('prevTradeDay')+'\n'+fn('klineRows'),c);
 return {c,read:()=>c.klineRows('000001'),at:text=>{clock=at(text);},fail:value=>{failed=value;},calls:()=>calls};
}
test('pre-open daily reads use the previous actual trading session and do not query a not-yet-formed current bar',async()=>{
 const h=harness('2026-12-11T09:20:00');
 // A calendar-declared holiday is skipped, rather than assuming yesterday.
 h.c.S.klines.set('000001',{src:'tx',adjust:'qfq',receivedAt:at('2026-12-09T15:30:00'),rows:[bar('2026-12-09')]});
 const rows=await h.read();assert.equal(rows[0].date,'2026-12-09');assert.equal(h.calls(),0);
 assert.equal(h.c._klineReadMeta.get('000001').targetDate,'2026-12-09');
 h.at('2026-12-11T09:30:00');const current=await h.read();assert.equal(current.at(-1).date,'2026-12-11');assert.equal(h.calls(),1);
});
test('an intraday source failure retries after the existing bounded TTL instead of locking K-lines until close',async()=>{
 const h=harness('2026-12-11T10:00:00');h.fail(true);assert.equal((await h.read())[0].date,'2026-12-10');assert.equal(h.calls(),1);
 h.fail(false);h.at('2026-12-11T10:04:59');await h.read();assert.equal(h.calls(),1);
 h.at('2026-12-11T10:05:00');assert.equal((await h.read())[0].date,'2026-12-11');assert.equal(h.calls(),2);
 assert.equal(h.c._klineFreshGate.has('000001'),false);
});
test('lunch and reversed clocks do not bypass backoff and source outages never fabricate a current bar',async()=>{
 const h=harness('2026-12-11T11:30:00');h.fail(true);await h.read();
 h.at('2026-12-11T12:30:00');assert.equal((await h.read())[0].date,'2026-12-10');assert.equal(h.calls(),1);
 h.at('2026-12-11T11:29:00');await h.read();assert.equal(h.calls(),1);
 h.at('2026-12-11T13:00:00');assert.equal((await h.read())[0].date,'2026-12-10');assert.equal(h.calls(),2);
 assert.equal(h.c._klineReadMeta.get('000001').cacheLayer,'held-after-source-failure');
});

test('a weekend already resolved to the latest real session never skips back an extra trading day',async()=>{
 const h=harness('2026-12-13T08:00:00');h.c.latestTradeDate=()=> '2026-12-11';
 h.c.S.klines.set('000001',{src:'tx',adjust:'qfq',receivedAt:at('2026-12-11T15:30:00'),rows:[bar('2026-12-11')]});
 assert.equal((await h.read())[0].date,'2026-12-11');assert.equal(h.calls(),0);
 assert.equal(h.c._klineReadMeta.get('000001').targetDate,'2026-12-11');
});

test('expired memory and disk copies cannot bypass the original intraday TTL and hide a fresh source bar',async()=>{
 const h=harness('2026-12-11T10:00:00'),old={src:'tx',adjust:'qfq',receivedAt:at('2026-12-11T09:30:00'),rows:[{...bar('2026-12-11'),close:9}]};
 h.c.S.klines.set('000001',old);h.c.fs.readFileSync=()=>JSON.stringify(old);
 const rows=await h.read();assert.equal(h.calls(),1);assert.equal(rows[0].close,10);
 assert.equal(h.c._klineReadMeta.get('000001').cacheLayer,'source');
});

function replicaHarness(){
 const h=harness('2026-12-12T12:00:00'),{c}=h;
 const code='000001',day='2026-12-11',receivedAt=at(day+'T15:30:00');
 const rows=Array.from({length:130},(_,i)=>new Date(Date.parse(day)-(129-i)*86400000))
  .filter(date=>![0,6].includes(date.getUTCDay())).map(date=>({...bar(date.toISOString().slice(0,10)),volumeUnit:'lots'}));
 const snapshot={code,src:'tx',adjust:'qfq',receivedAt,rows};
 const dq={source:'tx',mode:'historical-bars',securityIdentity:'matched',priceBasis:'qfq',frequency:'1d',
  tradeDate:day,receivedAt,quoteAt:null,learningEligible:true,dailyBarFinalityUsable:true,
  amountUnit:'CNY',amountMethod:'close-times-volume-estimate'};
 const remote={ok:true,code,period:'day',priceBasis:'qfq',n:rows.length,asOf:day,rows,dataQuality:dq};
 let calls=0,stored=null,reply=remote,writeOK=true;
 const flights=new Map();
 c.latestTradeDate=()=>day;
 c.isTradeDay=date=>![0,6].includes(date.getDay());
 c.S.config={syncUpstream:{enabled:true,url:'isolated',token:'fixture'}};
 c.S.klines.clear();
 c.require=require('node:module').createRequire(require.resolve('../server.js'));
 c.isReplica=()=>true;
 c.setTimeout=setTimeout;c.clearTimeout=clearTimeout;
 c.em.dedup=(key,read)=>{
  if(!flights.has(key))flights.set(key,Promise.resolve().then(read).finally(()=>flights.delete(key)));
  return flights.get(key);
 };
 c._syncGet=async()=>{calls++;return reply;};
 c._syncLog=()=>{};c.stockNameOf=()=>'';
 c.fs.existsSync=()=>true;
 c.fs.readFileSync=()=>{if(stored)return JSON.stringify(stored);throw Error('no disk');};
 c.fs.statSync=()=>({mtimeMs:c.Date.now()});
 c.atomicWrite=(_path,bytes)=>{if(!writeOK)return false;stored=JSON.parse(bytes);return true;};
 const syncState=source.slice(source.indexOf('const _pullKline ='),source.indexOf('async function pullKlineDownstream('));
 vm.runInContext(syncState+['measureSession','detailWithin','detailBars','pullKlineDownstream'].map(fn).join('\n'),c);
 return {h,c,code,snapshot,remote,request:()=>c.detailBars(code),pull:()=>c.pullKlineDownstream(code),
  remoteCalls:()=>calls,stored:()=>stored,setDisk:value=>{stored=value;},setReply:value=>{reply=value;},failWrite:()=>{writeOK=false;}};
}

test('replica stock detail serves a qualified disk receipt without pulling the upstream replica or provider',async()=>{
 const f=replicaHarness();f.setDisk(f.snapshot);
 const results=await Promise.all([f.request(),f.request()]);
 for(const result of results){
  assert.equal(result.meta.cacheLayer,'disk');
  assert.equal(result.history.receivedAt,f.snapshot.receivedAt);
 }
 assert.equal(f.remoteCalls(),0);assert.equal(f.h.calls(),0);
});

test('a replica cache miss shares one upstream request and keeps the market receipt on subsequent reads',async()=>{
 const f=replicaHarness();
 const results=await Promise.all([f.request(),f.request()]);
 for(const result of [...results,await f.request()]){
  assert.equal(result.meta.cacheLayer,'memory');
  assert.equal(result.history.code,f.code);
  assert.equal(result.history.receivedAt,f.snapshot.receivedAt);
  assert.equal(result.history.adjust,'qfq');
  assert.equal(result.history.src,'tx');
  assert.equal(result.history.rows[0].volumeUnit,'lots');
 }
 assert.equal(f.stored().receivedAt,f.snapshot.receivedAt);
 assert.equal(f.remoteCalls(),1);assert.equal(f.h.calls(),0);
});

test('replica pulls cannot write missing, future, unfinalized or wrong-stock receipts',async()=>{
 for(const invalidate of [
  r=>{r.dataQuality.receivedAt=null;},r=>{r.dataQuality.receivedAt=at('2026-12-12T12:00:01');},
  r=>{r.dataQuality.receivedAt=at('2026-12-11T15:09:59');},r=>{r.code='000002';},
  r=>{r.rows[0].code='000002';},r=>{r.dataQuality.securityIdentity='missing';},
  r=>{r.rows[0].knownAt=r.dataQuality.receivedAt+1;},
  r=>{r.dataQuality.code='600000';},r=>{r.withdrawn=true;},r=>{r.dataQuality.sourceConflict=true;},
  r=>{r.adjust='hfq';},r=>{r.dataQuality.retrievedAt=r.dataQuality.receivedAt+1;}
 ]){
  const f=replicaHarness(),reply=structuredClone(f.remote);invalidate(reply);f.setReply(reply);
  await f.pull();
  assert.equal(f.stored(),null);assert.equal(f.c.S.klines.has(f.code),false);
 }
});

test('replica pulls preserve a newer or longer disk receipt and avoid a memory-only publish on write failure',async()=>{
 for(const prior of [
  f=>({...f.snapshot,receivedAt:f.snapshot.receivedAt+1}),
  f=>({...f.snapshot,rows:[{...f.snapshot.rows[0],date:'2026-01-05'},...f.snapshot.rows]})
 ]){
  const f=replicaHarness(),stored=prior(f);f.setDisk(stored);
  await f.pull();
  assert.equal(f.stored(),stored);assert.equal(f.c.S.klines.has(f.code),false);
 }
 const f=replicaHarness();f.failWrite();await f.pull();
 assert.equal(f.stored(),null);assert.equal(f.c.S.klines.has(f.code),false);
});

test('a longer withdrawn receipt in memory and on disk cannot block a usable replica refresh',async()=>{
 for(const withdraw of [snapshot=>{snapshot.withdrawn=true;},snapshot=>{snapshot.rows[0].withdrawn=true;}]){
  const f=replicaHarness(),old=structuredClone(f.snapshot);
  old.rows.unshift({...old.rows[0],date:'2026-01-05'});withdraw(old);
  f.c.S.klines.set(f.code,old);f.setDisk(old);
  const result=await f.request();
  assert.equal(f.stored().rows.length,f.snapshot.rows.length);
  assert.equal(result.history.withdrawn,undefined);
  assert.ok(result.rows.every(row=>!row.withdrawn));
  assert.equal(f.remoteCalls(),1);assert.equal(f.h.calls(),0);
 }
});

test('a rejected replica receipt cools down for 15 seconds and success keeps the original 120 seconds',async()=>{
 const f=replicaHarness();f.h.fail(true);
 f.setReply({...f.remote,withdrawn:true});
 await f.request();await f.request();
 f.h.at('2026-12-12T12:00:14.999');
 await f.request();assert.equal(f.remoteCalls(),1);assert.equal(f.stored(),null);
 f.setReply(f.remote);f.h.at('2026-12-12T12:00:15');
 await f.request();assert.equal(f.remoteCalls(),2);
 assert.equal(f.stored().receivedAt,f.snapshot.receivedAt);
 f.h.at('2026-12-12T12:02:14.999');await f.pull();assert.equal(f.remoteCalls(),2);
 f.h.at('2026-12-12T12:02:15');await f.pull();assert.equal(f.remoteCalls(),3);
});

test('replica persistence rejects a peer receipt that labels a calendar closure as usable',async()=>{
 for(const knownClosure of ['2026-12-05','2026-12-10']){
  const f=replicaHarness(),remote=structuredClone(f.remote),isTradeDay=f.c.isTradeDay;
  const closedAt=Date.parse(knownClosure+'T12:00:00');
  f.c.isTradeDay=date=>isTradeDay(date)&&date.getTime()!==closedAt;
  if(knownClosure==='2026-12-05'){
   remote.rows.push({...remote.rows.at(-1),date:knownClosure});remote.rows.sort((a,b)=>a.date.localeCompare(b.date));
   remote.n=remote.rows.length;
  }
  f.setReply(remote);await f.pull();
  assert.equal(f.stored(),null);assert.equal(f.c.S.klines.has(f.code),false);
 }
});

test('an exclusive earlier cursor reuses a qualified historical prefix without refreshing the current day',async()=>{
 const f=replicaHarness();f.setDisk(f.snapshot);
 f.h.at('2026-12-14T10:00:00');f.c.latestTradeDate=()=> '2026-12-14';
 const cursor=f.snapshot.rows[25].date.replaceAll('-','');
 const page=await f.c.detailBars(f.code,cursor);
 assert.equal(page.meta.cacheLayer,'retained-during-refresh');
 assert.equal(page.history.receivedAt,f.snapshot.receivedAt);
 assert.equal(f.remoteCalls(),0);assert.equal(f.h.calls(),0);
 // A cursor beyond the cached coverage must not suppress the normal path.
 await f.c.detailBars(f.code,'20261215');assert.equal(f.remoteCalls(),1);
});
