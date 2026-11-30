'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {auditRetainedHistorySources}=require('../src/strategy/repair-history-source-audit');
const {inventoryFiles,inventoryEvaluation,archiveVolumeReplay}=require('../scripts/research-repair-patterns');
const root=path.resolve(__dirname,'../..'),asOf=Date.parse('2026-12-01T00:00:00+08:00');
const sina='docs/validation/fayo-strategy-comparison-20261128/',tx='docs/validation/fayo-intelligence-quality-20261130/live-intake/';
const paths=[sina+'history.json',sina+'source-receipt.json',tx+'history-response.json',tx+'receipt.json'];
function temporary(t){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-retained-sources-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const file of paths){const out=path.join(dir,file);fs.mkdirSync(path.dirname(out),{recursive:true});fs.copyFileSync(path.join(root,file),out);}
  return dir;
}
function edit(dir,file,mutate){const p=path.join(dir,file),v=JSON.parse(fs.readFileSync(p,'utf8'));mutate(v);fs.writeFileSync(p,JSON.stringify(v));}
test('actual retained Sina and Tencent responses match prices on the shared dates but are not independent effect samples',()=>{
  const r=auditRetainedHistorySources(root,{asOf});
  assert.equal(r.status,'compared',JSON.stringify(r.rejectedSources));
  assert.equal(r.actualPublicStocks,1);assert.equal(r.uniqueStockDates,121);assert.equal(r.providerRows,240);
  assert.equal(r.comparison.overlapDates,119);assert.equal(r.comparison.exactOhlcDates,119);
  assert.equal(r.comparison.exactVolumeDates,1);assert.equal(r.comparison.volumeWithin50SharesDates,119);
  assert.equal(r.comparison.maxAbsoluteVolumeDifferenceShares,50);
  assert.deepEqual(r.comparison.priceConflicts,[]);assert.deepEqual(r.comparison.volumeDifferencesAbove50Shares,[]);
  assert.equal(r.verifiedSources[1].lastDate,'2026-11-30');
  assert.equal(r.effectVerified,false);assert.equal(r.independentEffectSamples,0);assert.equal(r.canNotify,false);
  const i=inventoryFiles(root,{asOf}),e=inventoryEvaluation(i);
  assert.equal(i.actualPublicBars,121);assert.equal(i.actualPublicProviderRows,240);
  assert.equal(e.matureOutcomes,0);assert.equal(e.independentTestSamples,0);assert.equal(e.effectVerified,false);
});
test('tampered normalized Sina values cannot enter inventory even when the original raw hash still matches',t=>{
  const dir=temporary(t);
  edit(dir,sina+'history.json',v=>v.stocks[0].bars[0].close+=.01);
  const r=auditRetainedHistorySources(dir,{asOf});
  assert.equal(r.status,'partial');assert.equal(r.providerRows,120);
  assert.equal(r.rejectedSources.find(x=>x.source==='sina').reason,'sina-normalized-rows-conflict');
  assert.equal(r.effectVerified,false);
});
test('changed Tencent raw response, unknown units and different request identity fail closed',t=>{
  const dir=temporary(t);
  edit(dir,tx+'history-response.json',v=>v.data.sh600000.day[0][2]='99.000');
  let r=auditRetainedHistorySources(dir,{asOf});
  assert.equal(r.status,'partial');assert.equal(r.providerRows,120);
  assert.equal(r.rejectedSources[0].source,'tencent');
  fs.copyFileSync(path.join(root,tx+'history-response.json'),path.join(dir,tx+'history-response.json'));
  edit(dir,tx+'receipt.json',v=>v.history.units.volumeMultiplier=1);
  r=auditRetainedHistorySources(dir,{asOf});assert.equal(r.status,'partial');
  fs.copyFileSync(path.join(root,tx+'receipt.json'),path.join(dir,tx+'receipt.json'));
  edit(dir,tx+'receipt.json',v=>v.history.attempts[0].requestUrl=v.history.attempts[0].requestUrl.replace('sh600000','sh600001'));
  r=auditRetainedHistorySources(dir,{asOf});assert.equal(r.status,'partial');assert.equal(r.effectVerified,false);
});
test('future retrieval or an absent provider is never filled from the other source',t=>{
  const dir=temporary(t);
  const earlier=Date.parse('2026-11-29T00:00:00+08:00');
  let r=auditRetainedHistorySources(dir,{asOf:earlier});
  assert.equal(r.status,'partial');assert.equal(r.providerRows,120);
  assert.equal(r.rejectedSources.find(x=>x.source==='tencent').reason,'retained-receipt-time');
  fs.unlinkSync(path.join(dir,sina+'source-receipt.json'));
  r=auditRetainedHistorySources(dir,{asOf});
  assert.equal(r.status,'partial');assert.equal(r.rejectedSources.find(x=>x.source==='sina').status,'missing');
  assert.equal(r.comparison.overlapDates,0);assert.equal(r.independentEffectSamples,0);
});

