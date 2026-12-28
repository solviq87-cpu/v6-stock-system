import test from 'node:test';
import assert from 'node:assert/strict';
import {computeParabolicSar} from '../public/nova/muse-parabolic-sar.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('parabolicSar: 120根方向/AF/EP自洽,单调上行不反转',()=>{
  const b=bars(120),r=computeParabolicSar(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.sar>0&&r.ep>0);assert.ok(['up','down'].includes(r.trend));
  assert.ok(r.af>=0.02&&r.af<=0.20);
  assert.ok(Math.abs(r.af/0.02-Math.round(r.af/0.02))<1e-9);
  if(r.trend==='up'){assert.ok(r.sarVsClosePct>=-1e-9);assert.ok(r.epVsClosePct>=-1e-9);assert.ok(r.sar<=r.ep);}
  else{assert.ok(r.sarVsClosePct<=1e-9);assert.ok(r.epVsClosePct<=1e-9);assert.ok(r.sar>=r.ep);}
  assert.ok(Math.abs((1+r.sarVsClosePct/100)*(1+r.epVsClosePct/100)-r.ep/r.sar)<1e-9);
  assert.ok(r.barsSinceFlip>=0&&r.barsSinceFlip<120);
  assert.ok(r.flips20>=0&&r.flips20<=20);
  const up=bars(60).map((x,i)=>({...x,open:10+i*0.1,high:10.12+i*0.1,low:9.95+i*0.1,close:10.1+i*0.1}));
  const ru=computeParabolicSar(up,'600000',up[59].date);
  assert.equal(ru.trend,'up');assert.equal(ru.flips20,0);
  assert.ok(ru.sarVsClosePct>0);assert.equal(ru.af,0.20);
  const down=bars(60).map((x,i)=>({...x,open:16-i*0.1,high:16.05-i*0.1,low:15.88-i*0.1,close:15.9-i*0.1}));
  const rd=computeParabolicSar(down,'600000',down[59].date);
  assert.equal(rd.trend,'down');assert.ok(rd.sarVsClosePct<0);
});
test('parabolicSar: 样本门19全null,异股/stale/非法',()=>{
  const b19=bars(19),r19=computeParabolicSar(b19,'600000',b19[18].date);
  assert.equal(r19.status,'ok');assert.equal(r19.sar,null);assert.equal(r19.trend,null);
  const b20=bars(20),r20=computeParabolicSar(b20,'600000',b20[19].date);
  assert.ok(r20.sar!==null);
  assert.equal(computeParabolicSar(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeParabolicSar(b20,'600000','2027-01-01').status,'stale');
  assert.equal(computeParabolicSar([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeParabolicSar(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeParabolicSar(dup,'600000').status,'invalid');
});
test('parabolicSar: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeParabolicSar(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,parabolicSarNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,parabolicSarNative:good});
  assert.ok(ok.stages.market.detail.parabolicSarNative);
  for(const fake of [
    {...good,bars:19},
    {...good,af:0.03},
    {...good,af:0.22},
    {...good,trend:good.trend==='up'?'down':'up'},
    {...good,sarVsClosePct:-good.sarVsClosePct-1},
    {...good,ep:good.ep*1.1},
    {...good,barsSinceFlip:120},
    {...good,flips20:21},
    {...good,code:'000001'},
    {...good,source:'realtime-sar'},
    {...good,af:0.20,barsSinceFlip:0,flips20:1},
    {...good,barsSinceFlip:30,flips20:2},
    {...good,barsSinceFlip:3,flips20:0},
  ]){
    const r=runPipeline({...base,parabolicSarNative:fake});
    assert.equal(r.stages.market.detail.parabolicSarNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'parabolicSar',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
