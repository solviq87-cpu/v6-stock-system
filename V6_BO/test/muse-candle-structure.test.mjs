import test from 'node:test';
import assert from 'node:assert/strict';
import {computeCandleStructure} from '../public/nova/muse-candle-structure.mjs';
import {computeGapStructure} from '../public/nova/muse-gap-structure.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('candle-structure: 120根三占比和100/计数和20/收盘位置自洽',()=>{
  const b=bars(120),r=computeCandleStructure(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.bodyShare20Pct+r.upperShadowShare20Pct+
    r.lowerShadowShare20Pct-100)<1e-9);
  assert.equal(r.upCandleCount20+r.downCandleCount20+
    r.flatCandleCount20,20);
  assert.ok(r.closePos20Pct>=r.lowerShadowShare20Pct-1e-9);
  assert.ok(r.closePos20Pct<=r.lowerShadowShare20Pct+r.bodyShare20Pct+1e-9);
  assert.equal(r.rangedDays20+r.zeroRangeDays20,20);
  assert.equal(r.lastDirection,'up');
});
test('candle-structure: 样本不足null,零振幅不造占比,异股/stale/非法日期不抛',()=>{
  const b=bars(19),r=computeCandleStructure(b,'600000',b[18].date);
  assert.equal(r.bodyShare20Pct,null);assert.equal(r.lastDirection,null);
  const flat=bars(30).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeCandleStructure(flat,'600000',flat[29].date);
  assert.equal(f.rangedDays20,0);assert.equal(f.zeroRangeDays20,20);
  assert.equal(f.bodyShare20Pct,null);assert.equal(f.flatCandleCount20,20);
  assert.equal(f.lastDirection,'flat');assert.equal(f.lastBodyPct,null);
  assert.equal(computeCandleStructure(bars(30,'000001'),'600000').status,'invalid');
  assert.equal(computeCandleStructure(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeCandleStructure([],'600000').status,'missing');
  // batch53 根因: 非法月份日期不得抛 RangeError,判 invalid
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeCandleStructure(bad,'600000').status,'invalid');
  assert.equal(computeGapStructure(bad,'600000').status,'invalid');
  assert.equal(computeCandleStructure(b,'600000','2026-02-30').status,'invalid');
});
test('candle-structure: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeCandleStructure(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,candleStructureNative:good});
  assert.ok(ok.stages.market.detail.candleStructureNative);
  for(const fake of [
    {...good,bars:19},
    {...good,bodyShare20Pct:99},
    {...good,closePos20Pct:0},
    {...good,upCandleCount20:20,downCandleCount20:20},
    {...good,rangedDays20:0},
    {...good,zeroRangeDays20:20,rangedDays20:0,bodyShare20Pct:null,upperShadowShare20Pct:null,lowerShadowShare20Pct:null,closePos20Pct:null},
    {...good,lastDirection:'down'},
    {...good,code:'000001'},
    {...good,bodyShare20Pct:null,upperShadowShare20Pct:null,
     lowerShadowShare20Pct:null,closePos20Pct:null},
  ]){
    const r=runPipeline({...base,candleStructureNative:fake});
    assert.equal(r.stages.market.detail.candleStructureNative,null);
  }
  const tiers=classifyDataTiers([{id:'candleStructure',
    granularity:'realtime',source:good.source,kind:good.kind,
    date:good.date}],Date.now(),good.date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.equal(tiers.items[0].canUseForIntradaySignal,false);
});
