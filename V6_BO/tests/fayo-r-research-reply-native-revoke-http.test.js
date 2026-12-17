'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {createFixture}=require('./helpers/v6-studio-fixture');
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
test('actual native device revocation blocks the delayed original adaptive research HTTP body',async t=>{
 const source=process.env.FAYO_REPLY_BASELINE_SOURCE?fs.readFileSync(process.env.FAYO_REPLY_BASELINE_SOURCE,'utf8'):fs.readFileSync(require.resolve('../server.js'),'utf8');
 const baseCall="require('./src/server/adaptive-research-job').runAdaptiveJob(payload)";
 const call=source.includes(baseCall)?baseCall:"require('./src/server/adaptive-research-job').runAdaptiveJob(payload,{owner:req.__tok})";
 assert.equal(source.split(call).length,2,'exact original compute call is replaced only in the disposable server');
 // Hold only the computation, never the real router, login, device ledger or
 // revocation mechanism. No production fixture endpoint is introduced.
 const held=`(()=>{const f=require('node:fs'),p=require('node:path');f.writeFileSync(p.join(__dirname,'held-read-started'),'started');return new Promise(resolve=>{const timer=setInterval(()=>{if(f.existsSync(p.join(__dirname,'held-read-release'))){clearInterval(timer);resolve({ok:true,result:{fixtureEvidence:'private-http-fixture-result',canTrade:false}});}},10);setTimeout(()=>{clearInterval(timer);resolve({ok:false,error:'fixture timeout'});},3000).unref();});})()`;
 const server=await createFixture({count:1,serverSource:source.replace(call,held)});t.after(()=>server.close());
 const login=(await server.request('/api/lock/unlock','POST',{password:server.password,role:'edit',fp:'research-private-device'},'')).body;
 assert.equal(login.ok,true);assert.ok(login.deviceToken);
 const pending=server.request('/api/research/adaptive-market','POST',{},login.token);
 let started=false;for(let i=0;i<150;i++){if(fs.existsSync(path.join(server.tmp,'held-read-started'))){started=true;break;}await pause(10);}
 assert.equal(started,true);
 const revoked=(await server.request('/api/lock/revoke','POST',{id:crypto.createHash('sha256').update(login.deviceToken).digest('hex')})).body;
 assert.equal(revoked.ok,true);assert.equal(revoked.revoked,1);
 fs.writeFileSync(path.join(server.tmp,'held-read-release'),'release');
 const response=await pending;assert.equal(response.status,403);assert.equal(response.body.locked,true);
 assert.equal(response.body.result,undefined);assert.ok(!response.raw.includes('private-http-fixture-result'));
 assert.equal((await server.request('/api/paper')).body.ok,true,'the independent admin device remains authorized');
});
