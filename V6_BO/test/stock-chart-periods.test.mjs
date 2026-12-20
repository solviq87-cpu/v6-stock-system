import test from 'node:test';
import assert from 'node:assert/strict';
import {historicalStockPeriod,stockMinutePeriod} from '../public/nova/stock-chart-periods.mjs';

const day='2026-12-18';
const code='000586';
const now=Date.parse(day+'T16:00:00+08:00');
const row=(minute,changes={})=>({date:day+' '+minute,code,role:'stock',period:'5m',priceBasis:'unadjusted',
 volumeUnit:'shares',source:'source',knownAt:now,open:12,high:14,low:10,close:13,volume:100,...changes});
const minute=(bars,period)=>stockMinutePeriod(bars,{code,day,period,now});

test('minute chart is anchored to complete same-source buckets on either side of lunch',()=>{
 const bars=[row('11:20',{open:11}),row('11:25',{high:16}),row('11:30',{close:12}),
  row('13:05'),row('13:10',{volume:undefined}),row('13:15')];
 assert.deepEqual(minute(bars,'15m').rows,[
  {date:day+' 11:30',open:11,high:16,low:10,close:12,volume:300},
  {date:day+' 13:15',open:12,high:14,low:10,close:13,volume:null},
 ]);
 assert.equal(minute(bars,'30m').rows.length,0);
 assert.equal(minute(bars,'60m').rows.length,0);
 assert.equal(minute(bars,'5m').rows.length,6);
});

test('foreign symbols, duplicate conflicts and source changes cannot fill gaps',()=>{
 const bars=[row('09:35'),row('09:40',{code:'600000'}),row('09:40',{source:'secondary'}),
  row('09:45'),row('09:45',{close:14}),row('09:40',{knownAt:now+1})];
 assert.equal(minute(bars,'15m').rows.length,0);
 assert.deepEqual(minute(bars,'5m').rows.map(bar=>bar.date),[day+' 09:35']);
});

test('week bucket rolls across December and January and preserves unknown volume',()=>{
 const bars=[
  {...row('09:35'),date:'2024-12-27',volume:10},
  {...row('09:35'),date:'2024-12-30',open:11,volume:20},
  {...row('09:35'),date:'2025-01-02',close:14,volume:undefined},
  {...row('09:35'),date:'2025-01-06',volume:40},
 ];
 assert.deepEqual(historicalStockPeriod(bars,'week').map(({date,open,close,volume})=>[date,open,close,volume]),[
  ['2024-12-27',12,13,10],['2025-01-02',11,14,null],['2025-01-06',12,13,40],
 ]);
});
