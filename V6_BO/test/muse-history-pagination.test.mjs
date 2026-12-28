// Synthetic boundary cases. The HTTP producer and both consumer guards run
// unchanged. These tests do not certify market observations.
import test from 'node:test';
import assert from 'node:assert/strict';
import {paginateKlineRows,pageContinuity} from '../src/core/kline-read-pagination.js';
import {klineObservation} from '../src/core/quote-observation-view.js';
import {linkedDailyPage} from '../public/nova/stock-chart-periods.mjs';
import {payloadRejection} from '../public/nova/muse-wiring-state.mjs';
import {closeStockUrl,checkCloseStock} from '../public/nova/stock-close-binding.mjs';

const code='000837',day='2026-12-25',now=Date.parse(day+'T17:00:00+08:00');
const binding={code,day,snapshot:'a'.repeat(24)};
const rows=Array.from({length:70},(_,i)=>new Date(now-(69-i)*86400000))
 .filter(d=>![0,6].includes(d.getUTCDay()))
 .map(d=>({code,date:d.toISOString().slice(0,10),open:10,close:11,low:9,high:12,
  volume:400,volumeShares:400,volumeUnit:'shares',period:'day'}));
const history={code,src:'tx',receivedAt:now-30,adjust:'qfq',frequency:'1d',volumeUnit:'shares',rows};
function read(end=''){
 const series=rows.filter(r=>!end||r.date.replaceAll('-','')<end);
 const page=paginateKlineRows(series,{n:20,end});
 return {ok:true,code,period:'day',priceBasis:'qfq',...page,
  historicalOnly:true,canTrade:false,canNotify:false,closeSnapshotId:binding.snapshot,
  continuity:pageContinuity(series,page,code,'day',history),
  dataQuality:klineObservation(history,series,{expectedCode:code,targetDate:day,now})};
}
const first=read(),second=read(first.nextEnd);
const checked=(data,prev=first)=>linkedDailyPage(data,code,prev,now);

test('C06 historical cursor links all pages and keeps original time, batch and read-only scope',()=>{
 let page=linkedDailyPage(first,code,null,now);
 const used=[];
 for(;;){
  assert.equal(payloadRejection(page),null);
  used.unshift(...page.rows);
  if(!page.hasMore)break;
  const url=new URL(closeStockUrl('/api/kline?code='+code+'&end='+page.nextEnd,binding),'https://example.invalid');
  assert.deepEqual(Object.fromEntries(url.searchParams),{code,end:page.nextEnd,day,snapshot:binding.snapshot,prefer:'reported'});
  const raw=read(page.nextEnd);
  assert.equal(payloadRejection(raw),'stale');
  page=checked(checkCloseStock(raw,binding),page);
  assert.equal(raw.dataQuality.freshness,'source-lagging');
  assert.equal(page.dataQuality.historicalFreshness,raw.dataQuality.freshness);
  assert.equal(page.dataQuality.receivedAt,history.receivedAt);
  assert.equal(page.dataQuality.canTrade,false);
  assert.equal(page.dataQuality.canNotify,false);
 }
 assert.deepEqual(used,rows);
 assert.equal(page.nextEnd,null);
 assert.throws(()=>checked(second,page));
});

test('C06 rejects mixed symbols, receipt revisions, overlaps, wrong snapshots and malformed cursors',()=>{
 const q=second.dataQuality;
 for(const patch of [{code:'002969'},{symbol:'002969'},{period:'month'},{ok:false},{currentQuote:{price:11}},
   {canNotify:true},{canTrade:true},{historicalOnly:false},{closeSnapshotId:'b'.repeat(24)},
   {n:second.n+1},{priceBasis:'hfq'},{nextEnd:first.nextEnd},{hasMore:false},
   {continuity:{...second.continuity,through:'f'.repeat(64)}},
   {rows:[...second.rows].reverse()},{rows:[second.rows[1],...second.rows.slice(1)]},
   {rows:[{...second.rows[0],code:'002969'},...second.rows.slice(1)]},
   {rows:[{...second.rows[0],volumeUnit:'lots'},...second.rows.slice(1)]},
   {rows:[{...second.rows[0],low:17},...second.rows.slice(1)]},
   {rows:[]},{rows:first.rows,asOf:first.asOf,nextEnd:first.nextEnd,dataQuality:first.dataQuality}]){
  assert.throws(()=>checked({...second,...patch}));
 }
 for(const patch of [{receivedAt:now+1},{receivedAt:now-1},{targetDate:second.asOf},{source:'ths'},
   {priceBasis:'hfq'},{quoteAt:now},{canNotify:true},{securityIdentity:'unverified'}]){
  assert.throws(()=>checked({...second,dataQuality:{...q,...patch}}));
 }
});

test('C06 only scopes lag for a linked historical read and preserves independent denials',()=>{
 assert.equal(payloadRejection(linkedDailyPage(second,code,null,now)),'stale');
 for(const patch of [{locked:true},{stale:true},{denied:true},{data:{ok:false}},
   {dataQuality:{...second.dataQuality,expired:true}},
   {dataQuality:{...second.dataQuality,missingReason:'unknown'}},
   {dataQuality:{...second.dataQuality,freshness:'stale'}}]){
  assert.ok(payloadRejection(checked({...second,...patch})));
 }
});

test('C06 a display-only estimate cannot acquire an archive ID or a live quote while paging',()=>{
 const estimate=({closeSnapshotId,...p})=>({...p,dataQuality:{...p.dataQuality,
  amountUnit:'CNY',amountMethod:'close-times-volume-estimate'}});
 const base=linkedDailyPage(estimate(first),code,null,now),older=estimate(second);
 assert.equal(payloadRejection(checked(older,base)),null);
 for(const patch of [{historicalOnly:false},{historicalOnly:undefined},{canNotify:undefined},
   {currentQuote:{price:10}},{closeSnapshotId:binding.snapshot},
   {dataQuality:{...older.dataQuality,amountMethod:'reported'}}]){
  assert.throws(()=>checked({...older,...patch},base));
 }
});
