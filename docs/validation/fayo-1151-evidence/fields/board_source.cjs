#!/usr/bin/env node
'use strict';
// #168 POOL17 / POOL18. Reuse local membership, market and K bars. No
// notification or supplier transport is present. Exercise the actual scans.
const path=require('node:path'),fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('tests/recommendation-purpose-producers.test.js');
const probeRequire=require('node:module').createRequire(file),src=fs.readFileSync(file,'utf8');
const body=fs.readFileSync(path.resolve('server.js'),'utf8');
const start=src.indexOf('function boardCardFixture('),end=src.indexOf("\ntest('",start);
assert.ok(start>0&&end>start);
const fixture=Function('createRequire','serverPath',src.slice(start,end)+'\nreturn boardCardFixture;')(
 require('node:module').createRequire,path.resolve('server.js'));
const now=Date.parse('2026-11-13T10:15:00+08:00'),publication=now-10000;
function fresh(patch){
 const f=fixture(body,(source,globals)=>{const c=vm.createContext(globals);vm.runInContext(source,c);return c;});
 f.S.stocksAt=publication;f.S.stocksVersion='a'.repeat(64);
 Object.assign(f.S.stocks[0],patch);
 f.engine.reviewSnapshotFields=row=>probeRequire('../src/core/recommendation-evidence-review').reviewQuoteSnapshotFields(row,now);
 return f;
}
async function inspect(patch={},edit=null){
 const evidence={};
 for(const key of ['pre','buzhang']){
  const f=fresh(patch),s=f.S,c=f.engine;
  if(edit)c.em.fetchBoardStocks=async()=>{edit(f);return [f.board];};
  if(key==='pre')await c.scanPreBreakout(true);
  else await c.computeBuZhang();
  evidence[key]=s[key].items.length;
 }
 return evidence;
}

(async()=>{
 const keys=['pre','buzhang'];
 const allowed=[{},{receivedAt:publication},{firstKnownAt:publication},{quality:{knownAt:publication}},
  {validUntil:now},{mktcap:200e8,mktCap:200e8},{mktcap:500e8,mktCap:500e8}];
 for(const patch of allowed)assert.deepEqual(await inspect(patch),{pre:1,buzhang:1});
 const probes={};
 for(const key of ['firstKnownAt','receivedAt','availableAt','capturedAt','knownAt','recordedAt','revisedAt','retrievedAt','quoteAvailableAt'])
  probes[key]={[key]:publication+1};
 for(const branch of ['quality','feed'])for(const key of ['firstKnownAt','availableAt','receivedAt','revisedAt'])
  probes[branch+'.'+key]={[branch]:{[key]:publication+1}};
 Object.assign(probes,{tradeStatus:{tradeStatus:'suspended'},halted:{tradeStatus:'halted'},isST:{isST:true},
    suspended:{suspended:true},withdrawn:{withdrawn:true},invalidated:{invalidated:true},nontradable:{tradable:false},
    revoked:{revoked:true},blocked:{blocked:true},blacklisted:{blacklisted:true},riskBlocked:{riskBlocked:true},
    explicitVeto:{quoteScreeningVeto:true},expired:{expiresAt:now-1}});
 const leaked={pre:[],buzhang:[]};
 for(const [label,probe] of Object.entries(probes)){
  const result=await inspect(probe);
  for(const key of keys)if(result[key])leaked[key].push(label);
 }
 const mutations={lateWithdrawal:f=>f.S.stocks[0].withdrawn=true,
   replacement:f=>f.S.stocks[0]={...f.S.stocks[0],revoked:true},
   duplicate:f=>f.S.stocks.push({...f.S.stocks[0],price:12})};
 for(const [label,mutate] of Object.entries(mutations)){
  const result=await inspect({},mutate);
  for(const key of keys)if(result[key])leaked[key].push(label);
 }
 const counts=Object.fromEntries(keys.map(k=>[k,leaked[k].length]));
 console.log(JSON.stringify({isolated:true,controlsPerPool:allowed.length,
   negativePerPool:Object.keys(probes).length+Object.keys(mutations).length,counts,leaked}));
 if(counts.pre||counts.buzhang)process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1;});
