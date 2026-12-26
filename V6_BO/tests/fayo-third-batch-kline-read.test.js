'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const i=src.indexOf('async function klineRows(code) {'),fn=src.slice(i,src.indexOf('\n}\n',i)+2);
const now=Date.parse('2026-11-26T15:30:00+08:00');
const bar=date=>({date,open:10,high:11,low:9,close:10,volume:100});
const data=(date,receivedAt=now,meta={})=>({src:'tx',adjust:'qfq',receivedAt,rows:[bar(date)],...meta});
function make(memory,disk,fresh){
 const S={klines:new Map(memory?[['000001',memory]]:[])},at=new Map([['000001',now]]),gate=new Map(),meta=new Map(),writes=[],requests=[];
 const Clock=class extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}};
 const f=new Function('S','_klineAt','_klineFreshGate','_klineReadMeta','latestTradeDate','klineLastDate','isMarketOpenNow','KLINE_INTRADAY_TTL','KLINE_CACHE','path','fs','em','_klineWriteErr','klineSet','Date','require',fn+';return klineRows;')(
  S,at,gate,meta,()=> '2026-11-26',rows=>rows?.at(-1)?.date||'',()=>false,1000,'/fixture',path,
  {readFileSync(){if(!disk)throw Error('no disk');return JSON.stringify(disk);},statSync(){return {mtimeMs:now};},writeFileSync(p,v){writes.push(JSON.parse(v));}},
  {async fetchKline(code,days){requests.push(days);return typeof fresh==='function'?fresh(S.klines,code,value=>{disk=value;}):fresh;}},
  ()=>{},(code,k)=>S.klines.set(code,k),Clock,require('node:module').createRequire(path.resolve(__dirname,'../server.js')));
 return {read:(...args)=>f('000001',...args),meta,writes,requests,memory:S.klines};
}
test('touching an intraday cache after close cannot suppress an actual refresh',async()=>{
 const unfinished=data('2026-11-26',now-3600000),settled={...data('2026-11-26'),rows:[{...bar('2026-11-26'),close:10.5}]};
 const x=make(unfinished,unfinished,settled);assert.equal((await x.read())[0].close,10.5);
 assert.equal(x.meta.get('000001').cacheLayer,'source');assert.equal(x.writes.length,1);
});

function sessions(count){
 const rows=[];
 for(let day=Date.parse('2026-11-26');rows.length<count;day-=86400000){
  const date=new Date(day);
  if(date.getUTCDay()>0&&date.getUTCDay()<6)rows.unshift(bar(date.toISOString().slice(0,10)));
 }
 return rows;
}

test('a fallback above the requested count cannot replace a wider K-line receipt',async()=>{
 const rows=sessions(122),retained=data('2026-11-25',now-86400000,{rows:rows.slice(0,-1)});
 const fresh=data('2026-11-26',now,{rows:rows.slice(-96),fallback:true,
  coverage:{requested:95,observed:96,complete:false}});
 for(const [memory,disk,minimum] of [[retained,null,60],[null,retained,60],[fresh,retained,100]]){
  const x=make(memory,disk,fresh);
  const receipt={};
  const result=await x.read(minimum,{receipt});
  assert.equal(result.length,96);
  assert.equal(receipt.meta.cacheLayer,'partial-source');
  assert.equal(receipt.meta.snapshot.receivedAt,now);
  assert.deepEqual(x.requests,[121]);
  assert.equal(x.writes.length,0);
  assert.equal(x.memory.get('000001'),memory??undefined);
  const next={};
  const again=await x.read(minimum,{receipt:next});
  assert.equal(again.at(-1).date,fresh.rows.at(-1).date);
  assert.equal(next.meta.snapshot.receivedAt,fresh.receivedAt);
  assert.equal(again.length,96);
  assert.deepEqual(x.requests,[121], 'the existing cooldown prevents another provider request');
  if(memory!==fresh){
   const original={};
   const history=await x.read(121,{cacheOnly:true,retainDated:true,receipt:original});
   assert.deepEqual(history.map(row=>row.date),retained.rows.map(row=>row.date));
   assert.equal(original.meta.snapshot.receivedAt,retained.receivedAt);
  }
 }
});

