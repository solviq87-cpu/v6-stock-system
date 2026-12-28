'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {writePrivateSettings,syncDirectory}=require('./settings-paths');
const markerFor=file=>file+'.write-pending';
function syncParent(file,io){
 const fd=io.openSync(path.dirname(file),'r');
 try{syncDirectory(io,fd);}finally{io.closeSync(fd);}
}
// A durable pending marker must precede replacement. Keep it on any failed
// replacement/rollback, or interrupted process, even when the new JSON has a
// valid hash. Only a new verified save clears it. This assumes one writer.
function writeRecoverableMarketSnapshot(file,text,{io=fs}={}){
 const marker=markerFor(file);
 writePrivateSettings(file,text,{io,beforeRename:()=>{
  const flags=io.constants.O_CREAT|io.constants.O_RDWR|(io.constants.O_NOFOLLOW||0)|(io.constants.O_NONBLOCK||0);
  const fd=io.openSync(marker,flags,0o600);
  try{
   if(!io.fstatSync(fd).isFile())throw Error('MARKET_SNAPSHOT_MARKER_INVALID');
   io.fsyncSync(fd);
  }finally{io.closeSync(fd);}
  syncParent(file,io);
 }});
 // The underlying writer has verified the replacement and directory sync.
 // An interrupted/failed marker cleanup may suppress a good snapshot, but
 // cannot promote an unverified generation. Never delete its backup here.
 io.unlinkSync(marker);
 syncParent(file,io);
}
function assertMarketSnapshotRecoverable(file,io=fs){
 try{io.lstatSync(markerFor(file));}
 catch(error){if(error.code==='ENOENT')return;throw Error('MARKET_SNAPSHOT_RECOVERY_UNCERTAIN');}
 throw Error('MARKET_SNAPSHOT_RECOVERY_UNCERTAIN');
}
module.exports={writeRecoverableMarketSnapshot,assertMarketSnapshotRecoverable};
