'use strict';
// Synthetic finite load of the original fourteen-rule predicate, no notifier or account.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const H=__dirname,R=path.resolve(H,'../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const plan=JSON.parse(fs.readFileSync(path.join(H,'native-positive-pressure-fixed-plan.json')));
assert.equal(sha(fs.readFileSync(__filename)),plan.toolSha256);
for(const f of plan.sourceFiles)assert.equal(sha(fs.readFileSync(path.join(R,f.path))),f.sha256);
const M=require(path.join(R,'V6_BO/myrules'));assert.equal(M.DEFAULTS.minHits,6);
const dates=plan.dates,list=[],inputDigest=crypto.createHash('sha256');
for(let j=0;j<5000;j++){
 const code=String(600000+j),rows=[];let previous=10;
 for(let i=0;i<65;i++){
  let close=Math.round((10+i*.1)*100)/100;if(i===40)close=Math.round(previous*1.1*100)/100;if(i===64)close=17.5;
  const volume=i===64?10000000:1000000+i*1000;
  rows.push({date:dates[i],open:previous,high:Math.max(previous,close)+.1,low:Math.min(previous,close)-.1,close,volume,amount:close*volume,amountUnit:'CNY',pct:(close/previous-1)*100});previous=close;
 }
 const preClose=rows.at(-2).close,ticks=[{t:'09:15',price:preClose,volume:500000},{t:'09:20',price:preClose*1.01,volume:700000},{t:'09:25',price:preClose*1.04,volume:2000000}];
 const input={stock:{code,name:'明确合成压力'+code,price:17.5,floatCap:7e9,amount:rows.at(-1).amount,amountUnit:'CNY',sealAmount:0,limitUpCount:0,breakCount:0,preClose},rows,
  sector:{name:'合成板块',pct:2,ztCount:3},auction:{auctionAmount:ticks.reduce((s,t)=>s+t.price*t.volume,0),auctionPct:4,amountUnit:'CNY'},profitRatio:35,
  lhb:{whale:true,whaleNet:1e7,why:'显式合成压力字段，非真实席位'},aucTicks:{preClose,bars:ticks}};
 for(let i=0;i<rows.length;i++){
  const b=rows[i];assert.ok(b.high>=Math.max(b.open,b.close)&&b.low<=Math.min(b.open,b.close)&&b.low>0);
  assert.ok(Math.abs(b.amount/b.volume-b.close)<1e-10);if(i)assert.ok(Math.abs((b.close/rows[i-1].close-1)*100-b.pct)<1e-10);
 }
 inputDigest.update(JSON.stringify(input));list.push(input);
}
assert.equal(new Set(list.map(x=>x.stock.code)).size,5000);assert.equal(new Set(list.map(x=>x.rows)).size,5000);
const cpu=process.cpuUsage(),at=performance.now();const batch=M.scan(list);const result=batch.all;const elapsedMs=performance.now()-at,usage=process.cpuUsage(cpu);
assert.equal(result.length,5000);assert.equal(batch.count,result.filter(r=>r.pass).length);assert.equal(new Set(result.map(x=>x.code)).size,5000);
const counts={pass:0,fail:0,unknown:0},conditions=Array.from({length:14},(_,i)=>({id:i+1,pass:0,fail:0,unknown:0}));
for(const row of result){counts[row.verdict]++;for(const v of row.items){const c=conditions[v.i-1];if(v.unknown)c.unknown++;else if(v.ok)c.pass++;else c.fail++;}}
const projection=result.map(r=>({code:r.code,pass:r.pass,verdict:r.verdict,hits:r.hits,known:r.known,unknown:r.unknown,hitList:r.hitList,missList:r.missList,unknownList:r.unknownList,excluded:r.excluded}));
for(const f of plan.sourceFiles)assert.equal(sha(fs.readFileSync(path.join(R,f.path))),f.sha256);
process.stdout.write(JSON.stringify({classification:'synthetic-native-predicate-load-not-production-admission',inputSha256:inputDigest.digest('hex'),outputProjectionSha256:sha(JSON.stringify(projection)),stocks:5000,barsEach:65,barObjects:325000,counts,conditions,
 metrics:{scanElapsedMs:elapsedMs,cpuUserMs:usage.user/1000,cpuSystemMs:usage.system/1000},defaults:M.DEFAULTS,first:projection[0],last:projection.at(-1),thresholdsChanged:false,realMarketObservations:0,realNotifications:0,accountWrites:0,canTrade:false,canNotify:false})+'\n');
