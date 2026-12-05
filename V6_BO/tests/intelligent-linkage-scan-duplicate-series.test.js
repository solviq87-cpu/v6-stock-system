'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scanUniverse:legacy}=require('../src/strategy/universe-scanner');
const {scanUniverse:v2}=require('../src/strategy/research-v2-universe-scanner');
const {updateLifecycle}=require('../src/strategy/signal-pool-lifecycle');
const day='2026-11-05',next='2026-11-06',now=Date.parse(day+'T15:15:00+08:00'),later=Date.parse(next+'T15:15:00+08:00');
const stock=(symbol='600000')=>({symbol,feed:{source:'eastmoney',timestamp:now},bars:Array.from({length:45},(_,i)=>({date:new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10),open:10+i*.01,high:11+i*.01,low:9+i*.01,close:10.1+i*.01,volume:1000000}))});
const poolsEmpty=pools=>Object.values(pools).flat().length===0;
function rejectDuplicates(scan,stocks){
 const before=structuredClone(stocks),r=scan({stocks,now,requireReal:true});
 assert.equal(r.total,stocks.length);assert.equal(r.rejected,stocks.length);assert.equal(r.eligible,0);
 for(const x of r.items){assert.equal(x.quality.usable,false);assert.equal(x.quality.fresh,false);assert.equal(x.score,null);assert.equal(x.strategy,null);assert.equal(x.patterns,null);assert.equal(x.tradable,false);assert.ok(x.quality.errors.includes('重复股票代码'));if(scan===v2){assert.equal(x.researchFeatures,null);assert.equal(x.ladder,null);assert.equal(Object.hasOwn(x,'relativeStrengthResearch'),false);}else assert.deepEqual(x.relativeStrengthResearch,[]);}
 assert.equal(poolsEmpty(r.patternPools),true);assert.equal(poolsEmpty(r.lifecycle.pools),true);assert.deepEqual(stocks,before);
}
for(const [name,scan] of [['legacy',legacy],['research-v2',v2]]){
 test(name+' identical duplicated records invalidate both copies',()=>rejectDuplicates(scan,[stock(),stock()]));
 test(name+' conflicting duplicate prices fail in either input order',()=>{const a=stock(),b=stock();b.bars.at(-1).close+=.1;rejectDuplicates(scan,[a,b]);rejectDuplicates(scan,[b,a]);});
 test(name+' invalid second copy cannot let the first through',()=>{const a=stock(),b=stock();b.bars=[];rejectDuplicates(scan,[a,b]);rejectDuplicates(scan,[b,a]);});
 test(name+' equivalent exchange aliases count as the same security',()=>rejectDuplicates(scan,[stock(),stock('SH600000')]));
 test(name+' unaffected unique security retains its score and missing identity is not fresh',()=>{
  const unique=stock('600001'),a=stock(),b=stock(),missing=stock('');const r=scan({stocks:[a,b,unique,missing],now,requireReal:true});
  const u=r.items.find(x=>x.symbol==='600001'),m=r.items.find(x=>x.symbol==='');
  assert.equal(u.quality.usable,true);assert.ok(u.strategy);assert.equal(m.quality.usable,false);assert.equal(m.quality.fresh,false);
  assert.equal(r.rejected,3);assert.equal(r.items.filter(x=>x.symbol==='600000').every(x=>x.score===null),true);
 });
}
const item=(date=next)=>({symbol:'600000',patternDate:date,quality:{usable:true,fresh:true,simulated:false,barDate:date},bars:[{code:'600000',date:day},{code:'600000',date}],patterns:{usable:true,matched:[{id:'r',side:'bullish',status:'matched'}]},strategy:{version:'a',configHash:'a'.repeat(64)}});
const first=()=>{const a=item(day);a.bars=[{code:'600000',date:day}];return updateLifecycle({items:[a],now}).states};
function rejectSeries(mutator){
 const a=item(),prior=first();mutator(a);const before=structuredClone(a),r=updateLifecycle({items:[a],previous:prior,now:later});
 assert.equal(r.states[0].dataStatus,'unavailable');assert.equal(r.states[0].confirmed,false);assert.equal(r.states[0].lastSeen,day);assert.equal(poolsEmpty(r.pools),true);assert.deepEqual(a,before);assert.equal(r.canTrade,false);assert.equal(r.canNotify,false);
}
test('every supplied historical bar must be free of conflict or invalid adverse flags',()=>{for(const key of ['sourceConflict','quoteSourceConflict','conflict','synthetic','mock','fixture','retracted','withdrawn'])for(const value of [true,null,'false',0])rejectSeries(a=>a.bars[0][key]=value);for(const key of ['quoteStatus','evidenceStatus'])rejectSeries(a=>a.bars[0][key]='conflict');});
test('every supplied historical bar must belong to the same security and exchange',()=>{for(const patch of [{code:'600001'},{symbol:'000001'},{exchange:'SZSE'},{market:'SZSE'}])rejectSeries(a=>Object.assign(a.bars[0],patch));});
test('malformed, empty, non-array and sparse explicitly supplied series fail closed',()=>{for(const v of [null,{},[],[null,{date:next}],[, {date:next}],[[],{date:next}]])rejectSeries(a=>a.bars=v);});
test('partial, duplicate, reversed, impossible and future bar dates fail closed',()=>{for(const d of [undefined,next,'2026-11-07','2026-02-31'])rejectSeries(a=>a.bars[0].date=d);rejectSeries(a=>{a.bars.reverse();a.patternDate=day;a.quality.barDate=day;});});
test('quality bar date cannot contradict the selected observation; valid and projected date-only evidence still works',()=>{rejectSeries(a=>a.quality.barDate=day);for(const projected of [false,true]){const a=item();if(projected)delete a.bars;else for(const b of a.bars)for(const k of ['sourceConflict','quoteSourceConflict','conflict'])b[k]=false;const r=updateLifecycle({items:[a],previous:first(),now:later});assert.equal(r.states[0].stage,'focus');assert.equal(r.states[0].confirmed,true);assert.equal(r.canTrade,false);}});
