import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import {archiveMatches,emptyArchiveMatches} from '../public/nova/observation-archive.mjs';
import {originalBarsReceipt} from '../public/nova/research-records.js';
import {readStockObservationResearch,observeStock} from '../src/core/stock-observation-research.js';
import Decision from '../src/core/research-workspace-decision.js';
import {fixture,at} from './helpers/research-workspace-fixtures.js';
import {createFixture} from './helpers/v6-studio-fixture.js';
import Store from '../src/core/stock-observation-store.js';

const symbol='600000',provider='tencent',identity={symbol,provider},first=at(70);
function sample(){
 const {stock}=fixture();
 stock.bars=stock.bars.map(({date,open,high,low,close,volume,amount})=>({date,open,high,low,close,volume,amount}));
 return stock;
}
async function prepare(t){
 const base=fs.mkdtempSync(path.join(os.tmpdir(),'archive-ownership-'));
 t.after(()=>fs.rmSync(base,{recursive:true,force:true}));
 let clock=first;
 t.mock.method(Date,'now',()=>clock);
 // Synthetic vendor input is supplied locally. No quote or user data service.
 const raw=Buffer.from(JSON.stringify(sample())),sha=crypto.createHash('sha256').update(raw).digest('hex');
 const deps={observationRoot:path.join(base,'obs'),memoryRoot:path.join(base,'memory'),now:()=>clock,
  readCalendar:()=>({status:'unavailable',reason:'isolated-calendar'}),
  fetchHistory:async()=>({status:'observed-unverified',provider,source:provider,priceBasis:'unadjusted',retrievedAt:clock,rawHash:sha,
   rawEvidence:{encoding:'base64',data:raw.toString('base64'),byteLength:raw.length,sha256:sha},
   units:{volume:'shares',amount:'CNY'},errors:[],provenance:{source:provider,rawHash:sha,firstObservedAt:clock,sourceTimestamp:null},
   stock:{...sample(),observedAt:clock}})};
 const initial=await observeStock(identity,deps);
 clock+=180000;
 const duplicate=await observeStock(identity,deps);
 const read=(query=identity,barsOnly=true)=>readStockObservationResearch(query,{...deps,barsOnly});
 const bars=read(),full=read(identity,false),empty=read({symbol,provider:'eastmoney'});
 const run={...Decision.buildWorkspaceDecision(initial),recordedAt:clock};
 return {bars,full,empty,initial,duplicate,run,deps,read};
}
const match=(r,capture)=>archiveMatches(r,symbol,provider,capture);
test('active capture never commits a daily bar or a proof for a different owner or a later time',async t=>{
 const {deps,read,bars}=await prepare(t);
 for(const change of [x=>x.stock.bars[0].source='eastmoney',x=>x.stock.bars.at(-1).provider='eastmoney',
  x=>x.source=x.stock.source=x.provenance.source='eastmoney',x=>x.provenance.symbol='000001',
  x=>x.stock.quality={withdrawn:true},x=>x.provenance.firstKnownAt=Date.now()+1,
  x=>x.stock.bars.at(-1).provenance={provider:'eastmoney'},x=>x.provenance.revoked=true]){
  const h=await deps.fetchHistory();change(h);
  await assert.rejects(observeStock(identity,{...deps,fetchHistory:async()=>h}),/历史来源/);
  assert.deepEqual(read().observation,bars.observation);
 }
});
test('archived bars and full history use the requested original provider, stock, timestamp and observation identity',async t=>{
 const {full,bars,run}=await prepare(t);
 assert.ok(match(full));assert.ok(match(bars));assert.equal(originalBarsReceipt(run,bars).last.close,10.75);
 for(const patch of [{source:'eastmoney'},{code:'000001'},{symbol:'000001'},{provider:'eastmoney'},{revoked:true},
  {quality:{revoked:true}},{provenance:{provider:'eastmoney'}},{provenance:{revoked:true}},{firstObservedAt:first+1},{priceKnownAt:first+1},{amountKnownAt:first+1},{knownAt:first+1},
  {knownAt:at(70,'11:00')}]){
  const r=structuredClone(bars);Object.assign(r.stock.bars.at(-1),patch);
  assert.equal(match(r),false,JSON.stringify(patch));
  assert.throws(()=>originalBarsReceipt(run,r),undefined,JSON.stringify(patch));
 }
 for(const change of [x=>x.stock.source='eastmoney',x=>x.history.source='eastmoney',x=>x.history.symbol='000001',
  x=>x.observation.recordedAt=first-1,x=>x.observation.observedAt=first+1,x=>x.history.retrievedAt=first+1,
  x=>x.asOf=Date.now()+1,x=>x.verifiedLive=true,x=>x.source='eastmoney',x=>x.withdrawn=true]){
  const r=structuredClone(bars);change(r);assert.equal(match(r),false);assert.throws(()=>originalBarsReceipt(run,r));
 }
});
test('a repeated capture may share the older price receipt but cannot use another source, bar, or read-only archive as its capture',async t=>{
 const {bars,initial,duplicate}=await prepare(t);
 assert.equal(duplicate.observation.changed,false);assert.equal(duplicate.stock.observedAt,initial.stock.observedAt);
 assert.equal(duplicate.history.retrievedAt,Date.now());
 assert.ok(match(bars,initial));assert.ok(match(bars,duplicate));
 assert.equal(match(bars,bars),false);
 for(const change of [x=>x.history.source='eastmoney',x=>x.stock.source='eastmoney',x=>x.stock.bars[0].source='eastmoney',
  x=>x.stock.bars[0].amountKnownAt++,x=>x.stock.bars[0].provenance={revoked:true},x=>x.stock.bars[0].quality={withdrawn:true},x=>x.stock.bars[0].symbol='000001',
  x=>x.observation.observationHash='c'.repeat(64),x=>x.history.retrievedAt++,x=>x.canNotify=true]){
  const c=structuredClone(duplicate);change(c);assert.equal(match(bars,c),false);
 }
});
test('a zero turnover correction preserves the earlier price time and does not rewrite the first receipt',async t=>{
 const {initial,deps,read}=await prepare(t);
 const h=await deps.fetchHistory();h.stock.bars.at(-1).amount=0;
 const raw=Buffer.from(JSON.stringify(h.stock)),sha=crypto.createHash('sha256').update(raw).digest('hex');
 h.provenance.rawHash=h.rawHash=sha;
 h.rawEvidence={encoding:'base64',data:raw.toString('base64'),byteLength:raw.length,sha256:sha};
 const updated=await observeStock(identity,{...deps,fetchHistory:async()=>h}),current=read();
 assert.ok(match(current,updated));assert.equal(match(current,initial),false);
 const run={...Decision.buildWorkspaceDecision(updated),recordedAt:Date.now()};
 const {last}=originalBarsReceipt(run,current);
 assert.equal(last.priceKnownAt,first);assert.equal(last.amountKnownAt,Date.now());assert.equal(last.amount,0);
 assert.equal(last.firstObservedAt,last.knownAt);
 const prior=readStockObservationResearch(identity,{...deps,barsOnly:true,untilHash:initial.observation.observationHash});
 assert.ok(match(prior,initial));assert.equal(prior.stock.bars.at(-1).amount,100000);
});
test('an empty provider is scoped to a genuine no-record receipt, never an error or stale observation',async t=>{
 const {empty}=await prepare(t);
 const check=r=>emptyArchiveMatches(r,symbol,'eastmoney');
 assert.ok(check(empty));assert.equal(emptyArchiveMatches(empty,symbol,provider),false);
 for(const change of [x=>x.observation.observationHash='d'.repeat(64),x=>x.observation.recordedAt=first,
  x=>x.observation.observationCount=1,x=>x.asOf=Date.now()+1,x=>x.analysis={symbol},x=>x.history.rawHash='e'.repeat(64),
  x=>x.history.source='tencent',x=>x.history.retrievedAt=first]){
  const r=structuredClone(empty);change(r);assert.equal(check(r),false);
 }
});
test('original observation HTTP pins the old price after a later correction and rejects identity ambiguities',{timeout:35000},async t=>{
 const server=await createFixture({count:1});t.after(()=>server.close());
 const root=path.join(server.tmp,'data','stock-observations'),stock=sample();
 const a=Store.retainStockObservation(root,{stock,observedAt:first});
 const stamp=Date.now();
 const run={...Decision.buildWorkspaceDecision({stock:a.stock,observation:a,asOf:first}),recordedAt:stamp};
 stock.bars.at(-1).close=10.8;
 const b=Store.retainStockObservation(root,{stock,observedAt:first+1});
 const before=JSON.stringify(Store.readObservedStock(root,symbol,{provider,priceBasis:'unadjusted'}));
 const url='/api/research/stock-observations?symbol='+symbol+'&provider='+provider;
 const pinned=url+'&view=bars&asOf='+stamp+'&observationHash='+a.observationHash;
 let r=await server.request(pinned);
 assert.equal(r.status,200);assert.ok(match(r.body.result));assert.equal(originalBarsReceipt(run,r.body.result).last.close,10.75);
 r=await server.request(url);assert.equal(r.status,200);assert.ok(match(r.body.result));
 assert.equal(r.body.result.observation.observationHash,b.observationHash);
 assert.equal(r.body.result.stock.bars.at(-1).close,10.8);
 assert.throws(()=>originalBarsReceipt(run,r.body.result));
 for(const more of ['&provider=eastmoney','&symbol=000001','&code=000001','&view=full&view=bars','&asOf='+Date.now()]){
  assert.equal((await server.request(url+more)).status,400);
 }
 const denied=await server.request(pinned,'GET',null,server.viewerToken);
 assert.equal(denied.status,403);assert.equal(denied.body.result,undefined);
 assert.equal(JSON.stringify(Store.readObservedStock(root,symbol,{provider,priceBasis:'unadjusted'})),before);
});
