'use strict';
// Offline replay. Compare the intake queue with the actual scan and
// shadow one valid receipt with a wrong-identity original in a temp root.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const assert=require('node:assert/strict');
const {prepare}=require('./prepare-scan-history');
const {buildCloseScan}=require('../src/core/close-market-scan');
const {createHash}=require('node:crypto');
async function verify(directory,day,priorDay=null){
 const dirs=process.env.V6_CLOSE_HISTORY_DIR.split(path.delimiter);
 const inspect=roots=>prepare(directory,day,roots.at(-1),'tx','eligible',{},true,null,roots);
 const inventory=await inspect(dirs);
 const scan=buildCloseScan(directory,dirs,day,Date.now(),null,priorDay);
 const {evaluated,missingHistory,invalidHistory}=scan.counts;
 assert.deepEqual(inventory.bySource,scan.sources);
 assert.deepEqual([inventory.retained,inventory.remaining,inventory.quarantined],[evaluated,missingHistory,invalidHistory]);
 assert.equal(inventory.requested,evaluated+missingHistory+invalidHistory);
 assert.ok(inventory.shared>0&&inventory.shared<evaluated);
 const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'shared-'));
 try{
  const code=scan.candidates[0].code;
  const file=code+'.json';
  const source=dirs.map(dir=>path.join(dir,file)).find(f=>fs.existsSync(f));
  const raw=fs.readFileSync(source);
  const copy=path.join(tmp,file);
  fs.writeFileSync(copy,raw,{mode:0o600});
  const valid=await inspect([tmp]);
  assert.equal(valid.retained,1);
  const first=fs.mkdtempSync(path.join(tmp,'first-'));
  fs.writeFileSync(path.join(first,file),JSON.stringify({...JSON.parse(raw),code:'invalid'}),{mode:0o600});
  const shadow=await inspect([first,tmp]);
  assert.deepEqual([shadow.retained,shadow.quarantined,shadow.remaining],[0,1,valid.remaining]);
  assert.ok(raw.equals(fs.readFileSync(copy)));
 }finally{fs.rmSync(tmp,{recursive:true,force:true});}
 const digest=createHash('sha256');
 for(const root of dirs)for(const name of fs.readdirSync(root).sort()){
  if(/^\d{6}\.json$/.test(name))digest.update(name).update(createHash('sha256').update(fs.readFileSync(path.join(root,name))).digest());
 }
 console.log(JSON.stringify({inventory,sources:scan.sources,snapshotId:scan.snapshotId,priorDay,evaluated,missingHistory,invalidHistory,archiveHash:digest.digest('hex'),shadowQuarantined:true}));
}
verify(...process.argv.slice(2)).catch(e=>{console.error(e);process.exitCode=1;});
