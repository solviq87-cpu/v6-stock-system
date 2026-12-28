'use strict';
// Replay originals via the actual intake worker. No outbound requests.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {prepare}=require('./prepare-scan-history');
async function verify(directory,day,root,...codes){
 const dest=fs.mkdtempSync(path.join(os.tmpdir(),'scan-close-'));
 try{
  const dirs=[path.join(dest,'empty'),dest];
  fs.mkdirSync(dirs[0],{mode:0o700});
  const run=(api,inspect,pass)=>prepare(directory,day,dest,'ths','eligible',api,inspect,inspect?null:codes.length,dirs,pass);
  const before=await run({},'codes');
  const pass=new Set(before.missingCodes.filter(c=>!codes.includes(c)));
  const seen=[];
  const result=await run({fetchKlineThs:async code=>{
   seen.push(code);
   return JSON.parse(fs.readFileSync(path.join(root,code+'.json')));
  }},false,pass);
  assert.deepEqual(seen.sort(),codes.slice().sort());
  const after=await run({},true);
  assert.equal(result.received,after.retained);
  assert.equal(after.quarantined,0);
  assert.equal(result.failures['close-conflict'],codes.length-1);
  assert.equal(result.received,1);
  assert.equal(fs.existsSync(path.join(dest,codes[0]+'.json')),true);
  console.log(JSON.stringify({codes,received:result.received,failures:result.failures,reused:after.retained,quarantined:after.quarantined}));
 }finally{fs.rmSync(dest,{recursive:true,force:true});}
}
verify(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
