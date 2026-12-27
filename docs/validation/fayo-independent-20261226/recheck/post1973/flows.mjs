import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
assert.deepEqual(fs.readFileSync('/proc/net/dev','utf8').trim().split('\n').slice(2).map(x=>x.split(':')[0].trim()),['lo']);
const [repo,folder,proposed]=process.argv.slice(2).map(x=>path.resolve(x));
const src=(proposed||repo)+'/V6_BO';
const {extractC18}=await import(src+'/public/nova/muse-p1a43-extract.mjs');
const {parseFlow}=require(src+'/src/core/public-market-context.js');
const {capitalPolicyReadout}=require(src+'/src/core/capital-policy-readout.js');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hashes={};
for(const f of ['public/nova/muse-p1a43-extract.mjs','src/core/public-market-context.js','src/core/capital-policy-readout.js'])hashes[f]=sha(fs.readFileSync(path.join(src,f)));
function read(name){
 const bytes=fs.readFileSync(path.join(folder,name)),meta=JSON.parse(fs.readFileSync(path.join(folder,name+'.meta')));
 assert.equal(bytes.length,meta.bytes);assert.equal(String(meta.http),'200');assert.equal(sha(bytes),meta.sha256);
 hashes[name]=meta.sha256;
 return {rows:JSON.parse(bytes),at:Date.parse(meta.knownAt),url:new URL(meta.url)};
}
const rank=read('rank.json');
const format=q=>({state:q.state,missing:q.missing,conflicts:q.conflicts,tradeClaimAllowed:q.tradeClaimAllowed});
const day='2026-12-25',close=Date.parse(day+'T15:00:00+08:00');
const results=[];
for(const code of ['000837','000586','002045']){
 const daily=read('flow'+code+'.json'),minute=read('full'+code+'.json');
 assert(daily.url.href.includes('sz'+code)&&minute.url.href.includes('sz'+code));
 const row=daily.rows[0],series=minute.rows[1],when=series[0];
 assert.equal(row.opendate,day);assert.equal(when.opendate,day);assert.equal(when.ticktime,'14:57:00');
 assert.equal(series.length,238);assert(series.every(v=>!('r0_net'in v)&&v.r0_ratio!==undefined));
 assert(daily.at>close&&minute.at>close);
 // Do not rewrite the source as an Eastmoney line or an ETF five-minute broad/industry window.
 assert.throws(()=>parseFlow(daily.rows,{kind:'stock',date:day,historyDays:60,secid:'0.'+code}),/证券身份/);
 const report=capitalPolicyReadout(row,null,daily.at);
 assert.equal(report.windows.length,0);assert(!report.canTrade&&!report.canNotify);
 const native=extractC18(row,{nowAt:daily.at});
 assert.notEqual(native.state,'ready');
 const obs={day,amount:Number(row.r0_net),ratioPct:Number(row.r0_ratio)*100,unit:'元',source:'新浪主力净额估算，时钟为本次收件',
  clockAt:daily.at,isEstimate:true,claimedAsTrade:false,caliber:'stock',claimedEtf:false};
 const check=(p,ms=daily.at)=>extractC18({...obs,...p},{day,nowAt:ms});
 const after=check({});
 assert.equal(after.state,'ready');assert.equal(after.tradeClaimAllowed,false);
 assert.equal(after.ratioPct,obs.ratioPct);assert.equal(after.amount,obs.amount);
 assert.equal(after.realPayloadVerified,false);
 const estimateAsTrade=check({claimedAsTrade:true}),asETF=check({claimedEtf:true});
 assert.equal(estimateAsTrade.state,'conflict');assert(!estimateAsTrade.tradeClaimAllowed);
 assert.equal(asETF.state,'conflict');
 const atClose=check({},close),minusOne=check({},daily.at-1);
 assert.equal(atClose.state,'conflict');assert.equal(minusOne.state,proposed?'conflict':'ready');
 const contradictory={claimedAsTrade:true,isEstimate:false};
 const withoutSource=check({...contradictory,source:null}),falseETF=check({...contradictory,claimedEtf:true});
 assert.equal(withoutSource.state,'missing');assert.equal(falseETF.state,'conflict');
 assert.equal(withoutSource.tradeClaimAllowed,!proposed);assert.equal(falseETF.tradeClaimAllowed,!proposed);
 const listed=rank.rows.find(s=>s.symbol==='sz'+code);
 if(listed){
  assert.equal(+listed.r0_net,obs.amount);
  assert(Math.abs(+listed.r0_net/+listed.amount- +row.r0_ratio)<5e-7);
  assert(!('opendate'in listed)&&!('ticktime'in listed));
 }
 results.push({code,day,dailyReceiptUTC:new Date(daily.at).toISOString(),minuteReceiptUTC:new Date(minute.at).toISOString(),
  minuteCount:series.length,lastClock:when.ticktime,minuteHasR0Net:false,matchesUndatedRankAmountAndRatio:listed?true:null,
  directC18:native.state,directFN086:'different provider schema rejected',etfWindows:report.windows.length,
  transformedAfterReceipt:format(after),asOfClose:format(atClose),oneMsEarly:format(minusOne),estimateAsTrade:format(estimateAsTrade),asETF:format(asETF),
  alteredClaimWithoutSource:format(withoutSource),alteredClaimAsEtf:format(falseETF)});
}
console.log(JSON.stringify({hashes,results,scope:'Offline source-bound raw bytes. Stock-only estimate. Controlled mapping to C18 with actual retrieval clock for an isolated contract check. No production adapter, portal, delivery, ETF window, daily award of trading privileges or as-of verification. Omitted source and changed flags are negative controls only.'},null,2));
