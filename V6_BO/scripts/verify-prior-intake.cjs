'use strict';
// Replay one real same-source close locally and check the isolated next-day handoff.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {prepare,stagePrior}=require('./prepare-scan-history');
const [directory,day,source,code,prior]=process.argv.slice(2);
async function verify(){
 const input=JSON.parse(fs.readFileSync(path.join(source,code+'.json')));
 assert.equal(input.kind,'ths-close-input-v1');
 assert.equal(input.day,day);
 const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'verify-history-'));
 try{
  const inv=await prepare(directory,day,tmp,'ths','eligible',{},'codes',null,[tmp]);
  assert(inv.missingCodes.includes(code));
  const attempted=new Set(inv.missingCodes.filter(k=>k!==code));
  const calls=[];
  const original={
   fetchKlineThs:async c=>{assert.equal(c,code);calls.push('daily');return input.history;},
   fetchThsCloseHead:async c=>{assert.equal(c,code);calls.push('head');return input.head;}
  };
  const run=()=>prepare(directory,day,tmp,'ths','eligible',original,false,1,[tmp],attempted);
  const first=await run();
  assert.equal(first.received,1);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(tmp,code+'.json'))),input);
  const second=await run();
  assert.deepEqual([second.received,second.retained],[0,1]);
  assert.deepEqual(calls,['daily','head']);
  const staged=path.join(tmp,'staged');
  fs.mkdirSync(staged,{mode:0o700});
  const name=fs.readdirSync(prior).sort()[0];
  fs.copyFileSync(path.join(prior,name),path.join(tmp,name));
  await assert.rejects(stagePrior(directory,day,[tmp],staged),/目标已存在/);
  assert.deepEqual(fs.readdirSync(staged),[]);
  fs.rmdirSync(staged);
  const proof=await stagePrior(directory,day,[tmp],staged);
  assert.deepEqual(fs.readdirSync(staged),[name]);
  assert.equal(proof.notDirect,1);
  assert(fs.readFileSync(path.join(staged,name)).equals(fs.readFileSync(path.join(prior,name))));
  console.log(JSON.stringify({day,code,calls,repeatedCalls:0,live:false,prior:name,proof}));
 }finally{fs.rmSync(tmp,{force:true,recursive:true});}
}
verify().catch(error=>{console.error(error);process.exitCode=1;});
