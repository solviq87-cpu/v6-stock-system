'use strict';
// Exercise the actual pool's turnover stage on retained observations only.
// No prescreen, live eligibility, account, network or strategy execution.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {poolDailySnapshot}=require('../src/core/kline-source-continuity');
const {twoDayTurnover}=require('../src/core/candidate-scan-coverage');
const root=process.env.FAYO_DATA_ROOT,tradeKey='2026-12-18';
const packet=fs.readFileSync(path.join(root,'fayo-history',tradeKey+'.json'));
const {snapshot,summary}=JSON.parse(packet);
assert.equal(snapshot.source,'tencent');
assert.equal(snapshot.date,tradeKey);
assert.equal(summary.decisionUsable,false);
const set=new Map(snapshot.stocks.map(r=>[r.code,r]));
assert.equal(set.size,summary.observed);
assert.ok([...set].every(([c,r])=>/^\d{6}$/.test(c)&&r.canTrade===false&&r.canNotify===false));
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const start=source.indexOf('  const t2 = [];',source.indexOf('  const flowRanking=reconcileFunds('));
const end=source.indexOf('  const total = t2.length;',start);
assert.ok(start>0&&end>start);
const run=new Function('S','tradeKey','set','poolDailySnapshot','twoDayTurnover','path','KLINE_CACHE','fs',
 '"use strict";'+source.slice(start,end)+'return t2;');
const dir=path.join(root,'ths1149');
const digest=value=>crypto.createHash('sha256').update(value).digest('hex');
const hash=crypto.createHash('sha256');
let files=0,usable=0,current=0,zero=0;
const insufficient=[];
const observed=new Set();
const checked=(k,c,d)=>{
 const result=poolDailySnapshot(k,c,d);
 if(result){
  if(result.src!=='ths'||observed.has(c))return null;
  observed.add(c);
  if(result.rows.length<5)insufficient.push([c,result.rows.length]);
  usable++;
  if(result.rows.at(-1).date===tradeKey)current++;
 }
 return result;
};
const begin=performance.now();
const rows=run({klines:new Map()},tradeKey,set,checked,twoDayTurnover,path,dir,{
 readFileSync(file){
  const bytes=fs.readFileSync(file);
  files++;
  hash.update(path.basename(file)+':'+digest(bytes)+'\n');
  return bytes.toString();
 }
});
assert.ok(rows.length>0&&rows.length<=current&&current<=usable&&usable<=files&&files<=set.size);
assert.equal(current,set.size);
assert.equal(rows.length+insufficient.length,set.size);
const ranked=rows.map(({s,k,t2d},i)=>{
 const previous=k.rows.at(-2).turnover;
 if(previous===0||s.turnover===0)zero++;
 assert.equal(k.code,s.code);
 assert.equal(k.rows.at(-2).date,'2026-12-17');
 assert.equal(t2d,(s.turnover+previous)/2);
 assert.ok(!i||rows[i-1].t2d>=t2d);
 return [s.code,s.quoteAt,s.receivedAt,k.receivedAt,s.turnover,previous,t2d];
});
console.log(JSON.stringify({mode:'archive-turnover-stage-only',tradeKey,canTrade:false,canNotify:false,
 roster:summary.universeSize,observed:set.size,files,usable,current,ranked:ranked.length,zero,unknown:set.size-ranked.length,insufficient,previousSession:'2026-12-17',
 packetSha256:digest(packet),filesSha256:hash.digest('hex'),rankedSha256:digest(JSON.stringify(ranked)),
 elapsedMs:Math.round(performance.now()-begin),rssMaxKiB:process.resourceUsage().maxRSS,
 columns:['code','quoteAt','quoteReceivedAt','historyReceivedAt','currentTurnover','previousTurnover','average'],examples:ranked.slice(0,3)},null,2));
