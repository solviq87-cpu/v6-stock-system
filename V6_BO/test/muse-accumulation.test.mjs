import test from 'node:test';
import assert from 'node:assert/strict';
import {computeAccumulation} from '../public/nova/muse-accumulation.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';

const bars=(n,code='600000',step=0.05)=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*step;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('accumulation: 120根四比率值域与零量天数自洽',()=>{
  const b=bars(120),r=computeAccumulation(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  for(const k of ['obvNetRatio20Pct','adNetRatio20Pct','obvNetRatio5Pct','adNetRatio5Pct'])
    assert.ok(r[k]>=-100&&r[k]<=100,k);
  assert.equal(r.zeroVolDays20,0);
  // 单调上涨:OBV20 净比=100
  const up=bars(60).map((x,i)=>({...x,open:10+i*0.1,high:10.15+i*0.1,low:9.95+i*0.1,close:10.05+i*0.1}));
  assert.equal(computeAccumulation(up,'600000',up[59].date).obvNetRatio20Pct,100);
  const down=bars(60).map((x,i)=>({...x,open:16-i*0.1,high:16.15-i*0.1,low:15.9-i*0.1,close:15.95-i*0.1}));
  assert.equal(computeAccumulation(down,'600000',down[59].date).obvNetRatio20Pct,-100);
});
test('accumulation: 样本不足/全零量null不造0,异股/stale/非法日期',()=>{
  const b20=bars(20),r20=computeAccumulation(b20,'600000',b20[19].date);
  assert.equal(r20.obvNetRatio20Pct,null);assert.equal(r20.zeroVolDays20,null);
  const zero=bars(60).map(x=>({...x,volume:0}));
  const z=computeAccumulation(zero,'600000',zero[59].date);
  assert.equal(z.obvNetRatio20Pct,null);assert.equal(z.adNetRatio20Pct,null);
  assert.equal(z.obvNetRatio5Pct,null);assert.equal(z.zeroVolDays20,20);
  // 近5日零量但20日有量:5比率null,20比率有值
  const tail=bars(60).map((x,i)=>i>=55?{...x,volume:0}:x);
  const t=computeAccumulation(tail,'600000',tail[59].date);
  assert.ok(t.obvNetRatio20Pct!==null);assert.equal(t.obvNetRatio5Pct,null);
  assert.equal(t.zeroVolDays20,5);
  assert.equal(computeAccumulation(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeAccumulation(b20,'600000','2027-01-01').status,'stale');
  assert.equal(computeAccumulation([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeAccumulation(bad,'600000').status,'invalid');
});
test('accumulation: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeAccumulation(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,accumulationNative:good});
  assert.ok(ok.stages.market.detail.accumulationNative);
  // 样本不足形状(bars=20 全 null)应放行
  const small=computeAccumulation(bars(20),'600000',b[119].date);
  const okSmall=runPipeline({...base,accumulationNative:{...small,status:'ok',date:b[119].date}});
  assert.ok(okSmall.stages.market.detail.accumulationNative);
  for(const fake of [
    {...good,bars:20},
    {...good,obvNetRatio20Pct:101},
    {...good,adNetRatio20Pct:null},
    {...good,obvNetRatio5Pct:null},
    {...good,zeroVolDays20:20},
    {...good,zeroVolDays20:null},
    {...good,zeroVolDays20:2.5},
    {...good,obvNetRatio20Pct:null,adNetRatio20Pct:null},
    {...good,code:'000001'},
    {...good,bars:120.5},
    {...good,obvNetRatio20Pct:100,obvNetRatio5Pct:-100},
    {...good,obvNetRatio20Pct:-100,obvNetRatio5Pct:50},
    {...good,adNetRatio20Pct:100,adNetRatio5Pct:0},
    {...good,adNetRatio20Pct:-100,adNetRatio5Pct:-50},
  ]){
    const r=runPipeline({...base,accumulationNative:fake});
    assert.equal(r.stages.market.detail.accumulationNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'accumulation',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
