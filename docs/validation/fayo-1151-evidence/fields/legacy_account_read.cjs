#!/usr/bin/env node
'use strict';
// #168 FN043 ACT15 STATE01. Read original writer's temporary test accounts
// under the new reader without mutating an old receipt or repricing it.
// Pass the archived V6_BO tree as argument 1. No production account paths.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {createPaperApplicationService}=require('node:module').createRequire(path.resolve('server.js'))('./src/core/paper-application-service');
const old=path.resolve(process.argv[2]||'');
assert.notEqual(old,process.cwd());
function fixture(name,helpers){
 const file=path.join(old,'tests',name+'.test.js'),source=fs.readFileSync(file,'utf8'),end=source.indexOf("\ntest('");
 assert.ok(end>0);
 return Function('require',source.slice(0,end)+'\nreturn {'+helpers+'}')(require('node:module').createRequire(file));
}
const clean=[],t={after:f=>clean.push(f)},clock=()=>Date.parse('2026-11-06T02:00:00Z');
const app=x=>createPaperApplicationService({file:x.file,clock,calendar:{isOpen:()=>true}});
let reads=0,retries=0;
function readback(x,snapshot,retry){
 const prior=fs.readFileSync(x.file),a=app(x);
 assert.deepEqual(a.read(),snapshot);
 assert.deepEqual(app(x).read(),snapshot);
 reads++;
 if(retry){assert.deepEqual(retry(a),snapshot);retries++;}
 assert.ok(fs.readFileSync(x.file).equals(prior));
}
try{
 const manual=fixture('paper-application-service','setup');
 for(const source of ['imported','simulated'])for(const mode of ['plain','exact','expired','revoked']){
  const x=manual.setup(t),q={...x.quote(),source};
  if(mode==='exact')q.validUntil=q.timestamp;
  if(mode==='expired')q.validUntil=q.timestamp-1;
  if(mode==='revoked')q.quality={revoked:true};
  x.app.submit(x.order);const written=x.app.fill('buy1','f1',q);
  readback(x,written,a=>a.fill('buy1','f1',q));
  assert.equal(app(x).cancel('buy1','cleanup').orders.buy1.state.terminal,true);
 }
 const rights=fixture('corporate-settlements','setup,event,now');
 for(const patch of [{},{validUntil:rights.now},{withdrawn:true},{firstKnownAt:rights.now+1}]){
  const x=rights.setup(t),e=rights.event(patch),rev=x.app.read().revision;
  const written=x.app.settle(e,rev);
  readback(x,written,a=>a.settle(e,rev));
  assert.throws(()=>app(x).settle({...e,eventId:'renamed'},written.revision),/已记账|重复/);
  assert.deepEqual(app(x).read(),written);
 }
 const automatic=fixture('automatic-paper-commit-quote-time','setup');
 for(const side of ['buy','sell'])for(const mode of ['plain','exact','expired']){
  const x=automatic.setup(t,{side}),q=x.quote(15000);
  if(mode!=='plain')q.validUntil=x.now()-(mode==='expired'?1:0);
  const written=x.save(q);
  readback(x,written);
  assert.deepEqual(app(x).legacy(),written.legacy);
 }
 console.log(JSON.stringify({isolated:true,oldAccounts:reads,idempotentRetries:retries,bytesPreserved:true}));
}finally{for(const f of clean.reverse())f();}
