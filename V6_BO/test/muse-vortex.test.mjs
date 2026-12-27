import test from 'node:test';
import assert from 'node:assert/strict';
import {computeVortex} from '../public/nova/muse-vortex.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('vortex: 120根VI自洽,单调上行VI+>VI-,恒定价全null不填零',()=>{
  const b=bars(120),r=computeVortex(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.viPlus14>=0&&r.viMinus14>=0&&r.sumTr14>0);
  assert.ok(Math.abs(r.viSpread14-(r.viPlus14-r.viMinus14))<1e-12);
  const up=bars(60).map((x,i)=>({...x,open:10+i*0.1,high:10.12+i*0.1,low:9.95+i*0.1,close:10.1+i*0.1}));
  const ru=computeVortex(up,'600000',up[59].date);
  assert.ok(ru.viPlus14>ru.viMinus14);
  const flat=bars(40).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const rf=computeVortex(flat,'600000',flat[39].date);
  assert.equal(rf.sumTr14,0);
  assert.equal(rf.viPlus14,null);assert.equal(rf.viMinus14,null);
  assert.equal(rf.viSpread14,null);
});
test('vortex: 样本门14全null,15出值,异股/stale/非法',()=>{
  const b14=bars(14),r14=computeVortex(b14,'600000',b14[13].date);
  assert.equal(r14.status,'ok');assert.equal(r14.viPlus14,null);
  assert.equal(r14.sumTr14,null);
  const b15=bars(15),r15=computeVortex(b15,'600000',b15[14].date);
  assert.ok(r15.viPlus14!==null&&r15.sumTr14>0);
  assert.equal(computeVortex(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeVortex(b15,'600000','2027-01-01').status,'stale');
  assert.equal(computeVortex([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeVortex(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeVortex(dup,'600000').status,'invalid');
});
test('vortex: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeVortex(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,vortexNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,vortexNative:good});
  assert.ok(ok.stages.market.detail.vortexNative);
  for(const fake of [
    {...good,bars:14},
    {...good,viSpread14:good.viSpread14+0.1},
    {...good,viPlus14:-0.1,viSpread14:-0.1-good.viMinus14},
    {...good,sumTr14:0},
    {...good,sumTr14:-1},
    {...good,viMinus14:null},
    {...good,code:'000001'},
    {...good,source:'realtime-vortex'},
  ]) {
    const r=runPipeline({...base,vortexNative:fake});
    assert.equal(r.stages.market.detail.vortexNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'vortex',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
