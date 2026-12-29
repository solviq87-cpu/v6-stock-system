'use strict';
// Original HTTP handlers, two credentials and a temporary server. No external source.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const {createOpenFixture}=require('./helpers/v6-studio-fixture');
const digest='/api/mobile-digest';
test('mobile fallback carries only current request authority and the shared clock',async t=>{
 const f=await createOpenFixture({count:0});
 t.after(()=>f.close());
 for(const token of [f.token,f.deviceToken]){
  const state=await f.request('/api/state','GET',null,token);
  const phone=await f.request(digest,'GET',null,token);
  assert.equal(state.body.authenticated,true);
  assert.equal(phone.status,200);
  assert.equal(phone.body.authenticated,true);
  assert.match(phone.headers['cache-control'],/\bprivate\b/);
  assert.match(phone.headers['cache-control'],/\bno-store\b/);
  for(const k of ['snapshotSchemaVersion','sessionRole','marketClock','trading','stocksAt','snapshotDay',
    'snapshotRetained','marketFrozen','snapshotCapturedAt','snapshotFieldDays','snapshotSource','isSnapshot','canTrade'])
   assert.deepEqual(phone.body[k],state.body[k],k);
  assert.equal(phone.body.canTrade,false);
  for(const k of ['observedAt','snapshotVersion','counts','mood'])
   assert.deepEqual(phone.body.dashboard[k],state.body.dashboard[k],k);
  assert.doesNotMatch(phone.raw,new RegExp(token));
 }
 for(const token of [f.viewerToken,'']){
  const x=await f.request(digest,'GET',null,token);
  // The existing anonymous login prompt is a locked JSON envelope.
  // A retired token, in contrast, must be refused at the HTTP gate.
  assert.equal(x.status,token?403:200);
  assert.equal(x.body.ok,false);
  assert.equal(x.body.locked,true);
  assert.equal(x.body.needPassword,true);
  if(!token)assert.equal(x.body.reason,'none');
  for(const key of ['authenticated','marketClock','localMarket','dashboard','sessionRole'])assert.equal(x.body[key],undefined);
 }
});
test('mobile source gaps do not become zero observations',async t=>{
 const f=await createOpenFixture({count:0});
 t.after(()=>f.close());
 const r=await f.request(digest);
 assert.equal(r.status,200);
 const {auction,ztPool,mainline,nameClans,dashboard}=r.body;
 assert.equal(dashboard.mood.upRatio,null);
 assert.equal(auction.validCount,null);
 assert.equal(ztPool.count,null);
 assert.equal(ztPool.excluded,null);
 assert.equal(nameClans.count,null);
 assert.equal(mainline,null);
});
test('an observed empty source result stays zero and never acquires a price',async t=>{
 const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 assert.equal(source.split(anchor).length,2);
 const f=await createOpenFixture({count:0,serverSource:source.replace(anchor,anchor+[
  "S.auction={date:todayStr(),validCount:0,time:'09:25:00',strong:[]};",
  "S.ztDay=todayStr(); S.ztDayProbed=true; S.ztPool=[]; S.ztExcluded={day:S.ztDay,count:0,items:[]};",
  "S.ztNameClans=[]; S.mainline={time:'10:00:00',items:[]};"
 ].join('\n'))});
 t.after(()=>f.close());
 const r=await f.request(digest);
 assert.equal(r.status,200);
 const {auction,ztPool,mainline,nameClans,dashboard}=r.body;
 assert.equal(auction.validCount,0);
 assert.equal(ztPool.count,0);
 assert.equal(ztPool.excluded,0);
 assert.equal(nameClans.count,0);
 assert.deepEqual(mainline,[]);
 assert.equal(dashboard.mood.upRatio,null);
});

test('the optional digest is bounded by the primary read decision, device proof and the current Shanghai day',async()=>{
 const page=fs.readFileSync(require.resolve('../public/nova/tianshu.html'),'utf8');
 const i=page.indexOf('  async function readMarketDigest('),j=page.indexOf('  var API = {',i);
 assert.ok(i>0&&j>i);
 const now=Date.parse('2026-12-29T10:15:00+08:00');
 const clock={day:'2026-12-29',trading:true,openDay:true};
 const sample={authenticated:true,sessionRole:'edit',now,marketClock:clock,trading:true,snapshotSchemaVersion:1};
 let calls=0,result;
 const fallback=vm.runInNewContext(page.slice(i,j)+';readMarketDigest',{
  Date:{now:()=>now},CFG:{endpoints:{mobileDigest:digest}},
  dayAt:at=>new Date(at+28800000).toISOString().slice(0,10),
  liveGet:async path=>{calls++;assert.equal(path,digest);return result;},
  envelope:(data,status,error)=>({data,status,error})
 });
 const primary={status:'error',error:{allowDigest:true}};
 for(const response of [null,{}, {status:'ok'}, {status:'error',error:{allowDigest:false}}, {status:'stale',error:{allowDigest:true}}])
  assert.equal(await fallback(response),null);
 assert.equal(calls,0);
 const valid=async data=>{
  const prior=calls;
  result={data:{...sample,...data},status:'ok'};
  const answer=await fallback(primary);
  assert.equal(calls,prior+1);
  return answer;
 };
 assert.equal((await valid({})).data.authenticated,true);
 for(const patch of [{authenticated:false},{authenticated:undefined},{sessionRole:'view'},{locked:true},{readOnly:true},
  {snapshotSchemaVersion:0},{now:now+1},{now:now-86400000},{marketClock:null},{trading:false},
  {marketClock:{...clock,day:'2026-12-28'}},{marketClock:{...clock,openDay:false}},{denied:true},{needPassword:true}]){
  const reply=await valid(patch);
  assert.equal(reply.status,'error');
  assert.equal(reply.data,null);
  assert.equal(reply.error.allowDigest,undefined);
 }
 for(const status of ['stale','partial','empty']){
  result={status,data:sample};
  assert.equal((await fallback(primary)).status,'error');
 }
 result={status:'error',error:{code:'LOCKED',allowDigest:false}};
 assert.equal(await fallback(primary),result);
});
