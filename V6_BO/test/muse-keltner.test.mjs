import test from 'node:test';
import assert from 'node:assert/strict';
import {computeKeltner} from '../public/nova/muse-keltner.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('keltner: 120根自洽,恒定价位置null不冒充中位',()=>{
  const b=bars(120),r=computeKeltner(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.upper-(r.ema20+2*r.atr10))<1e-9);
  assert.ok(Math.abs(r.lower-(r.ema20-2*r.atr10))<1e-9);
  assert.ok(Math.abs(r.bandwidthPct-(r.upper-r.lower)/r.ema20*100)<1e-9);
  assert.ok(Math.abs(r.pricePos-(r.lastClose-r.lower)/(r.upper-r.lower))<1e-9);
  assert.ok(Math.abs(r.closeVsMidPct-(r.lastClose/r.ema20-1)*100)<1e-9);
  const flat=bars(40).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const rf=computeKeltner(flat,'600000',flat[39].date);
  assert.equal(rf.atr10,0);assert.equal(rf.pricePos,null);
  assert.equal(rf.upper,10);assert.equal(rf.lower,10);assert.equal(rf.bandwidthPct,0);
});
test('keltner: 样本门19全null,20出值,异股/stale/非法',()=>{
  const b19=bars(19),r19=computeKeltner(b19,'600000',b19[18].date);
  assert.equal(r19.status,'ok');assert.equal(r19.ema20,null);assert.equal(r19.atr10,null);
  const b20=bars(20);
  assert.ok(computeKeltner(b20,'600000',b20[19].date).ema20!==null);
  assert.equal(computeKeltner(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeKeltner(b20,'600000','2027-01-01').status,'stale');
  assert.equal(computeKeltner([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeKeltner(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeKeltner(dup,'600000').status,'invalid');
});
test('keltner: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeKeltner(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,keltnerNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,keltnerNative:good});
  assert.ok(ok.stages.market.detail.keltnerNative);
  for(const fake of [
    {...good,bars:19},
    {...good,upper:good.upper+1},
    {...good,atr10:0},
    {...good,pricePos:0.5},
    {...good,bandwidthPct:good.bandwidthPct+1},
    {...good,closeVsMidPct:good.closeVsMidPct+1},
    {...good,code:'000001'},
    {...good,source:'realtime-keltner'},
  ]) {
    const r=runPipeline({...base,keltnerNative:fake});
    assert.equal(r.stages.market.detail.keltnerNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'keltner',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
