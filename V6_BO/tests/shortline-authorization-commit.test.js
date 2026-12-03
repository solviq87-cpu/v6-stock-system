'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),{spawnSync}=require('node:child_process');
const {shortlineHttp}=require('../src/server/shortline-http');
function temp(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'shortline-auth-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
const note=text=>({action:'review:note',payload:{date:'2024-06-04',kind:'annotation',text}});
test('native shortline writes honor revocation before creating a new archived state',async t=>{
 const root=temp(t),{shortlineJob}=await import('../src/research/shortline/store.mjs');let checks=0;
 await assert.rejects(shortlineJob({root,input:{revision:0,...note('isolated rejected note')},beforeCommit:()=>{checks++;return false;}}),e=>e.httpStatus===403);
 assert.ok(checks>0,'the real write guard must run');assert.equal(fs.existsSync(path.join(root,'research.json')),false);
});
test('native shortline final publication rechecks permission without rewriting the prior valid bytes',async t=>{
 const root=temp(t),{shortlineJob}=await import('../src/research/shortline/store.mjs');
 await shortlineJob({root,input:{revision:0,...note('original valid note')}});const file=path.join(root,'research.json'),before=fs.readFileSync(file);let checks=0,sawStaged=false;
 const authorization=()=>{checks++;sawStaged=fs.readdirSync(root).some(n=>n.endsWith('.tmp'));return !sawStaged;};
 await assert.rejects(shortlineJob({root,input:{revision:1,...note('must not be published')},beforeCommit:authorization}),e=>e.httpStatus===403);
 assert.ok(checks>0&&sawStaged,'authorization must run after real staging and before atomic publication');assert.deepEqual(fs.readFileSync(file),before);
 assert.equal((await shortlineJob({root})).state.revision,1);assert.equal(fs.readdirSync(root).some(n=>n.endsWith('.tmp')),false);
});
test('device subscriptions cannot publish a private key after permission is withdrawn at staging',async t=>{
 const root=temp(t),{shortlineJob}=await import('../src/research/shortline/store.mjs');let sawStaged=false;
 await assert.rejects(shortlineJob({root,input:{revision:0,action:'notice:key',payload:{}},beforeCommit:()=>{
  sawStaged=fs.readdirSync(root).some(n=>n.endsWith('.tmp'));return !sawStaged;
 }}),e=>e.httpStatus===403);
 assert.equal(sawStaged,true);assert.equal(fs.existsSync(path.join(root,'research-vapid-key-v1.json')),false);
 assert.equal(fs.existsSync(path.join(root,'research.json')),false);assert.equal(fs.readdirSync(root).some(n=>n.endsWith('.tmp')),false);
});
test('minute synchronization cannot publish a shard after its request authorization is withdrawn',async t=>{
 const root=temp(t),{shortlineJob}=await import('../src/research/shortline/store.mjs'),day='2024-06-04',at=Date.parse(day+'T16:00:00+08:00');let sawStaged=false;
 const staged=dir=>fs.readdirSync(dir,{withFileTypes:true}).some(e=>e.isDirectory()?staged(path.join(dir,e.name)):e.name.endsWith('.tmp'));
 const snapshot={code:'600010',day,observedAtMs:at,observedAt:day+' 16:00',latestClosed:false,latestClosedDay:day,stock:{code:'600010',name:'明确合成时间样本'},bars:[],market:[],missing:[],evidence:[],
  minuteBars:[{date:day+' 09:35',role:'stock',period:'5m',code:'600010',open:10,high:11,low:9,close:10,volume:100,amount:1000,source:'V6/eastmoney',knownAt:at,availableAt:day+' 16:00'}]};
 await assert.rejects(shortlineJob({root,input:{revision:0,action:'v6:sync',payload:{code:'600010'}},snapshot,beforeCommit:()=>{sawStaged=staged(root);return !sawStaged;}}),e=>e.httpStatus===403);
 assert.equal(sawStaged,true);assert.equal(fs.existsSync(path.join(root,'research.json')),false);
 const files=fs.readdirSync(root,{recursive:true});assert.equal(files.some(n=>n.endsWith('.json.gz')||n.endsWith('.tmp')),false);
});
test('all original private shortline responses recheck identity after asynchronous work',async()=>{
 for(const method of ['GET','POST']){
  let active=true,guard;const response={},req={method,headers:{host:'localhost',authorization:'Bearer isolated-test-device'}};
  const res={destroyed:false,writeHead:s=>response.status=s,end:raw=>{response.data=JSON.parse(raw);}};
  await shortlineHttp(req,res,{body:method==='POST'?JSON.stringify({revision:0,...note('isolated note')}):'',url:new URL('http://localhost/api/research/shortline'),
   authenticate:()=>active?'edit':null,isReplica:()=>false,job:async(_payload,options)=>{guard=options?.authorize;active=false;return {ok:true,state:{privateMarker:'must not return'}};}});
  assert.equal(response.status,403);assert.equal(response.data.ok,false);assert.equal(response.data.state,undefined);
  if(method==='POST'){assert.equal(typeof guard,'function');assert.equal(guard(),false,'the worker must be bound to current request authorization');}
 }
});
test('actual original HTTP and worker cannot approve a learning version after its device is revoked',{timeout:30000},t=>{
 const output=temp(t),repo=path.resolve(__dirname,'../..'),helper=path.join(__dirname,'helpers/shortline-revocation-regression.cjs');
 const child=spawnSync(process.execPath,[helper,repo,output],{encoding:'utf8',timeout:25000,maxBuffer:1024*1024});
 assert.equal(child.status,0,child.stderr||child.stdout||child.error?.code);
 const r=JSON.parse(fs.readFileSync(path.join(output,'shortline-revocation-oracle.json'),'utf8'));
 assert.equal(r.actualOriginalHTTP,true);assert.equal(r.originalCandidateGates.length,5);assert.ok(r.originalCandidateGates.every(s=>s.status==='通过'));
 assert.equal(r.inflightApproval.http,403);assert.equal(r.inflightApproval.ok,false);assert.equal(r.inflightApproval.authorizedRole,null);
 assert.equal(r.versionsAfter,0);assert.equal(r.archiveChanged,false);assert.equal(r.newArchiveHash,r.oldArchiveHash);
 assert.deepEqual(r.authorizedPositiveControl,{http:200,ok:true,versions:1},'the still-authorized editor retains the original approval capability');
 assert.equal(r.externalMessages,0);assert.equal(r.realTransactions,0);
});
