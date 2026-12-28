'use strict';
// Recount only original receipts. Do not assign timestamps to hypothetical dispatches.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {tencentBlockOrder}=require('../em');
const source=require('../../docs/validation/fayo-1149-final-hour.json');
const [directory,destination]=process.argv.slice(2);
const scans=source.scans.map(scan=>{
 const file=fs.readFileSync(path.join(directory,'opening141-'+scan.stockSnapshotAt+'.json'));
 assert.equal(createHash('sha256').update(file).digest('hex'),scan.snapshotFileSHA256);
 const {at,rows,snapshotVersion}=JSON.parse(file);
 assert.equal(snapshotVersion,scan.snapshotVersion);
 assert.equal(at,scan.stockSnapshotAt);
 const groups=new Map(),codes=rows.map(r=>r.code);
 assert.equal(new Set(codes).size,scan.listings.expected);
 for(const r of rows){
  assert.equal(r.quoteSource,'tencent');
  assert.ok(r.quoteAt<=r.receivedAt&&r.receivedAt<=at);
  const g=groups.get(r.receivedAt)||{receivedAt:r.receivedAt,count:0,inWindow:0};
  g.count++;
  if(r.canTrade===true&&scan.publishedAt-r.quoteAt<=15000)g.inWindow++;
  groups.set(r.receivedAt,g);
 }
 const blocks=[...groups.values()].sort((a,b)=>a.receivedAt-b.receivedAt);
 assert.equal(blocks.reduce((n,b)=>n+b.inWindow,0),scan.captureSession.sameSessionFresh);
 // Deterministic capacity exercise, not a historical pool membership claim.
 const focus=codes.slice(0,120),poolFocus=codes.slice(120,270);
 const opts={incremental:true,focus,offset:600};
 const before=tencentBlockOrder(codes,opts),after=tencentBlockOrder(codes,{...opts,poolFocus});
 assert.deepEqual(after.slice(-120),before.slice(-120));
 assert.deepEqual(new Set(after),new Set(codes));
 assert.equal(after.length,codes.length);
 const positions=poolFocus.slice(0,100).map(code=>Math.floor(after.indexOf(code)/600)+1);
 return {snapshotVersion,originalPublication:scan.publishedAt,blocks,orderTest:{
  unchangedSuffix:120,slots:positions.length,firstBlock:Math.min(...positions),
  lastBlock:Math.max(...positions),requests:Math.ceil(after.length/600)}};
});
fs.writeFileSync(destination,JSON.stringify({liveAcceptance:false,
 source:'fayo-1149-final-hour.json',scope:'原行情按接收时刻复算。调度仅验名册顺序与容量，非实际入选或下轮实时性证明。',scans},null,2)+'\n',{flag:'wx'});
