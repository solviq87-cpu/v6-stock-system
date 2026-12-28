'use strict';
// Node 22 cpSync can create 0755 directories under the runner's 0022 umask.
// Populate only an isolated fixture and never follow links, overwrite a
// destination, relax a production reader or change the process-wide umask.
const fs=require('node:fs'),path=require('node:path');
function copyPrivateFixture(from,to){
 const source=fs.lstatSync(from);
 if(source.isDirectory()){
  fs.mkdirSync(to,{recursive:true,mode:0o700});
  const dir=fs.lstatSync(to);
  if(!dir.isDirectory()||dir.mode&0o077)throw Error('fixture destination is not private');
  for(const entry of fs.readdirSync(from))copyPrivateFixture(path.join(from,entry),path.join(to,entry));
 }else if(source.isFile()&&source.nlink===1){
  fs.writeFileSync(to,fs.readFileSync(from),{mode:0o600,flag:'wx'});
 }else throw Error('unsupported fixture entry');
}
module.exports={copyPrivateFixture};
