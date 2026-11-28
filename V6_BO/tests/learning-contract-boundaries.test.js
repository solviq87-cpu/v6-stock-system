'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const I=require('../src/core/learning-outcome-integrity');
const now=Date.parse('2026-11-10T16:00:00+08:00'),signal={date:'20261109'},bar={open:10,high:11,low:9,close:10,volume:100,pct:0};
const feed=()=>({adjust:'unadjusted',src:'fixture',receivedAt:now,rows:[{...bar,date:'20261109'},{...bar,date:'20261110'}]});
const outcome=gap=>({date:'20261109',nd:{date:'20261110',integrity:{version:'calendar-final-ohlcv-v1',targetDate:'2026-11-10'},openGap:gap,nextPct:0,maxGain:1,closeGain:0,hit:false}});
test('malformed trading-date identity cannot be normalized into a valid learning day',()=>{
 for(const d of ['2026-1-109','2026--11-09','202611-09',{},'2026-02-30'])assert.equal(I.nextDay(d),null);
 for(const d of ['20261109','2026-11-09',20261109])assert.equal(I.nextDay(d),'2026-11-10');
});
test('malformed K-line rows fail closed instead of aborting the learning pass',()=>{
 for(const bad of [null,42,[],{date:'2026-1-109'}]){const f=feed();f.rows.push(bad);assert.equal(I.usableBars(signal,f,now),null);}
 assert.equal(I.usableBars(signal,feed(),now).target,'2026-11-10');
});
test('next-day opening gap is finite or explicitly unknown, not arbitrary corrupted data',()=>{
 for(const bad of ['unknown',{},[],true,NaN,Infinity,undefined])assert.equal(I.validNext(outcome(bad)),false);
 for(const good of [0,-2.5,null])assert.equal(I.validNext(outcome(good)),true);
});
test('original same-day consumer rejects malformed rows without writing a result',()=>{
 const src=fs.readFileSync(require.resolve('../server.js'),'utf8');const start=src.indexOf('function resolveWithKline('),end=src.indexOf('// ⚠️ 口径分离',start);assert.ok(start>=0&&end>start);
 const resolve=vm.runInNewContext(src.slice(start,end)+'\nresolveWithKline',{LearningIntegrity:I,normDate:x=>String(x).replace(/-/g,''),A:{isLimitUp:()=>false},HIT_THR:3});
 const s={date:'20261109',price:10,code:'600000'};assert.equal(resolve(s,{rows:[null]}),false);assert.equal(s.resolved,undefined);
});
