'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {trendScanLabels,trendTStat}=require('../src/core/research-trend-scan-labels');
const {knownInfoSet}=require('../src/core/research-cross-market-clock');
const dates=[];for(let t=Date.parse('2025-01-02T00:00:00Z');dates.length<300;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
const barsFromCloses=cs=>cs.map((c,i)=>({day:dates[i],open:c,high:c,low:c,close:c}));
test('E01 趋势扫描标签携带成熟时点，末端窗口不完整的点标 immature',()=>{
 const cs=[...Array.from({length:60},(_,i)=>100*Math.exp(0.004*i)),...Array.from({length:60},(_,i)=>100*Math.exp(0.004*60)*Math.exp(-0.004*i))];
 const r=trendScanLabels(barsFromCloses(cs),{horizons:[5,10,20],minTStat:2});
 assert.equal(r.status,'ok');
 assert.ok(r.immatureCount===20,'last maxH points are immature');
 const up=r.labels[30],down=r.labels[89-21]||r.labels[68];
 assert.ok(up.status==='ok'&&up.direction===1,'rising leg labelled up');
 const downPt=r.labels[80];
 assert.ok(downPt.status==='ok'&&downPt.direction===-1,'falling leg labelled down');
 assert.equal(up.labelKnownIndex,30+20);
 assert.equal(up.selectedWindowEndIndex,30+up.horizon);
 assert.ok(dates.indexOf(up.labelKnownDay)>dates.indexOf(up.day),'label matures strictly later');
 // 无趋势段方向为 0（低于阈值）
 const flat=trendScanLabels(barsFromCloses(Array(60).fill(100).map((v,i)=>v*(1+((i%3)-1)*1e-6))),{horizons:[5,10],minTStat:2});
 assert.ok(flat.labels.slice(0,40).every(l=>l.status!=='ok'||l.direction===0),'no fabricated trend on noise');
 assert.ok(trendTStat([1,2,3])===null,'n<5 undefined');
});
test('E01 标签不误用：修改标签期之后的行情不影响标签本身（标签只用窗内未来）',()=>{
 const cs=Array.from({length:80},(_,i)=>100*Math.exp(0.002*i));
 const a=trendScanLabels(barsFromCloses(cs),{horizons:[5,10,20]});
 const mutated=cs.map((c,i)=>i<50?c:c*3);
 const b=trendScanLabels(barsFromCloses(mutated),{horizons:[5,10,20]});
 assert.deepEqual(a.labels.slice(0,29),b.labels.slice(0,29),'labels whose window ends before index 50 unchanged');
 assert.notDeepEqual(a.labels[45],b.labels[45],'window reaching into the mutation changes honestly');
});
test('D07 决策时点信息集：未来观测拦截计数、重复与非法观测单列',()=>{
 const decision=Date.parse('2026-12-03T09:15:00+08:00'); // A股早盘前
 const r=knownInfoSet([
  {id:'us-prev-close',market:'US',observedAt:Date.parse('2026-12-03T05:00:00+08:00')},   // 昨夜美股收盘可见
  {id:'us-tonight-close',market:'US',observedAt:Date.parse('2026-12-04T05:00:00+08:00')}, // 今晚美股收盘不可见
  {id:'hk-open',market:'HK',observedAt:Date.parse('2026-12-03T09:30:00+08:00')},          // 晚于决策时点
  {id:'jp-prev',market:'JP',observedAt:Date.parse('2026-12-02T15:00:00+08:00')},
 ],{decisionInstant:decision});
 assert.equal(r.status,'ok');
 assert.deepEqual(r.known.map(k=>k.id).sort(),['jp-prev','us-prev-close']);
 assert.deepEqual(r.future.map(f=>f.id).sort(),['hk-open','us-tonight-close']);
 assert.equal(r.counts.futureBlocked,2);
 assert.ok(r.note.includes('未来数据'));
 const dup=knownInfoSet([{id:'a',market:'US',observedAt:100},{id:'a',market:'US',observedAt:200}],{decisionInstant:1000});
 assert.equal(dup.counts.known,1);assert.equal(dup.counts.invalid,1,'duplicate id never double-counted');
 assert.equal(knownInfoSet([{id:'x',market:'US',observedAt:100}],{decisionInstant:0}).reason,'invalid-input');
});
