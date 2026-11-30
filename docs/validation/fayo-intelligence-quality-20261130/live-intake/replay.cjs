'use strict';
// Re-read the exact archived public-source run at its original cutoff. No network,
// acquisition, account access, prediction training, order or notification call.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),zlib=require('node:zlib');
const crypto=require('node:crypto'),assert=require('node:assert/strict');
const repo=process.env.FAYO_REPO_ROOT||path.resolve(__dirname,'../../../..');
const {workspaceView}=require(path.join(repo,'V6_BO/src/core/research-workspace'));
const receipt=JSON.parse(fs.readFileSync(path.join(__dirname,'consumer-receipt.json'),'utf8'));
const index=JSON.parse(fs.readFileSync(path.join(__dirname,'ARCHIVE_INDEX.json'),'utf8'));
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-public-research-replay-'));
try{
 for(const item of index.items){
  const archived=fs.readFileSync(path.join(__dirname,item.path));
  if(item.compressedSha256)assert.equal(sha(archived),item.compressedSha256);
  const raw=item.path.endsWith('.gz')?zlib.gunzipSync(archived):archived;
  assert.equal(raw.length,item.originalBytes);assert.equal(sha(raw),item.sha256);
  if(item.path.startsWith('archive/'))fs.writeFileSync(path.join(root,path.basename(item.path,'.gz')),raw,{mode:0o600});
 }
 const before=fs.readdirSync(root).sort();
 const view=workspaceView(root,{asOf:receipt.asOf,runId:receipt.runId,symbol:receipt.symbol},{now:receipt.asOf});
 assert.equal(view.selectedRun.id,receipt.runId);
 assert.equal(view.selectedRun.bars.length,120);
 assert.equal(view.selectedRun.evaluationProtocol.preregistered,true);
 assert.equal(view.scorecard.attemptTotal,16);
 assert.equal(view.scorecard.evaluation.invalidProtocolAttempts,0);
 assert.equal(view.scorecard.groups.reduce((n,g)=>n+g.modeledCount,0),0);
 assert.equal(view.canTrade,false);assert.equal(view.canNotify,false);
 assert.equal(view.dailyConclusion.delivery.status,'report-only');
 assert.equal(view.dailyConclusion.priority.length,0);
 assert.deepEqual(fs.readdirSync(root).sort(),before);
 console.log(JSON.stringify({scope:'archived-real-public-source-replay',runId:receipt.runId,
  asOf:receipt.asOf,bars:120,attempts:16,modeledOutcomes:0,matureIndependentEffectSamples:0,
  sourceStatus:receipt.sourceStatus,archiveIntegrity:true,networkCalls:0,messagesSent:0,
  canTrade:view.canTrade,canNotify:view.canNotify,effectVerified:false},null,2));
}finally{fs.rmSync(root,{recursive:true,force:true});}
