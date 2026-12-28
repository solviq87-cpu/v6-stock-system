'use strict';
// The Python caller verifies all three packages against Git before invoking Node.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const host=require('../deploy/windows-host/host-runtime');
const updater=require('../deploy/windows-host/safe-updater');
const {releases,history,day}=JSON.parse(fs.readFileSync(0));
const root=path.resolve('local'),cache=path.join(root,'app','.kline_cache');
const digest=data=>createHash('sha256').update(data).digest('hex');
const read=file=>JSON.parse(fs.readFileSync(file));
const steps=[];
async function run(){
 assert.equal(process.cwd(),process.env.HOME);
 process.umask(0o077);
 const initial=releases[0].sha;
 await host.initialize({root,bundle:path.resolve(initial)});
 fs.mkdirSync(cache);
 for(const [code,hash] of Object.entries(history)){
  assert.match(code,/^\d{6}$/);
  const raw=fs.readFileSync(path.join(process.env.FAYO_DATA_ROOT,'tx',code+'.json'));
  assert.equal(digest(raw),hash);
  fs.writeFileSync(path.join(cache,code+'.json'),raw);
 }
 const seed=updater.privateStateManifest(root);
 const started=await host.start({root,smoke:true});
 assert.ok(started.health);
 // First boot initializes the learning and statistics files before any upgrade.
 const original=updater.privateStateManifest(root);
 for(const file of seed)assert.deepEqual(original.find(x=>x.path===file.path),file);
 for(const [index,inject] of [[1,false],[2,true],[2,false]]){
  const next=releases[index],prev=releases[index-1].sha;
  const candidate={sha:next.sha,changed:true,files:next.filesChanged,ciUrls:next.ciUrls};
  const bundle=path.resolve(next.sha);
  const receipt=await updater.update({root,action:'apply',approveSensitive:next.sha},{
   discover:async()=>candidate,
   prepare:async()=>({bundle,manifest:host.verifyBundle(bundle).manifest,packageHash:next.sha256,tests:next.checkedViews}),
   step:async phase=>{
    if(inject&&phase==='new-version-verified')throw Object.assign(Error('isolated rollback exercise'),{code:'exercise-failure'});
   }
  });
  const expected=inject?prev:next.sha;
  assert.equal(receipt.code,inject?'exercise-failure':'local-update-installed',JSON.stringify(receipt));
  assert.equal(receipt.installedSha,expected);
  const status=await updater.update({root,action:'status'});
  assert.deepEqual(status.receipt,receipt);
  assert.equal(status.transaction.phase,inject?'rolled-back':'completed');
  const live=await host.checkHost({root});
  assert.ok(live.health&&live.mode==='smoke'&&live.sourceSha===expected);
  assert.equal(host.safeStartup(root).sourceSha,expected);
  assert.deepEqual(updater.privateStateManifest(root),original);
  for(const [code,hash] of Object.entries(history)){
   const file=path.join(cache,code+'.json');
   assert.equal(digest(fs.readFileSync(file)),hash);
   assert.equal(read(file).rows.at(-1).date,day);
  }
  const served=await updater.installedAssets(root,{sha:expected});
  assert.equal(fs.statSync(path.join(root,'run/smoke-violations.log')).size,0);
  steps.push({from:prev,attempt:next.sha,phase:status.transaction.phase,receipt,served,healthy:live.health,
   historyCount:Object.keys(history).length,privateHash:digest(JSON.stringify(original))});
 }
 console.log(JSON.stringify({steps,day,initial,privateFiles:original.map(f=>f.path),controllerSHA256:digest(fs.readFileSync(require.resolve('../deploy/windows-host/safe-updater'))),discovery:'offline verified PR archives',windows:false,production:false}));
}
run().catch(e=>{console.error(e);process.exitCode=1;}).finally(async()=>{
 if(fs.existsSync(path.join(root,'run/process.json')))await host.stop({root});
});
