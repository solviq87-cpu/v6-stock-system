'use strict';
// SYS16 / SYS42. Feed the original historical six-rule matches into a
// disposable instance of the production pager. Never publish into a server.
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const {createV6MatchesSnapshotStore:create}=require('../src/core/v6-matches-snapshot');
const digest=value=>createHash('sha256').update(JSON.stringify(value)).digest('hex');

function compete(){
 const fs=require('node:fs'),assert=require('node:assert/strict');
 const {createV6MatchesSnapshotStore:create}=require(process.argv[1]);
 const input=JSON.parse(fs.readFileSync(0,'utf8'));
 const store=create({file:process.argv[2]});
 const receipt=store.publish(input);
 const page=store.page();
 assert.equal(page.asOf,input.asOf);
 process.stdout.write(JSON.stringify({status:receipt.archiveStatus,checksum:!!page.matchArchiveChecksum}));
}
if(require.main===module){
 const {buildCloseScan}=require('../src/core/close-market-scan');
 const root=path.resolve(process.argv[2]);
 const scan=(dir,archives,day,prior,clock)=>buildCloseScan(path.join(root,dir,'fayo-history'),
   archives.map(name=>path.join(root,name)),day,Date.parse('2026-12-22T'+clock+':00+08:00'),null,prior);
 const a=scan('.',['ths-close','tx-paging','supplement'],'2026-12-21','2026-12-18','09:05');
 const b=scan('close22',['close22/ths','auction152','frozen189'],'2026-12-22','2026-12-21','22:50');
 assert.ok(a.knownAt<b.knownAt&&b.knownAt<=Date.now());
 const input=s=>({board:'all',asOf:s.knownAt,totalScanned:s.counts.evaluated,items:s.items});
 const select=r=>[r.code,r.price,r.score,r.hit.map(h=>[String(h.id),h.text])];
 function verify(store,s){
  let cursor='',first='',pages=0;
  const records=[];
  const limit=10;
  do{
   const page=store.page({limit,cursor});
   assert.equal(page.ok,true);
   assert.equal(page.asOf,s.knownAt);
   assert.equal(page.offset,records.length);
   assert.equal(page.totalStocks,s.counts.matched);
   assert.equal(page.totalScanned,s.counts.evaluated);
   assert.equal(page.totalSignals,s.totalSignals);
   assert.equal(page.coverage.allStrategyEngines,false);
   assert.equal(page.liveCertified,false);
   assert.equal(page.completeForScope,false);
   records.push(...page.items.map(select));
   assert.ok(records.length<=s.counts.matched);
   if(!pages++)first=page.nextCursor;
   cursor=page.nextCursor;
  }while(cursor);
  assert.ok(first&&pages>1);
  assert.equal(new Set(records.map(r=>r[0])).size,records.length);
  assert.deepEqual(records,s.items.map(select));
  return {first,summary:{day:s.day,sourceSnapshot:s.snapshotId,knownAt:s.knownAt,pages,
    scanned:s.counts.evaluated,matched:records.length,signals:s.totalSignals,rowsHash:digest(records)}};
 }
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'matched-pages-'));
 try{
  const file=path.join(dir,'display.json');
  const store=create({file});
  const rename=fs.renameSync;
  let concurrent;
  // Interleave a real second process exactly at the last stage of creation.
  fs.renameSync=function(from,to){
   if(to===file)concurrent=JSON.parse(execFileSync(process.execPath,['-e','('+compete.toString()+')()',require.resolve('../src/core/v6-matches-snapshot'),file],
    {input:JSON.stringify(input(b)),timeout:15000,encoding:'utf8'}));
   return rename(from,to);
  };
  try{assert.equal(store.publish(input(a)).archiveStatus,'saved');}
  finally{fs.renameSync=rename;}
  assert.deepEqual(concurrent,{status:'save-failed',checksum:false});
  const prior=verify(store,a);
  assert.equal(store.publish(input(b)).archiveStatus,'saved');
  const next=verify(store,b);
  assert.equal(store.page({cursor:prior.first}).status,'snapshot-changed');
  assert.equal(store.publish(input(a)).status,'superseded');
  assert.equal(store.page({cursor:next.first}).offset,10);
  const restored=create({file});
  assert.equal(restored.page({cursor:next.first}).status,'snapshot-changed');
  assert.equal(restored.page().matchArchiveChecksum,store.page().matchArchiveChecksum);
  assert.deepEqual(verify(restored,b).summary,next.summary);
  console.log(JSON.stringify({historicalOnly:true,allStrategies:false,concurrent,
   batches:[prior.summary,next.summary],staleWrite:'superseded',acrossDay:'snapshot-changed',
   afterRestart:'snapshot-changed',sameContent:true},null,2));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
}
