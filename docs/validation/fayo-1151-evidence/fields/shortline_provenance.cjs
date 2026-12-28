#!/usr/bin/env node
'use strict';
// #168 FD116 POOL22 C03. In V6_BO, Node 22, isolated loopback.
// The sample is a controlled projection, not natural occurrence or permission.
const path=require('node:path'),assert=require('node:assert/strict');
const {fixture,openHost,day,priorDay,now,at,finishedAt}=require(path.resolve('tests/helpers/fayo-1151-shortline-fixture'));
const load=file=>import(require('node:url').pathToFileURL(path.resolve(file)));
const aliases=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality'];
function assign(target,layer,field,value){
 const x=layer?layer.split('.').reduce((v,k)=>v[k]??={},target):target;
 x[field]=value;
}
const rejected={withdrawn:true,retracted:true,revoked:true,expired:true,superseded:true,invalidated:true,
 delayed:true,isDelayed:true,readOnlyBackup:true,imported:true,quoteMode:'delayed',baseAnalysisAllowed:false,
 pending:true,ok:false,error:'unavailable',riskBlocked:true,suspended:true,excluded:true,complete:false};
const faults=[];
for(const side of ['stocks','pool']){
 const cutoff=side==='stocks'?at:finishedAt;
 for(const [key,value] of Object.entries(rejected)){
  faults.push({name:side+'.'+key,apply:f=>assign(f[side][0],'',key,value)});
 }
 for(const layer of aliases){
  for(const [key,val] of Object.entries({publishedAt:cutoff+1,firstKnownAt:cutoff+1,expiresAt:now-1,
    knownAt:now+1000,sourceTradeDate:priorDay,revoked:true})){
   if(!layer&&Object.hasOwn(rejected,key))continue;
   faults.push({name:[side,layer,key].filter(Boolean).join('.'),apply:f=>assign(f[side][0],layer,key,val)});
  }
 }
}
const code='600000';
function admitted(d){return d.candidates.some(r=>r.code===code);}
function checkCounts(d){
 const s=d.screening;assert.ok(s.bound);
 assert.equal(s.submitted,s.qualified+s.unjudged+s.excluded);
 assert.equal(s.qualified,d.candidates.length+s.truncated);
 assert.ok(d.candidates.every(r=>r.canTrade===false&&r.canNotify===false));
}
(async()=>{
 const {poolExpiry,shortlineScope}=await load('public/nova/market.js');
 const {poolBoard}=await load('public/nova/muse-wiring-shell.mjs');
 const panel=d=>poolBoard({'/api/shortline':d},'edit',{now,expectDay:day}).find(x=>x.id==='shortline');
 const yes=[],server=[],client=[],board=[];
 for(const side of ['stocks','pool']){
  for(const layer of aliases){
   const f=fixture(3),cutoff=side==='stocks'?at:finishedAt;
   assign(f[side][0],layer,'publishedAt',cutoff);
   assign(f[side][0],layer,'expiresAt',now);
   const d=f.read();checkCounts(d);
   assert.deepEqual(d.candidates.map(r=>r.code),f.stocks.map(q=>q.code));
   assert.deepEqual(f.stocks.map(q=>q.mktCap/1e8),[29,200,500]);
   assert.equal(panel(d).count,3);assert.equal(poolExpiry('shortline',d,now).deadline,now+1);
   assert.throws(()=>poolExpiry('shortline',d,now+1));assert.equal(f.read(now+1).candidates.length,2);
   yes.push([side,layer]);
  }
 }
 for(const fault of faults){
  const f=fixture(3);fault.apply(f);const d=f.read();checkCounts(d);
  if(admitted(d))server.push(fault.name);
  else{
   assert.deepEqual(d.candidates.map(r=>r.code),['600001','600002']);
   assert.equal(d.screening.unjudged,1);assert.equal(panel(d).count,2);
  }
 }
 let checked=0,simulated=0,missing=0;
 for(const layer of aliases){
  for(const [field,value] of Object.entries({...rejected,sourceTradeDate:priorDay,firstKnownAt:now+1,
    publishedAt:now+1,expiresAt:now-1,vendorQuoteAt:now+1})){
   const d=fixture(3).read(),name=[layer,field].filter(Boolean).join('.');
   assign(d.candidates[0],layer,field,value);checked++;
   try{poolExpiry('shortline',d,now);client.push(name);}catch{}
   const entry=panel(d);
   // These exact aliases were already blocked by simulatedMarker before
   // 2abc1fdf9. Preserve that stricter label as well as the hidden count.
   const refusedBySimulation=field==='quoteMode'&&(layer==='feed'||layer==='feed.quality');
   if(entry.state!==(refusedBySimulation?'simulated':'missing')||entry.count!==null||
      entry.rows?.length||entry.items?.length)board.push(name);
   else if(refusedBySimulation)simulated++;
   else missing++;
  }
 }
 const mixed=fixture(8);
 mixed.pool[3].withdrawn=true;
 mixed.pool[4].isDelayed=true;
 mixed.stocks[5].sourceReceipt={quality:{publishedAt:at+1}};
 mixed.pool[6].feed={quality:{publishedAt:finishedAt+1}};
 mixed.pool[7].boards=3;
 const host=await openHost(mixed);
 let get;
 try{
  const response=await host.request('/api/shortline');
  const denied=await host.request('/api/shortline','GET',null,host.viewerToken);
  assert.equal(response.status,200);assert.equal(denied.status,403);assert.ok(!denied.body?.candidates?.length);
  const body=response.body;checkCounts(body);assert.deepEqual(body.candidates,mixed.read().candidates);
  assert.ok(shortlineScope(body));assert.equal(panel(body).count,body.candidates.length);
  assert.equal(body.screening.excluded,1);
  get={qualified:body.screening.qualified,excluded:body.screening.excluded,unjudged:body.screening.unjudged,denied:denied.status};
 }finally{await host.close();}
 const result={isolated:true,controls:yes.length,backendNegative:faults.length,clientNegative:checked,
   simulated,missing,hits:{server:server.length,client:client.length,board:board.length},get};
 console.log(JSON.stringify(result));
 if(server.length||client.length||board.length)console.log(JSON.stringify({server,client,board}));
 assert.deepEqual(result.hits,{server:0,client:0,board:0});
 assert.equal(simulated,2);assert.equal(missing,142);
 assert.deepEqual(get,{qualified:3,excluded:1,unjudged:4,denied:403});
})().catch(e=>{console.error(e.name,e.message?.slice(0,140),e.stack?.split('\n').find(row=>row.includes(__filename)));process.exitCode=1;});
