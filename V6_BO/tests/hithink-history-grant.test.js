'use strict';
// Offline controls through the original daily fallback. No provider is contacted.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-history-grant-'));
const prev=process.env.V6_MARKET_REQUEST_STATE_DIR;
process.env.V6_MARKET_REQUEST_STATE_DIR=path.join(root,'state');
const {fetchCloseFlags}=require('../src/research/close-stock-details');
const {fetchHithinkHistory}=require('../src/core/hithink-history');
const {reserveHithink}=require('../src/core/hithink-free-budget');
if(prev===undefined)delete process.env.V6_MARKET_REQUEST_STATE_DIR;
else process.env.V6_MARKET_REQUEST_STATE_DIR=prev;
test.after(()=>fs.rmSync(root,{recursive:true,force:true}));
const now=Date.parse('2026-12-24T18:00:00+08:00');
const symbol='600519', day='2026-12-24';
const opts={history:async()=>({status:'unavailable',stock:null}),clock:()=>now};
function fixture(t,extra={}){
 const dir=fs.mkdtempSync(path.join(root,'grant-'));
 const file=path.join(dir,'budget.json');
 const limits={schemaVersion:1,zeroCostOnly:true,validFrom:now-60000,validUntil:now+86400000,
  maxRequests:2,remainingRequests:2,scopes:['history'],codes:[symbol],last:{},...extra};
 fs.writeFileSync(file,JSON.stringify(limits),{mode:0o600});
 const restore=process.env;
 process.env={...restore,HITHINK_FINANCE_ENABLED:'1',HITHINK_FINANCE_API_KEY:'local-example',
  FAYO_HITHINK_BUDGET_FILE:file,XDG_CONFIG_HOME:dir};
 t.after(()=>{process.env=restore;});
 const read=()=>JSON.parse(fs.readFileSync(file,'utf8'));
 const sends=[],gov={run:async(url,cb)=>cb({}),checkResponse(){}};
 const reply={code:0,data:{interval:'1d',adjust:'none',item:[{thscode:symbol+'.SH',timestamp:now,item:[]}]}};
 const end=Date.parse(day+'T00:00:00+08:00');
 for(let at=end;reply.data.item[0].item.length<30;at-=86400000){
  if([0,6].includes(new Date(at+28800000).getUTCDay()))continue;
  reply.data.item[0].item.unshift({date_ms:at,open_price:10,close_price:10.5,high_price:11,low_price:9,volume:100,turnover:1050});
 }
 const wire={status:200,body:reply};
 t.mock.method(globalThis,'fetch',async (url,req)=>{
  sends.push({host:new URL(url).hostname,redirect:req.redirect,remaining:read().remainingRequests});
  return new Response(JSON.stringify(wire.body),{status:wire.status,headers:{'Content-Type':'application/json'}});
 });
 const history=(settings={})=>fetchHithinkHistory({symbol},{clock:opts.clock,governor:gov,...settings});
 return {dir,file,sends,read,wire,history,gov};
}
test('original close entry with key and opt-in cannot spend a snapshot-only allowance',async t=>{
 const x=fixture(t,{scopes:['prices','auction']});
 await fetchCloseFlags(symbol,day,opts);
 assert.equal(x.sends.length,0);
 assert.equal(x.read().remainingRequests,2);
});
test('no free history call with absent, expired, wrong-symbol or stopped grant',async t=>{
 const x=fixture(t);
 delete process.env.FAYO_HITHINK_BUDGET_FILE;
 await x.history();
 process.env.FAYO_HITHINK_BUDGET_FILE=x.file;
 await x.history({clock:()=>now+86400000});
 await fetchHithinkHistory({symbol:'000001'},{clock:opts.clock,governor:x.gov});
 fs.writeFileSync(x.file+'.stopped','provider-stopped\n',{mode:0o600});
 await x.history();
 assert.equal(x.sends.length,0);
 assert.equal(x.read().remainingRequests,2);
});
test('local credential on original close path uses one debit, cannot spend again for a snapshot',async t=>{
 const x=fixture(t,{maxRequests:1,remainingRequests:1,scopes:['history','prices','auction']});
 delete process.env.HITHINK_FINANCE_API_KEY;
 const dir=path.join(x.dir,'hithink-finance');
 fs.mkdirSync(dir,{mode:0o700});
 fs.writeFileSync(path.join(dir,'credentials.env'),'HITHINK_FINANCE_API_KEY=local-example\n',{mode:0o600});
 process.env.HITHINK_FINANCE_ENABLED='0';
 assert.equal(await fetchCloseFlags(symbol,day,opts),null);
 assert.equal(x.sends.length,0);
 process.env.HITHINK_FINANCE_ENABLED='1';
 const result=await fetchCloseFlags(symbol,day,opts);
 assert.equal(result?.barSource,'hithink-finance');
 assert.equal(result.barKnownAt,now);
 assert.deepEqual(x.sends,[{host:'fuyao.aicubes.cn',redirect:'manual',remaining:0}]);
 assert.equal(x.read().last['history:'+symbol],now);
 assert.equal(reserveHithink(x.file,now,'prices',[symbol]),false);
 await x.history({clock:()=>now+60000});
 assert.equal(x.sends.length,1);
});
test('do not spend a credential on a public replica or after loss of ownership in the queue',async t=>{
 const x=fixture(t);
 await fetchCloseFlags(symbol,day,{...opts,canUseHithink:()=>false});
 let primary=true;
 x.gov.run=async (url,cb)=>{primary=false;return cb({});};
 await x.history({canUseHithink:()=>primary});
 assert.equal(x.sends.length,0);
 assert.equal(x.read().remainingRequests,2);
});
for(const [status,code] of [[401,2003],[402,2002],[403,2004],[429,4001],[200,2004],[200,4001]]){
 test('historical refusal persists across scopes and does not refund '+status+'/'+code,async t=>{
  const x=fixture(t,{scopes:['prices','history']});
  x.wire.status=status;x.wire.body={code};
  const f=await x.history();
  assert.equal(f.stock,null);
  assert.ok(!JSON.stringify(f).includes('local-example'));
  assert.equal(x.sends.length,1);
  assert.equal(x.read().remainingRequests,1);
  assert.equal(fs.existsSync(x.file+'.stopped'),true);
  assert.equal(reserveHithink(x.file,now,'prices',[symbol]),false);
  await x.history({clock:()=>now+60001});
  assert.equal(x.sends.length,1);
 });
}
test('public close recovery still reads ordinary history, with no credential on replicas or after an authority change',async t=>{
 const {createMarketRecovery}=require('../src/research/market-recovery');
 const x=fixture(t);
 for(const replica of [false,true]){
  const file=path.join(x.dir,'market-'+String(replica)+'.json');
  fs.writeFileSync(file,JSON.stringify({format:1,state:{history:[],sources:[],referenceDay:day,
   phase:'partial',lastAttemptAt:now-1000,nextRetryAt:now+600000,
   closeWatch:{day,knownAt:now-1000,complete:true,items:[{code:symbol}]}}}),{mode:0o600});
  let reads=0,authority=0,pending;
  const deny=()=>{throw Error('unexpected market sweep or archive');};
  const recovery=createMarketRecovery({file,clock:opts.clock,getDay:()=>day,isReplica:()=>replica,
   replicaPublicReads:true,getAuthorityVersion:()=>authority,collect:deny,save:deny,
   readFlags:(code,date,entry)=>pending=fetchCloseFlags(code,date,{...opts,...entry,history:async()=>{
    reads++;
    if(!replica)authority++;
    return opts.history();
   }})});
  await recovery.tick();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(reads,1);
  assert.equal(await pending,null);
  assert.equal(x.sends.length,0);
  assert.equal(x.read().remainingRequests,2);
 }
});
test('key or allowance replaced while queued cannot spend the previous authorization',async t=>{
 const x=fixture(t);
 const first=process.env.HITHINK_FINANCE_API_KEY;
 x.gov.run=async (url,cb)=>{process.env.HITHINK_FINANCE_API_KEY='other-local-example';return cb({});};
 await x.history();
 process.env.HITHINK_FINANCE_API_KEY=first;
 x.gov.run=async (url,cb)=>{delete process.env.FAYO_HITHINK_BUDGET_FILE;return cb({});};
 await x.history();
 assert.equal(x.sends.length,0);
 assert.equal(x.read().remainingRequests,2);
});
for(const event of ['expiry','stopped','replaced']){
 test('a completed debit is not a dispatch after '+event,async t=>{
  const x=fixture(t);
  let at=now;
  const rename=fs.renameSync;
  t.mock.method(fs,'renameSync',(src,dst)=>{
   const result=rename(src,dst);
   if(dst===x.file){
    if(event==='expiry')at=now+86400000;
    if(event==='stopped')fs.writeFileSync(x.file+'.stopped','provider-stopped\n',{mode:0o600});
    if(event==='replaced'){
     fs.copyFileSync(x.file,x.file+'.replacement');
     rename(x.file+'.replacement',x.file);
    }
   }
   return result;
  });
  await x.history({clock:()=>at});
  assert.equal(x.sends.length,0);
  assert.equal(x.read().remainingRequests,1);
 });
}
test('queued observations cannot switch owner, credential, grant or requested securities',async()=>{
 const {createHithinkCandidate}=require('../src/core/hithink-candidate');
 const time=Date.parse(day+'T10:16:00+08:00');
 for(const event of ['key','targets','path','epoch']){
  const env={FAYO_HITHINK_BUDGET_FILE:'/local/unused-grant',FAYO_HITHINK_CODES:symbol};
  let epoch=1,key='example',sends=0,attempts=0;
  const runtime=createHithinkCandidate({
   env,clock:()=>time,primary:()=>true,authority:()=>epoch,stocks:()=>[],keyFor:()=>key,
   reserve:()=>{attempts++;return true;},session:()=>({day:'20261224',minute:616,trading:true,openDay:true}),
   cadence:async (name,d,ms,f)=>({status:'fulfilled',value:await f()}),
   transport:async()=>{sends++;return Response.json({code:0});},
   governor:{run:async(url,f)=>{
    if(event==='epoch')epoch++;
    if(event==='targets')env.FAYO_HITHINK_CODES='000001';
    if(event==='path')env.FAYO_HITHINK_BUDGET_FILE='/local/changed-grant';
    if(event==='key')key='other';
    return f({});
   }}
  });
  await runtime.tick();
  assert.deepEqual([attempts,sends],[0,0],event);
 }
});
for(const [kind,http,code,stopped] of [['clock rollback',200,2004,true],['denied on 503',503,2004,true],['temporary 503',503,5001,false]]){
 test('upstream denial and receipt quality stay independent on '+kind,async t=>{
  const x=fixture(t,{scopes:['prices','history']});
  x.wire.status=http;x.wire.body={code};
  const f=await x.history({clock:()=>now-(http===200&&x.sends.length?1:0)});
  assert.equal(f.stock,null);
  assert.equal(x.sends.length,1);
  assert.equal(x.read().remainingRequests,1);
  assert.equal(reserveHithink(x.file,now,'prices',[symbol]),!stopped);
 });
}
