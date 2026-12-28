import test from 'node:test';
import assert from 'node:assert/strict';
import {computeOscillators} from '../public/nova/muse-oscillators.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('oscillators: 120根指标在值域且J/MACD自洽',()=>{
  const b=bars(120),r=computeOscillators(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.rsi14>=0&&r.rsi14<=100);
  assert.ok(Math.abs(r.j-(3*r.k-2*r.d))<1e-9);
  assert.ok(Math.abs(r.macdHist-2*(r.macdDif-r.macdDea))<1e-9);
});
test('oscillators: 样本不足null不填零,异股/未来/stale如实',()=>{
  const b=bars(10);
  const r=computeOscillators(b,'600000',b[9].date);
  assert.equal(r.rsi14,null);assert.equal(r.macdDif,null);
  assert.ok(r.k!=null);
  assert.equal(computeOscillators(bars(20,'000001'),'600000').status,'invalid');
  assert.equal(computeOscillators(b,'600000','2026-08-01').status,'invalid');
  assert.equal(computeOscillators(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeOscillators([],'600000').status,'missing');
});
test('oscillators: pipeline伪造J不一致隔离,一致进证据',()=>{
  const b=bars(120),good=computeOscillators(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,oscillatorsNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,oscillatorsNative:good});
  assert.ok(ok.stages.market.detail.oscillatorsNative);
  const bad=runPipeline({...base,oscillatorsNative:{...good,j:good.j+10}});
  assert.equal(bad.stages.market.detail.oscillatorsNative,null);
  const cross=runPipeline({...base,oscillatorsNative:{...good,code:'000001'}});
  assert.equal(cross.stages.market.detail.oscillatorsNative,null);
});
