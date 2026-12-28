#!/usr/bin/env node
'use strict';
// #168 STATE01 / SYS06 / C03. Exercise only the repository's temporary,
// isolated paper ledger. No transport, real credentials or trading accounts.
// Use a fixed eligible score and news clearance. Test the prescreen, candidate
// snapshot, display selector, follow and independent execution separately.
// No K-line generation or claim of a production publication.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),req=require('node:module').createRequire(file);
const suite=fs.readFileSync(path.resolve('tests/paper-coherent-row.test.js'),'utf8'),end=suite.indexOf("\ntest('");
assert.ok(end>0);
const {harness,section,wire,now}=Function('require','__dirname','process',suite.slice(0,end)+
 '\nreturn {harness,section,wire,now}')(req,path.resolve('tests'),{env:{}});
const day='2026-11-06',code='600000',at=now-100;
const {quoteUseEligibility}=req('./src/core/quote-observation-view');
const {prescreenCandidates}=req('./src/core/candidate-scan-coverage');
const load=p=>import(require('node:url').pathToFileURL(path.resolve(p)));
(async()=>{
 const domain=await load('src/core/system-pick-rules.mjs'),screen=await load('public/nova/market.js');
 async function probe(patch={},execution={},testReopen=false) {
  const after=[];
  try{
   const x=harness({after:f=>after.push(f)},{stocks:[]});
   x.c.loadSystemPickRules=async()=>domain;
   x.c.reviewRecommendationNews=()=>({canRecommend:true,status:'available'});
   x.c.aShareCalendarDate=(ts=now)=>req('./src/core/a-share-calendar').aShareCalendarDate(ts);
   vm.runInContext([section('function reviewSnapshotFields(','function researchSnapshotFields('),section('async function followSystemPicks','async function rebuildPool')].join('\n'),x.c);
   const original=wire({canNotify:true,floatCap:70e8,turnover:3,pct:1,...patch});
   const candidate={...x.c.reviewSnapshotFields(original),code,name:original.name,price:original.price,pct:1,score:90,paths:['温和连阳']};
   const {set}=prescreenCandidates([original],{baseAt:at,tradeDay:day,isJunkName:()=>false,listedDaysAgo:()=>45,
      capTooSmall:q=>q.floatCap>0&&q.floatCap<40e8});
   const prescreen=set.has(code),usable=quoteUseEligibility(original,now).canNotify;
   x.c.ingestPx([wire({quoteAt:now-50,receivedAt:now-10,canNotify:true,...execution})]);
   const quote=x.c.paperAuthorityQuotes()[code];
   const before=fs.readFileSync(x.file);
   const display=screen.selectResearchPicks({trading:true,pool:[candidate],poolDay:day},{now});
   const followed=()=>x.c.followSystemPicks([candidate],day);
   await followed();
   if(testReopen){
     const service=req('./src/core/paper-application-service').createPaperApplicationService;
     x.c.PAPER.pool=service({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===day}}).legacy();
     await followed();
   }
   const book=x.app.read();
   const count=book.account.events.length;
   if(!count)assert.deepEqual(fs.readFileSync(x.file),before);
   assert.equal(x.failures.length,0);assert.equal(x.notices.length,count);
   return {prescreen,usable,executionUsable:!!quote,display:display.items.length,count};
  }finally{after.forEach(f=>f());}
 }

 const controls=[{}, {firstKnownAt:at}, {validUntil:now}, {quoteAt:now-18000},
  {quality:{code,receivedAt:at}}, {feed:{quoteSource:'tencent',tradeDate:day}}];
 for(const good of controls){
  const r=await probe(good,{},true);
  assert.ok(r.prescreen);assert.equal(r.display,1);assert.equal(r.count,1);
 }
 const executionVeto=[{revoked:true},{validUntil:now-1},{quoteAt:now-16000}];
 for(const bad of executionVeto){
  const r=await probe({},bad);
  assert.equal(r.executionUsable,false);assert.equal(r.count,0);
 }
 const probes={};
 for(const k of ['firstKnownAt','availableAt','capturedAt','knownAt','recordedAt','revisedAt','retrievedAt','quoteAvailableAt'])probes[k]={[k]:now+1};
 for(const k of ['validUntil','expiresAt','withdrawnAt','revokedAt','quoteWithdrawnAt','quoteRevokedAt'])probes[k]={[k]:now-1};
 for(const k of ['revoked','withdrawn','partial','delayed','isStale','suspended','sourceConflict'])probes[k]={[k]:true};
 for(const k of ['status','state','feedStatus','quoteMissingReason'])probes[k]={[k]:'withdrawn'};
 for(const k of ['quality','feed']){
  for(const [field,value] of Object.entries({canNotify:false,canTrade:false,revoked:true,status:'withdrawn',
     receivedAt:now+1,firstKnownAt:now+1,revisedAt:now+1,validUntil:now-1,quoteAt:now-1,
     code:'600001',symbol:'600001',quoteSource:'eastmoney',tradeDate:'2026-11-05'}))
     probes[k+'.'+field]={[k]:{[field]:value}};
 }
 const seen={upstream:[],visible:[],bought:[],both:[]};
 for(const [key,edit] of Object.entries(probes)){
  const r=await probe(edit);
  assert.equal(r.usable,false,'source '+key);
  assert.equal(r.executionUsable,true,'execution '+key);
  if(r.prescreen)seen.upstream.push(key);
  if(r.display)seen.visible.push(key);
  if(r.count)seen.bought.push(key);
  if(r.prescreen&&r.count)seen.both.push(key);
 }
 const counts=Object.fromEntries(Object.entries(seen).map(([k,v])=>[k,v.length]));
 console.log(JSON.stringify({isolated:true,positive:controls.length,executionVeto:executionVeto.length,
  sourceVeto:Object.keys(probes).length,counts,seen}));
 if(counts.bought||counts.visible)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
