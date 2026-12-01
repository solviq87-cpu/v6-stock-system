'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),zlib=require('node:zlib');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const {workspaceView}=require(path.join(root,'V6_BO/src/core/research-workspace'));
const dir=path.join(root,'docs/validation/fayo-intelligence-quality-20261130/live-intake');
const receipt=JSON.parse(fs.readFileSync(path.join(dir,'consumer-receipt.json')));
const index=JSON.parse(fs.readFileSync(path.join(dir,'ARCHIVE_INDEX.json')));
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-frozen-actual-forward-'));
const sha=buf=>crypto.createHash('sha256').update(buf).digest('hex');
try{
 const now=Date.now(),files=[];
 for(const r of index.items.filter(x=>x.path.startsWith('archive/'))){
  const compressed=fs.readFileSync(path.join(dir,r.path)),raw=zlib.gunzipSync(compressed);
  assert.equal(sha(compressed),r.compressedSha256);assert.equal(sha(raw),r.sha256);
  const file=path.join(tmp,path.basename(r.path,'.gz'));
  fs.writeFileSync(file,raw,{mode:0o600});files.push({name:path.basename(file),sha256:sha(raw)});
 }
 const views=[receipt.asOf,now].map(asOf=>{
  const v=workspaceView(tmp,{asOf,runId:receipt.runId,symbol:receipt.symbol},{now:asOf});
  assert.equal(v.selectedRun.id,receipt.runId);assert.equal(v.canTrade,false);assert.equal(v.canNotify,false);
  assert.equal(v.scorecard.attemptTotal,16);
  const attempts=v.scorecard.attempts.filter(a=>[5,20,60].includes(a.horizon)).map(a=>({
   system:a.system,horizon:a.horizon,signalDay:a.signalDate,registered:a.preregistered,
   originalEntry:a.entryDate,originalExit:a.exitDate,dueAt:a.evaluationDueAt,calendarHash:a.calendarHash,
   status:a.status,netReturnPct:a.netReturnPct,benchmarkExcessPct:a.matchedCostExcessReturnPct
  }));
  assert.equal(attempts.length,12);
  assert.ok(attempts.every(a=>a.registered&&a.status==='unknown'&&a.netReturnPct===null));
  return {asOf,asOfUtc:new Date(asOf).toISOString(),attempts,scope:'same original journal at requested cutoff',maturedEffectSamples:0};
 });
 const bytesUnchanged=files.every(f=>sha(fs.readFileSync(path.join(tmp,f.name)))===f.sha256);
 assert.equal(bytesUnchanged,true);
 console.log(JSON.stringify({checkedAt:new Date(now).toISOString(),symbol:receipt.symbol,runId:receipt.runId,
  originalArchiveFiles:files,bytesUnchanged,realPrivateFrozenLists:null,networkRequests:0,views},null,2));
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
