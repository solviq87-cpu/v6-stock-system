// Reconstruct the old T marks independently. All vendor files stay outside the evidence folder.
// This exercises the native parser and chart functions. No page, account, server or market request.
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import vm from 'node:vm';
const [root,source,mode,privateRoot]=process.argv.slice(2), require=createRequire(import.meta.url);
assert.ok(['base','patch'].includes(mode));
const dir=path.resolve(source,'V6_BO/public/nova');
const {chartAlgorithmMarks}=await import(path.join(dir,'stock-close-binding.mjs'));
const {validDailyChartPage}=await import(path.join(dir,'stock-chart-periods.mjs'));
const {extractEV06}=await import(path.join(dir,'muse-p1a-closeout.mjs'));
const hash=b=>createHash('sha256').update(b).digest('hex');
const sources={};
function read(rel){const b=fs.readFileSync(path.resolve(root,rel));sources[rel]=hash(b);return b.toString('utf8')}
const load=file=>JSON.parse(read('docs/validation/fayo-1149-'+file+'.json'));
const marks=load('chart-marks'),daily=load('daily-reference'),vol=load('volume-readout'),retry=load('chart-retry');
const recover=load('close-order'), controls=load('chart-controls');
const {views,day,snapshot}=marks;
assert.equal(day,'2026-12-21');assert.equal(snapshot,'fdd46116e962bd20b5267714');
assert.deepEqual(views.map(v=>v.width),[1440,390]);assert.deepEqual(views[0].cases,views[1].cases);
assert.deepEqual(vol.views[0].cases,vol.views[1].cases);assert.equal(vol.snapshot,snapshot);assert.equal(vol.day,day);
assert.equal(vol.live,false);assert.equal(marks.notifications,0);assert.equal(marks.live,false);
assert.equal(daily.priceBasis,'qfq'); assert.equal(daily.liveCertified,false);
assert.equal(retry.snapshot,snapshot);assert.equal(retry.results.length,2);
assert.ok(retry.results.every(r=>r.lateSearchIgnored&&r.stayedAway&&r.wrongChartRejected&&r.retry==='600797'));
assert.equal(recover.reversed,snapshot);assert.notEqual(recover.snapshot,snapshot);
assert.notEqual(controls.snapshot,snapshot);assert.equal(controls.day,day);assert.equal(controls.code,'600797');
assert.equal(controls.views.length,5);
for(const v of controls.views){
 assert.deepEqual(v.readouts,controls.views[0].readouts);assert.equal(v.closed,true);assert.equal(v.escape,true);
 if(v.native){assert.deepEqual(v.native.dates,controls.views[0].native.dates);assert.equal(v.native.beyondRejected,true)}
}
assert.equal(controls.views.filter(v=>v.native).length,2);
const calendar=JSON.parse(read('V6_BO/config/research-calendar-2026.json')).sessions.filter(s=>s.open&&s.date<=day).slice(-60).map(s=>s.date);
const server=read('V6_BO/server.js');
const start=server.indexOf('function klineMaOf(rows)'),end=server.indexOf('function briefOfDay(',start);
assert.ok(start>0&&end>start);
const klineMarksOf=vm.runInNewContext(server.slice(start,end)+'\nklineMarksOf',{S:{signals:[]}},{timeout:1000});
const {fetchPublicStockHistory}=require(path.resolve(root,'V6_BO/src/core/public-stock-history.js'));
for(const rel of ['src/core/public-stock-history.js','src/core/market-request-governor.js','scripts/verify-chart-marks.py',
 'scripts/verify-daily-reference.py','public/nova/tianshu.html','public/nova/stock-chart-periods.mjs','public/nova/stock-close-binding.mjs',
 'public/nova/muse-p1a-closeout.mjs','public/nova/muse-integration-hub.mjs']) read('V6_BO/'+rel);
const out={mode,day,snapshot,originalWidths:views.map(x=>x.width),originalBasis:daily.priceBasis,originalSource:'ths',originalLateRepliesBlocked:retry.results.length,
 secondarySnapshot:controls.snapshot,recoverySnapshot:recover.snapshot,sources,results:[],changedThresholds:0};
