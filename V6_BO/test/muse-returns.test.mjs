import test from 'node:test';
import assert from 'node:assert/strict';
import {computeReturns} from '../public/nova/muse-returns.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('returns: 120根收益/回撤/上涨占比自洽',()=>{
  const b=bars(120),r=computeReturns(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.ret20Pct-(b[119].close/b[99].close-1)*100)<1e-9);
  assert.ok(r.maxDrawdown60Pct<=0&&r.currentDrawdown60Pct<=0);
  assert.ok(r.currentDrawdown60Pct>=r.maxDrawdown60Pct);
  assert.ok(r.upDayRatio20Pct>=0&&r.upDayRatio20Pct<=100);
});
test('returns: 样本不足null不填零,异股/未来/stale如实',()=>{
  const b=bars(10),r=computeReturns(b,'600000',b[9].date);
  assert.ok(r.ret5Pct!=null);assert.equal(r.ret20Pct,null);
  assert.equal(r.maxDrawdown60Pct,null);
  assert.equal(r.currentDrawdown60Pct,null);
  assert.equal(r.upDayRatio20Pct,null);
  assert.equal(computeReturns(bars(20,'000001'),'600000').status,'invalid');
  assert.equal(computeReturns(b,'600000','2026-08-01').status,'invalid');
  assert.equal(computeReturns(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeReturns([],'600000').status,'missing');
  const flat=bars(70).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeReturns(flat,'600000',flat[69].date);
  assert.equal(f.ret60Pct,0);assert.equal(f.maxDrawdown60Pct,0);
  assert.equal(f.upDayRatio20Pct,0);
});
test('returns: pipeline回撤自洽伪造隔离,一致进证据',()=>{
  const b=bars(120),good=computeReturns(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,returnsNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,returnsNative:good});
  assert.ok(ok.stages.market.detail.returnsNative);
  const bad=runPipeline({...base,returnsNative:{...good,
    currentDrawdown60Pct:good.maxDrawdown60Pct-5}});
  assert.equal(bad.stages.market.detail.returnsNative,null);
  const pos=runPipeline({...base,returnsNative:{...good,
    maxDrawdown60Pct:1,currentDrawdown60Pct:1}});
  assert.equal(pos.stages.market.detail.returnsNative,null);
  const step=runPipeline({...base,returnsNative:{...good,upDayRatio20Pct:53.7}});
  assert.equal(step.stages.market.detail.returnsNative,null);
  const cross=runPipeline({...base,returnsNative:{...good,code:'000001'}});
  assert.equal(cross.stages.market.detail.returnsNative,null);
});
