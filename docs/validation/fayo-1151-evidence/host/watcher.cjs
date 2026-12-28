'use strict';
// Advance the one watcher delay explicitly. No elapsed-time or upstream service claim.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const controls=path.resolve(process.argv[2],'V6_BO/deploy/windows-host');
const watch=require(path.join(controls,'watch-updates'));
const safe=require(path.join(controls,'safe-updater'));
const test=require('node:test');
test('dry-run retains old installation after offline fetch, retries at 900 s on the test clock and cannot auto-approve a sensitive build',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'watcher-fixture-')),root=path.join(dir,'private');
 t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
 const old='a'.repeat(40),candidate='b'.repeat(40);
 fs.mkdirSync(root,{mode:0o700});
 fs.writeFileSync(path.join(root,'installation.json'),JSON.stringify({ready:true,sourceSha:old}),{mode:0o600});
 const start=safe.treeManifest(root),events=[],calls=[];
 const repo='https://api.github.com/repos/solviq87-cpu/v6-stock-system';
 const options=watch.parseArgs(['--home',root]);
 assert.equal(options.action,'check');
 const deps={fetchImpl:async (url)=>{
  assert.equal(url,repo+'/branches/dev');calls.push(url);
  if(calls.length===1)throw Error('offline');
  return new Response(JSON.stringify({commit:{sha:old}}),{status:200});
 },prepare:async()=>assert.fail('dry run must not prepare')};
 t.mock.timers.enable({apis:['setTimeout']});
 await watch.watch(options,{
  execute:opt=>safe.update(opt,deps),
  report:r=>events.push(r.code),
  afterCheck:stop=>{
   if(calls.length===1){t.mock.timers.tick(899999);assert.equal(calls.length,1);t.mock.timers.tick(1);}
   else stop();
  }
 });
 assert.equal(calls.length,2);
 assert.deepEqual(events,['watcher-started','update-network-unavailable','no-update','watcher-stopped']);
 assert.equal((await safe.update({root,action:'status'})).lastCheck.code,'no-update');
 const protectedResults=[];
 for(const approval of [undefined,old]){
  const explicit=watch.parseArgs(['--home',root,'--apply']);
  assert.equal(explicit.approveSensitive,undefined);
  const response=await safe.update({...explicit,approveSensitive:approval},{
   discover:async()=>({sha:candidate,changed:true,files:['V6_BO/server.js'],ciUrls:['offline:one','offline:two']}),
   prepare:async()=>assert.fail('must not build without exact approval')
  });
  assert.equal(response.code,'sensitive-update-approval-required');protectedResults.push(response.code);
 }
 assert.deepEqual(safe.treeManifest(root),start);
 assert.equal(fs.existsSync(path.join(root+'.updater','transaction.json')),false);
 console.log({transport:'synthetic',elapsed:'mock clock',events,protectedResults,noLiveWrites:true});
});
