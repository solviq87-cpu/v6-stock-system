import test from 'node:test';
import assert from 'node:assert/strict';
import {computeUltimateOscillator} from '../public/nova/muse-ultimate-oscillator.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('uo: 120根自洽,贴高UO高,恒定价全null不冒充极弱',()=>{
  const b=bars(120),r=computeUltimateOscillator(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.uo-100*(4*r.avg7+2*r.avg14+r.avg28)/7)<1e-9);
  assert.ok(r.uo>=0&&r.uo<=100&&r.lastBp>=0&&r.lastBp<=r.lastTr+1e-9);
  const top=bars(60).map(x=>({...x,open:x.high-0.01,close:x.high}));
  assert.ok(computeUltimateOscillator(top,'600000',top[59].date).uo>90);
  const flat=bars(40).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const rf=computeUltimateOscillator(flat,'600000',flat[39].date);
  assert.equal(rf.uo,null);assert.equal(rf.avg7,null);assert.equal(rf.lastTr,0);
});
test('uo: 样本门28全null,29出值,异股/stale/非法',()=>{
  const b28=bars(28),r28=computeUltimateOscillator(b28,'600000',b28[27].date);
  assert.equal(r28.status,'ok');assert.equal(r28.uo,null);assert.equal(r28.lastBp,null);
  const b29=bars(29);
  assert.ok(computeUltimateOscillator(b29,'600000',b29[28].date).uo!==null);
  assert.equal(computeUltimateOscillator(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeUltimateOscillator(b29,'600000','2027-01-01').status,'stale');
  assert.equal(computeUltimateOscillator([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeUltimateOscillator(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeUltimateOscillator(dup,'600000').status,'invalid');
});
test('uo: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeUltimateOscillator(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,ultimateOscillatorNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,ultimateOscillatorNative:good});
  assert.ok(ok.stages.market.detail.ultimateOscillatorNative);
  for(const fake of [
    {...good,bars:28},
    {...good,uo:good.uo+10},
    {...good,uo:101},
    {...good,avg7:1.5},
    {...good,avg7:null},
    {...good,lastBp:good.lastTr+1},
    {...good,code:'000001'},
    {...good,source:'realtime-uo'},
  ]) {
    const r=runPipeline({...base,ultimateOscillatorNative:fake});
    assert.equal(r.stages.market.detail.ultimateOscillatorNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'ultimateOscillator',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
