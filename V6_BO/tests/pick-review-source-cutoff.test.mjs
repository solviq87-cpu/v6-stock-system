import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewOriginalPriceWindow} from '../src/core/daily-pick-review.js';
import {at,dates,event,fixture} from './helpers/research-workspace-fixtures.js';

const pick={code:'600000',price:10,priceBasis:'unadjusted',source:'tencent'};
const input=fixture({index:90}),sessions=dates.slice(71,91),asOf=at(90);
const source={symbol:pick.code,provider:pick.source,priceBasis:pick.priceBasis,
 observationHash:input.observation.observationHash,asOf,bars:input.stock.bars};
const horizons=[1,3,5,10,20];
test('C23 C37 all original review horizons reject adverse and late source, target and intermediate bars',()=>{
 for(const days of horizons){
  const read=(d,cutoff=asOf+10)=>reviewOriginalPriceWindow(pick,sessions,days,[event(d,2,asOf+10)],cutoff,true);
  assert.equal(read(source).status,'observed');
  assert.equal(read(source,asOf+9).status,'missing-bar');
  for(const index of new Set([null,70+days,71])){
   for(const patch of [{capturedAt:asOf+1},{revisedAt:asOf+1},{firstKnownAt:asOf+1},{partial:true},
    {frequency:'5m'},{feedStatus:'withdrawn'},{quality:{status:'incomplete'}},
    {feed:{quality:{revoked:true}}},{sourceReceipt:{revisedAt:asOf+1}},
    {sourceReceipt:{quality:{withdrawn:true}}},{sourceReceipt:{sourceConflict:true}}]){
    const test=structuredClone(source);
    Object.assign(index===null?test:test.bars[index],patch);
    const result=read(test),tag=[days,index,JSON.stringify(patch)].join('/');
    assert.equal(result.status,patch.sourceReceipt?.sourceConflict?'conflict':'invalid-bar',tag);
    assert.equal(result.changePct,null,tag);assert.equal(result.path,undefined,tag);
   }
  }
  const clean=structuredClone(source);
  clean.capturedAt=asOf;clean.bars[70+days].sourceReceipt={firstKnownAt:at(70+days),quality:{revoked:false}};
  clean.bars[70].withdrawn=true;
  assert.equal(read(clean).status,'observed');
 }
});

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {install,code,day} from './helpers/pick-review-source.cjs';
import {selectedCardRows,selectedDistributions} from '../public/nova/daily-pick-review.mjs';
import {reviewCardFacts} from '../public/nova/review-card-facts.mjs';
import {radarCardCheck} from '../public/nova/radar-card-check.mjs';
function controls(t,options){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'review-cutoff-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return install(dir,options);
}
function readCard(result){
 const raw={'/api/decision-center/pick-review':{ok:true,result}},options={date:day,code};
 const facts=radarCardCheck('C37',raw,options);
 assert.deepEqual(reviewCardFacts('C23',raw,raw,options),facts);
 return facts.join(' ');
}
const values=r=>selectedCardRows(r,day)[0].windows.map(w=>w.value);
test('C23 C37 compare by days, preserve actual flat, unpriced and pending denominators',t=>{
 const mixed=controls(t,{count:3,blocked:2}).read();
 assert.deepEqual(values(mixed),[0,null,null,null,null]);
 assert.deepEqual(selectedDistributions(selectedCardRows(mixed,day)).map(x=>[x.days,x.mature,x.pending,x.unknown]),
  [[1,1,0,0],[3,0,0,1],[5,0,1,0],[10,0,1,0],[20,0,1,0]]);
 const facts=readCard(mixed);
 assert.match(facts,/持平 1 只.*T\+1 .*0\.00%.*T\+3 .*停牌或无成交.*T\+5 .*待收盘.*T\+10 .*待收盘.*T\+20 .*待收盘/);
 mixed.rows[0].windows.reverse();mixed.rows[0].reviewPaths.reverse();
 assert.deepEqual(values(mixed),[0,null,null,null,null]);
 assert.equal(readCard(mixed),facts);
 mixed.rows[0].windows[1].days=3;
 assert.equal(selectedCardRows(mixed,day)[0].windows[1].status,'conflict');
 assert.match(readCard(mixed),/不一致/);
});
test('C23 C37 a late or contradictory return declaration stays unknown for its original horizon',t=>{
 const {read,end,append,saved,bars}=controls(t),r=read(),before=JSON.stringify(r);
 assert.ok(values(r).slice(1).every(x=>x>4.99));
 assert.match(readCard(r),/持平 1 只.*T\+20 .*5\.00%/);
 for(const patch of [{firstKnownAt:r.asOf+1},{revisedAt:r.asOf+1},{capturedAt:r.asOf+1},{receivedAt:r.asOf+1},
  {partial:true},{quality:{withdrawn:true}},{sourceReceipt:{feedStatus:'revoked'}},
  {rawChangePct:4},{source:'eastmoney'},{corporateActionEvidence:'unknown'}]){
  const bad=structuredClone(r);Object.assign(bad.rows[0].windows[1],patch);
  const projected=values(bad);
  assert.equal(projected[1],null,JSON.stringify(patch));
  assert.equal(projected[0],0);assert.ok(projected[2]>4.99);
  const facts=readCard(bad);
  assert.doesNotMatch(facts,/T\+3 [^·]*5\.00%/);
  assert.match(facts,/T\+5 .*5\.00%/);
 }
 const firstLate=structuredClone(r);
 firstLate.rows[0].windows[0].firstKnownAt=r.asOf+1;
 assert.equal(values(firstLate)[0],null);
 assert.doesNotMatch(readCard(firstLate),/持平 1 只|已回验 1 只/);
 const withdrawal=structuredClone(bars);
 withdrawal[1].sourceReceipt={quality:{revoked:true}};
 append(end+300,{bars:withdrawal});
 const current=read(end+400);
 assert.equal(current.reviewHash,saved.reviewHash);
 assert.deepEqual(values(current),[0,null,null,null,null]);
 assert.ok(!readCard(current).includes('5.00%'));
 assert.equal(JSON.stringify(read()),before);
});

