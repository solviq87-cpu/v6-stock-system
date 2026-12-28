'use strict';
// #168 STATE01 SYS06. Exercise the real scanner branches with a capture-only
// queue and the original per-card release fixture (no transport or credentials).
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const suite=require.resolve('./producer-claim-recovery.test.js');
const fixtureSource=fs.readFileSync(suite,'utf8'),end=fixtureSource.indexOf("\nfor(const kind of ['pre'");
assert.ok(end>0);
const {fixture,fn,prior,now}=Function('require',fixtureSource.slice(0,end)+'\nreturn {fixture,fn,prior,now};')(
 require('node:module').createRequire(suite));
function moduleFixture(kind,group){
 const h=fixture({kind,rows:2}),{c,items}=h;
 let accepted=0,released=0,writes=0,failed=0;
 const releases=[];
 c.govReleaseAll=list=>{for(const item of list)releases.push([item.code,item.type]);};
 c.logSignal=()=>{if(++writes===failed)throw Error('学库写入失败');return null;};
 c.modDayTake=()=>{accepted++;return true;};
 c.modDayRelease=()=>{released++;return true;};
 c.bmHotFactors=row=>group==='hot'||group==='both'&&row.code==='000002'?3:0;
 if(group==='both')items.reverse();
 if(kind==='similar'){
  c.S.simPushed=new Map(items.map(r=>[r.code,prior]));
  Object.assign(c,{findSimilarStocks:async()=>items,_similarPublished:null,taskSet(k,status){h.state=status;},
    outN:()=>2,outWhy:()=>'',govTrim:v=>v,similarStats:()=>({n:0})});
  vm.runInContext(fn('similarPublicationCurrent')+'\n'+fn('scanSimilarPush'),c);
 }
 return {...h,run:async n=>{
  failed=n;writes=0;
  if(kind==='similar'){
   await c.scanSimilarPush();
   assert.equal(h.state.ok,!n);
   if(n)assert.match(h.state.error,/学库写入失败/);
  }else if(n)await assert.rejects(h.run(),/学库写入失败/);
  else await h.run();
  return {count:accepted-released,releases,marks:kind==='similar'?c.S.simPushed:c.S.bigMoneyPushed};
 }};
}
for(const [kind,group] of [['similar','single'],['bigmoney','normal'],['bigmoney','hot'],['bigmoney','both']]){
 test(kind+' '+group+' restores every unsent claim after either write fails and preserves one independent retry',async()=>{
  for(const failed of [1,2]){
   const h=moduleFixture(kind,group),r=await h.run(failed);
   assert.equal(h.deliveries.length,0);assert.equal(r.count,0);
   assert.deepEqual([...r.marks.values()],[prior,prior]);
   assert.equal(h.c.bigMoneyLastPush.hot,prior);assert.equal(h.c.bigMoneyLastPush.normal,prior);
   assert.deepEqual(r.releases.map(a=>a[0]).sort(),['000001','000002']);
   if(group==='hot')assert.deepEqual(r.releases.map(a=>a[1]).sort(),['bigmoney','bigmoney-B']);
   const next=await h.run(0);
   assert.deepEqual([...next.marks.values()],[now,now]);
   assert.equal(next.count,kind==='similar'?1:2);
   const tickets=h.deliveries.flatMap(args=>args[2].undo);
   assert.deepEqual(tickets.map(x=>x.code).sort(),['000001','000002']);
   await h.run(0);assert.equal(h.deliveries.length,next.count);
  }
 });
}

for(const kind of ['pre','buzhang']){
 test(kind+' releases only this unqueued batch and preserves the prior per-stock marks on a failed learning write',async()=>{
  for(const failAt of [1,2]){
   const h=fixture({kind,rows:2}),released=[];
   let writes=0,used=0;
   Object.assign(h.c,{
    logSignal(){if(++writes===failAt)throw Error('learning store unavailable');},
    govTake(code,type){return {ok:true,undo:{code,type}};},
    govReleaseAll(list){released.push(...list.map(u=>u.code));},
    modDayTake(){used++;return true;},
    modDayRelease(){used--;return true;}
   });
   await h.run();
   assert.equal(writes,failAt);assert.equal(h.deliveries.length,0);assert.equal(used,0);
   assert.deepEqual(released,h.items.slice(0,failAt).map(r=>r.code));
   assert.deepEqual([...h.map().values()],[prior,prior]);
   if(kind==='buzhang')assert.equal(h.c.S.bzLastPush,prior);
   await h.run();assert.equal(h.deliveries.length,1);assert.equal(used,1);
   assert.deepEqual([...h.map().values()],[now,now]);
  }
 });
}
