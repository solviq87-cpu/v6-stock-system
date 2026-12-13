'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {assessTradeCalendar,assessCalendarAlignment,assertCalendarAlignment,
 MAX_STOCKS_PER_BUNDLE}=require('../src/core/pit-calendar-alignment');
const {normalizeBaoStockBundle}=require('../src/core/baostock-eod-research-bridge');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runOnce}=require('../scripts/baostock-eod-research');

// Deterministic synthetic weekday calendar (labelled synthetic; alignment
// semantics only, never a real trade-calendar or roster claim).
function weekdays(n,start='2026-01-05'){
 const out=[];let day=Date.parse(start+'T00:00:00Z');
 while(out.length<n){const d=new Date(day);
  if(d.getUTCDay()!==0&&d.getUTCDay()!==6)out.push(d.toISOString().slice(0,10));
  day+=86400000;}
 return out;
}
const cal=weekdays(50);
const stock=(code,rowDates)=>({code,rowDates});

test('aligned bundle: explicit report, equal length, no full-market claim',()=>{
 const r=assessCalendarAlignment({tradeDates:cal,stocks:[
  stock('sh.600001',[...cal]),stock('sz.000001',[...cal])]});
 assert.equal(r.status,'aligned');
 assert.equal(r.certifiesFullMarket,false);
 assert.equal(r.maxStocksPerBundle,500);
 assert.equal(r.alignedStockCount,2);
 assert.equal(r.totalRows,100);assert.equal(r.expectedRows,100);
 assert.ok(r.stocks.every(s=>s.equalLength&&s.status==='aligned'));
 assert.match(r.fingerprint,/^[0-9a-f]{64}$/);
 assert.equal(assertCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',[...cal])]}).status,'aligned');
});

test('500 cap preserved exactly: 500 aligned, 501 rejected as cap (not alignment)',()=>{
 const mkUnique=n=>Array.from({length:n},(_,i)=>stock(
  'sh.'+String(600000+i),[...cal]));
 assert.equal(assessCalendarAlignment(
  {tradeDates:cal,stocks:mkUnique(500)}).status,'aligned');
 const over=assessCalendarAlignment({tradeDates:cal,stocks:mkUnique(501)});
 assert.equal(over.status,'misaligned');assert.equal(over.overStockCap,true);
 // Over-cap is rejected by count alone WITHOUT scanning rows (resource
 // bound); aligned count is therefore 0/unknown, never a scanned 501.
 assert.equal(over.alignedStockCount,0);assert.equal(over.scanTruncated,true);
 assert.equal(over.stocks.length,0);
 assert.throws(()=>assertCalendarAlignment(
  {tradeDates:cal,stocks:mkUnique(501)}),/超过现有上限500.*C\/DAT裁定/);
 assert.equal(MAX_STOCKS_PER_BUNDLE,500);
});

test('missing tail, extra tail and mid-series hole are distinguished',()=>{
 const short=assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',cal.slice(0,-3))]});
 assert.equal(short.stocks[0].status,'length-mismatch');
 assert.equal(short.stocks[0].missingCount,3);
 assert.equal(short.stocks[0].extraCount,0);
 const long=assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',[...cal,'2026-12-31'])]});
 assert.equal(long.stocks[0].extraCount,1);
 assert.equal(long.stocks[0].equalLength,false);
 // Same length but a hole shifted everything: first mismatch at the hole.
 const holed=[...cal];holed.splice(10,1);holed.push('2026-12-31');
 const hole=assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',holed)]});
 assert.equal(hole.stocks[0].equalLength,true);
 assert.equal(hole.stocks[0].status,'date-mismatch');
 assert.equal(hole.stocks[0].firstMismatchIndex,10);
 assert.equal(hole.stocks[0].mismatches[0].expectedDate,cal[10]);
 assert.throws(()=>assertCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',cal.slice(1))]}),/length-mismatch/);
});

test('identity conflicts: duplicate code, duplicate/invalid row date',()=>{
 const dup=assessCalendarAlignment({tradeDates:cal,stocks:[
  stock('sh.600001',[...cal]),stock('sh.600001',[...cal])]});
 assert.equal(dup.stocks[1].status,'duplicate-code');
 const rows=[...cal];rows[7]=rows[6];
 const dupDate=assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',rows)]});
 assert.equal(dupDate.stocks[0].status,'duplicate-row-date');
 assert.equal(dupDate.stocks[0].firstMismatchIndex,7);
 const bad=[...cal];bad[3]='2026-02-30';
 assert.equal(assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',bad)]}).stocks[0].status,'invalid-row-date');
 assert.equal(assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('600001',[...cal])]}).stocks[0].status,'invalid-code');
 assert.equal(assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',null)]}).stocks[0].status,'rows-not-array');
});

test('calendar defects: invalid, duplicate, out-of-order, length bounds',()=>{
 assert.equal(assessTradeCalendar(cal).ok,true);
 const inv=[...cal];inv[5]='2026-13-01';
 assert.equal(assessTradeCalendar(inv).issues[0].kind,'invalid-date');
 const dup=[...cal];dup[5]=dup[4];
 assert.ok(assessTradeCalendar(dup).issues
  .some(i=>i.kind==='duplicate-date'));
 const ooo=[...cal];[ooo[5],ooo[6]]=[ooo[6],ooo[5]];
 assert.ok(assessTradeCalendar(ooo).issues
  .some(i=>i.kind==='out-of-order'));
 assert.equal(assessTradeCalendar(cal.slice(0,31)).issues[0].kind,'too-short');
 assert.equal(assessTradeCalendar(weekdays(10001)).issues[0].kind,'too-long');
 assert.equal(assessTradeCalendar('nope').ok,false);
 assert.throws(()=>assertCalendarAlignment({tradeDates:dup,
  stocks:[stock('sh.600001',[...dup])]}),/交易日历无效/);
});

test('repeat execution is deterministic, input unmutated, report frozen/bounded',()=>{
 const input={tradeDates:[...cal],stocks:[
  stock('sh.600001',cal.slice(0,-1)),stock('sh.600002',[...cal])]};
 const before=JSON.stringify(input);
 const a=assessCalendarAlignment(input),b=assessCalendarAlignment(input);
 assert.equal(JSON.stringify(input),before);
 assert.deepEqual(a,b);assert.equal(a.fingerprint,b.fingerprint);
 assert.ok(Object.isFrozen(a)&&Object.isFrozen(a.stocks[0]));
 // Pathological bundle cannot produce unbounded diagnostics.
 const many=Array.from({length:500},(_,i)=>stock('sh.'+String(600000+i),
  cal.map(()=>'2020-01-01')));
 const r=assessCalendarAlignment({tradeDates:cal,stocks:many});
 const samples=r.stocks.reduce((n,s)=>n+s.mismatches.length,0);
 assert.ok(samples<=20,`samples=${samples}`);
 assert.equal(r.misalignedStockCount,500);
});

test('bridge wiring: aligned bundle carries report; hole and 501 fail closed',()=>{
 const dates=weekdays(50,'2026-09-01'),end=dates.at(-1);
 const at=t=>Date.parse(end+'T'+t+'+08:00');
 const mkBundle=codes=>({schemaVersion:1,
  mode:'baostock-eod-research-export-v1',source:'baostock',completed:true,
  datasetId:'pit-align-test',asOf:end,observedAt:at('16:05:00'),
  claimedProviderCertified:false,canTrade:false,
  calendar:{source:'baostock:query_trade_dates',errorCode:'0',complete:true,
   startDate:dates[0],endDate:end,observedAt:at('16:00:00'),
   tradeDates:[...dates]},
  stocks:codes.map(code=>({code,
   kline:{source:'baostock:query_history_k_data_plus',errorCode:'0',
    complete:true,frequency:'d',adjustflag:'3',startDate:dates[0],
    endDate:end,observedAt:at('16:02:00'),
    rows:dates.map(date=>({date,code,open:'10',high:'10.03',low:'9.97',
     close:'10',volume:'100',amount:'1000',adjustflag:'3',
     tradestatus:'1'}))},
   adjust:{source:'baostock:query_adjust_factor',errorCode:'0',
    complete:true,startDate:dates[0],endDate:end,
    observedAt:at('16:03:00'),rows:[]}}))});
 const ok=normalizeBaoStockBundle(
  mkBundle(['sh.600001','sz.000001']),{now:at('16:06:00')});
 assert.equal(ok.calendarAlignment.status,'aligned');
 assert.equal(ok.calendarAlignment.certifiesFullMarket,false);
 assert.equal(ok.status,'local-research-adapted-not-certified');
 const hole=mkBundle(['sh.600001']);
 hole.stocks[0].kline.rows.splice(10,1);
 assert.throws(()=>normalizeBaoStockBundle(hole,{now:at('16:06:00')}),
  /PIT日历对齐拒绝.*length-mismatch/);
 const over=mkBundle(Array.from({length:501},
  (_,i)=>'sh.'+String(600000+i)));
 assert.throws(()=>normalizeBaoStockBundle(over,{now:at('16:06:00')}),
  /超过现有上限500/);
});

test('small-scale performance: 500 stocks x 250 dates single pass',t=>{
 const dates=weekdays(250,'2025-01-06');
 const stocks=Array.from({length:500},(_,i)=>stock(
  'sh.'+String(600000+i),[...dates]));
 const t0=process.hrtime.bigint();
 const r=assessCalendarAlignment({tradeDates:dates,stocks});
 const ms=Number(process.hrtime.bigint()-t0)/1e6;
 assert.equal(r.status,'aligned');assert.equal(r.totalRows,125000);
 t.diagnostic(`align 500x250=${r.totalRows} rows in ${ms.toFixed(1)}ms `+
  `(${(ms/r.totalRows*1000).toFixed(2)}us/row) rss=`+
  `${(process.memoryUsage().rss/1048576).toFixed(1)}MiB`);
 assert.ok(ms<5000,`alignment unexpectedly slow: ${ms}ms`);
});

test('original entry consumption: script receipt carries alignment fingerprint',t=>{
 const dates=weekdays(50,'2026-09-01'),end=dates.at(-1);
 const at=x=>Date.parse(end+'T'+x+'+08:00');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-pit-align-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const src=path.join(dir,'bundle.json'),out=path.join(dir,'history.json');
 const code='sh.600001';
 fs.writeFileSync(src,JSON.stringify({schemaVersion:1,
  mode:'baostock-eod-research-export-v1',source:'baostock',completed:true,
  datasetId:'pit-align-consumer',asOf:end,observedAt:at('16:05:00'),
  claimedProviderCertified:false,canTrade:false,
  calendar:{source:'baostock:query_trade_dates',errorCode:'0',complete:true,
   startDate:dates[0],endDate:end,observedAt:at('16:00:00'),tradeDates:dates},
  stocks:[{code,kline:{source:'baostock:query_history_k_data_plus',
   errorCode:'0',complete:true,frequency:'d',adjustflag:'3',
   startDate:dates[0],endDate:end,observedAt:at('16:02:00'),
   rows:dates.map(date=>({date,code,open:'10',high:'10.03',low:'9.97',
    close:'10',volume:'100',amount:'1000',adjustflag:'3',tradestatus:'1'}))},
   adjust:{source:'baostock:query_adjust_factor',errorCode:'0',complete:true,
    startDate:dates[0],endDate:end,observedAt:at('16:03:00'),rows:[]}}]}));
 const first=runOnce({file:src,out,now:at('16:06:00')});
 assert.equal(first.calendarAlignment.status,'aligned');
 assert.equal(first.calendarAlignment.certifiesFullMarket,false);
 assert.match(first.calendarAlignment.fingerprint,/^[0-9a-f]{64}$/);
 const again=runOnce({file:src,out,now:at('16:06:00')});
 assert.equal(again.status,'unchanged');
 assert.equal(again.calendarAlignment.fingerprint,
  first.calendarAlignment.fingerprint);
 // History file format unchanged: downstream factor cycle reads it as before.
 const history=JSON.parse(fs.readFileSync(out,'utf8'));
 assert.equal(history.stocks[0].bars.length,dates.length);
 assert.equal(history.calendarAlignment,undefined);
});

test('resource bound: over-cap bundle rows are never scanned',()=>{
 let rowAccess=0;
 const stocks=Array.from({length:100000},(_,i)=>({code:'sh.'+String(600000+i),
  get rowDates(){rowAccess++;return [...cal];}}));
 const r=assessCalendarAlignment({tradeDates:cal,stocks});
 assert.equal(r.overStockCap,true);assert.equal(r.status,'misaligned');
 assert.equal(r.stockCount,100000);assert.equal(r.scanTruncated,true);
 assert.equal(rowAccess,0);
});
test('resource bound: over-long calendar and extra tail scan are truncated',()=>{
 const hugeCal=weekdays(200000);
 const c=assessTradeCalendar(hugeCal);
 assert.equal(c.ok,false);assert.equal(c.issues[0].kind,'too-long');
 assert.equal(c.scanTruncated,true);assert.equal(c.length,200000);
 assert.ok(c.dateSet.size<=10001);
 const tail=assessCalendarAlignment({tradeDates:cal,
  stocks:[stock('sh.600001',[...cal,...Array(100000).fill(cal[0])])]});
 assert.equal(tail.status,'misaligned');
 assert.equal(tail.stocks[0].status,'length-mismatch');
 assert.equal(tail.scanTruncated,true);
 assert.ok(tail.stocks[0].mismatches.length<=5);
});
