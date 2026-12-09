'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createCloseReviewReader}=require('../src/core/close-review-evidence');
const DAY='2026-11-20',PREV='2026-11-19',AT=Date.parse(DAY+'T19:00:00+08:00');
const pool=(day,kind)=>({tradeDate:day,complete:true,totalCount:1,source:'eastmoney',scope:'A-share',
 records:[{symbol:kind==='broken'?'600002':'600001',consecutiveLimits:day===PREV?1:2}]});
function runner(options={}){
 let now=AT,mode='ready';
 const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>({qdate:DAY.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null};
 const fetchPool=async(day,kind)=>{
  if(mode==='missing')return null;
  if(mode==='withdraw-current'&&day===DAY&&kind==='sealed')return {...pool(day,kind),status:'withdrawn'};
  if(mode==='withdraw-broken'&&day===DAY&&kind==='broken')return {...pool(day,kind),records:[{...pool(day,kind).records[0],quality:{sourceConflict:true}}]};
  if(mode==='withdraw-previous'&&day===PREV)return {tradeDate:day,status:'revoked'};
  return pool(day,kind);
 };
 const make=()=>createCloseReviewReader({market,fetchPool,fetchReason:async()=>null,clock:()=>now,...options});
 let read=make();
 return {read:()=>read(DAY,PREV,{seatsReady:false}),retained:()=>read.retained(DAY),restart:()=>{read=make();},set:m=>{mode=m;now+=300001;}};
}
test('L20/L21 same-day explicit rejection does not revive a retained valid sealed pair',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('withdraw-current');const blocked=await r.read();
 assert.equal(blocked.sealRate,null);assert.equal(blocked.promotion,null);assert.equal(blocked.retained.includes('sealed'),false);
 r.set('missing');const missing=await r.read();assert.equal(missing.sealRate,null);assert.equal(missing.promotion,null);
 r.set('ready');assert.equal((await r.read()).sealRate,.5);
});
test('L21 invalidated broken-pool row cannot borrow the old compatible pair',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('withdraw-broken');const blocked=await r.read();assert.equal(blocked.sealRate,null);assert.equal(blocked.poolPair.compatible,false);
 r.set('missing');assert.equal((await r.read()).sealRate,null);
});
test('L20 previous-session explicit revocation suppresses retained promotion input during this reader lifetime',async()=>{
 const r=runner();assert.ok((await r.read()).promotion);
 r.set('withdraw-previous');assert.equal((await r.read()).promotion,null);
 r.set('missing');assert.equal((await r.read()).promotion,null);
 r.set('ready');assert.ok((await r.read()).promotion);
});
test('ordinary missing refresh preserves compatible retained same-session observations',async()=>{
 const r=runner();assert.equal((await r.read()).sealRate,.5);
 r.set('missing');const retained=await r.read();assert.equal(retained.sealRate,.5);assert.ok(retained.promotion);assert.equal(retained.poolPair.compatible,true);
});
test('a rejected result itself obeys the original cache interval instead of re-fetching on every read',async()=>{
 const r=runner();await r.read();
 r.set('withdraw-current');const first=await r.read();assert.equal(first.sealRate,null);
 assert.equal(await r.read(),first);
 r.set('ready');assert.equal((await r.read()).sealRate,.5);
});

