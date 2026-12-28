'use strict';
// SYS12: 100 retained daily series, isolated workspace. No quote collection.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict');
const {adaptMemoryResearch}=require('../src/strategy/cached-kline-adapter');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {readEvents,digest}=require('../src/core/research-workspace-store');
const {cacheInputs}=require('../src/server/research-disk-operations');
async function verify(directory,root){
 const stocks=[],now=Date.now();
 for(const file of fs.readdirSync(directory).sort()){
  if(!/^\d{6}\.json$/.test(file))continue;
  const raw=JSON.parse(fs.readFileSync(path.join(directory,file)));
  if(raw.src!=='tx'||raw.adjust!=='qfq'||raw.receivedAt<now-86400000||raw.code!==file.slice(0,6))continue;
  const {stock}=adaptMemoryResearch(raw.code,raw,{cachedAt:raw.receivedAt,now});
  if(stock)stocks.push(stock);
  if(stocks.length===100)break;
 }
 assert.equal(stocks.length,100);
 const payload={action:'research-input',operation:'scan',workspaceRoot:root,options:{stocks},
  metadata:{provenance:'server-memory-cache-unverified',cacheEvidence:cacheInputs(stocks)}};
 let checks=0;
 const revoked=await runWorkspaceJob(payload,{authorize:()=>++checks<3});
 assert.equal(revoked.httpStatus,403);
 assert.equal(readEvents(root).length,0);
 const start=performance.now();
 let ticks=0,last=start,maxGap=0;
 function beat(){const at=performance.now();maxGap=Math.max(maxGap,at-last);last=at;}
 const timer=setInterval(()=>{beat();ticks++;},10);
 let result;
 try{
  const first=runWorkspaceJob(payload,{authorize:()=>true});
  const others=await Promise.all(Array.from({length:8},()=>runWorkspaceJob(payload,{authorize:()=>true})));
  assert(others.every(r=>r.code==='WORKSPACE_BUSY'&&r.httpStatus===503));
  result=await first;
 }finally{clearInterval(timer);beat();}
 const elapsed=last-start;
 assert.equal(result.ok,true,result.error);
 assert.equal(result.verifiedLive,false);
 assert.equal(result.result.items.length,stocks.length);
 const events=readEvents(root);
 assert.equal(events.filter(e=>e.kind==='screen').length,1);
 assert.equal(events.find(e=>e.kind==='screen').hash,result.result.workspace.runId);
 assert(ticks>0);
 return {now,stocks:stocks.length,bars:stocks.reduce((n,s)=>n+s.bars.length,0),source:'tx',basis:'qfq',
  inputs:digest(payload.metadata.cacheEvidence),runId:result.result.workspace.runId,revoked:revoked.httpStatus,revokedWrites:0,
  busy:8,published:1,elapsedMs:Math.round(elapsed),timerMs:10,ticks,maxGapMs:Math.ceil(maxGap),live:false};
}
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-input167-'));
verify(process.argv[2],root).then(r=>console.log(JSON.stringify(r))).finally(()=>fs.rmSync(root,{recursive:true,force:true}));
