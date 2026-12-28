#!/usr/bin/env node
'use strict';
// #168 FN106/109 STR08. The existing unadjusted cache66 sample.
// Use the original read adapters and disk worker functions. No server,
// provider, account or delivery. Store only in a new directory per case.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createRequire}=require('node:module'),req=createRequire(path.resolve('server.js'));
const file=path.resolve('tests/cache66.test.js'),src=fs.readFileSync(file,'utf8');
const end=src.indexOf("\ntest('");assert.ok(end>0);
const {sample,adaptMemoryResearch,ledgerBacktest,scanUniverse}=Function('require',src.slice(0,end)+
 '\nreturn {sample,adaptMemoryResearch,ledgerBacktest,scanUniverse}')(createRequire(file));


const {snapshotInputs,runDiskOperation}=req('./src/server/research-disk-operations');
const code='600519',codes=[code];
const opts={beforeCommit:()=>true,now:Date.now(),saveScreen:req('./src/core/research-workspace').saveScreen};
function payload(){
 const k=sample(); k.receivedAt=opts.now-2000;
 return k;
}
function save(root,k){
 const entries=snapshotInputs(codes,new Map([[code,k]]),new Map([[code,k.receivedAt]]));
 return runDiskOperation({operation:'save',root,codes,entries,workspaceRoot:path.join(root,'workspace')},opts);
}
function read(root,operation='ledger'){
 return runDiskOperation({operation,root,codes,workspaceRoot:path.join(root,'workspace')},opts);
}
function dir(){return fs.mkdtempSync(path.join(require('node:os').tmpdir(),'fayo-fixture-wb-'));}

function trial(p){
 const results={};
 const stock=ledger=>adaptMemoryResearch(code,p,{now:opts.now,cachedAt:p.receivedAt,ledger}).stock;
 const chart=stock(false),account=stock(true);
 results.memoryScan=!!(chart&&scanUniverse({stocks:[chart],now:opts.now}).items[0].quality.usable);
 const direct=account&&ledgerBacktest({stocks:[account],strictHistoricalStatus:true,start:27,topN:3});
 results.memoryLedger=!!direct?.equity?.length;
 const root=dir();
 try{
  const saved=save(root,p),count=saved.saved.length;
  results.saved=count===1;
  const chart=read(root,'scan'),ledger=read(root);
  results.diskScan=!!chart.result?.items?.[0]?.quality?.usable;
  results.diskLedger=!!ledger.result?.equity?.length;
  if(ledger.ok&&direct){
   assert.deepEqual(ledger.result.equity,direct.equity);
   assert.deepEqual(ledger.result.orders,direct.orders);
  }
  if(!count)assert.equal(fs.existsSync(path.join(root,code+'.json')),false);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
 return results;
}
const metrics={synthetic:true,external:false,controls:0,adverse:0,hits:{},missed:[]};
for(const level of ['batch','bar'])for(const layer of ['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality']){
 for(const [key,value]of Object.entries({valid:true,withdrawn:true,revoked:true,publishedAt:opts.now+1000,
   receivedAt:opts.now+1000,firstKnownAt:opts.now+1000,availableAt:opts.now+1000})){
  const p=payload(),bar=p.rows[26];
  let target=level==='batch'?p:bar;
  for(const part of layer?layer.split('.'):[])target=target[part]??={};
  if(key==='valid')target.publishedAt=level==='batch'?p.receivedAt:bar.knownAt;
  else target[key]=value;
  const status=trial(p),id=[level,layer||'root',key].join('.');
  if(key==='valid'){
   metrics.controls++;
   if(!Object.values(status).every(Boolean))metrics.missed.push({id,status});
  }else{
   metrics.adverse++;
   for(const [stage,passed]of Object.entries(status))if(passed)(metrics.hits[stage]??=[]).push(id);
  }
 }
}
// An invalid successor may neither displace nor damage a previously readable snapshot.
const root=dir();
try{
 const file=path.join(root,code+'.json');
 assert.equal(save(root,payload()).saved.length,1);
 const bytes=fs.readFileSync(file),next=payload();
 next.receivedAt+=1;
 next.rows[26].sourceReceipt={quality:{revoked:true}};
 const result=save(root,next);
 metrics.oldPreserved=result.saved.length===0&&fs.readFileSync(file).equals(bytes)&&read(root).ok===true;
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log(JSON.stringify(metrics));
assert.deepEqual(metrics.missed,[]);assert.deepEqual(metrics.hits,{});assert.equal(metrics.oldPreserved,true);