test('volume replay binds both files to the exact audited snapshots and rejects post-inventory changes',t=>{
  const dir=temporary(t),i=inventoryFiles(dir,{asOf});
  const baseline=archiveVolumeReplay(dir,i);
  assert.equal(baseline.evidence,'actual-existing-public-provider-bytes; current descriptive replay');
  assert.equal(baseline.effectVerified,false);
  const expectRejected=()=>{
    const replay=archiveVolumeReplay(dir,i);
    assert.equal(replay.status,'unavailable');
    assert.equal(replay.reason,'retained-source-changed-after-audit');
    assert.equal(replay.effectVerified,false);
    assert.equal(replay.profile,undefined);
  };
  edit(dir,paths[0],v=>v.stocks[0].bars.at(-1).volume+=100);
  expectRejected();
  fs.copyFileSync(path.join(root,paths[0]),path.join(dir,paths[0]));
  edit(dir,paths[1],v=>v.provenance.requestUrl=v.provenance.requestUrl.replace('sh600000','sh600001'));
  expectRejected();
  fs.copyFileSync(path.join(root,paths[1]),path.join(dir,paths[1]));
  fs.unlinkSync(path.join(dir,paths[1]));
  expectRejected();
});

test('malformed retained history or receipt stays isolated and never yields a replay',t=>{
  const dir=temporary(t);
  for(const file of paths.slice(0,2)){
    fs.writeFileSync(path.join(dir,file),'{broken-json');
    const inventory=inventoryFiles(dir,{asOf}),entry=inventory.files.find(x=>x.file===paths[0]);
    assert.equal(entry.present,true);assert.equal(entry.status,'rejected');
    assert.equal(entry.reason,'inventory-json-invalid');assert.equal(entry.effectEligible,false);
    assert.equal(inventory.sourceAudit.status,'partial');
    assert.equal(inventory.actualPublicProviderRows,120);
    assert.equal(inventory.sourceAudit.verifiedSources[0].source,'tencent');
    assert.equal(archiveVolumeReplay(dir,inventory).status,'unavailable');
    assert.equal(inventoryEvaluation(inventory).independentTestSamples,0);
    fs.copyFileSync(path.join(root,file),path.join(dir,file));
  }
});

test('corrupted non-provider inventory files do not erase the verified dual-source counts',t=>{
  const dir=temporary(t),fixture='docs/validation/fayo-dated-rules-20261127/history.json';
  const csv='V6_BO/public/nova/shortline/sample-kline.csv';
  fs.mkdirSync(path.dirname(path.join(dir,fixture)),{recursive:true});
  fs.writeFileSync(path.join(dir,fixture),'{"stocks":{}}');
  fs.mkdirSync(path.join(dir,csv),{recursive:true});
  const inventory=inventoryFiles(dir,{asOf});
  assert.equal(inventory.sourceAudit.status,'compared');assert.equal(inventory.actualPublicBars,121);
  assert.equal(inventory.files.find(x=>x.file===fixture).reason,'retained-response-shape');
  assert.equal(inventory.files.find(x=>x.file===csv).reason,'retained-response-not-regular-file');
  assert.equal(inventoryEvaluation(inventory).effectVerified,false);
});

test('oversized retained files are rejected within the read budget, leaving the other provider intact',t=>{
  const dir=temporary(t);
  fs.truncateSync(path.join(dir,paths[0]),31*1024*1024);
  const inventory=inventoryFiles(dir,{asOf}),entry=inventory.files.find(x=>x.file===paths[0]);
  assert.equal(entry.status,'rejected');assert.equal(entry.reason,'retained-response-size');
  assert.equal(inventory.sourceAudit.status,'partial');
  assert.equal(inventory.sourceAudit.rejectedSources.find(x=>x.source==='sina').reason,'retained-response-size');
  assert.equal(inventory.actualPublicProviderRows,120);
  assert.equal(inventoryEvaluation(inventory).effectVerified,false);
});
