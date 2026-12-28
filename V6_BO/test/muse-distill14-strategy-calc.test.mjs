import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluateFactors,dedupeFactors,walkForwardSplits,vectorSweep,
  indicatorReadiness} from '../public/nova/muse-distill14-strategy-calc.mjs';
const rows=[];
for(let d=1;d<=6;d++)for(let s=0;s<8;s++)
  rows.push({date:`2026-12-0${d}`,code:`60000${s}`,
    factors:{good:s,bad:-s,dup:s*2+1},
    label:s*0.01+((s*d)%3)*0.001,labelStartDate:`2026-12-0${d+1}`});
test('distill14: IC方向/标签时滞拒绝/不升级裁决',()=>{
  const e=evaluateFactors([...rows,
    {date:'2026-12-01',code:'600099',factors:{good:99},label:9,
     labelStartDate:'2026-12-01'}]);
  assert.equal(e.rejected,1);
  assert.ok(e.factors.good.icMean>0.99);
  assert.ok(e.factors.bad.icMean<-0.99);
  assert.equal(e.mayUpgradeVerdict,false);
});
test('distill14: 相关因子去重只留一票',()=>{
  const e=evaluateFactors(rows);
  const d=dedupeFactors(rows,e,{threshold:0.8});
  assert.ok(d.kept.length<d.kept.length+d.dropped.length);
  assert.ok(d.dropped.some(x=>Math.abs(x.corr)>0.99));
});
test('distill14: walk-forward purge隔离标签窗',()=>{
  const dates=Array.from({length:20},(_,i)=>`2026-01-${String(i+1).padStart(2,'0')}`);
  const r=walkForwardSplits(dates,{trainSize:8,testSize:4,purge:2,embargo:1});
  assert.equal(r.status,'ok');
  assert.equal(r.splits[0].purgeDates.length,3);
  assert.ok(r.splits[0].test[0]>r.splits[0].purgeDates.at(-1));
});
test('distill14: 向量扫描次根执行,同根涨幅不计入',()=>{
  // 信号在第0根产生,价格第0->1根翻倍不应计入;1->2根+10%才计入
  const r=vectorSweep({execPrices:[10,20,22],
    signalColumns:[{id:'a',signals:[1,1,1]}]});
  assert.ok(Math.abs(r.results[0].totalReturn-0.1)<1e-9);
  assert.equal(r.results[0].execution,'next-bar');
});
test('distill14: 判定真源拒绝信封/行不产因子证据',()=>{
  const bad=rows.map(r=>({...r,ok:false,error:'denied'}));
  const e=evaluateFactors(bad);
  assert.equal(e.status,'undetermined');assert.equal(e.rejected,bad.length);
  assert.deepEqual(e.factors,{});
  const env=[...rows];env.ok=false;
  assert.equal(evaluateFactors(env).status,'missing');
  assert.equal(evaluateFactors(env).reason,'envelope-rejected');
  assert.equal(dedupeFactors(rows,{ok:false,factors:{good:{icir:2}}}).status,
    'undetermined');
  assert.equal(vectorSweep({ok:false,execPrices:[10,20,22],
    signalColumns:[{id:'a',signals:[1,1,1]}]}).status,'invalid');
  const colBad=vectorSweep({execPrices:[10,20,22],
    signalColumns:[{id:'a',ok:false,signals:[1,1,1]}]});
  assert.equal(colBad.results[0].status,'invalid');
  assert.equal(colBad.results[0].totalReturn,null);
  // 正常输入不受影响
  assert.ok(evaluateFactors(rows).factors.good.icMean>0.99);
});
test('distill14: TA-Lib式lookback不足未判定不填零',()=>{
  assert.equal(indicatorReadiness('RSI',10,[14]).ready,false);
  assert.equal(indicatorReadiness('RSI',40,[14]).ready,true);
  assert.equal(indicatorReadiness('UNKNOWN',999).status,'undetermined');
});
