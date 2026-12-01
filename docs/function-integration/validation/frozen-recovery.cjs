'use strict';
// Real child process loss, real isolated files, constructed signals only.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict'),crypto=require('node:crypto'),{spawnSync}=require('node:child_process');
const codeRoot=path.resolve(__dirname,'../../..');
const {freezeBoard,dailyReview}=require(path.join(codeRoot,'V6_BO/src/core/daily-pick-review'));
const {readEvents}=require(path.join(codeRoot,'V6_BO/src/core/research-workspace-store'));
const day='2026-11-20',at=Date.parse(day+'T10:00:00+08:00'),authorized=()=>true;
const sha=bytes=>crypto.createHash('sha256').update(bytes).digest('hex');
function makeBoard(zero) {
 const id=sha('isolated-selected-decision');
 const scan={status:'finished',outcome:zero?'screened-empty':'selected',enabled:true,unassessed:0,
  selected:zero?0:1,examined:1,validQuotes:1,receipt:{day,receivedAt:at-1000,finishedAt:at-500,
   observed:2,prescreened:1,scored:1,currentHistory:1,evidenceMissing:0,
   coverage:{uniqueReceived:2,positivePrices:2,invalidIdentifiers:0,duplicates:0}}};
 return {authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'isolated-integration',
  scan,weather:{status:'green',canConsider:true},reasons:[],cards:zero?[]:[{code:'600000',name:'隔离合成样本',authority:'fayo-decision-center',day,
   decisionId:id,reason:'隔离样本的原始触发记录',priceBasis:'unadjusted',plan:{decisionId:id,buyLow:9.8,buyHigh:10,target:12,stop:9},
   quoteBasis:{code:'600000',price:10,source:'tencent',quoteAt:at-500,receivedAt:at-200}}]};
}
function disk(dir) {
 if(!fs.existsSync(dir))return [];
 return fs.readdirSync(dir).sort().map(name=>{
  const file=path.join(dir,name),stat=fs.statSync(file);
  return {name,bytes:stat.size,mode:(stat.mode&0o777).toString(8),sha256:sha(fs.readFileSync(file))};
 });
}
function child(root,mode) {
 const linked=fs.linkSync,target=path.join(root,day,'000001.json');
 fs.linkSync=function(source,dest){
  if(dest===target&&mode==='before-link')process.kill(process.pid,'SIGKILL');
  const result=linked.call(this,source,dest);
  if(dest===target&&mode==='after-link')process.kill(process.pid,'SIGKILL');
  return result;
 };
 const result=freezeBoard(root,makeBoard(mode==='zero'),{now:at,authorize:authorized});
 console.log(JSON.stringify({hash:result.hash,sequence:result.sequence}));
}
if(process.argv[2]==='child')child(process.argv[3],process.argv[4]);
else{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-freeze-crash-')),reports=[];
 try{
  const run=(dir,mode)=>spawnSync(process.execPath,[__filename,'child',dir,mode],{encoding:'utf8',timeout:25000});
  for(const phase of ['before-link','after-link','normal','zero']){
   const dir=path.join(root,phase),journal=path.join(dir,day);
   const original=run(dir,phase);
   if(phase.includes('link'))assert.equal(original.signal,'SIGKILL',original.stderr);
   else assert.equal(original.status,0,original.stderr);
   const before=disk(journal),committedBefore=readEvents(journal);
   assert.equal(committedBefore.length,phase==='before-link'?0:1);
   const replay=run(dir,phase==='zero'?'zero':'retry');
   assert.equal(replay.status,0,replay.stderr);
   const after=disk(journal),events=readEvents(journal);
   assert.equal(events.length,1);
   assert.equal(JSON.parse(replay.stdout).hash,events[0].hash);
   const same=(before.find(f=>f.name==='000001.json')?.sha256||null);
   if(same)assert.equal(same,after.find(f=>f.name==='000001.json').sha256);
   const duringWeekend=dailyReview({root:dir,workspaceRoot:path.join(root,'unused'),day,now:Date.parse('2026-11-22T16:00:00+08:00')});
   assert.equal(duringWeekend.lastFreezeHash,events[0].hash);
   assert.equal(duringWeekend.status,phase==='zero'?'screened-empty':'selected');
   if(phase!=='zero')assert.deepEqual(duringWeekend.rows[0].windows.map(w=>w.target),['2026-11-23','2026-11-25','2026-11-27']);
   const final=disk(journal);assert.deepEqual(final,after);
   reports.push({phase,firstExitCode:original.status,firstSignal:original.signal,committedBefore:committedBefore.length,committedAfter:events.length,
    before,after,oldCommitSha256:same,freezeEventHash:events[0].hash,friday:day,weekendReadStatus:duringWeekend.status,
    nextWindow:duringWeekend.rows[0]?.windows[0]||null,weekendReadChangedBytes:false,retryExit:replay.status});
  }
  console.log(JSON.stringify({checkedAt:new Date().toISOString(),scope:'isolated-real-disk-and-SIGKILL-with-constructed-inputs',node:process.version,
   filesystemPowerLossVerified:false,productionVolumeVerified:false,realSelectedLists:0,reports},null,2));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
