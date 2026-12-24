'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {createDrawerMinutes}=require('../src/research/drawer-minutes');
const {createShortlineQuoteFallback}=require('../src/research/shortline-quote-fallback');
const day='2026-11-20',code='600000',now=Date.parse(day+'T16:00:00+08:00');
const bar=(patch={})=>({date:day+' 09:35',code,role:'stock',period:'5m',source:'V6/eastmoney',priceBasis:'unadjusted',volumeUnit:'shares',secid:'1.'+code,open:10,high:11,low:9,close:10,volume:100,amount:1000,knownAt:now,availableAt:day+' 16:00',...patch});
const drawer=(packet,clock=()=>now)=>createDrawerMinutes({clock,reader:{readIntraday:async()=>packet}});
test('mutating the returned cache object cannot alter later observations',async()=>{const read=drawer({bars:[bar()]});const a=await read(code,day);a.minuteBars[0].close=99;a.minuteBars.push(bar({date:day+' 09:40'}));const b=await read(code,day);assert.equal(b.minuteBars.length,1);assert.equal(b.minuteBars[0].close,10);});
test('reader cannot mutate the retained cache input',async()=>{const row=bar(),read=drawer({bars:[row]});await read(code,day);row.close=99;assert.equal((await read(code,day)).minuteBars[0].close,10);});
test('numeric security must not dispatch a source request',async()=>{let calls=0;const read=createDrawerMinutes({clock:()=>now,reader:{readIntraday:async()=>{calls++;return {bars:[]};}}});assert.equal((await read(600000,day)).status,'no-closed-session');assert.equal(calls,0);});
test('throwing clock fails closed without source request',async()=>{let calls=0;const read=createDrawerMinutes({clock:()=>{throw Error('clock');},reader:{readIntraday:async()=>{calls++;}}});assert.equal((await read(code,day)).status,'no-closed-session');assert.equal(calls,0);});
test('explicit packet identity period and adjustment contradictions block all rows',async()=>{for(const p of [{secid:'0.600000'},{priceBasis:'qfq'},{volumeUnit:'lots'},{receivedAt:now+1}])assert.equal((await drawer({bars:[bar()],...p})(code,day)).minuteBars.length,0);});
test('packet source and original receivedAt bind per-row evidence',async()=>{for(const p of [{src:'V6/tencent'},{receivedAt:now-1000}])assert.equal((await drawer({bars:[bar()],...p})(code,day)).minuteBars.length,0);});
test('malformed explicit OHLC, fractional shares and negative amount cannot display',async()=>{const rows=[bar({open:12}),bar({date:day+' 09:40',volume:0.5}),bar({date:day+' 09:45',amount:-1})];assert.equal((await drawer({bars:rows})(code,day)).minuteBars.length,0);});
test('availability cannot postdate its receipt or masquerade as an earlier minute',async()=>{for(const at of [day+' 16:01',day+' 15:58',day+' 16:60'])assert.equal((await drawer({bars:[bar({availableAt:at})]})(code,day)).minuteBars.length,0);});
test('legacy close-only display and true distinct periods remain supported',async()=>{const rows=[{code,role:'stock',date:day+' 09:31',period:'1m',source:'legacy',knownAt:now,close:10},bar()];const r=await drawer({bars:rows})(code,day);assert.equal(r.minuteBars.length,2);assert.equal(r.minuteBars[0].period,'1m');assert.equal(r.minuteBars[1].period,'5m');});
function series(step=1,qty='10'){const rows=[];for(const start of [570,780])for(let m=start+step;m<=start+120;m+=step)rows.push([day+' '+String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0'),'10','10','11','9',qty,String(Number(qty)*1000)]);return rows;}
const em=rows=>({rc:0,data:{name:'Stock',code,market:1,trends:rows.map(x=>x.join(','))}});
const raw=x=>Buffer.from(JSON.stringify(x));
const stock={secid:'1.'+code,day};
test('partial HTTP response cannot generate minutes',async()=>{const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>({status:206,raw:raw(em(series()))})});assert.equal((await api.readIntraday(stock)).bars.length,0);});
test('explicit redirected response and non-UTF8 raw body remain rejected',async()=>{const text=JSON.stringify({...em(series()),extra:'TOKEN'}).split('TOKEN'),bad=Buffer.concat([Buffer.from(text[0]),Buffer.from([255]),Buffer.from(text[1])]);for(const response of [{status:200,redirected:true,raw:raw(em(series()))},{status:200,raw:bad}]){const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>response});assert.equal((await api.readIntraday(stock)).bars.length,0);}});
test('decimal lot conversion preserves exact whole shares',async()=>{const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>({status:200,raw:raw(em(series(1,'0.29')))})});const r=await api.readIntraday(stock);assert.equal(r.bars.length,240);assert.equal(r.bars[0].volume,29);});
test('noninteger shares cannot become a valid minute',async()=>{const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>({status:200,raw:raw(em(series(1,'0.001')))})});assert.equal((await api.readIntraday(stock)).bars.length,0);});
test('observed rollback aborts remaining fallback attempts',async()=>{let calls=0,at=now;const api=createShortlineQuoteFallback({clock:()=>at,request:async()=>{calls++;at=now-1;return {status:200,raw:raw(em(series()))};}});assert.equal((await api.readIntraday(stock)).bars.length,0);assert.equal(calls,1);});
test('same-day unfinished reference cannot certify collected minutes',async()=>{const reference={date:day,code,name:'Stock',priceBasis:'unadjusted',source:'V6/eastmoney',knownAt:Date.parse(day+'T15:05:00+08:00'),open:10,high:11,low:9,close:10};const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>({status:200,raw:raw(em(series()))})});assert.equal((await api.readIntraday({...stock,reference})).bars.length,0);});
test('valid original 1-minute sequence remains independent of 5-minute fallback',async()=>{const api=createShortlineQuoteFallback({clock:()=>now,request:async()=>({status:200,raw:raw(em(series()))})});const r=await api.readIntraday(stock);assert.equal(r.period,'1m');assert.equal(r.bars.length,240);assert.equal(r.bars[0].priceBasis,'unadjusted');assert.equal(r.bars[0].knownAt,now);});

