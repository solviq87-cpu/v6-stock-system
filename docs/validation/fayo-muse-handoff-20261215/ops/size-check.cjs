// Synthetic envelope using the measured byte count only. No production files.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const assert=require('node:assert/strict');
const base=process.cwd()+'/V6_BO/';
const {runWorkspaceJob}=require(base+'src/server/research-workspace-job.js');
const {extendedArchiveHeadroom}=require(base+'src/research/shortline-archive-capacity.js');
const bytes=83234527,M=1024*1024;
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-archive-shape-'));
const file=path.join(root,'research.json'),day='2026-11-20',knownAt=Date.parse('2026-11-23T16:00:00+08:00');
const payload={action:'shortline-public-market',root,day,rows:[{date:day,knownAt,source:'fixture',upLimit:1}]};
const sha=s=>crypto.createHash('sha256').update(s).digest('hex');
function seed(){
 const state=JSON.parse(fs.readFileSync(file,'utf8')).state;
 state.fixturePadding='';
 const pack=()=>JSON.stringify({digest:sha(JSON.stringify(state)),state});
 state.fixturePadding='x'.repeat(bytes-Buffer.byteLength(pack()));
 const body=pack();assert.equal(Buffer.byteLength(body),bytes);fs.writeFileSync(file,body);return sha(body);
}
(async()=>{
 const result={fixture:'single ASCII padding; only file length matched',node:process.version,bytes};
 for(const [stage,s,h] of [['read',4,3],['write',3,1]]){
  const sys=s*bytes+64*M,heap=h*bytes+64*M;
  assert.equal(extendedArchiveHeadroom(bytes,stage,sys-1,heap),false);
  assert.equal(extendedArchiveHeadroom(bytes,stage,sys,heap-1),false);
  assert.equal(extendedArchiveHeadroom(bytes,stage,sys,heap),true);
  result[stage]={system:sys,heap,oneByteBelowRejected:true};
 }
 const init=await runWorkspaceJob(payload,{authorize:()=>true});
 assert.equal(init.ok,true);
 const hash=seed();
 const after=await runWorkspaceJob({...payload,rows:[{...payload.rows[0],knownAt:knownAt+1,upLimit:2}]},{authorize:()=>true});
 const raw=fs.readFileSync(file),content=JSON.parse(raw);
 assert.equal(content.digest,sha(JSON.stringify(content.state)));
 result.saved=after.ok;result.code=after.code||null;result.http=after.httpStatus||null;
 result.unchanged=sha(raw)===hash;
 result.oldRevision=init.result.revision;
 result.newRevision=content.state.revision;
 if(after.ok){assert.equal(content.state.revision,init.result.revision+1);assert.equal(content.state.market.find(x=>x.date===day).upLimit,2);}
 else assert.equal(result.unchanged,true);
 console.log(JSON.stringify(result,null,2));
})().finally(()=>fs.rmSync(root,{recursive:true,force:true})).catch(e=>{console.error(e.name,e.message);process.exitCode=1;});
