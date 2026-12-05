'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {validateFeed,validateHistoricalBars}=require('../src/strategy/feed-quality');
const {updateLifecycle}=require('../src/strategy/signal-pool-lifecycle');
const {scanUniverse:legacyScan}=require('../src/strategy/universe-scanner');
const {scanUniverse:researchScan}=require('../src/strategy/research-v2-universe-scanner');
const {evaluateCandidate,loadPack}=require('../src/strategy/research-v2-strategy-service');
const day='2026-11-05',nextDay='2026-11-06',at=d=>Date.parse(d+'T15:15:00+08:00'),now=at(day),code='600000';
const keys=['sourceConflict','quoteSourceConflict','conflict'];
const variants=[...keys.flatMap(k=>[true,null,'false',0,1].map(value=>[k,value])),['evidenceStatus','conflict'],['quoteStatus','conflict']];
function stock(){return {code,symbol:code,market:'main',feed:{source:'eastmoney',timestamp:now},
 bars:Array.from({length:45},(_,i)=>({date:new Date(Date.UTC(2026,8,1+i)).toISOString().slice(0,10),
  open:10+i*.01,high:11+i*.01,low:9+i*.01,close:10.1+i*.01,volume:1000000}))};}
function item(d=day){return {symbol:code,quality:{usable:true,fresh:true,simulated:false},bars:[{code,date:d}],
 patterns:{symbol:code,usable:true,matched:[{id:'r',side:'bullish',status:'matched'}]},
 strategy:{version:'v1',configHash:'a'.repeat(64)}};}
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
for(const scope of ['stock','feed','historical-bar','last-bar'])test('feed conflict gate rejects '+scope+' without refreshing invalid observations',()=>{
 for(const [key,value] of variants){
  const s=stock(),target=scope==='stock'?s:scope==='feed'?s.feed:scope==='historical-bar'?s.bars[0]:s.bars.at(-1);
  target[key]=value;const before=structuredClone(s),q=validateFeed(s,{now,requireReal:true});
  assert.equal(q.usable,false,JSON.stringify([scope,key,value]));assert.equal(q.fresh,false);
  assert.ok(q.errors.some(e=>e.includes('来源冲突')));assert.deepEqual(s,before);
 }
});
test('standalone historical validation also rejects disputed bars',()=>{
 for(const [key,value] of variants){const s=stock();s.bars[0][key]=value;assert.equal(validateHistoricalBars(s.bars,{requireDates:true}).usable,false);}
});
test('absent and explicit false conflict flags retain valid research inputs',()=>{
 const s=stock();assert.equal(validateFeed(s,{now,requireReal:true}).usable,true);
 for(const r of [s,s.feed,...s.bars])for(const k of keys)r[k]=false;
 assert.equal(validateFeed(s,{now,requireReal:true}).usable,true);
 assert.equal(validateHistoricalBars(s.bars,{requireDates:true}).usable,true);
});
for(const scope of ['item','quality','pattern','bar'])test('direct research pool rejects '+scope+' conflict aliases even with positive patterns',()=>{
 const first=updateLifecycle({items:[item()],now});
 for(const [key,value] of variants){
  const x=item(nextDay),target=scope==='item'?x:scope==='quality'?x.quality:scope==='pattern'?x.patterns:x.bars[0];
  target[key]=value;const before=structuredClone(x),result=updateLifecycle({items:[x],previous:first.states,now:at(nextDay)});
  assert.equal(result.states[0].dataStatus,'unavailable');assert.equal(result.states[0].confirmed,false);
  assert.equal(Object.values(result.pools).flat().length,0);assert.equal(result.canTrade,false);assert.deepEqual(x,before);
 }
});
for(const [name,scan] of [['legacy',legacyScan],['research-v2',researchScan]])test(name+' scanner excludes a conflicted actual input before scoring or research-pool promotion',()=>{
 const s=stock();s.bars[0].quoteSourceConflict='false';const result=scan({stocks:[s],now,requireReal:true});
 assert.equal(result.rejected,1);assert.equal(result.eligible,0);assert.equal(result.items[0].score,null);
 assert.equal(result.items[0].strategy,null);assert.equal(result.items[0].lifecycle.dataStatus,'unavailable');
 assert.equal(Object.values(result.lifecycle.pools).flat().length,0);
});
test('research v2 evaluator records actual strategy pack version and config fingerprint, not release version',()=>{
 const original=loadPack(),a={...original,version:'research-pack-a'},b={...original,version:'research-pack-b'};
 const x=evaluateCandidate({stock:stock(),strategies:a}),y=evaluateCandidate({stock:stock(),strategies:b});
 assert.equal(x.strategyVersion,a.version);assert.equal(y.strategyVersion,b.version);
 assert.equal(x.strategyConfigHash,hash(a));assert.equal(y.strategyConfigHash,hash(b));assert.notEqual(x.strategyConfigHash,y.strategyConfigHash);
 assert.equal(x.finalScore,y.finalScore);assert.equal(x.pass,y.pass);
});
test('research v2 actual scanner forwards the evaluated pack identity to its result and eligible lifecycle state',()=>{
 const pack=loadPack(),s=stock();
 // The integration must exercise an eligible recent observation, not the
 // intentionally old history used by the feed-only fixtures above.
 for(let i=0;i<s.bars.length;i++)s.bars[i].date=new Date(Date.parse(day+'T00:00:00Z')-(s.bars.length-1-i)*86400000).toISOString().slice(0,10);
 const result=researchScan({stocks:[s],now,requireReal:true});
 assert.equal(result.items[0].quality.usable,true);assert.equal(result.items[0].strategy.configHash,hash(pack));
 const version=typeof pack.version==='string'&&pack.version.trim()&&pack.version.length<=160?pack.version:null;
 assert.equal(result.items[0].strategy.version,version);
 assert.equal(result.items[0].lifecycle.dataStatus,'observed-research-only');
 assert.equal(result.items[0].lifecycle.strategyEvidence.configHash,hash(pack));
 assert.equal(result.items[0].lifecycle.strategyEvidence.version,version);
});
test('explicit false remains compatible; changing only the strategy fingerprint resets confirmation',()=>{
 const a=item();for(const r of [a,a.quality,a.patterns,a.bars[0]])for(const k of keys)r[k]=false;
 const first=updateLifecycle({items:[a],now});assert.equal(first.states[0].stage,'observe');
 const b=item(nextDay);b.strategy.configHash='b'.repeat(64);
 const result=updateLifecycle({items:[b],previous:first.states,now:at(nextDay)});
 assert.equal(result.states[0].stage,'observe');assert.equal(result.states[0].streak,1);
 assert.equal(result.states[0].strategyEvidence.configHash,b.strategy.configHash);
});