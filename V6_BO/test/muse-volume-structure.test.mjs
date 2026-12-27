import test from 'node:test';
import assert from 'node:assert/strict';
import {computeVolumeStructure} from '../public/nova/muse-volume-structure.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i*10};
});
test('volume-structure: 120根均量比/量占比/天数自洽',()=>{
  const b=bars(120),r=computeVolumeStructure(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.vol5vs20Ratio-r.avgVolume5/r.avgVolumePrior15)<1e-12);
  assert.ok(Math.abs(r.upVolShare20Pct+r.downVolShare20Pct+r.flatVolShare20Pct-100)<1e-9);
  assert.equal(r.upDays20+r.downDays20+r.flatDays20,20);
});
test('volume-structure: 样本不足/零量/平盘null不填零,异股stale如实',()=>{
  const b19=bars(19),r19=computeVolumeStructure(b19,'600000',b19[18].date);
  assert.equal(r19.vol5vs20Ratio,null);assert.equal(r19.upVolShare20Pct,null);
  const b20=bars(20),r20=computeVolumeStructure(b20,'600000',b20[19].date);
  assert.ok(r20.vol5vs20Ratio>0);assert.equal(r20.upDays20,null);
  const zero=bars(30).map(x=>({...x,volume:0}));
  const z=computeVolumeStructure(zero,'600000',zero[29].date);
  assert.equal(z.vol5vs20Ratio,null);assert.equal(z.upVolShare20Pct,null);
  assert.equal(z.upDays20+z.downDays20+z.flatDays20,20);
  const flat=bars(30).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeVolumeStructure(flat,'600000',flat[29].date);
  assert.equal(f.flatVolShare20Pct,100);assert.equal(f.flatDays20,20);
  assert.equal(computeVolumeStructure(bars(30,'000001'),'600000').status,'invalid');
  assert.equal(computeVolumeStructure(b20,'600000','2027-01-01').status,'stale');
  assert.equal(computeVolumeStructure([],'600000').status,'missing');
});
test('volume-structure: pipeline伪造隔离,一致进证据;日级分层强制',()=>{
  const b=bars(120),good=computeVolumeStructure(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,volumeStructureNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,volumeStructureNative:good});
  assert.ok(ok.stages.market.detail.volumeStructureNative);
  const badShare=runPipeline({...base,volumeStructureNative:{...good,upVolShare20Pct:99}});
  assert.equal(badShare.stages.market.detail.volumeStructureNative,null);
  const badDays=runPipeline({...base,volumeStructureNative:{...good,upDays20:good.upDays20+1}});
  assert.equal(badDays.stages.market.detail.volumeStructureNative,null);
  const badRatio=runPipeline({...base,volumeStructureNative:{...good,vol5vs20Ratio:good.vol5vs20Ratio+1}});
  assert.equal(badRatio.stages.market.detail.volumeStructureNative,null);
  const fakeBars=runPipeline({...base,volumeStructureNative:{...good,bars:20}});
  assert.equal(fakeBars.stages.market.detail.volumeStructureNative,null);
  const noDays=runPipeline({...base,volumeStructureNative:{...good,upDays20:null,downDays20:null,flatDays20:null}});
  assert.equal(noDays.stages.market.detail.volumeStructureNative,null);
  const tiers=classifyDataTiers([
    {id:'volatility',source:'x',kind:'calculated',date:b[119].date,granularity:'realtime'},
    {id:'returns',source:'x',kind:'calculated',date:b[119].date},
    {id:'pricePosition',source:'x',kind:'calculated',date:b[119].date},
    {id:'volumeStructure',source:'x',kind:'calculated',date:b[119].date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.deepEqual(tiers.items.map(i=>i.tier),['daily','daily','daily','daily']);
  assert.deepEqual(tiers.intradayReady,[]);
});
