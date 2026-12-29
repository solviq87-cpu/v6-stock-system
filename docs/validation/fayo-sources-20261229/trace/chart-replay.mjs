// Historical event observations only. No supplied volume, adjustment or
// receipt time. Exercise just the same window calculation as the drawer.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import {closedWindows} from '../../../../V6_BO/public/nova/stock-chart-periods.mjs';
const expected=JSON.parse(readFileSync(new URL('trade-summary.json',import.meta.url)));
const source=process.argv[2]||'.';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const groups=[1,5].map(step=>{
 const raw=readFileSync(join(source,(step===1?'minutes':'five')+'.local.json'));
 assert.equal(hash(raw),expected.directTradeWindows[step].sha256);
 const byMinute=new Map();
 for(const r of JSON.parse(raw)){
  const m=+r.date.slice(11,13)*60+ +r.date.slice(14,16);
  assert(r.date.startsWith(expected.date+' ')&&!byMinute.has(m));byMinute.set(m,r);
 }
 return {step,byMinute,conflicts:new Set()};
});
const checks=[];
for(const width of [5,15,30,60]){
 const [one,five]=groups.map(g=>closedWindows(g,width));
 assert(five.length>0&&one.length===five.length-1);
 assert.deepEqual(one,five.slice(0,-1));
 const direct=five.map(({date,open,high,low,close})=>({date,open,high,low,close}));
 // Use the direct-trade JSON from the same Python routine, if present.
 const raw=readFileSync(join(source,'direct-'+width+'.local.json'));
 assert.equal(hash(raw),expected.directTradeWindows[width].sha256);
 assert.deepEqual(direct,JSON.parse(raw));
 checks.push({width,from1m:one.length,from5m:five.length,verifiedAgainstDirectTicks:direct.length,missingIn1m:five.at(-1).date});
}
console.log(JSON.stringify({symbol:expected.symbol,date:expected.date,verifiedLive:false,scope:'historical-ohlc-only',checks},null,2));
