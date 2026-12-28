'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
// Do not let a checkout's financial outage decide the healthy-source control.
const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../diag_snapshot'),'utf8');
function isolated(financials){
 const ctx={module:{},__dirname:'.',require:name=>name==='fs'?{existsSync:()=>financials!==undefined,
  readFileSync:()=>JSON.stringify({time:'unrelated-refresh',items:{financials}})}:require(name)};
 vm.runInNewContext(source,ctx);
 return ctx.module.exports.buildSelfCheck;
}
const buildSelfCheck=isolated();
test('diag 自检任一分节失败或数据源缺失时 ok=false，不恒绿',()=>{
 assert.equal(buildSelfCheck(null).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>{throw Error('x')},dayGuardStats:()=>({})}).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>{throw Error('y')}}).ok,false);
 assert.equal(buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>({})}).ok,true);
});
test('financial diagnostics never borrow the enclosing refresh clock or lose zero and stale flags',()=>{
 function snapshot(financials){
  return isolated(financials)({backoffStats:()=>({}),dayGuardStats:()=>({})});
 }
 const receipt=Date.parse('2026-12-15T10:00:00+08:00');
 const s=snapshot({total:0,receivedAt:receipt,stale:true,updated:'2026-12-14',source:'eastmoney'});
 assert.equal(s.financial.total,0);assert.equal(s.financial.stale,true);
 assert.equal(s.financial.receivedAt,receipt);assert.equal(s.financial.updated,'2026-12-14');
 assert.equal(snapshot({}).financial.updated,null);
 for(const total of [null,'',false,-1,0.1])assert.equal(snapshot({total}).financial.total,null);
 assert.equal(snapshot({receivedAt:Date.now()+60000}).financial.receivedAt,null);
 const failed=snapshot({error:'sensitive'});assert.equal(failed.ok,false);assert(!JSON.stringify(failed).includes('sensitive'));
});

test('shared diagnostics keep guard counts but do not expose correction rows or exception text',()=>{
 const at=Date.now()-10,secret='private-probe-value';
 const local={dropped:0,rebuilt:2,appended:1,unverified:4,noSnap:5,adjMismatch:3,lastAt:at,
  lastRebuilt:[secret],lastDropped:[secret],lastAppended:[secret],debug:secret};
 const check=buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>local});
 assert.equal(check.ok,true);
 for(const key of ['rebuilt','appended','dropped','unverified','noSnap','adjMismatch','lastAt'])
  assert.equal(check.dayGuard[key],local[key]);
 assert(!JSON.stringify(check).includes(secret));assert.equal(local.lastRebuilt[0],secret);
 for(const unavailable of [()=>{throw Error(secret)},()=>({error:secret})]){
  const x=buildSelfCheck({backoffStats:unavailable,dayGuardStats:unavailable});
  assert.equal(x.ok,false);assert(!JSON.stringify(x).includes(secret));
 }
 const partial=buildSelfCheck({backoffStats:()=>({}),dayGuardStats:()=>({rebuilt:'0',appended:-1,dropped:2.5,lastAt:0})});
 for(const field of ['dropped','rebuilt','appended','noSnap','lastAt'])assert.equal(partial.dayGuard[field],null);
});
