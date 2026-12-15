'use strict';
// Only the DAT diagnostic partitions. The shared workspace store ignores
// .stage files when verifying its committed chain. A killed writer can leave
// one behind both before and after linking the permanent name.
const fs=require('node:fs'),path=require('node:path');
const {appendEvent}=require('./research-workspace-store');
const {isLockRecoveryArtifact}=require('./account-process-lock');
const MAX_STAGES=8,MAX_FILE=2*1024*1024,MAX_TOTAL=128*1024*1024;

function appendDataDiagnostic(root,data,{requestId,expectedRevision,beforeCommit}){
 let admitted=false;
 function checkPartition({reused}){
  if(reused)return true; // acknowledgment only, no new staging file
  // The original writer runs this under its own permanent lock, first
  // before allocation and again after fsync, immediately before publication.
  const names=fs.readdirSync(root);
  const stages=names.filter(n=>/^\.stage-[a-f0-9]{24}$/.test(n));
  if(stages.length>(admitted?MAX_STAGES:MAX_STAGES-1))throw Error('数据档案暂存数量到顶，暂停新增并保留原件');
  // With only the active stage the shared writer has already charged the
  // exact new size. Scan stored inodes only if a previous stage remains.
  if(stages.length>(admitted?1:0)){
   const seen=new Set();
   let used=0;
   for(const name of names){
    if(name==='workspace.guard'||isLockRecoveryArtifact('workspace',name))continue;
    const st=fs.lstatSync(path.join(root,name),{bigint:true});
    if(!st.isFile()||st.size>BigInt(MAX_FILE)||(st.mode&0o077n)!==0n)
     throw Error('数据档案暂存文件类型、容量或权限异常');
    const id=st.dev+':'+st.ino;
    if(seen.has(id))continue; // post-link crash, same bytes, two names
    seen.add(id);used+=Number(st.size);
   }
   // Leave space before writing even if the next interruption occurs
   // between file fsync and the second locked callback.
   if(used+(admitted?0:MAX_FILE)>MAX_TOTAL)throw Error('数据档案含暂存文件超过容量，禁止覆盖');
  }
  admitted=true;
  return true;
 }
 return appendEvent(root,'diagnostic',data,{requestId,expectedRevision,beforeCommit,beforeCommitLocked:checkPartition});
}
module.exports={appendDataDiagnostic};