test('a narrower refresh also preserves wider memory or disk installed during the provider call',async()=>{
 const rows=sessions(122),retained=data('2026-11-25',now-86400000,{rows:rows.slice(0,-1)});
 const fresh=data('2026-11-26',now,{src:'ths',rows:rows.slice(-96)});
 for(const layer of ['memory','disk']){
  const x=make(null,null,(memory,code,setDisk)=>{
   if(layer==='memory')memory.set(code,retained);
   else setDisk(retained);
   return fresh;
  });
  const receipt={};
  assert.equal((await x.read(60,{receipt})).length,96);
  assert.equal(receipt.meta.cacheLayer,'partial-source');
  assert.equal(receipt.meta.snapshot.src,'ths');
  assert.equal((await x.read(121,{cacheOnly:true,retainDated:true})).length,121);
  assert.equal(x.writes.length,0);
 }
});

test('a wide refresh can replace the prior receipt without splicing rows',async()=>{
 const rows=sessions(122),retained=data('2026-11-25',now-86400000,{rows:rows.slice(0,-1)});
 const fresh=data('2026-11-26',now,{rows,coverage:{requested:121,observed:122,complete:true}});
 const x=make(null,retained,fresh),receipt={};
 assert.equal((await x.read(60,{receipt})).length,122);
 assert.equal(receipt.meta.cacheLayer,'source');
 assert.deepEqual(x.requests,[121]);
 assert.deepEqual(x.writes,[fresh]);
});

test('selected-pool refresh keeps wider K-line history installed before and during the call',async()=>{
 const {dailyKlineCoversMore,poolDailySnapshot}=require('../src/core/kline-source-continuity');
 const start=src.indexOf('async code => {',src.indexOf("await trace.async('market.history'"));
 const callback=src.slice(start,src.indexOf('\n  }, 20);',start)+4);
 const rows=sessions(122),retained=data('2026-11-25',now-86400000,{code:'000001',rows:rows.slice(0,-1)});
 const response=data('2026-11-26',now,{code:'000001',rows:rows.slice(-96),fallback:true,
  coverage:{requested:95,observed:96,complete:false}});
 for(const concurrent of [false,true]){
  let disk=concurrent?null:retained;
  const requests=[],writes=[],memory=new Map(),Clock=class extends Date{static now(){return now;}};
  const read=new Function('dailyKlineCoversMore','poolDailySnapshot','scanIsCurrent','S','_poolT0','_poolBudget','tradeKey','todayDash','path',
   'fs','KLINE_CACHE','Date','em','klineSet','_klineWriteErr','let kdone=0,kHit=0,kStale=0;return '+callback)(
   dailyKlineCoversMore,poolDailySnapshot,()=>true,{klines:memory},now,1000,'2026-11-26','2026-11-26',path,
   {existsSync:()=>!!disk,statSync:()=>({mtime:new Date(now)}),readFileSync(){return JSON.stringify(disk);},
    writeFileSync(_file,text){writes.push(text);}},'/fixture',Clock,
   {async fetchKline(_code,count){requests.push(count);disk=retained;return response;}},(code,k)=>memory.set(code,k),()=>{});
  assert.deepEqual(await read('000001'),retained);
  assert.deepEqual(memory.get('000001'),retained);
  assert.deepEqual(requests,[concurrent?95:121]);
  assert.deepEqual(writes,[]);
 }
});
test('future, duplicate and wrong-period series cannot replace the last valid history',async()=>{
 const old=data('2026-11-25',now-86400000);
 for(const invalid of [data('2026-11-27'),data('2026-11-26',now,{frequency:'5m'}),data('2026-11-26',now,{adjust:'hfq'}),data('2026-11-26',now,{rows:[bar('2026-11-26'),bar('2026-11-26')]})]){
  const x=make(old,null,invalid);assert.equal((await x.read()).at(-1).date,'2026-11-25');assert.equal(x.writes.length,0);
 }
});

test('legacy TX/THS caches derive changes without rewriting the observation or timestamps',async()=>{
 for(const src of ['tx','ths']){
  const old=data('2026-11-26',now,{src,rows:[bar('2026-11-25'),{...bar('2026-11-26'),close:11,pct:0,chg:0,amp:0}]});
  const before=structuredClone(old);
  for(const x of [make(old,null,null),make(null,old,null)]){
   const [first,last]=await x.read();
   assert.deepEqual([first.pct,last.pct,last.chg,last.amp],[null,10,1,20]);
   assert.equal(x.meta.get('000001').snapshot.receivedAt,now);
   assert.equal(x.writes.length,0);
   assert.deepEqual(old,before);
  }
 }
});