const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
test('L20/L21 persisted negative sealed, broken and previous-session receipts survive reader recreation',async t=>{
 for(const mode of ['withdraw-current','withdraw-broken','withdraw-previous']){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pool-retraction-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const poolFile=path.join(dir,'pool.json'),reportDirectory=path.join(dir,'reports');
  const r=runner({poolFile,reportDirectory});
  assert.equal((await r.read()).sealRate,.5);
  r.set(mode);const blocked=await r.read();
  const snapshot=JSON.parse(fs.readFileSync(poolFile,'utf8'));
  assert.ok(snapshot.rejected.includes(mode==='withdraw-current'?'sealed:'+DAY:mode==='withdraw-broken'?'broken:'+DAY:'sealed:'+PREV));
  if(mode==='withdraw-previous')assert.equal(blocked.promotion,null);else assert.equal(blocked.sealRate,null);
  r.restart();r.set('missing');const missing=await r.read();
  if(mode==='withdraw-previous')assert.equal(missing.promotion,null);
  else {assert.equal(missing.sealRate,null);assert.equal(r.retained(),null);}
  r.set('ready');assert.equal((await r.read()).sealRate,.5);
  assert.equal(JSON.parse(fs.readFileSync(poolFile,'utf8')).rejected.length,0);
  r.restart();r.set('missing');const recovered=await r.read();assert.equal(recovered.sealRate,.5);assert.ok(recovered.promotion);
 }
});
test('B08/B46 ordinary absence remains recoverable; denied persistence writes nothing',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-pool-recovery-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const poolFile=path.join(dir,'pool.json'),reportDirectory=path.join(dir,'reports');
 const readOnly=runner({poolFile,reportDirectory,canPersist:()=>false});
 assert.equal((await readOnly.read()).sealRate,.5);
 readOnly.set('withdraw-current');assert.equal((await readOnly.read()).sealRate,null);
 assert.deepEqual(fs.readdirSync(dir),[]);
 const r=runner({poolFile,reportDirectory});assert.equal((await r.read()).sealRate,.5);
 r.restart();r.set('missing');assert.equal((await r.read()).sealRate,.5);
 // Corrupt tombstone data cannot be treated as no denial and expose old files.
 fs.writeFileSync(poolFile,JSON.stringify({version:1,pools:[],rejected:['invalid']}));
 r.restart();r.set('missing');assert.equal((await r.read()).sealRate,null);
});

test('A48 expired pool receipts stay rejected through the real report cache, restart and close-review consumer',async t=>{
 const {selectedClose}=require('../src/core/close-review-history');
 const {cloudReport}=await import('../public/nova/close-review.js');
 for(const location of ['root','quality','feed','row','row-quality','row-feed']){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-after-market-expiry-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const poolFile=path.join(dir,'pools.json'),reportDirectory=path.join(dir,'reports');
  let now=AT,expired=false,missing=false;
  const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>({qdate:DAY.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null};
  const make=()=>createCloseReviewReader({market,poolFile,reportDirectory,clock:()=>now,fetchReason:async()=>null,
   fetchPool:async(day,kind)=>{
    if(missing)return null;
    const value=pool(day,kind);
    if(expired&&day===DAY&&kind==='sealed'){
     if(location==='root')value.expiredAt=AT;
     else if(location==='quality'||location==='feed')value[location]={expiredAt:AT};
     else if(location==='row')value.records[0].expiredAt=AT;
     else value.records[0][location.slice(4)]={expiredAt:AT};
    }
    return value;
   }});
  let read=make();assert.equal((await read(DAY,PREV,{seatsReady:false})).sealRate,.5);
  const original=fs.readFileSync(path.join(reportDirectory,DAY+'.json'));
  expired=true;now+=300001;
  const rejected=await read(DAY,PREV,{seatsReady:false});
  assert.equal(rejected.sealed,null,location);
  assert.equal(rejected.sealRate,null,location);
  assert.equal(rejected.promotion,null,location);
  assert.ok(JSON.parse(fs.readFileSync(poolFile)).rejected.includes('sealed:'+DAY));
  assert.deepEqual(fs.readFileSync(path.join(reportDirectory,DAY+'.json')),original);
  missing=true;now+=300001;read=make();
  const report=await selectedClose({day:DAY,latest:DAY,recent:[DAY,PREV],previousDay:()=>PREV,seatsReady:false,
   readCore:read,readStudy:{peek:()=>null,refresh:async()=>null}});
  assert.equal(report.poolRejections.sealed,true);
  assert.equal(report.sealRate,null);assert.equal(report.promotion,null);assert.equal(read.retained(DAY),null);
  const view=cloudReport({closeSession:{day:DAY}},report);
  assert.deepEqual(view.rows,[]);assert.ok(view.stats.some(row=>row[0]==='封板率'&&row[1]==='待核验'));
  assert.equal(report.poolPair.canTrade,false);
  missing=false;expired=false;now+=300001;
  assert.equal((await read(DAY,PREV,{seatsReady:false})).sealRate,.5);
 }
});
