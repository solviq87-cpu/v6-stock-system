import test from 'node:test';
import assert from 'node:assert/strict';
import {computeChaikin} from '../public/nova/muse-chaikin.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('chaikin: 120根CO自洽,收盘贴高ADL正,恒定价CO为0且MFM0',()=>{
  const b=bars(120),r=computeChaikin(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Math.abs(r.chaikin-(r.ema3Adl-r.ema10Adl))<1e-9);
  assert.ok(r.lastMfm>=-1&&r.lastMfm<=1);
  const top=bars(60).map(x=>({...x,open:x.high-0.01,close:x.high}));
  const rt=computeChaikin(top,'600000',top[59].date);
  assert.equal(rt.lastMfm,1);assert.ok(rt.adl>0);
  const flat=bars(40).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const rf=computeChaikin(flat,'600000',flat[39].date);
  assert.equal(rf.chaikin,0);assert.equal(rf.adl,0);
  assert.equal(rf.lastMfm,0);assert.equal(rf.zeroRangeDays20,20);
});
test('chaikin: 样本门19全null,20出值,异股/stale/非法',()=>{
  const b19=bars(19),r19=computeChaikin(b19,'600000',b19[18].date);
  assert.equal(r19.status,'ok');assert.equal(r19.chaikin,null);
  assert.equal(r19.adl,null);
  const b20=bars(20),r20=computeChaikin(b20,'600000',b20[19].date);
  assert.ok(r20.chaikin!==null&&r20.adl!==null);
  assert.equal(computeChaikin(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeChaikin(b20,'600000','2027-01-01').status,'stale');
  assert.equal(computeChaikin([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeChaikin(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeChaikin(dup,'600000').status,'invalid');
});
test('chaikin: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeChaikin(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,chaikinNative:good});
  assert.ok(ok.stages.market.detail.chaikinNative);
  for(const fake of [
    {...good,bars:19},
    {...good,chaikin:good.chaikin+100},
    {...good,lastMfm:1.5},
    {...good,zeroRangeDays20:21},
    {...good,zeroRangeDays20:1.5},
    {...good,adl:null},
    {...good,code:'000001'},
    {...good,source:'realtime-chaikin'},
  ]) {
    const r=runPipeline({...base,chaikinNative:fake});
    assert.equal(r.stages.market.detail.chaikinNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'chaikin',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
