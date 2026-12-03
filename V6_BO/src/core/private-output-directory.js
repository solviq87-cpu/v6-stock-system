'use strict';
// Shared retained output-directory identity for plain/encrypted offline backups.
// Linux/WSL writes stay attached to their original directory descriptor; the
// portable fallback detects path changes without claiming an OS sandbox.
const fs=require('node:fs'),path=require('node:path');
function noSymlinkAncestors(target){let current=path.resolve(target);while(true){{try{const stat=fs.lstatSync(current);if(stat.isSymbolicLink())throw Error('symlink in backup/restore path: '+current)}catch(e){if(e.code!=='ENOENT')throw e}}const parent=path.dirname(current);if(parent===current)break;current=parent}}
function syncDirectory(dir){let fd;try{fd=typeof dir==='number'?dir:fs.openSync(dir,'r');fs.fsyncSync(fd)}catch(e){if(!['EINVAL','ENOTSUP','EISDIR','EPERM'].includes(e.code))throw e}finally{if(fd!==undefined&&typeof dir!=='number')fs.closeSync(fd)}}
function entry(file){try{return fs.lstatSync(file);}catch(error){if(error.code==='ENOENT')return null;throw error;}}
function sameEntry(file,owned){const current=entry(file);return !!current&&current.dev===owned.dev&&current.ino===owned.ino&&current.isDirectory()===owned.isDirectory()&&current.isFile()===owned.isFile();}
function directoryHandle(dir,logical=dir){
 let fd;
 try{fd=fs.openSync(dir,fs.constants.O_RDONLY|(fs.constants.O_DIRECTORY||0)|(fs.constants.O_NOFOLLOW||0));}
 catch(error){if(!['EINVAL','ENOTSUP','EISDIR','EPERM'].includes(error.code))throw error;}
 let owned;
 try{owned=fd===undefined?fs.lstatSync(dir):fs.fstatSync(fd);}
 catch(error){if(fd!==undefined)fs.closeSync(fd);throw error;}
 let bound=dir;
 // Linux/WSL can create and clean through a retained kernel directory handle,
 // so a renamed parent cannot redirect a later write. Other platforms keep
 // their original strict path checks; no equivalent hostile-parent claim.
 if(fd!==undefined&&process.platform==='linux'){
  const kernel='/proc/self/fd/'+fd;
  try{const actual=fs.statSync(kernel);if(actual.isDirectory()&&actual.dev===owned.dev&&actual.ino===owned.ino)bound=kernel;}catch{}
 }
 const check=()=>{noSymlinkAncestors(logical);if(!owned.isDirectory()||!sameEntry(logical,owned))throw Error('备份目录已变化');};
 const retained=()=>{
  if(bound===dir)return check();
  const current=fs.statSync(bound);if(!current.isDirectory()||current.dev!==owned.dev||current.ino!==owned.ino)throw Error('备份目录句柄已变化');
 };
 try{check();return {fd,owned,check,retained,path:name=>path.join(bound,name),
  sync:()=>syncDirectory(fd===undefined?logical:fd),close:()=>{if(fd!==undefined)fs.closeSync(fd);}};}
 catch(error){if(fd!==undefined)fs.closeSync(fd);throw error;}
}
function privateParent(dir){
 noSymlinkAncestors(dir);
 const created=fs.mkdirSync(dir,{recursive:true,mode:0o700});noSymlinkAncestors(dir);
 if(created){let cursor=dir;const stop=path.dirname(created);while(true){syncDirectory(cursor);if(cursor===stop)break;cursor=path.dirname(cursor);}}
 return directoryHandle(dir);
}
module.exports={entry,sameEntry,noSymlinkAncestors,syncDirectory,directoryHandle,privateParent};
