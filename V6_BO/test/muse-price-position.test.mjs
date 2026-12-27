import test from 'node:test';
import assert from 'node:assert/strict';
import {computePricePosition} from '../public/nova/muse-price-position.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('price-position: 120根位置/距高低/天数自洽',()=>{
  const b=bars(120),r=computePricePosition(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.pos20Pct>=0&&r.pos20Pct<=100);
  assert.ok(r.pos60Pct>=0&&r.pos60Pct<=100);
  assert.ok(r.distHigh60Pct<=0&&r.distLow60Pct>=0);
  assert.ok(Number.isInteger(r.daysSinceHigh60));
  assert.ok(r.daysSinceHigh60>=0&&r.daysSinceHigh60<=59);
  assert.ok(r.daysSinceLow60>=0&&r.daysSinceLow60<=59);
});
test('price-position: 样本不足null,平盘pos null,异股/stale如实',()=>{
  const b=bars(10),r=computePricePosition(b,'600000',b[9].date);
  assert.equal(r.pos20Pct,null);assert.equal(r.pos60Pct,null);
  assert.equal(r.distHigh60Pct,null);assert.equal(r.daysSinceHigh60,null);
  const flat=bars(70).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computePricePosition(flat,'600000',flat[69].date);
  assert.equal(f.pos60Pct,null);assert.equal(f.distHigh60Pct,0);
  assert.equal(f.daysSinceHigh60,0);assert.equal(f.daysSinceLow60,0);
  assert.equal(computePricePosition(bars(20,'000001'),'600000').status,'invalid');
  assert.equal(computePricePosition(b,'600000','2027-01-01').status,'stale');
  assert.equal(computePricePosition([],'600000').status,'missing');
});
test('price-position: pipeline伪造隔离,一致进证据',()=>{
  const b=bars(120),good=computePricePosition(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,pricePositionNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,pricePositionNative:good});
  assert.ok(ok.stages.market.detail.pricePositionNative);
  const fakeBars=runPipeline({...base,pricePositionNative:{...good,bars:59}});
  assert.equal(fakeBars.stages.market.detail.pricePositionNative,null);
  const posOut=runPipeline({...base,pricePositionNative:{...good,pos60Pct:101}});
  assert.equal(posOut.stages.market.detail.pricePositionNative,null);
  const daysOut=runPipeline({...base,pricePositionNative:{...good,daysSinceHigh60:60}});
  assert.equal(daysOut.stages.market.detail.pricePositionNative,null);
  const cross=runPipeline({...base,pricePositionNative:{...good,code:'000001'}});
  assert.equal(cross.stages.market.detail.pricePositionNative,null);
});
