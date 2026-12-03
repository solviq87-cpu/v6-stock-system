'use strict';
// One dedicated, operator-confirmed, shared free allowance. Never initialize
// a missing file or roll a previous month's balance into a new grant.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {withAccountLock}=require('./account-process-lock');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const owner=s=>typeof process.getuid!=='function'||String(s.uid)===String(process.getuid());
function reserveIfindCells(file,now){
 if(typeof file!=='string'||!path.isAbsolute(file)||!Number.isSafeInteger(now)||now<=0||now>=8e15)return false;
 const dir=path.dirname(file),month=new Date(now+28800000).toISOString().slice(0,7);
 const read=()=>{
  const d=fs.lstatSync(dir);
  if(!d.isDirectory()||d.isSymbolicLink()||!owner(d)||(d.mode&0o077)!==0)throw Error('private directory required');
  const {data,stat}=readBoundedJsonEvidence(file,{maxBytes:4096,rejectPublic:true,localOnly:true});
  if(!owner(stat)||stat.nlink!==1n||(stat.mode&0o077n)!==0n||data?.schemaVersion!==1||data.month!==month||
     !Number.isSafeInteger(data.remainingCells)||data.remainingCells<4||data.remainingCells>3000000||
     Object.keys(data).some(k=>!['schemaVersion','month','remainingCells'].includes(k)))throw Error('invalid free allowance');
  return data;
 };
 try{
  read();
  return withAccountLock(file,()=>{
   const data=read(),temp=path.join(dir,'.ifind-budget-'+crypto.randomBytes(12).toString('hex'));
   let fd,dirfd,renamed=false;
   try{
    fd=fs.openSync(temp,fs.constants.O_WRONLY|fs.constants.O_CREAT|fs.constants.O_EXCL|(fs.constants.O_NOFOLLOW||0),0o600);
    fs.writeFileSync(fd,JSON.stringify({...data,remainingCells:data.remainingCells-4})+'\n','utf8');
    fs.fsyncSync(fd);fs.closeSync(fd);fd=undefined;
    fs.renameSync(temp,file);renamed=true;
    dirfd=fs.openSync(dir,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY||0));fs.fsyncSync(dirfd);
    return true;
   }finally{
    if(fd!==undefined)fs.closeSync(fd);
    if(dirfd!==undefined)fs.closeSync(dirfd);
    if(!renamed)try{fs.unlinkSync(temp);}catch{}
   }
  });
 }catch{return false;}
}
module.exports={reserveIfindCells};
