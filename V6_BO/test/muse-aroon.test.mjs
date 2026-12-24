import test from 'node:test';
import assert from 'node:assert/strict';
import {computeAroon} from '../public/nova/muse-aroon.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('aroon: 120根Up/Down/Osc自洽,单调上行Up100,恒定价双100',()=>{
  const b=bars(120),r=computeAroon(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.equal(r.aroonUp25,100-4*r.barsSinceHigh);
  assert.equal(r.aroonDown25,100-4*r.barsSinceLow);
  assert.equal(r.oscillator25,r.aroonUp25-r.aroonDown25);
  assert.ok(r.windowHigh>=r.windowLow);
  const up=bars(60).map((x,i)=>({...x,open:10+i*0.1,high:10.12+i*0.1,low:9.95+i*0.1,close:10.1+i*0.1}));
  const ru=computeAroon(up,'600000',up[59].date);
  assert.equal(ru.aroonUp25,100);assert.equal(ru.barsSinceHigh,0);
  assert.equal(ru.aroonDown25,0);assert.equal(ru.barsSinceLow,25);
  assert.equal(ru.oscillator25,100);
  const flat=bars(40).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const rf=computeAroon(flat,'600000',flat[39].date);
  assert.equal(rf.aroonUp25,100);assert.equal(rf.aroonDown25,100);
  assert.equal(rf.oscillator25,0);
});
test('aroon: 样本门25全null,26出值,异股/stale/非法',()=>{
  const b25=bars(25),r25=computeAroon(b25,'600000',b25[24].date);
  assert.equal(r25.status,'ok');assert.equal(r25.aroonUp25,null);
  const b26=bars(26),r26=computeAroon(b26,'600000',b26[25].date);
  assert.ok(r26.aroonUp25!==null);
  assert.equal(computeAroon(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeAroon(b26,'600000','2027-01-01').status,'stale');
  assert.equal(computeAroon([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeAroon(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeAroon(dup,'600000').status,'invalid');
});
test('aroon: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeAroon(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,aroonNative:good});
  assert.ok(ok.stages.market.detail.aroonNative);
  for(const fake of [
    {...good,bars:25},
    {...good,aroonUp25:good.aroonUp25+4},
    {...good,aroonDown25:50},
    {...good,oscillator25:good.oscillator25+4},
    {...good,barsSinceHigh:26},
    {...good,barsSinceLow:-1},
    {...good,barsSinceHigh:1.5,aroonUp25:94},
    {...good,windowLow:good.windowHigh+1},
    {...good,code:'000001'},
    {...good,source:'realtime-aroon'},
  ]) {
    const r=runPipeline({...base,aroonNative:fake});
    assert.equal(r.stages.market.detail.aroonNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'aroon',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