let previous=0,total=0,non=0,observedThresholdReject=0;
const compact=d=>d.replaceAll('-',''),cents=x=>{assert.ok(Math.abs(x*100-Math.round(x*100))<1e-6);return Math.round(x*100)};
for (const original of views[0].cases) {
 const {code}=original;assert.match(code,/^(600276|600410|600797)$/);
 const historical=vol.views[0].cases.find(x=>x.code===code);
 const refs=daily.files.filter(x=>x.code===code);assert.equal(refs.length,2);
 const ths=refs.find(x=>x.provider==='ths'),tx=refs.find(x=>x.provider==='tx');
 assert.equal(ths.sha256,original.sha256);assert.notEqual(tx.sha256,original.sha256);
 assert.equal(ths.through,code==='600797'?'2026-12-18':day);assert.equal(tx.through,day);
 const recovered=recover.recovered.find(x=>x.code===code).hash;
 assert.equal(recovered===original.sha256,code!=='600797');
 const base=path.resolve(privateRoot,'daily-chart-'+code+'.raw');
 const meta=JSON.parse(fs.readFileSync(base+'.json')),raw=fs.readFileSync(base);
 const received=Date.parse(meta.receivedAt),at=Date.parse(meta.requestAt);
 assert.ok(at>historical.historyAt&&historical.historyAt>historical.quoteAt&&received>=at);
 if(previous)assert.ok(at-previous>=20000);
 const gap=previous?at-previous:null;previous=received;
 assert.equal(meta.symbol,code);assert.equal(meta.status,200);assert.equal(meta.valid,true);
 assert.equal(meta.provider,'tencent');assert.equal(meta.priceBasis,'unadjusted');
 assert.equal(meta.attempts,1);assert.equal(meta.cooldownUntil,0);assert.equal(meta.unavailable,false);
 assert.equal(meta.sharedStartBudget,true);assert.equal(hash(raw),meta.sha256);assert.equal(raw.length,meta.size);
 assert.ok(![ths.sha256,tx.sha256,recovered].includes(meta.sha256));
 const parsed=await fetchPublicStockHistory({symbol:code,provider:'tencent',historyDays:180},{now:received,requestJson:async url=>{
  assert.deepEqual([...new URL(url).searchParams],[['param','sh'+code+',day,,,180,']]);return {status:meta.status,raw};
 }});
 assert.equal(parsed.rawHash,meta.sha256);assert.equal(parsed.stock.symbol,code);assert.equal(parsed.status,'observed-unverified');
 assert.equal(parsed.priceBasis,'unadjusted');assert.equal(parsed.units.volumeMultiplier,100);
 assert.equal(parsed.metadataAvailability.corporateActions,'unknown');
 assert.equal(parsed.canTrade,false);assert.equal(parsed.canNotify,false);
 assert.equal(parsed.stock.bars.length,180);assert.equal(parsed.futureCount+parsed.duplicateCount,0);
 const bars=parsed.stock.bars.filter(r=>r.date<=day),rows=bars.slice(-60),last=rows.at(-1);
 assert.deepEqual(rows.map(r=>r.date),calendar);assert.equal(rows.length,original.bars);
 assert.ok(rows.every(r=>r.knownAt===received));
 const native=JSON.parse(JSON.stringify(klineMarksOf(code,rows,false).algo));
 const makeT=r=>({date:compact(r.date),low:r.low,high:r.high,amp:+((r.high-r.low)/r.close*100).toFixed(1)});
 const byCents=rows.filter(r=>(cents(r.high)-cents(r.low))*25>=cents(r.close)).map(makeT);
 assert.deepEqual(native,{buy:[],t:byCents,lock:[]});assert.deepEqual(native.t,original.checked);
 const flatten=t=>t.flatMap(x=>[x.low,x.high,x.amp]);
 const verify=extractEV06({day,chartValues:flatten(original.checked),rawValues:flatten(native.t)},{day});
 assert.equal(verify.state,'ready');assert.equal(verify.mismatches,0);
 const uncovered=rows.filter(r=>!byCents.some(t=>t.date===compact(r.date)));
 assert.equal(byCents.length+uncovered.length,60);total+=byCents.length;non+=uncovered.length;
 const snapshotId=hash(Buffer.from('isolated-replay-'+meta.sha256)).slice(0,24);assert.notEqual(snapshotId,snapshot);
 const dataQuality={securityIdentity:'matched',source:'tencent',priceBasis:'unadjusted',receivedAt:received,tradeDate:day};
 const chart={ok:true,code,rows,dataQuality,closeSnapshotId:snapshotId};
 assert.equal(validDailyChartPage(rows,dataQuality,code,received),true);
 const ticket={ok:true,code,historySource:'tencent',priceBasis:'unadjusted',historyReceivedAt:received,
   closeSnapshotId:snapshotId,focusBar:last,algo:native,asOf:last.date};
 const run=change=>chartAlgorithmMarks(chart,{...ticket,...change},code);
 assert.equal(run({}).size,native.t.length);
 assert.deepEqual([...run({}).keys()],rows.filter(r=>byCents.some(v=>v.date===compact(r.date))).map(r=>r.date));
 const drops=[{ok:false},{code:'000837'},{priceBasis:'qfq'},{historySource:'ths'},{historyReceivedAt:received-1},
   {asOf:rows.at(-2).date},{closeSnapshotId:snapshot},{focusBar:{...last,close:last.close+.01}},{algo:null}];
 for(const drop of drops)assert.equal(run(drop),null);
 assert.equal(validDailyChartPage(rows,{...dataQuality,receivedAt:received+1},code,received),false);
 assert.equal(validDailyChartPage(rows.concat(last),dataQuality,code,received),false);
 assert.equal(validDailyChartPage(rows.with(0,{...rows[0],adjust:'qfq'}),dataQuality,code,received),false);
 const first=native.t[0],single=[{amp:first.amp+1},{high:first.high+.01},{low:first.low-.01},{code:'000837'},{date:'20260101'}];
 for (const mix of single){
  const got=run({algo:{...native,t:native.t.with(0,{...first,...mix})}});
  assert.equal(got.size,native.t.length-1);
  assert.ok(![...got.keys()].some(d=>compact(d)===first.date));
 }
 // A controlled disagreement at the marks layer. No historical service is claimed to have sent it.
 const candidates=uncovered.map(makeT);
 const changed=run({algo:{...native,t:[...native.t,...candidates]}});
 const extras=candidates.filter(x=>[...changed.keys()].some(d=>compact(d)===x.date)).length;
 assert.equal(extras,mode==='base'?candidates.length:0);observedThresholdReject+=candidates.length-extras;
 const rounded=candidates.filter(x=>x.amp>=4).map(x=>x.date);out.changedThresholds+=extras;
 const entry={code,originalHash:original.sha256,referenceHistoryEnd:ths.through,referenceComparisons:ths.comparisons,
  alternateHash:tx.sha256,recoveredHash:recovered,originalQuoteAt:historical.quoteAt,originalHistoryAt:historical.historyAt,
  late:{symbol:meta.symbol,provider:meta.provider,requestAt:meta.requestAt,receivedAt:meta.receivedAt,priceBasis:meta.priceBasis,
    status:meta.status,sha256:meta.sha256,size:meta.size,attempts:meta.attempts,gapAfterPreviousMs:gap,cooldownUntil:meta.cooldownUntil,
    sharedStartBudget:meta.sharedStartBudget,observed:parsed.stock.bars.length,afterCut:parsed.stock.bars.length-bars.length,
    units:parsed.units,corporateActions:parsed.metadataAvailability.corporateActions,knownAtAfterOriginal:true},
  from:rows[0].date,through:last.date,window:rows.length,matched:byCents.length,nonMarks:uncovered.length,matchedValues:verify.compared,
  rejectedReceipts:drops.length,rejectedDailyPages:3,rejectedSingleMarks:single.length,subthresholdControls:candidates.length,
  subthresholdAccepted:extras,subthresholdRoundedToFour:rounded};
 if (code==='600797'){
  assert.equal(controls.history,original.sha256);
  let ohlc=0,close=0;
  for(const s of controls.views[0].readouts){
   const [,d,o,h,l,c]=s.match(/^(\d{4}-\d{2}-\d{2}) · 开 ([.\d]+) 高 ([.\d]+) 低 ([.\d]+) 收 ([.\d]+)$/);
   const r=rows.find(r=>r.date===d);assert.deepEqual([r.open,r.high,r.low,r.close],[o,h,l,c].map(Number));ohlc++;
  }
  for(const s of controls.views[0].native.dates){
   const [,d,c]=s.match(/^(\d{4}-\d{2}-\d{2}) · 收盘 ([.\d]+)$/);
   assert.equal(rows.find(r=>r.date===d).close,Number(c));close++;
  }
  entry.secondaryChecks={ohlc,close,widths:controls.views.length,nativeWidths:controls.views.filter(x=>x.native).length};
 }
 out.results.push(entry);
}
assert.equal(total,82);assert.equal(non,98);
out.total={marks:total,nonMarks:non,values:total*3,subthresholdRejected:observedThresholdReject};
console.log(JSON.stringify(out,null,2));
