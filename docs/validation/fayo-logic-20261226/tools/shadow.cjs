'use strict';
// Load only the existing local research fixture. No publisher and no live state.
const fs=require('fs'),path=require('path'),file=path.resolve('tests/shadow-rollback-executor.test.js'),req=require('module').createRequire(file);
const src=fs.readFileSync(file,'utf8');
const setup=new Function('require','__dirname',src.slice(0,src.indexOf("test('the strict review"))+'\nreturn setup;')(req,path.dirname(file));
const R=req('../src/core/shadow-rollback-executor');
let misses=0;
for(const mode of ['receipt-dir-blocked','normal','stale']){
 const cleanup=[],x=setup({after:fn=>cleanup.push(fn)});
 try{
  if(mode==='receipt-dir-blocked')fs.writeFileSync(x.receiptRoot,'storage fixture');
  if(mode==='stale')x.args.expectedRevision--;
  const before=x.r.activeProfile().id;let error=null,receipt=null;
  try{receipt=R.executeShadowRollback(x.args)}catch(e){error=e.code||'rejected'}
  const after=x.r.activeProfile().id,revision=x.r.status().revision;
  const ok=mode==='normal'?after==='baseline'&&receipt.status==='shadow-rollback-applied':!!error&&before===after&&revision===x.expectedRevision;
  console.log(JSON.stringify({mode,before,after,revision,prior:x.expectedRevision,error,status:receipt?.status,ok}));if(!ok)misses++;
 }finally{for(const f of cleanup)f()}
}
process.exitCode=Number(misses>0);
