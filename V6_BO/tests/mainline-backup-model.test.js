'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {backup}=require('../scripts/disaster-recovery');const {encrypt,decrypt}=require('../scripts/secure-backup');
test('encrypted backup restores verified data; wrong key and corruption never publish destination',t=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'v6-secure-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));const state=path.join(dir,'account.json');fs.writeFileSync(state,'{"cash":12345}');backup([state],path.join(dir,'backup'));const encrypted=path.join(dir,'backup.enc');encrypt(path.join(dir,'backup'),encrypted,'test-password-0123456789');assert.ok(!fs.readFileSync(encrypted,'utf8').includes('12345'));assert.throws(()=>decrypt(encrypted,path.join(dir,'wrong'),'other-password-0123456789'));assert.ok(!fs.existsSync(path.join(dir,'wrong')));decrypt(encrypted,path.join(dir,'restored'),'test-password-0123456789');assert.equal(fs.readFileSync(path.join(dir,'restored/account.json'),'utf8'),'{"cash":12345}');const value=JSON.parse(fs.readFileSync(encrypted));value.tag=Buffer.alloc(16).toString('base64');fs.writeFileSync(encrypted,JSON.stringify(value));assert.throws(()=>decrypt(encrypted,path.join(dir,'corrupt'),'test-password-0123456789'));assert.ok(!fs.existsSync(path.join(dir,'corrupt')));});
test('single model is unavailable until explicitly supplied, and only passes the explicit prompt',async()=>{const {createSingleModelInterface}=require('../src/core/single-model-interface');assert.equal((await createSingleModelInterface().complete({prompt:'x'})).status,'unavailable');let request;const model=createSingleModelInterface({adapter:{id:'test-adapter',complete:async x=>{request=x;return {text:'test-output'};}}});assert.equal(model.status().providers,1);assert.equal((await model.complete({prompt:'explicit',account:'private'})).text,'test-output');assert.deepEqual(request,{prompt:'explicit'});});

test('B26 explicit model reuse freezes the dispatched prompt, isolates adapter identities and expires conservatively',async()=>{
 const {createSingleModelInterface}=require('../src/core/single-model-interface');let at=10000,calls=0;
 const adapter={id:'same-name',complete:async({prompt})=>{calls++;return {text:prompt};}},scope='a'.repeat(64);
 const model=createSingleModelInterface({adapter,clock:()=>at}),request={prompt:'frozen prompt',reuseScope:scope};
 const flight=model.complete(request);request.prompt='changed caller';assert.equal((await flight).text,'frozen prompt');
 const shared=createSingleModelInterface({adapter,clock:()=>at});assert.equal((await shared.complete({prompt:'frozen prompt',reuseScope:scope})).reuse.adapterCalls,0);assert.equal(calls,1);
 at+=300000;assert.equal((await shared.complete({prompt:'frozen prompt',reuseScope:scope})).reuse.adapterCalls,1);assert.equal(calls,2);
 const other=createSingleModelInterface({adapter:{id:'same-name',complete:async()=>({text:'different adapter'})},clock:()=>at});
 assert.equal((await other.complete({prompt:'frozen prompt',reuseScope:scope})).text,'different adapter');
});

test('B26 shared model admission and response retention stay bounded without extra dispatches',async()=>{
 const {createSingleModelInterface}=require('../src/core/single-model-interface');let release,calls=0;const gate=new Promise(r=>release=r);
 const adapter={id:'bounded-explicit',complete:async()=>{calls++;await gate;return {text:'fixture'};}},model=createSingleModelInterface({adapter,clock:()=>10000});
 const request=i=>({prompt:'same typed prompt',reuseScope:i.toString(16).padStart(64,'0')});
 const active=Array.from({length:6},(_,i)=>model.complete(request(i)));
 await assert.rejects(model.complete(request(6)),/已有模型研究/);assert.equal(calls,6);release();await Promise.all(active);
 for(let i=6;i<49;i++)await model.complete(request(i));
 assert.equal((await model.complete(request(48))).reuse.adapterCalls,0);
 assert.equal((await model.complete(request(0))).reuse.adapterCalls,1);assert.equal(calls,50);
});
test('B26 a changed adapter before dispatch and a reversed reuse clock never return old model text',async()=>{
 const {createSingleModelInterface}=require('../src/core/single-model-interface');let calls=0,now=10000;
 const adapter={id:'original',complete:async()=>{calls++;return {text:'fixture'};}},scope='a'.repeat(64);
 const model=createSingleModelInterface({adapter,clock:()=>now}),request={prompt:'typed facts',reuseScope:scope};
 const pending=model.complete(request);adapter.id='changed';await assert.rejects(pending,error=>error.reuse.adapterCalls===0);assert.equal(calls,0);
 adapter.id='original';await model.complete(request);now--;await assert.rejects(model.complete(request),/时钟发生倒退/);assert.equal(calls,1);
});
