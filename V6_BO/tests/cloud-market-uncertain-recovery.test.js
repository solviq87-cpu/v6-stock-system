'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const {createMarketSnapshotRuntime}=require('../src/server/market-snapshot-runtime');
const now=1796040000000;
const rows=price=>Array.from({length:100},(_,i)=>({code:String(600000+i),price,quoteAt:now-3000}));
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-market-recovery-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'stocks_snapshot.json');
 let publications=[];
 const runtime=()=>createMarketSnapshotRuntime({file,fetchRows:async()=>rows(12),now:()=>now,publish:(r)=>publications.push(r)});
 const original=runtime();assert.equal(original.save(rows(10)),true);
 return {dir,file,original,runtime,publications,read:()=>JSON.parse(fs.readFileSync(file,'utf8'))};
}
test('failed final sync AND failed rollback: restarted consumer refuses ambiguous snapshot and fresh collection repairs',async t=>{
 const h=fixture(t),rename=fs.renameSync,sync=fs.fsyncSync;let replaced=false,rollback=false;
 fs.renameSync=(from,to)=>{
  if(to===h.file&&String(from).endsWith('.bak')){rollback=true;throw Error('injected rollback failure');}
  const r=rename(from,to);if(to===h.file)replaced=true;return r;
 };
 fs.fsyncSync=fd=>{if(replaced&&fs.fstatSync(fd).isDirectory())throw Error('injected post-rename sync failure');return sync(fd);};
 try{assert.equal(h.original.save(rows(11)),false);}finally{fs.renameSync=rename;fs.fsyncSync=sync;}
 assert.equal(rollback,true);assert.equal(h.read().rows[0].price,11);assert.equal(h.publications.length,1);
 const restarted=h.runtime();assert.throws(()=>restarted.observeRecovery(h.read()),/MARKET_SNAPSHOT_RECOVERY_UNCERTAIN/);
 assert.equal(restarted.status().consumerVersion,null);assert.equal(restarted.status().status,'failed');
 await restarted.refresh();assert.equal(h.read().rows[0].price,12);assert.equal(h.publications.length,2);
 const again=h.runtime();assert.doesNotThrow(()=>again.observeRecovery(h.read()));
 assert.equal(again.status().status,'historical-snapshot');assert.equal(again.status().latestOriginalQuoteAt,now-3000);
 assert.equal(h.publications.length,2,'restart must never publish live quotes');
});
test('process exit after replacing file but before directory sync cannot expose an unconfirmed generation',t=>{
 const h=fixture(t);
 const child=spawnSync(process.execPath,['-e',`
  const fs=require('node:fs');const file=process.argv[1];
  const {createMarketSnapshotRuntime}=require(process.argv[2]);
  const rename=fs.renameSync;
  fs.renameSync=(from,to)=>{rename(from,to);if(to===file)process.exit(29);};
  createMarketSnapshotRuntime({file,publish:()=>process.exit(91),now:()=>${now}}).save(${JSON.stringify(rows(11))});
  process.exit(92);
 `,h.file,require.resolve('../src/server/market-snapshot-runtime')],{encoding:'utf8'});
 assert.equal(child.status,29,child.stderr);assert.equal(h.read().rows[0].price,11);
 const restarted=h.runtime();assert.throws(()=>restarted.observeRecovery(h.read()),/MARKET_SNAPSHOT_RECOVERY_UNCERTAIN/);
 assert.equal(h.publications.length,1);
});
test('valid legacy snapshot still restores without restamping or live publication',t=>{
 const h=fixture(t);fs.writeFileSync(h.file,JSON.stringify({at:now-4000,rows:rows(9)}));
 const restarted=h.runtime();assert.doesNotThrow(()=>restarted.observeRecovery(h.read()));
 assert.equal(restarted.status().status,'historical-snapshot');assert.equal(restarted.status().latestOriginalQuoteAt,now-3000);
 assert.equal(h.publications.length,1);
});
test('marker exists after failed rollback; no partial retry clears it; successful save clears it',async t=>{
 const h=fixture(t),marker=h.file+'.write-pending';
 fs.writeFileSync(marker,'', {mode:0o600});
 const r=h.runtime();assert.throws(()=>r.observeRecovery(h.read()),/RECOVERY_UNCERTAIN/);
 assert.equal(r.save(rows(8).slice(0,99)),false);assert.equal(fs.existsSync(marker),true);
 await r.refresh();assert.equal(fs.existsSync(marker),false);
 assert.doesNotThrow(()=>h.runtime().observeRecovery(h.read()));
});
test('pre-existing non-file pending path blocks replacement and recovery',t=>{
 const h=fixture(t),marker=h.file+'.write-pending',old=fs.readFileSync(h.file);
 fs.mkdirSync(marker);
 const r=h.runtime();assert.equal(r.save(rows(13)),false);assert.deepEqual(fs.readFileSync(h.file),old);
 assert.throws(()=>r.observeRecovery(h.read()),/RECOVERY_UNCERTAIN/);
 assert.ok(fs.statSync(marker).isDirectory());assert.equal(h.publications.length,1);
});
