import test from 'node:test';
import assert from 'node:assert/strict';
import {computeIchimoku} from '../public/nova/muse-ichimoku.mjs';
import {runPipeline} from '../public/nova/muse-pipeline.mjs';
import {classifyDataTiers} from '../public/nova/muse-data-tiers.mjs';
const bars=(n,code='600000')=>Array.from({length:n},(_,i)=>{
  const c=10+Math.sin(i/5)*0.5+i*0.03;
  const d=new Date(Date.UTC(2026,7,1+i)).toISOString().slice(0,10);
  return {code,date:d,open:c-0.05,high:c+0.12,low:c-0.08,close:c,volume:1000+i*10};
});
test('ichimoku: 120根全项与当前云对齐',()=>{
  const b=bars(120),r=computeIchimoku(b,'600000',b[119].date);
  assert.equal(r.status,'ok');assert.equal(r.kind,'calculated');
  for(const k of ['tenkan9','kijun26','senkouASource','senkouBSource',
    'cloudTopCurrent','cloudBottomCurrent'])assert.ok(r[k]>0,k);
  assert.ok(Math.abs(r.senkouASource-(r.tenkan9+r.kijun26)/2)<1e-12);
  assert.ok(r.cloudTopCurrent>=r.cloudBottomCurrent);
  assert.ok(r.cloudThicknessPct>=0);
  assert.ok(['above','inside','below'].includes(r.priceCloudPos));
  if(r.priceCloudPos==='above')assert.ok(r.priceVsCloudPct>0);
  if(r.priceCloudPos==='below')assert.ok(r.priceVsCloudPct<0);
  if(r.priceCloudPos==='inside')assert.equal(r.priceVsCloudPct,0);
  // 单调上行:价在云上,转折>基准
  const up=bars(120).map((x,i)=>({...x,open:10+i*0.1,high:10.1+i*0.1,low:9.95+i*0.1,close:10.1+i*0.1}));
  const ru=computeIchimoku(up,'600000',up[119].date);
  assert.equal(ru.priceCloudPos,'above');assert.ok(ru.tenkanKijunDiffPct>0);
  assert.ok(ru.chikouVsClose26Pct>0);
});
test('ichimoku: 样本门逐项null,异股/stale/非法',()=>{
  const b8=bars(8),r8=computeIchimoku(b8,'600000',b8[7].date);
  assert.equal(r8.tenkan9,null);assert.equal(r8.kijun26,null);
  const b26=bars(26),r26=computeIchimoku(b26,'600000',b26[25].date);
  assert.ok(r26.kijun26!==null);assert.equal(r26.chikouVsClose26Pct,null);
  assert.equal(r26.senkouBSource,null);assert.equal(r26.cloudTopCurrent,null);
  const b77=bars(77),r77=computeIchimoku(b77,'600000',b77[76].date);
  assert.ok(r77.senkouBSource!==null);assert.equal(r77.cloudTopCurrent,null);
  assert.equal(r77.priceCloudPos,null);
  assert.equal(computeIchimoku(bars(40,'000001'),'600000').status,'invalid');
  assert.equal(computeIchimoku(b8,'600000','2027-01-01').status,'stale');
  assert.equal(computeIchimoku([],'600000').status,'missing');
  const bad=[{code:'600000',date:'2026-13-45',open:10,high:10,low:10,close:10,volume:1}];
  assert.equal(computeIchimoku(bad,'600000').status,'invalid');
  const dup=bars(30);dup[29]={...dup[29],date:dup[28].date};
  assert.equal(computeIchimoku(dup,'600000').status,'invalid');
});
test('ichimoku: pipeline伪造隔离,一致进证据,分层强制日级',()=>{
  const b=bars(120),good=computeIchimoku(b,'600000',b[119].date);
  const base={provenance:'real',now:Date.parse(b[119].date+'T10:00:00+08:00'),
    code:'600000',role:'edit',targetDay:b[119].date,dataDay:b[119].date,
    isTradingDay:true,minutes:600,
    quotes:[{code:'600000',price:10.1,at:Date.parse(b[119].date+'T09:59:55+08:00'),source:'sina',kind:'native'}]};
  const denied=runPipeline({...base,ichimokuNative:good,role:'view'});
  assert.equal(denied.stages.guard.detail.permission.allowed,false);
  assert.equal(denied.stages.market.status,'skipped');
  const ok=runPipeline({...base,ichimokuNative:good});
  assert.ok(ok.stages.market.detail.ichimokuNative);
  for(const fake of [
    {...good,bars:77},
    {...good,bars:25},
    {...good,senkouASource:good.senkouASource+1},
    {...good,cloudTopCurrent:good.cloudBottomCurrent-1},
    {...good,priceCloudPos:'above',priceVsCloudPct:-1},
    {...good,priceCloudPos:'inside',priceVsCloudPct:0.5},
    {...good,tenkan9:null},
    {...good,code:'000001'},
    {...good,source:'realtime-ichimoku'},
    {...good,cloudThicknessPct:good.cloudThicknessPct+5},
    {...good,tenkanKijunDiffPct:good.tenkanKijunDiffPct+5},
  ]){
    const r=runPipeline({...base,ichimokuNative:fake});
    assert.equal(r.stages.market.detail.ichimokuNative,null,JSON.stringify(fake));
  }
  const tiers=classifyDataTiers([{id:'ichimoku',granularity:'realtime',
    source:good.source,kind:good.kind,date:good.date}],
    Date.parse(b[119].date+'T10:00:00+08:00'),b[119].date);
  assert.equal(tiers.items[0].tier,'daily');
  assert.deepEqual(tiers.intradayReady,[]);
});
