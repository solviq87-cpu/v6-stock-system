'use strict';
// Run from an isolated V6_BO without operating credentials. The fixture
// denies external HTTP(S), uses a private HOME and creates ephemeral accounts.
const path=require('node:path'),assert=require('node:assert/strict');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
(async()=>{
 const f=await createFixture({count:2,extraGuard:"require('node:net').Socket.prototype.connect=function(){throw Error('offline')}"});
 const report={node:process.version,scope:'temporary viewer/editor, HTTP local only; provider traffic denied',routes:{},diag:{}};
 try{
 for(const [id,tail] of Object.entries({RT065:'decision-pipeline',RT071:'eastmoney-breadth',RT082:'sector-capture-relations'})){
   const endpoint='/api/research/'+tail,normal=id==='RT082'?{directoryOnly:true}:{};
   const checks=report.routes[id]={endpoint};
   for(const [label,key,method,payload,suffix=''] of [
     ['anonymous','','POST',normal],['viewer',f.viewerToken,'POST',normal],['wrongMethod',f.token,'GET',null],
     ['array',f.token,'POST',[]],['extraQuery',f.token,'POST',normal,'?x=unexpected'],['unknownField',f.token,'POST',{unknown:0}],
     ['offline',f.token,'POST',normal]]){
     const r=await f.request(endpoint+suffix,method,payload,key);
     const {ok,locked,code,status,error}=r.body||{};
     checks[label]={http:r.status,ok,locked,status,code,error:typeof error==='string'?error.slice(0,120):undefined,noStore:/no-store/.test(r.headers['cache-control']||'')};
     if(label==='anonymous')assert.ok(locked||[401,403].includes(r.status));
     if(label==='viewer'){assert.equal(ok,false);assert.ok(locked||r.status===403);assert.equal(checks[label].noStore,true);}
     if(label==='wrongMethod')assert.equal(r.status,405);
     if(['array','extraQuery','unknownField'].includes(label))assert.equal(r.status,400);
     if(label==='offline'&&id!=='RT082')assert.notEqual(ok,true);
   }
 }
 for(const [role,key] of [['edit',f.token],['view',f.viewerToken]]){
   const r=await f.request('/api/diag','GET',null,key),value=r.body?.notificationArchive?.receiverDeliveryCertified;
   report.diag[role]={http:r.status,receiverDeliveryCertified:value};
   assert.equal(r.status,200);assert.equal(value,false);
 }
 }finally{await f.close();console.log(JSON.stringify(report,null,2));}
})().catch(err=>{console.error(err.message);process.exitCode=1;});
