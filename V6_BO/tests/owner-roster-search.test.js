'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {createFixture}=require('./helpers/v6-studio-fixture');

// Exercise the original authenticated route with a controlled roster boundary.
// No feed, personal watchlist or holdings are needed to identify a security.
test('C05 FN012 the verified roster resolves identities without a quote or archive',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'search-listing-'));
 const moment=path.join(dir,'clock'),fixture=path.join(dir,'listing');
 const now=Date.parse('2026-12-28T14:00:00+08:00');
 fs.writeFileSync(moment,String(now));
 const sample={day:'2026-12-28',receivedAt:now,identity:{verifiedMembership:true},
  entries:[['000001','甲股'],['600519','乙股'],...Array.from({length:18},(_,i)=>[String(600600+i),'样本'+i])]};
 const write=change=>fs.writeFileSync(fixture,JSON.stringify({...sample,...change}));
 write({});
 const hook=`
 const lib=require('./src/server/exchange-roster'),build=lib.createExchangeRoster;
 lib.createExchangeRoster=(...args)=>{
  const api=build(...args);
  api.forDay=()=>{
   const v=JSON.parse(require('node:fs').readFileSync(${JSON.stringify(fixture)}));
   return {...v,names:new Map(v.entries),codes:new Set(v.entries.map(x=>x[0]))};
  };
  return api;
 };`;
 let f;
 t.after(async()=>{await f?.close();fs.rmSync(dir,{recursive:true,force:true});});
 f=await createFixture({count:0,clockFile:moment,extraGuard:hook});
 const lookup=async q=>{
  const res=await f.request('/api/search?q='+encodeURIComponent(q));
  assert.equal(res.status,200);
  assert.match(res.headers['cache-control'],/no-store/);
  assert.equal(res.body.ok,true);
  return res.body.items;
 };
 const first=await lookup('000001');
 assert.deepEqual(first,[{code:'000001',name:'甲股',price:null,pct:null,currentQuote:null}]);
 assert.deepEqual(await lookup('甲股'),first);
 assert.equal((await lookup('股')).length,2);
 assert.equal((await lookup('样本')).length,15);
 assert.deepEqual(await lookup(''),[]);
 assert.equal((await f.request('/api/search?q=000001&q=600519')).status,400);
 assert.equal((await f.request('/api/search?q=000001','GET',null,'expired-session')).status,403);
 assert.equal((await f.request('/api/search?q=000001','GET',null,'')).body.locked,true);
 for(const change of [{receivedAt:now+1},{day:'2026-12-25'},{identity:{verifiedMembership:false}},
  {changes:{status:'differences-pending'}},{receivedAt:0},{entries:[['000001','']] }]){
  write(change);
  assert.deepEqual(await lookup('000001'),[],JSON.stringify(change));
 }
});
