import test from 'node:test';
import assert from 'node:assert/strict';
import {computeCostStructure} from '../public/nova/muse-cost-structure.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.1,low:c-0.1,close:c,volume:1000+i*10};
});
test('cost-structure: 120根VWAP20/60与偏离复算,量集中自洽',()=>{
  const b=bars(120),r=computeCostStructure(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  const w=b.slice(-20);
  const vwap=w.reduce((s,x)=>s+(x.high+x.low+x.close)/3*x.volume,0)/
    w.reduce((s,x)=>s+x.volume,0);
  assert.ok(Math.abs(r.vwap20-vwap)<1e-9);
  assert.ok(Math.abs(r.devFromVwap20Pct-(b[119].close/vwap-1)*100)<1e-9);
  assert.ok(r.vwap60>0&&r.devFromVwap60Pct>-100);
  assert.ok(r.top3VolShare20Pct>=r.maxDayVolShare20Pct);
  assert.ok(r.top3VolShare20Pct<=Math.min(100,3*r.maxDayVolShare20Pct)+1e-9);
  assert.ok(r.volHhi20>=(r.maxDayVolShare20Pct/100)**2-1e-9);
  assert.ok(r.volHhi20<=r.maxDayVolShare20Pct/100+1e-9);
  assert.equal(r.zeroVolDays20,0);
});
test('cost-structure: 样本不足null,零量不造VWAP,异股/stale/非法日期不抛',()=>{
  const b=bars(19),r=computeCostStructure(b,'600000',b[18].date);
  assert.equal(r.vwap20,null);assert.equal(r.zeroVolDays20,null);
  const b59=bars(59),r59=computeCostStructure(b59,'600000',b59[58].date);
  assert.ok(r59.vwap20>0);assert.equal(r59.vwap60,null);
  const zero=bars(30).map(x=>({...x,volume:0}));
  const z=computeCostStructure(zero,'600000',zero[29].date);
  assert.equal(z.vwap20,null);assert.equal(z.devFromVwap20Pct,null);
  assert.equal(z.maxDayVolShare20Pct,null);assert.equal(z.zeroVolDays20,20);
  assert.equal(computeCostStructure(bars(30,'000001'),'600000').status,'invalid');
  assert.equal(computeCostStructure(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeCostStructure([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeCostStructure(bad,'600000').status,'invalid');
  assert.equal(computeCostStructure(b,'600000','2026-02-30').status,'invalid');
});
test('cost-structure: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeCostStructure(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,costStructureNative:good});
  assert.ok(ok.stages.market.detail.costStructureNative);
  for(const fake of [
    {...good,bars:19},
    {...good,bars:59},
    {...good,devFromVwap20Pct:null},
    {...good,top3VolShare20Pct:good.maxDayVolShare20Pct/2},
    {...good,top3VolShare20Pct:100},
    {...good,volHhi20:1},
    {...good,volHhi20:0.0001},
    {...good,zeroVolDays20:20},
    {...good,zeroVolDays20:null},
    {...good,code:'000001'},
    {...good,vwap20:-1},
    {...good,maxDayVolShare20Pct:null,top3VolShare20Pct:null,volHhi20:null},
    {...good,zeroVolDays20:19},
    {...good,zeroVolDays20:18,top3VolShare20Pct:50,maxDayVolShare20Pct:30,volHhi20:0.2},
    {...good,volHhi20:0.01},
  ]){
    const r=runPipeline({...base,costStructureNative:fake});
    assert.equal(r.stages.market.detail.costStructureNative,null,
      JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'costStructure',
    granularity:'realtime',source:good.source,kind:good.kind,
    date:good.date}],Date.now(),good.date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.equal(tiers.items[0].canUseForIntradaySignal,false);
});
