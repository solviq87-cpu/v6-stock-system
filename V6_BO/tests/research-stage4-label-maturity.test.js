'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {trendScanLabels,trendTStat}=require('../src/core/research-trend-scan-labels');
const bars=values=>values.map((close,i)=>({day:new Date(Date.UTC(2025,0,1+i)).toISOString().slice(0,10),close}));
const path=()=>[100,101,102.02,103.05,104.11,105.16,94,111,92,112,89,112,87,116,85,118,83,119,81,122,80,125];
test('E01 selection across future horizons matures at the farthest inspected endpoint',()=>{
 const data=bars(path()),r=trendScanLabels(data,{horizons:[5,20]}),first=r.labels[0];
 assert.equal(first.status,'ok');assert.equal(first.horizon,5,'counterexample selects the shorter trend');
 assert.equal(first.labelKnownIndex,20,'long horizon was inspected even when it did not win');
 assert.equal(first.labelKnownDay,data[20].day);
 assert.equal(first.selectedWindowEndIndex,5);assert.equal(first.selectedWindowEndDay,data[5].day);
 const validationStart=10;
 assert.equal(r.labels.filter(l=>l.status==='ok'&&l.labelKnownIndex<validationStart).length,0,'no training label may cross validation');
 assert.equal(trendScanLabels(data.slice(0,10),{horizons:[5,20]}).labels[0].status,'immature');
});
test('E01 valid complete prices are positive; logarithms do not overflow through price ratios',()=>{
 for(const value of [0,-1])assert.equal(trendScanLabels(bars([100,101,102,103,104,value,106,107]),{horizons:[5]}).reason,'invalid-bars');
 const data=bars([1e-300,...Array.from({length:8},(_,i)=>1e290*(1+i/10+Math.sin(i)/100))]);
 const r=trendScanLabels(data,{horizons:[5]});assert.equal(r.labels[0].status,'ok');assert.ok(Number.isFinite(r.labels[0].tStat));
 for(const ys of [[0,1,2,3,Infinity],[0,1,2,3,NaN],[1e308,-1e308,1e308,-1e308,1e308]])assert.equal(trendTStat(ys),null);
});
