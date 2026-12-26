'use strict';
// From V6_BO in the isolated checkout. Real historical closes, synthetic hit labels.
const fs=require('fs'),os=require('os'),path=require('path'),assert=require('assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const {createV6MatchesSnapshotStore:newStore}=req('./src/core/v6-matches-snapshot');
const v=JSON.parse(fs.readFileSync(process.argv[2]));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'audit-pages-')),file=path.join(dir,'audit.json');
const keys=Object.keys(v.securities).sort();
const result={sha:process.env.AUDIT_SHA,node:process.version,scope:'Five SZSE close values per day. Hit labels injected for pagination only. No claimed clock evidence or original strategy match.',quotes:v.quotes.sha256,keys,checks:[]};
function scan(day){
 const items=keys.map((k,i)=>{
  const bar=v.securities[k].rows.find(r=>r.date===day);
  return {code:k,name:'测试'+i,price:bar.close,pct:bar.publishedPct,hit:[{id:'1',text:'游标测试'}]};
 });
 return {items,board:'all',totalScanned:items.length,asOf:Date.parse(day+'T15:05:00+08:00')};
}
function walk(s,day,pass){
 let c='',rows=[],first;
 let checks=[];
 for(let n=0;n<4;n++){
  const x=s.page({limit:2,cursor:c}); assert.ok(x.ok);
  if(!n)first=x;
  assert.ok([0,1].includes(x.asOf-scan(day).asOf));assert.equal(x.snapshotId,first.snapshotId);
  assert.equal(x.coverage.allStrategyEngines,false);assert.equal(x.liveCertified,false);
  assert.equal(x.scope,'quant-picks-six-rules');assert.equal(x.offset,rows.length);
  rows.push(...x.items.map(r=>[r.code,r.price]));checks.push(x.items.length);
  c=x.nextCursor;if(!x.hasMore)break;
 }
 assert.equal(c,null);assert.deepEqual(rows,scan(day).items.map(r=>[r.code,r.price]));
 assert.deepEqual(checks,[2,2,1]);
 const {archiveStatus,matchArchiveChecksum,snapshotId,scope,coverage,liveCertified,completeForScope}=first;
 result.checks.push({pass,day,checks,distinctStocks:new Set(rows.map(r=>r[0])).size,agrees:true,snapshotId,matchArchiveChecksum,archiveStatus,scope,coverage,liveCertified,completeForScope});
 return first;
}
function reject(s,c){const r=s.page({limit:2,cursor:c});assert.equal(r.ok,false);assert.equal(r.status,'snapshot-changed');assert.equal(r.items,undefined);return r.status;}
try{
 const one='2026-12-24',two='2026-12-25';
 const s=newStore({file});assert.equal(s.page().status,'not-ready');
 assert.equal(s.publish(scan(one)).archiveStatus,'saved');
 const before=walk(s,one,'first');const old=before.nextCursor;
 const second=scan(two);
 assert.equal(s.publish(second).archiveStatus,'saved');
 result.crossDay=reject(s,old);
 const after=walk(s,two,'next');
 result.rejectOld=s.publish(scan(one)).status;assert.equal(result.rejectOld,'superseded');
 assert.equal(s.page({cursor:after.nextCursor}).snapshotId,after.snapshotId);
 assert.equal(s.publish({...second,asOf:second.asOf+1}).archiveStatus,'saved');
 result.sameDay=reject(s,after.nextCursor);const latest=walk(s,two,'same-day');
 const cold=newStore({file});result.crossRestart=reject(cold,latest.nextCursor);
 const restored=walk(cold,two,'reopen');
 assert.equal(restored.archiveStatus,'restored');assert.equal(restored.matchArchiveChecksum,latest.matchArchiveChecksum);
 assert.notEqual(restored.snapshotId,latest.snapshotId);
 console.log(JSON.stringify(result,null,2));
}finally{fs.rmSync(dir,{recursive:true,force:true})}
