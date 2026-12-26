'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {deepResearchHttp}=require('../src/server/deep-research-http');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const Store=require('../src/core/research-workspace-store');
// Isolated research archives and declared inputs; no account or external I/O.
async function deep(phase){
 let replica=false,jobs=0,reports=0,workerAuthorized=null;const out={};
 const writing=phase==='snapshot-write',req={method:writing?'POST':'GET',headers:{}};
 const res={writeHead:status=>out.status=status,end:body=>out.body=JSON.parse(body)};
 const change=()=>{replica=true;revokeNoticeAuthority();replica=false;};
 const body=writing?JSON.stringify({revision:0,requestId:'epoch_http_write_001',type:'events',records:[]}):'';
 await deepResearchHttp(req,res,{url:new URL('http://localhost/api/research/deep'+(writing?'/evidence':'')),body,
  authenticate:()=>true,isReplica:()=>replica,
  readSnapshot:async()=>{if(phase==='snapshot-write')change();return {};},
  job:async(payload,{authorize})=>{jobs++;if(phase==='worker-read')change();workerAuthorized=authorize();
   const now=Date.now();
   const research=require('../src/core/deep-research-evidence').buildDeepResearchEvidence({},{asOf:now});
   return {ok:true,result:{mode:'fayo-deep-research',schemaVersion:1,generatedAt:now,revision:0,
    researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,research}};},onReport:()=>reports++});
 return {...out,jobs,reports,workerAuthorized};
}
test('deep request cannot start a write after the original snapshot crossed a restored role',async()=>{
 const r=await deep('snapshot-write');assert.equal(r.status,403);assert.equal(r.jobs,0);assert.equal(r.reports,0);
});
test('deep worker callback stays revoked and its late report cannot become current',async()=>{
 const r=await deep('worker-read');assert.equal(r.workerAuthorized,false);assert.equal(r.status,403);
 assert.equal(r.reports,0);assert.equal(r.body.result,undefined);
});
function rootFor(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-r-role-epoch-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'private-research');}
const settings=root=>({action:'settings',root,guardWorkspaceWrite:true,input:{action:'preferences',
 value:{objective:'declared isolated authority test'},expectedRevision:0,requestId:'epoch_settings_001'}});
test('queued original settings cannot start under a new authority after immediate revocation',async t=>{
 const root=rootFor(t),pending=runWorkspaceJob(settings(root),{authorize:()=>true});revokeNoticeAuthority();
 const r=await pending;assert.equal(r.httpStatus,403);assert.equal(r.ok,false);assert.deepEqual(Store.readEvents(root),[]);
 assert.equal(fs.existsSync(root),false);
});
test('actual worker commit handshake cannot revive an authorize callback that returns true after revocation',async t=>{
 const root=rootFor(t);let checkpoints=0;
 const r=await runWorkspaceJob(settings(root),{authorize:()=>{if(++checkpoints===2)revokeNoticeAuthority();return true;}});
 assert.ok(checkpoints>=2);assert.equal(r.httpStatus,403);assert.equal(r.ok,false);assert.deepEqual(Store.readEvents(root),[]);
});
test('identical readonly requests share within an authority but cannot join an older authority promise',async t=>{
 const root=rootFor(t),payload={action:'view',root,query:{},now:Date.now()};
 const old=runWorkspaceJob(payload),same=runWorkspaceJob(payload);assert.equal(old,same);revokeNoticeAuthority();
 const fresh=runWorkspaceJob(payload),[before,after]=await Promise.all([old,fresh]);
 assert.notEqual(old,fresh);assert.equal(before.httpStatus,403);assert.equal(before.result,undefined);
 assert.equal(after.ok,true);assert.equal(fs.existsSync(root),false);
});
test('fresh authorized requests preserve normal HTTP reports, settings and original request idempotence',async t=>{
 const h=await deep('unchanged');assert.equal(h.status,200);assert.equal(h.reports,1);assert.equal(h.workerAuthorized,true);
 const root=rootFor(t),payload=settings(root),first=await runWorkspaceJob(payload,{authorize:()=>true});
 assert.equal(first.ok,true);const before=Store.readEvents(root);
 const second=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(second.ok,true);assert.equal(second.reused,true);
 assert.deepEqual(Store.readEvents(root),before);
});
test('market archive refuses a stale primary even at the staged rename and preserves authorized retries',async t=>{
 const root=rootFor(t),file=path.join(root,'research.json'),day='2026-11-20',knownAt=Date.parse('2026-11-23T16:00:00+08:00');
 const payload={action:'shortline-public-market',root,day,rows:[{date:day,knownAt,source:'fixture',upLimit:1}]};
 const denied=await runWorkspaceJob(payload);
 assert.equal(denied.httpStatus,403);assert.equal(fs.existsSync(file),false);
 const pending=runWorkspaceJob(payload,{authorize:()=>true});
 await Promise.resolve();revokeNoticeAuthority();
 assert.equal((await pending).httpStatus,403);assert.equal(fs.existsSync(file),false);
 const first=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(first.ok,true);
 const original=fs.readFileSync(file);
 const next={...payload,rows:[{...payload.rows[0],knownAt:knownAt+1,upLimit:2}]};
 let staged=false;
 const revoked=await runWorkspaceJob(next,{authorize:()=>{
  if(fs.readdirSync(root).some(f=>f.startsWith('.research.json.')&&f.endsWith('.tmp'))){
   staged=true;revokeNoticeAuthority();
  }
  return true;
 }});
 assert.equal(staged,true);assert.equal(revoked.httpStatus,403);assert.deepEqual(fs.readFileSync(file),original);
 assert.deepEqual(fs.readdirSync(root).filter(f=>f.startsWith('.research.json.')),[]);
 const retry=await runWorkspaceJob(next,{authorize:()=>true});assert.equal(retry.ok,true);
 assert.equal(retry.result.revision,first.result.revision+1);
 assert.equal(JSON.parse(fs.readFileSync(file,'utf8')).state.market.find(r=>r.date===day).upLimit,2);
});
