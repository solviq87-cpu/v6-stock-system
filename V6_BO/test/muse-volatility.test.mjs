import test from 'node:test';
import assert from 'node:assert/strict';
import {computeVolatility} from '../public/nova/muse-volatility.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';

const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.01;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c,high:c+0.1,low:c-0.1,close:c,volume:1000+i};
});
test('volatility: 120根ATR/布林/高低距离自洽',()=>{
  const b=bars(120),r=computeVolatility(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(r.atr14>0&&r.atrPct>0);
  assert.ok(r.bollUpper>=r.bollMid&&r.bollMid>=r.bollLower);
  assert.ok(Math.abs(r.bollBandwidthPct-(r.bollUpper-r.bollLower)/r.bollMid*100)<1e-9);
  assert.ok(r.distHigh60Pct<=0&&r.distLow60Pct>=0);
  assert.ok(r.high60>=r.high20&&r.low60<=r.low20);
});
test('volatility: 样本不足null不填零,异股/未来/stale如实',()=>{
  const b=bars(10),r=computeVolatility(b,'600000',b[9].date);
  assert.equal(r.atr14,null);assert.equal(r.bollMid,null);
  assert.equal(r.high20,null);assert.equal(r.high60,null);
  assert.equal(computeVolatility(bars(20,'000001'),'600000').status,'invalid');
  assert.equal(computeVolatility(b,'600000','2026-08-01').status,'invalid');
  assert.equal(computeVolatility(b,'600000','2027-01-01').status,'stale');
  assert.equal(computeVolatility([],'600000').status,'missing');
  // 恒定价:带宽0,%B null 不造 0.5
  const flat=bars(30).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeVolatility(flat,'600000',flat[29].date);
  assert.equal(f.bollBandwidthPct,0);assert.equal(f.bollPctB,null);
  assert.equal(f.atr14,0);
});
test('volatility: pipeline伪造带宽/距离符号不一致隔离,一致进证据',()=>{
  const b=bars(120),good=computeVolatility(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,volatilityNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,volatilityNative:good});
  assert.ok(ok.stages.market.detail.volatilityNative);
  const bad=runPipeline({...base,volatilityNative:{...good,bollBandwidthPct:good.bollBandwidthPct+5}});
  assert.equal(bad.stages.market.detail.volatilityNative,null);
  const sign=runPipeline({...base,volatilityNative:{...good,distHigh60Pct:3}});
  assert.equal(sign.stages.market.detail.volatilityNative,null);
  const cross=runPipeline({...base,volatilityNative:{...good,code:'000001'}});
  assert.equal(cross.stages.market.detail.volatilityNative,null);
});