test('minute drawer checks the trading calendar before both supplier dispatch and cache reuse',async()=>{
 let calls=0,open=true;
 const read=createDrawerMinutes({clock:()=>now,session:date=>{
  if(date==='2026-11-18')throw Error('unknown calendar');
  return date===day&&open;
 },reader:{readIntraday:async()=>{calls++;return {bars:[bar()]};}}});
 for(const d of ['2026-11-15','2026-10-01','2026-11-18'])
  assert.equal((await read(code,d)).status,'no-closed-session');
 assert.equal(calls,0);
 assert.equal((await read(code,day)).status,'observed');
 open=false;
 assert.equal((await read(code,day)).status,'no-closed-session');
 assert.equal(calls,1);
});
test('rejected and conflicting minutes do not masquerade as a confirmed empty series',async()=>{
 for(const packet of [{},{bars:[bar({code:'600001'})]},{bars:[bar(),bar({close:10.5})]}]){
  const result=await drawer(packet)(code,day);
  assert.equal(result.status,'unavailable');assert.deepEqual(result.minuteBars,[]);
 }
 assert.equal((await drawer({bars:[]})(code,day)).status,'empty');
});
test('minute receipts are shared only while their independent close reference is unchanged',async()=>{
 let reference={code,date:day,close:10,knownAt:now},calls=0;
 const read=createDrawerMinutes({clock:()=>now,referenceOf:()=>reference,reader:{
  async readIntraday(input){
   assert.deepEqual(input.reference,reference);
   calls++;
   return {bars:reference?[bar()]:[]};
  }
 }});
 await Promise.all([read(code,day),read(code,day)]);
 assert.equal(calls,1);
 reference={...reference,knownAt:now-1};
 await read(code,day);
 assert.equal(calls,2);
 reference=undefined;
 assert.equal((await read(code,day)).minuteBars.length,0);
 assert.equal(calls,3);
});

test('a complete minute archive survives restart, but damaged files and corrected references are isolated',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const archiveRoot=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'minute-restart-'));
 t.after(()=>fs.rmSync(archiveRoot,{recursive:true,force:true}));
 let calls=0,reference={code,date:day,source:'tencent',knownAt:now,priceBasis:'unadjusted',open:10,high:11,low:9,close:10};
 const bars=series(5).map(([date])=>bar({date,source:'V6/sina',rawHash:'a'.repeat(64)}));
 const read=()=>createDrawerMinutes({archiveRoot,clock:()=>now,referenceOf:()=>reference,
  reader:{async readIntraday(){calls++;return {bars,period:'5m'};}}})(code,day);
 assert.equal((await read()).archiveStatus,'stored');
 assert.equal((await read()).archiveStatus,'restored');
 const original=reference;
 for(reference of [undefined,{...original,retracted:true},{...original,open:9.9}]){
  assert.equal((await read()).status,'unavailable');
 }
 reference=original;
 const file=path.join(archiveRoot,'minutes-v1',day,'stock-'+code+'-5m.json.gz');
 fs.writeFileSync(file,'broken');
 assert.equal((await read()).status,'unavailable');
 assert.equal(fs.readFileSync(file,'utf8'),'broken');
 assert.equal(calls,1);
});

test('partial or mixed minutes do not become durable and cannot recreate a removed volume',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const archiveRoot=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'minute-incomplete-'));
 t.after(()=>fs.rmSync(archiveRoot,{recursive:true,force:true}));
 const bars=series(1).map(([date])=>bar({date,period:'1m',rawHash:'b'.repeat(64)}));
 const read=rows=>createDrawerMinutes({archiveRoot,clock:()=>now,
  reader:{async readIntraday(){return {bars:rows,period:'1m'};}}})(code,day);
 for(const rows of [bars.slice(1),[...bars.slice(1),{...bars[0],rawHash:'c'.repeat(64)}]]){
  assert.equal((await read(rows)).archiveStatus,'memory-only');
  assert.deepEqual(fs.readdirSync(archiveRoot),[]);
 }
 fs.chmodSync(archiveRoot,0o755);
 assert.equal((await read(bars)).archiveStatus,'memory-only');
 assert.deepEqual(fs.readdirSync(archiveRoot),[]);
 fs.rmdirSync(archiveRoot);
 assert.equal((await read(bars)).archiveStatus,'memory-only');
 assert.equal(fs.existsSync(archiveRoot),false);
});
