'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const {createV6MatchesSnapshotStore:create} = require('../src/core/v6-matches-snapshot');
const day = '2026-11-16', at = Date.parse(day+'T14:00:00+08:00');
const stats = {unit:'shares',quoteAt:at,tradeDate:day,status:'intraday',tradingMinutes:180,
  observedRatio:2,liveVolumeRatio:2,volumeChange:'放量',avgVolume5:10000};
const sample = {code:'600000',price:10.2,quoteSource:'tencent',priceBasis:'unadjusted',quoteAt:at,
  tradeDate:day,receivedAt:at,volumeShares:15000,volRatio:2,volumeRatio:2,volumeStats:stats,
  hit:[{id:2,text:'隔离量比样本'}]};
function publish(store,row=sample,asOf=at) {
  const res=store.publish({board:'all',totalScanned:1,asOf,items:[row]});
  assert.equal(res.ok,true,res.error);
  return res;
}
function offline(t) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'matches-ratio-'));
  t.after(()=>fs.rmSync(dir,{force:true,recursive:true}));
  return path.join(dir,'matches.json');
}
test('a restart one second after a live match keeps the observation but never renews its live ratio',t=>{
  let now=at;
  t.mock.method(Date,'now',()=>now);
  const file=offline(t), active=create({file});
  assert.equal(publish(active).archiveStatus,'saved');
  const bytes=fs.readFileSync(file);
  now+=1000;
  const restored=create({file}), page=restored.page();
  assert.equal(page.archiveStatus,'restored');
  assert.equal(page.items[0].volumeStats.observedRatio,2);
  assert.equal(page.items[0].volumeStats.liveVolumeRatio,null);
  assert.equal(page.items[0].volRatio,null);
  assert.equal(page.items[0].volumeRatio,null);
  assert.equal(page.items[0].volumeStats.volumeChange,null);
  assert.deepEqual(fs.readFileSync(file),bytes);
  publish(restored,sample,now);
  now=at+15000;
  assert.equal(restored.page().items[0].volRatio,2);
  now++;
  assert.equal(restored.page().items[0].volRatio,null);
});
test('missing, conflicting and stale measurements do not turn into live or turnover multiples',t=>{
  t.mock.method(Date,'now',()=>at);
  for(const [kind,patch] of Object.entries({
    absent:{quoteAt:undefined,volumeStats:{...stats,quoteAt:undefined}},
    mismatch:{volumeStats:{...stats,quoteAt:at-1}},wrongUnit:{volumeStats:{...stats,unit:'lots'}},
    status:{volumeStats:{...stats,status:'stale',liveVolumeRatio:null}},
    conflict:{volumeStats:{...stats,observedRatio:1}},otherDay:{volumeStats:{...stats,tradeDate:'2026-11-13'}},
    falseClose:{volumeStats:{...stats,liveVolumeRatio:null,dayVolumeMultiple:2,status:'close',tradingMinutes:240}},
    wrongMinutes:{volumeStats:{...stats,tradingMinutes:179}},futureHistory:{volumeStats:{...stats,historyReceivedAt:at+1}},
    withdrawn:{withdrawn:true},late:{receivedAt:at+1},alias:{volumeRatio:3}
  })){
    const store=create();publish(store,{...sample,...patch});
    const r=store.page().items[0];
    assert.equal(r.turnoverRatio,null,kind);
    assert.equal(r.volRatio,null,kind);
    assert.equal(r.volumeRatio,null,kind);
    assert.equal(r.volumeStats?.liveVolumeRatio??null,null,kind);
  }
  const legacy=create();
  publish(legacy,{code:sample.code,hit:sample.hit,volRatio:0});
  assert.equal(legacy.page().items[0].turnoverRatio,0);
});
test('closing ratios are dated daily multiples and remain available on archive reads',t=>{
  const close=at+3600000,file=offline(t);
  t.mock.method(Date,'now',()=>close);
  publish(create({file}),{...sample,quoteAt:close,receivedAt:close,volumeShares:20000,turnoverRatio:0,
    volumeStats:{...stats,quoteAt:close,status:'close',tradingMinutes:240,liveVolumeRatio:null,dayVolumeMultiple:2}},close);
  const row=create({file}).page().items[0];
  assert.deepEqual([row.volRatio,row.volumeStats.dayVolumeMultiple,row.volumeStats.liveVolumeRatio,row.turnoverRatio],[2,2,null,0]);
});
