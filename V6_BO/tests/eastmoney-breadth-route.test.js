'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {setTimeout:wait}=require('node:timers/promises');
const {createFixture}=require('./helpers/v6-studio-fixture');
const route='/api/research/eastmoney-breadth';

test('RT071 shared public sampling retains per-session authorization and releases a failed read',async t=>{
 const original=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 const anchor="require('./src/core/eastmoney-market-snapshot').createDefaultBreadthReader()";
 assert.equal(original.split(anchor).length,2);
 // Hold the temporary upstream until the second editor has been revoked.
 // No actual provider request or market observation in this fault-injection case.
 const entry='const result=await V6FetchEastmoneyBreadth();';
 assert.equal(original.split(entry).length,2);
 const serverSource=original.replace(entry,"fs.appendFileSync('sample-readers','r');"+entry).replace(anchor,anchor.slice(0,-1)+`async()=>{
  fs.appendFileSync('sample-calls','x');
  if(fs.readFileSync('sample-calls','utf8')==='x'){
   for(let i=0;i<150&&!fs.existsSync('release-sample');i++)await new Promise(r=>setTimeout(r,20));
   throw Error('HTTP 503');
  }
  return {snapshotMetadata:{verifiedLive:false,fixture:true}};
 })`);
 const f=await createFixture({serverSource});
 t.after(f.close);
 const calls=path.join(f.tmp,'sample-calls');
 const next=await f.request('/api/lock/unlock','POST',{role:'edit',password:f.password,fp:'second-editor',name:'breadth-second'});
 assert.ok(next.body.ok);
 const id=require('node:crypto').createHash('sha256').update(next.body.deviceToken).digest('hex');
 for(const token of ['',f.viewerToken]){
  const denied=await f.request(route,'POST',{},token);
  assert.ok(denied.body.locked||denied.body.readOnly);
 }
 assert.equal((await f.request(route,'GET')).status,405);
 assert.equal((await f.request(route,'POST',{scope:'all'})).status,400);
 assert.equal((await f.request(route+'?scope=all','POST',{})).status,400);
 assert.equal(fs.existsSync(calls),false);
 const first=f.request(route,'POST',{}),other=f.request(route,'POST',{},next.body.deviceToken);
 const readers=path.join(f.tmp,'sample-readers');
 for(let i=0;i<100&&(!fs.existsSync(readers)||fs.statSync(readers).size<2);i++)await wait(10);
 assert.equal(fs.readFileSync(readers,'utf8'),'rr');
 assert.equal(fs.readFileSync(calls,'utf8'),'x');
 assert.ok((await f.request('/api/lock/revoke','POST',{id})).body.ok);
 fs.writeFileSync(path.join(f.tmp,'release-sample'),'');
 const [a,b]=await Promise.all([first,other]);
 assert.equal(b.status,403);
 assert.equal(b.body.locked,true);
 assert.equal(b.body.sourceFailed,undefined);
 assert.equal(a.body.sourceFailed,'eastmoney-breadth');
 assert.match(a.body.error,/503/);
 for(const response of [a,b])assert.match(response.headers['cache-control'],/no-store/);
 assert.equal(fs.readFileSync(calls,'utf8'),'x');
 const retry=await f.request(route,'POST',{});
 assert.equal(retry.body.snapshotMetadata.fixture,true);
 assert.equal(retry.body.verifiedLive,false);
 assert.equal(fs.readFileSync(calls,'utf8'),'xx');
});
