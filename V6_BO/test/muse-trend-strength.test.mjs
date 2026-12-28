import test from 'node:test';
import assert from 'node:assert/strict';
import {computeTrendStrength} from '../public/nova/muse-trend-strength.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.05;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('trend-strength: 120根ADX/DI/DX自洽,上升趋势+DI>-DI',()=>{
  const b=bars(120),r=computeTrendStrength(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.adx14>=0&&r.adx14<=100);
  assert.ok(Math.abs(r.diSpread-(r.plusDi14-r.minusDi14))<1e-9);
  assert.ok(Math.abs(r.dx14-100*Math.abs(r.diSpread)/(r.plusDi14+r.minusDi14))<1e-9);
  assert.ok(r.plusDi14>r.minusDi14);
  assert.ok(r.adxChange5>=-100&&r.adxChange5<=100);
});
test('trend-strength: 样本不足/恒定价null不造0,异股/stale/非法日期',()=>{
  const b27=bars(27),r27=computeTrendStrength(b27,'600000',b27[26].date);
  assert.equal(r27.adx14,null);assert.equal(r27.plusDi14,null);
  const b32=bars(32),r32=computeTrendStrength(b32,'600000',b32[31].date);
  assert.ok(r32.adx14!==null);assert.equal(r32.adxChange5,null);
  const flat=bars(60).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeTrendStrength(flat,'600000',flat[59].date);
  assert.equal(f.adx14,null);assert.equal(f.plusDi14,null);assert.equal(f.dx14,null);
  assert.equal(computeTrendStrength(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeTrendStrength(b27,'600000','2027-01-01').status,'stale');
  assert.equal(computeTrendStrength([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeTrendStrength(bad,'600000').status,'invalid');
});
test('trend-strength: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeTrendStrength(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,trendStrengthNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,trendStrengthNative:good});
  assert.ok(ok.stages.market.detail.trendStrengthNative);
  for(const fake of [
    {...good,bars:27},
    {...good,bars:32},
    {...good,diSpread:0},
    {...good,dx14:0},
    {...good,adx14:null},
    {...good,plusDi14:null},
    {...good,adx14:101},
    {...good,code:'000001'},
    {...good,plusDi14:100,minusDi14:100,diSpread:0,dx14:0},
    {...good,bars:120.5},
  ]){
    const r=runPipeline({...base,trendStrengthNative:fake});
    assert.equal(r.stages.market.detail.trendStrengthNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'trendStrength',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
