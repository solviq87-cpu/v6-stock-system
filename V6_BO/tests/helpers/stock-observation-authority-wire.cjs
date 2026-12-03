'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {isMainThread,workerData}=require('node:worker_threads');
const {setTimeout:pause}=require('node:timers/promises');
const transport=process.env.FAYO_TEST_STOCK_WIRE;
async function supplierReady(){
 fs.writeFileSync(transport+'.started','1');
 const deadline=Date.now()+8000;
 while(!fs.existsSync(transport+'.reply')&&Date.now()<deadline)await pause(10);
 if(!fs.existsSync(transport+'.reply'))throw Error('isolated supplier continuation timed out');
}
if(!isMainThread&&workerData?.__v6StockObservationJob&&transport){
 const history=require('../../src/core/public-stock-history'),original=history.fetchPublicStockHistory;
 history.fetchPublicStockHistory=(query,dependencies)=>original(query,{...dependencies,requestJson:async()=>{
  await supplierReady();
  return {raw:Buffer.from(JSON.stringify({code:0,data:{sh600000:{day:[
   ['2026-03-02','10','11','11','9','100'],['2026-03-03','11','12','12','10','100']
  ]}}}))};
 }});
 const sectors=require('../../src/core/eastmoney-current-board-members'),boards=sectors.fetchEastmoneyCurrentBoards;
 sectors.fetchEastmoneyCurrentBoards=(query,dependencies)=>boards(query,{...dependencies,requestJson:async target=>{
  await supplierReady();
  const industry=new URL(target).searchParams.get('fs').includes('t:2');
  return {raw:JSON.stringify({rc:0,data:{total:1,diff:[{f12:industry?'BK1034':'BK1234',f14:'隔离板块',f3:1,
   f62:100,f6:10000,f124:Math.floor(Date.now()/1000)}]}})};
 }});
}
async function exercise(dir){
 const {runStockObservationJob}=require('../../src/server/stock-observation-job');
 const {revokeNoticeAuthority}=require('../../src/research/shortline-notice-scheduler');
 const payload={symbol:'600000',provider:'tencent',historyDays:120,includeContext:false};
 for(const mode of ['revoked','repromoted','workspace-commit','interactive-revoked','sectors-revoked','allowed','sectors-allowed']){
  const root=path.join(dir,mode);
  const options={jobGroup:'automatic',observationRoot:path.join(root,'observation'),workspaceRoot:path.join(root,'workspace'),memoryRoot:path.join(root,'memory')};
  const sector=mode.startsWith('sectors-');
  if(sector||mode==='interactive-revoked')options.jobGroup='interactive';
  if(sector){options.action='capture-public-sectors';options.publicSectorRoot=path.join(root,'sectors');}
  fs.rmSync(transport+'.started',{force:true});fs.rmSync(transport+'.reply',{force:true});
  let allowed=true;
  const current=()=>{
   if(mode==='workspace-commit'&&fs.existsSync(options.workspaceRoot)&&fs.readdirSync(options.workspaceRoot).some(name=>name.startsWith('.stage-')))allowed=false;
   return allowed;
  };
  const task=runStockObservationJob(sector?{}:payload,options,{authorize:current});
  const deadline=Date.now()+8000;
  while(!fs.existsSync(transport+'.started')&&Date.now()<deadline)await pause(10);
  assert.ok(fs.existsSync(transport+'.started'),'original worker reached the isolated supplier');
  if(mode==='revoked'||mode==='interactive-revoked'||mode==='sectors-revoked')allowed=false;
  if(mode==='repromoted'){allowed=false;revokeNoticeAuthority();allowed=true;}
  fs.writeFileSync(transport+'.reply','1');
  const result=await task;
  const files=folder=>fs.existsSync(folder)?fs.readdirSync(folder,{recursive:true}).filter(f=>f.endsWith('.json')):[];
  if(mode==='sectors-allowed'){
   assert.equal(result.ok,true);assert.ok(files(options.publicSectorRoot).some(f=>f.includes('snapshots')));
  }else if(mode==='allowed'){
   assert.equal(result.ok,true);assert.equal(result.result.workspace.status,'saved');
   assert.ok(files(options.workspaceRoot).length>=2);assert.ok(files(options.observationRoot).length>0);
  }else{
   assert.equal(result.code,'WORKSPACE_AUTH_REVOKED',mode);
   assert.equal(result.httpStatus,403);assert.equal(files(options.workspaceRoot).length,0);
   if(mode==='workspace-commit')assert.ok(files(options.observationRoot).length>0,'authorized earlier commits survive');
   else{
    assert.equal(files(root).length,0,'no durable research or failure diagnostic after revocation');
    if(sector&&fs.existsSync(options.publicSectorRoot))
     assert.ok(!fs.readdirSync(options.publicSectorRoot,{recursive:true}).some(f=>f.endsWith('.bin')),'revocation prevents original sector bytes from being published');
   }
  }
 }
}
module.exports={exercise};
