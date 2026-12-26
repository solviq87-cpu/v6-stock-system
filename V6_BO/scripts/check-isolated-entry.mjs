// Check the running private port against the registered candidate, never log credentials.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import {createHash} from 'node:crypto';
import {createIsolatedEntryRegistry,isolatedEntryIssuesFor} from '../public/nova/muse-p3bc21-authority.mjs';
const [file,manifest,address]=process.argv.slice(2);
const proof=JSON.parse(fs.readFileSync(file)),build=JSON.parse(fs.readFileSync(manifest));
const origin=process.env.QD_PUBLIC_URL;
assert.equal(new URL(origin).origin,origin);
assert.equal(new URL(origin).protocol,'https:');
assert.equal(build.sourceSha,proof.revision);
assert.equal(proof.productionTouched,false);
const entryRef='cloud-private-3000';
const isolatedEntries=createIsolatedEntryRegistry([{entryRef,environment:'isolated',productionTouched:false,
 revision:build.sourceSha,sourceRef:'windows-host/manifest.json#'+build.provenance.sourceTree,
 criticalPath:['login','matches','stock','return']}]);
const read=(path,site=origin)=>new Promise((resolve,reject)=>{
 const req=http.get({hostname:address,port:3000,path,headers:{Host:new URL(origin).host,Origin:site,Referer:site+'/'}},res=>{
  const chunks=[];
  res.on('data',b=>chunks.push(b));
  res.on('end',()=>resolve({status:res.statusCode,bytes:Buffer.concat(chunks)}));
 });
 req.on('error',reject);req.setTimeout(8000,()=>req.destroy(Error('timeout')));
});
for(const path of ['/','/m','/nova/tianshu.html','/nova/index.html','/nova/close-scan-panel.mjs']){
 const r=await read(path);
 assert.equal(r.status,200);
 assert.equal(createHash('sha256').update(r.bytes).digest('hex'),proof.portal.assets[path]);
}
const auth=await read('/api/lock/status');
assert.equal(auth.status,200);
assert.equal(JSON.parse(auth.bytes).local,false);
assert.equal(JSON.parse((await read('/api/state')).bytes).locked,true);
assert.equal((await read('/api/lock/status','https://wrong.invalid')).status,403);
assert.equal(proof.views.length,2);
for(const v of proof.views){
 const steps=[{name:'login',passed:typeof v.firstRun==='boolean'},
  {name:'matches',passed:v.reasons.length===6&&v.hits.length>0&&Boolean(v.receipt)},
  {name:'stock',passed:v.price>0&&Boolean(v.snapshot)},{name:'return',passed:v.returned}];
 assert.ok(steps.every(x=>x.passed===true));
 assert.deepEqual(isolatedEntryIssuesFor({entryRef,steps},{revision:proof.revision,isolatedEntries}),[]);
}
console.log(entryRef,proof.revision,'verified');
