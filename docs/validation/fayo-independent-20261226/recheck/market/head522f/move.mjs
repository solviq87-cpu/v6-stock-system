/* Original scan and actual quote/history receipt projection. Controlled local endpoint adapters. No server, transport, subscription or account. */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
const [original,old,filename,patched]=process.argv.slice(2);
const input=JSON.parse(fs.readFileSync(filename));
const hashes={};
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function read(p,key){
 const b=fs.readFileSync(p);hashes[key]=sha(b);return b.toString();
}
const root=path.resolve(original,'V6_BO'),api=path.join(root,'server.js');
const rel='public/nova/phoenix-card-readouts.mjs';
const req=createRequire(api);
const current=(await import(pathToFileURL(path.join(root,rel)))).abnormalMoveRows;
const prior=(await import(pathToFileURL(path.resolve(old,'V6_BO',rel)))).abnormalMoveRows;
read(path.join(root,rel),rel);read(path.resolve(old,'V6_BO',rel),'3e29ad44/'+rel);
for(const f of ['src/core/recommendation-evidence-review.js','src/core/kline-source-continuity.js','src/core/quote-observation-view.js'])read(path.join(root,f),f);
const junk=read(path.join(root,'analysis.js'),'analysis.js').match(/function isJunkName\(name\).*$/m)[0];
const start=Date.parse(input.laterTX.requestAt),arrive=Date.parse(input.laterTX.receivedAt);
const summary=r=>({issues:r.issues,head:r.rows.slice(0,3),entries:r.rows.filter(([key])=>key.startsWith('异动 ·')).map(([label,value])=>({ticker:label.slice(-6),reading:value.split(' · ').slice(0,3)}))});
const digest=x=>sha(JSON.stringify(x));
function context(script,{missing=[],late=false,nonwinners=false,nohistory=false,rollback=false}={}){
 const anchors=script.slice(script.indexOf('function abMoveThreshold('),script.indexOf('function mobileAbnormalMove('));
 const selected=input.entries.filter(x=>!nonwinners||!x.expectedHit);
 const S={stocks:selected.map(x=>x.stock),stocksAt:input.quoteAt,stocksVersion:input.quoteReceipt,klineRevision:1};
 const scanCache={ts:0,data:null,busy:false};
 let clock=start;
 class Clock extends Date{static now(){return clock}}
 const vars={Date:Clock,S,require:req,isMarketOpenNow:()=>false,sessionStarted:false,sectorOfStock:()=>'',_abMoveCache:scanCache,
  ABMOVE_CACHE_MS:60000,setImmediate,console,klineLastDate:r=>r?.at(-1)?.date||'',reviewSnapshotFields:req('./src/core/recommendation-evidence-review').reviewQuoteSnapshotFields};
 const transfer=script.slice(script.indexOf('  const read=(rows,snapshot,cacheLayer,cacheAt=null,lastAttemptAt=null)=>{'),script.indexOf('  // ⛔⛔ 2026-10-27 le 轮'));
 assert(transfer.startsWith('  const read=')&&transfer.length<5000);
 // Run the original klineRows read projection after the omitted adapter/eligibility stage.
 const bridge=vm.runInNewContext('(audit,rows,snapshot,layer)=>{const minimumBars=4,cacheOnly=true;'+transfer+';return read(rows,snapshot,layer)}',vars);
 const fetches=[];
 vars.klineRows=async(code,minimum,{cacheOnly,scanAudit})=>{
  const sample=input.entries.find(x=>x.code===code);
  const source=late&&code==='000795';
  if(nohistory||missing.includes(code)||source&&cacheOnly){scanAudit.reason='cacheMiss';return [];}
  if(source){assert(!cacheOnly);clock=rollback?start-1:arrive;fetches.push(code)}
  const meta={src:source?'tx':null,receivedAt:source?arrive:input.venueAt};
  const rows=sample.close.map((n,i)=>({date:'2026-12-'+(26-sample.close.length+i),close:Number(n)}));
  return bridge(scanAudit,rows,meta,source?'source':'memory');
 };
 const cap=script.match(/function capTooSmall\(s\).*$/m)[0];
 const runner=vm.runInNewContext(junk+'\nconst A={isJunkName};\n'+cap+'\n'+anchors+'\nscanAbnormalMove',vars);
 return {runner,scanCache,fetches,at:()=>clock};
}
async function evaluate(script,isFixed){
 const expected=input.entries.filter(r=>r.meetsExistingFloatRule);
 const winners=expected.filter(r=>r.expectedHit).sort((a,b)=>Number(b.exactGainRounded6)-Number(a.exactGainRounded6));
 assert.equal(winners.length,6);
 const cache=context(script),small=await cache.runner({max:1,cacheOnly:true}),all=await cache.runner({max:100,cacheOnly:true});
 assert.equal(cache.fetches.length,0);assert.equal(all.totalScanned,expected.length);assert.equal(all.total,winners.length);assert.equal(small.count,1);
 assert.equal(small.total,winners.length);assert.equal(small.scanCoverage.eligible,expected.length);
 assert.deepEqual(Array.from(all.items,r=>r.code),winners.map(r=>r.code));
 const full=current(all,null,start),few=current(small,null,start);
 for(const v of [full,few]){
  assert.equal(v.issues.length,0);assert.match(v.rows[1][1],/^6 \/ 19/);assert.match(v.rows[2][1],/^19 \/ 19/);
 }
 const partial=await context(script,{missing:['000795']}).runner({max:1,cacheOnly:true});
 assert.equal(partial.status,'partial');assert.equal(partial.total,5);assert.equal(partial.totalScanned,18);
 const p0=await context(script,{nohistory:true}).runner({cacheOnly:true});
 const z=await context(script,{nonwinners:true}).runner({cacheOnly:true});
 const unknown=summary(current(p0,null,start));
 assert.equal(p0.total,null);assert(!JSON.stringify(unknown).includes('无命中'));assert.equal(z.total,0);assert.equal(z.status,'ok');
 assert(JSON.stringify(current(z,null,start)).includes('本次缓存扫描无命中'));
 const counter={};
 for(const type of ['duplicate','conflictingTotal','expired','futureHistory','wrongGain','futureResponse','wrongCoverage']){
  const data=structuredClone(all);
  if(type==='duplicate')data.items[1]=data.items[0];
  if(type==='conflictingTotal')data.total++;
  if(type==='expired')data.validThrough=start-1;
  if(type==='futureHistory')data.items[0].historyEvidence.receivedAt=start+1;
  if(type==='wrongGain')data.items[0].gain=data.items[0].pct;
  if(type==='futureResponse')data.asOf=start+1;
  if(type==='wrongCoverage')data.scanCoverage.eligible++;
  const view=summary(current(data,null,start));
  assert(!view.entries.length&&view.issues.length);
  counter[type]=view.issues;
 }
 const refill=context(script,{late:true}),late=await refill.runner({force:true,max:100});
 assert.deepEqual(refill.fetches,['000795']);
 assert.equal(late.total,6);assert.equal(late.status,'ok');assert.equal(late.scanCoverage.retried,1);assert.equal(late.scanCoverage.evaluatedByLayer.source,1);
 const delayed=late.items.find(x=>x.code==='000795');
 assert.equal(delayed.historyEvidence.receivedAt,arrive);assert.equal(delayed.gain,25.08);
 const reget=await refill.runner({cacheOnly:true,max:100}),first=await refill.runner({cacheOnly:true,max:1});
 assert.equal(digest(reget),digest(late));
 assert.equal(refill.fetches.length,1);
 const display=summary(current(reget,null,refill.at())),one=summary(current(first,null,refill.at()));
 assert.equal(display.entries.length,isFixed?6:0);assert.equal(one.entries.length,1);
 const backwards=context(script,{late:true,rollback:true}),back=await backwards.runner({force:true,max:100});
 if(isFixed)assert.equal(back.status,'computing');
 return {comparison:{initialSize:input.entries.length,eligible:expected.length,expectedHits:winners.map(r=>r.code),actualHits:all.total,
   previousFirstPage:summary(prior(small,null,start)),firstPage:summary(few),all:summary(full),partial:summary(current(partial,null,start)),unavailable:unknown,completeZero:summary(current(z,null,start))},invalidRejected:counter,
   originalTiming:{startedAt:start,receivedAt:arrive,delta:arrive-start,asOf:late.asOf,stockSnapshotAt:late.stockSnapshotAt,delayedHit:{code:delayed.code,gain:delayed.gain,history:delayed.historyEvidence},reportedHits:late.total,evaluated:late.totalScanned,readAgainDigest:digest(reget),firstPage:one,all:display,negativeRollbackStatus:back.status}};
}
const native=read(api,'server.js');
const proposed=read(path.resolve(patched,'V6_BO/server.js'),'proposed/server.js');
const observed=await evaluate(native,false),fixed=await evaluate(proposed,true);
assert.deepEqual(observed.comparison,fixed.comparison);
assert.deepEqual(observed.invalidRejected,fixed.invalidRejected);
console.log(JSON.stringify({id:'C38',candidate:'522f98cebfd7adff52c422fb73255dfe01823e55',hashes,receiptHash:input.quoteReceipt,venueHash:input.venueReceipt,laterTX:input.laterTX,normalizedInputHash:sha(fs.readFileSync(filename)),comparison:observed.comparison,invalidRejected:observed.invalidRejected,before:observed.originalTiming,proposed:fixed.originalTiming,scope:'Controller clock replays original receipt times. Real prices and actual original arrival offsets. get/force flags call the original scanner in isolation, using controlled cache and retry adapters with unadjusted endpoints and no reference change. Original kline read projection, snapshot fields and C38 display functions. No HTTP or provider call. No claim of a prior accepted qfq record, natural rollout, viewer use or new acceptance.'},null,2));