test('C23 no stale pending day or borrowed evidence can supply a mature zero or gain',t=>{
 const {read}=controls(t),r=read();
 for(const patch of [{receivedAt:null},{source:null},{observationHash:null},{windowEvidenceDates:[day,'2026-11-24','2026-11-25']},
   {ohlc:{open:10,high:9,low:8,close:10.5}},{sourceReceipt:{observedAt:r.asOf+1}},{firstObservedAt:r.asOf+1},
   {status:'pending-close',changePct:null,rawChangePct:null}]){
  const bad=structuredClone(r);Object.assign(bad.rows[0].windows[1],patch);
  const second=selectedDistributions(selectedCardRows(bad,day))[1];
  assert.deepEqual([second.total,second.mature,second.pending,second.unknown],[1,0,0,1],JSON.stringify(patch));
 }
});

test('C23 C37 held WB122 prices and WB128 simulated fills preserve all five archived outcome denominators',async()=>{
 const {createHash}=await import('node:crypto');
 const {fileURLToPath}=await import('node:url');
 const {posteriorFiveHorizons}=await import('../src/core/wb129-c03-c37-closure.cjs');
 const root=fileURLToPath(new URL('../../',import.meta.url));
 const sha=b=>createHash('sha256').update(b).digest('hex');
 function archive(name,expected){
  const original=fs.readFileSync(path.join(root,'docs','validation',name));
  assert.equal(sha(original),expected);return JSON.parse(original);
 }
 const history=archive('fayo-wb122-real-market-input-20261225.json','0f46bfe8afa7c0b72eb5c8e6a05e205039d5fbe149c3a897b36566f8bb40ebe6');
 const old=archive('fayo-wb128-real-verification-20261226.json','312ddbc52693a949a1f8075886e341aba64c022af748c4cb7c5a38faaf0596f5');
 const bySym=new Map(history.stocks.map(s=>[s.symbol,new Map(s.bars.map(b=>[b.date,b]))]));
 const fresh=posteriorFiveHorizons({root,business:{candidate:old.business.candidate},
  dates:history.tradeDates,bySym,syms:history.stocks.map(s=>s.symbol)});
 assert.equal(fresh.engineSha256,sha(fs.readFileSync(path.join(root,'V6_BO','src','core','daily-pick-review.js'))));
 assert.equal(old.verification.nextSessionReview.engineSha256,'cb317c6dab539202dafcfb092e896043151d4d743b02210c1f93a8f9c1574a1d');
 assert.equal(fresh.simulatedFillsReviewed,135);
 assert.deepEqual(fresh.horizonStats,old.verification.nextSessionReview.horizonStats);
 assert.deepEqual(fresh.horizonStats.map(x=>[x.observed,x.unavailable,x.mismatches]),
  [[132,3,0],[128,7,0],[126,9,0],[120,15,0],[108,27,0]]);
 assert.equal(fresh.sourceIdentity.legalSourceLiveCall,false);
 assert.equal(fresh.sourceIdentity.formalDecisionAdmitted,false);
 assert.equal(fresh.sourceIdentity.frozenArchiveReplay,true);
});
