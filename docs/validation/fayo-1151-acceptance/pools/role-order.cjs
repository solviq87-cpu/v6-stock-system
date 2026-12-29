'use strict';
// Isolate the production role function from the original relay fixture's constant-role stub.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),os=require('node:os');
const assert=require('node:assert/strict'),{execFileSync}=require('node:child_process'),{createRequire}=require('node:module');
const root=path.resolve(__dirname,'../../../..'),sha=process.argv.includes('--baseline')?'62173e76e5444f167160ac534e5da738b634b6b8':'b2704df11009c71d2f2a99e7f50339cf87352e5b';
const origin=path.join(root,'V6_BO/server.js');
const file=path.join(root,'V6_BO/tests/pool-linkage-review.test.js');
const fixture=fs.readFileSync(file,'utf8');
const harness=Function('require',fixture.slice(0,fixture.indexOf("\ntest('"))+'\nreturn harness;')(createRequire(file));
function run(source){
 const h=harness(4);
 for(const name of ['boardHeight','classifySectorRoles','scanYiEr','scanLianbanRelay']){
  const start=source.indexOf('function '+name+'(');assert.ok(start>=0);
  vm.runInContext(source.slice(start,source.indexOf('\n}',start)+2),h.c);
 }
 function probe(levels,amounts,fn){
  h.S.ztPool.sort((a,b)=>a.code.localeCompare(b.code));
  h.S.ztPool.forEach((r,i)=>Object.assign(r,{limitUpCount:levels[i],amount:amounts[i],sealAmount:null}));
  const read=()=>Array.from(h.c[fn](),r=>({code:r.code,role:r.role,localScore:r.prob,fixtureFused:r.fused}));
  const before=read();h.S.ztPool.reverse();const after=read();
  assert.equal(h.pushes.length,0);assert.equal(h.requests.length,0);
  return {before,after};
 }
 return {
  missing:probe([1,1,1,1],[null,null,null,null],'scanYiEr'),
  equal:probe([1,1,1,1],[1e8,1e8,1e8,1e8],'scanYiEr'),
  secondary:probe([2,2,2,2],[null,null,null,null],'scanLianbanRelay'),
  known:probe([1,1,1,1],[3e8,2e8,1e8,1e8],'scanYiEr'),
  knownLeader:probe([1,1,1,1],[3e8,2e8,2e8,1e8],'scanYiEr')
 };
}
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'pool-role-'));
try{
 assert.equal(execFileSync('git',['diff','--name-only',sha,'--','V6_BO'],{cwd:root,encoding:'utf8'}),'');
 fs.mkdirSync(path.join(tmp,'V6_BO'));const server=path.join(tmp,'V6_BO/server.js');
 fs.copyFileSync(origin,server);
 const baseline=run(fs.readFileSync(server,'utf8'));
 execFileSync('git',['apply',path.join(__dirname,'ambiguity.patch')],{cwd:tmp});
 const proposed=run(fs.readFileSync(server,'utf8'));
 for(const key of ['missing','equal','secondary','knownLeader']){
  assert.notDeepEqual(baseline[key].before,baseline[key].after,key);
  assert.deepEqual(proposed[key].before,proposed[key].after,key);
 }
 assert.deepEqual(proposed.known,baseline.known);
 assert.equal(proposed.knownLeader.before[0].role,'leader');
 process.stdout.write(JSON.stringify({sha,fixtureOnly:true,baseline,proposed},null,2)+'\n');
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
