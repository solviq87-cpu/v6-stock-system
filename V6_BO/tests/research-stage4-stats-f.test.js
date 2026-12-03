'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {neweyWest,pairedClusterInterval,placeboShift,conditionalPermutation,leaveOneOutInfluence}=require('../src/core/research-stats-validity');
const dates=[];for(let t=Date.parse('2026-01-05T00:00:00Z');dates.length<300;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
let s=7;const rand=()=>{s=s*16807%2147483647;return s/2147483647-0.5;};
test('F04 HAC：自相关序列的标准误显著大于独立假设，白噪声两者接近',()=>{
 const ar1=[];let e=0;for(let i=0;i<400;i++){e=0.8*e+rand();ar1.push(e);}
 const r=neweyWest(ar1);
 assert.equal(r.status,'ok');
 assert.ok(r.hacSE>r.iidSE*2,'AR(0.8) inflates the honest standard error');
 assert.ok(r.inflation>2);
 const white=Array.from({length:400},()=>rand());
 const w=neweyWest(white);
 assert.ok(Math.abs(w.inflation-1)<0.5,'white noise: HAC ≈ IID');
 assert.equal(neweyWest([1,2,3]).reason,'invalid-series');
 assert.equal(neweyWest(ar1,{lags:399}).reason,'invalid-lags');
});
test('F05 同日聚类区间以交易日为有效样本量，宽于错误的逐股独立口径',()=>{
 // 30 个交易日，每日 8 只股；日内共同成分制造同向聚类
 const rows=[];
 for(let d=0;d<30;d++){const dayEffect=(d%5-2)*0.4;for(let j=0;j<8;j++)rows.push({day:dates[d],delta:dayEffect+rand()*0.2});}
 const r=pairedClusterInterval(rows);
 assert.equal(r.status,'ok');
 assert.equal(r.clusters,30);assert.equal(r.rows,240);
 assert.ok(r.se>r.naiveSe,'clustering widens the interval vs naive per-stock independence');
 assert.ok(r.ci[0]<r.ci[1]);
 assert.equal(pairedClusterInterval(rows.filter(x=>x.day<dates[4])).reason,'insufficient-clusters');
});
test('F01 安慰剂位移：伪事件落在合法交易日、不撞真实事件、缺口如实报告',()=>{
 const events=[{day:dates[50]},{day:dates[60]},{day:dates[70]}];
 const r=placeboShift(events,dates,{shiftDays:5,seed:3});
 assert.equal(r.status,'ok');
 assert.equal(r.coverage.placed,3);
 for(const p of r.pseudo){
  assert.ok(dates.includes(p.pseudoDay),'pseudo date stays on a trading day');
  assert.ok(![dates[50],dates[60],dates[70]].includes(p.pseudoDay),'never collides with a real event');
  assert.ok(p.causalityNote.includes('零假设'));
 }
 const edge=placeboShift([{day:dates[0]}],dates.slice(0,10),{shiftDays:5,seed:1});
 assert.ok(edge.coverage.placed+edge.coverage.skipped===1,'boundary events are placed or honestly skipped');
 assert.equal(placeboShift(events,dates,{shiftDays:0}).reason,'invalid-params');
});
test('F02 条件内排列：强效应小 p 值；层结构保留；同种子可复现',()=>{
 const rows=[];
 for(const stratum of ['2026-11-02','2026-11-03','2026-11-04']){
  for(let i=0;i<20;i++)rows.push({stratum,group:'treat',value:2+rand()});
  for(let i=0;i<20;i++)rows.push({stratum,group:'control',value:rand()});
 }
 const a=conditionalPermutation(rows,{perms:500,seed:9});
 assert.equal(a.status,'ok');
 assert.ok(a.pValue<0.02,'strong effect detected');
 const b=conditionalPermutation(rows,{perms:500,seed:9});
 assert.deepEqual(a,b,'deterministic under fixed seed');
 const nullRows=rows.map(r=>({...r,value:rand()}));
 const n=conditionalPermutation(nullRows,{perms:500,seed:9});
 assert.ok(n.pValue>0.002,'no fabricated significance under shuffled values');
 const bad=rows.filter(r=>!(r.stratum==='2026-11-02'&&r.group==='control'));
 assert.equal(conditionalPermutation(bad,{perms:500}).reason,'stratum-missing-group');
});
test('F08 极端样本影响：单个极端值被识别为结论依赖，正常分布不报集中',()=>{
 const normal=Array.from({length:50},(_,i)=>({id:'s'+i,value:rand()}));
 const r1=leaveOneOutInfluence(normal);
 assert.equal(r1.status,'ok');assert.equal(r1.concentrated,false);
 const spiked=[...normal,{id:'outlier',value:60}];
 const r2=leaveOneOutInfluence(spiked);
 assert.equal(r2.topInfluence.id,'outlier');
 assert.equal(r2.concentrated,true,'single extreme sample dominates the mean');
 assert.ok(Math.abs(r2.fullMean-mean51(spiked.map(v=>v.value)))<1e-12);
 function mean51(xs){return xs.reduce((a,b)=>a+b,0)/xs.length;}
 assert.equal(leaveOneOutInfluence([{id:'a',value:1}]).reason,'invalid-values');
});
