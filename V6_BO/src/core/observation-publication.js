'use strict';
// Observation journals use immutable sequence numbers. Never replace an existing
// revision or delete a stage belonging to another publisher.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {readBoundedEvidenceBytes}=require('./bounded-evidence-json');

function syncJournal(dir){
 const fd=fs.openSync(dir,fs.constants.O_RDONLY|fs.constants.O_DIRECTORY|fs.constants.O_NOFOLLOW);
 try{fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
}
function publishObservation(file,serialized,beforeLink){
 const bytes=Buffer.from(serialized);
 const verify=name=>{
  const {raw}=readBoundedEvidenceBytes(name,{maxBytes:bytes.length,rejectPublic:true,localOnly:true,requireMode600:true});
  if(!raw.equals(bytes))throw Error('观察档案写入回读不一致');
 };
 const temp=file+'.'+crypto.randomBytes(8).toString('hex')+'.tmp';
 const fd=fs.openSync(temp,'wx',0o600);
 try{
  try{fs.writeFileSync(fd,bytes);fs.fsyncSync(fd);}finally{fs.closeSync(fd);}
  verify(temp);
  beforeLink?.();
  try{fs.linkSync(temp,file);}
  catch(error){if(error.code==='EEXIST')return false;throw error;}
 }finally{
  try{fs.unlinkSync(temp);}catch(error){if(error.code!=='ENOENT')throw error;}
 }
 syncJournal(path.dirname(file));
 verify(file);
 return true;
}
module.exports={publishObservation,syncJournal};
