'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.resolve(__dirname,'../cloud.js'),'utf8');
function fixture(mode){
 const secret='PRIVATE_FIXTURE_TOKEN_123456',logs=[],calls=[];
 const fail=()=>({error:{message:secret,body:{token:secret}}});
 const outcome=()=>{if(mode==='throw')throw Error(secret);return mode==='error'?fail():{data:[{ts:1,status:'sent',title:'retained'}],error:null};};
 const db={from(name){calls.push(['table',name]);return {insert(row){calls.push(['insert',row]);return outcome();},upsert(rows,opts){calls.push(['upsert',rows,opts]);return outcome();},select(){return {gte(){return {order(){return {limit(){return outcome();}};}};}};}};}};
 const module={exports:{}};
 const env={V6_CLOUD_BACKUP_ENDPOINT:'https://fixture.invalid',V6_CLOUD_BACKUP_OAUTH_URL:'https://fixture.invalid/oauth',V6_CLOUD_BACKUP_PUBLIC_KEY:'fixture'};
 vm.runInNewContext(source,{module,exports:module.exports,process:{env:mode==='unconfigured'?{}:env},require(name){assert.equal(name,'@tencent-ai/workbuddy-cloud-sdk');calls.push(['sdk']);return {createWorkBuddyCloud:()=>({database:db})};},console:{log:(...args)=>logs.push(args),error:(...args)=>logs.push(args)}},{filename:'cloud.js'});
 return {api:module.exports,secret,logs,calls,record:{ts:1,status:'sent',title:secret,text:'preserved',extra:{source:'fixture'}}};
}
test('SDK errors and thrown messages never reach operation diagnostics',async()=>{
 for(const mode of ['throw','error']){
  const f=fixture(mode);await f.api.savePushLogToCloud(f.record);assert.equal((await f.api.loadPushLogFromCloud()).length,0);await f.api.syncPushLogToCloud([f.record]);
  assert.equal(f.logs.length,3);assert.doesNotMatch(JSON.stringify(f.logs),new RegExp(f.secret));assert.ok(f.calls.some(x=>x[0]==='sdk'));
 }
});
test('successful backup keeps its existing payload and returns records without logging private titles',async()=>{
 const f=fixture('success');await f.api.savePushLogToCloud(f.record);await f.api.syncPushLogToCloud([f.record]);const rows=await f.api.loadPushLogFromCloud();
 const inserted=f.calls.find(x=>x[0]==='insert')[1];assert.equal(inserted.title,f.secret);assert.equal(inserted.text,'preserved');assert.equal(inserted.extra.source,'fixture');
 assert.equal(f.calls.find(x=>x[0]==='upsert')[1][0].title,f.secret);assert.equal(rows[0].title,'retained');assert.doesNotMatch(JSON.stringify(f.logs),new RegExp(f.secret));
});
test('unconfigured legacy backup remains local and does not load its SDK',async()=>{
 const f=fixture('unconfigured');await f.api.savePushLogToCloud(f.record);await f.api.syncPushLogToCloud([f.record]);assert.equal((await f.api.loadPushLogFromCloud()).length,0);assert.equal(f.calls.length,0);
});
