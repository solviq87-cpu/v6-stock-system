import test from 'node:test';
import assert from 'node:assert/strict';
import {computeCciWilliams} from '../public/nova/muse-cci-williams.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('cciWilliams: 120根值域与单调极值',()=>{
  const b=bars(120),r=computeCciWilliams(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  assert.ok(Number.isFinite(r.cci14));
  assert.ok(r.williamsR14>=-100&&r.williamsR14<=0);
  assert.ok(Number.isFinite(r.cciChange5));
  assert.ok(r.williamsChange5>=-100&&r.williamsChange5<=100);
  const up=bars(60).map((x,i)=>({...x,open:10+i*0.1,high:10.1+i*0.1,low:9.95+i*0.1,close:10.1+i*0.1}));
  const ru=computeCciWilliams(up,'600000',up[59].date);
  assert.equal(ru.williamsR14,0);assert.ok(ru.cci14>0);
  const down=bars(60).map((x,i)=>({...x,open:16-i*0.1,high:16.05-i*0.1,low:15.9-i*0.1,close:15.9-i*0.1}));
  const rd=computeCciWilliams(down,'600000',down[59].date);
  assert.equal(rd.williamsR14,-100);assert.ok(rd.cci14<0);
});
test('cciWilliams: 样本不足/恒定价null不造0,异股/stale/非法',()=>{
  const b13=bars(13),r13=computeCciWilliams(b13,'600000',b13[12].date);
  assert.equal(r13.cci14,null);assert.equal(r13.williamsR14,null);
  const b18=bars(18),r18=computeCciWilliams(b18,'600000',b18[17].date);
  assert.ok(r18.cci14!==null);assert.equal(r18.cciChange5,null);
  const flat=bars(60).map(x=>({...x,open:10,high:10,low:10,close:10}));
  const f=computeCciWilliams(flat,'600000',flat[59].date);
  assert.equal(f.cci14,null);assert.equal(f.williamsR14,null);
  assert.equal(f.cciChange5,null);assert.equal(f.williamsChange5,null);
  assert.equal(computeCciWilliams(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeCciWilliams(b13,'600000','2027-01-01').status,'stale');
  assert.equal(computeCciWilliams([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeCciWilliams(bad,'600000').status,'invalid');
});
test('cciWilliams: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeCciWilliams(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'view',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const ok=runPipeline({...base,cciWilliamsNative:good});
  assert.ok(ok.stages.market.detail.cciWilliamsNative);
  for(const fake of [
    {...good,bars:13},
    {...good,bars:18},
    {...good,williamsR14:1},
    {...good,williamsR14:-101},
    {...good,cci14:null},
    {...good,williamsR14:null},
    {...good,code:'000001'},
    {...good,bars:120.5},
    {...good,source:'realtime-cci'},
  ]){
    const r=runPipeline({...base,cciWilliamsNative:fake});
    assert.equal(r.stages.market.detail.cciWilliamsNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'cciWilliams',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
