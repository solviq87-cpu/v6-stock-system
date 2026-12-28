#!/usr/bin/env node
'use strict';
// #168 POOL20 FD243/244/251/252: exercise existing isolated 80-session
// fixture, original scanner and HTTP handlers, never any supplier or push.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=path.resolve('tests/fayo-1151-wash-receipt.test.js'),src=fs.readFileSync(script,'utf8');
const check=src.indexOf("\ntest('"),helpers=src.indexOf("function request(x,method="),next=src.indexOf("\ntest('",helpers);
assert.ok(check>0&&helpers>check&&next>helpers);
const {setup,stock,second,initialTime,day,request,serverRequire}=Function('require','__dirname',src.slice(0,check)+src.slice(helpers,next)+
 '\nreturn {setup,stock,second,initialTime,day,request,serverRequire};')(require('node:module').createRequire(script),path.dirname(script));
const at=initialTime;

(async()=>{
 const {poolReportedCount}=await import(require('node:url').pathToFileURL(path.resolve('public/nova/pool-receipt.mjs')));
 const selected=(v,code='600001')=>v?.items?.some(row=>row.code===code);
 const count=v=>poolReportedCount(v,'wash',{day,state:'live'});
 const positive=[{}, {firstKnownAt:at-100}, {quoteAt:at-18000}, {quality:{firstKnownAt:at-100}}];
 let controls=0;
 for(const patch of positive){
  const x=setup({stocks:[stock(patch),second()]});
  const d=await request(x,'POST',2),read=await request(x,'GET',2);
  assert.equal(d.count,2);assert.equal(read.count,2);assert.equal(count(read),2);
  assert.equal(x.calls.push.length,0);controls++;
 }
 const deadlines=[{validUntil:at+5},{expiresAt:at+5},{quality:{validUntil:at+5}},
    {feed:{expiresAt:at+5}},{validUntil:at+100,quality:{expiresAt:at+5}}];
 const hits={post:[],read:[],visible:[]};
 function inspect(label,d,stage){
  if(selected(d)||d?.count===2)hits[stage].push(label);
  if(stage==='read'&&d?.items?.length&&count(d)===2)hits.visible.push(label);
 }
 let tests=0;
 for(const [i,patch] of deadlines.entries()){
  const x=setup({stocks:[stock(patch),second()]});
  const first=await request(x,'POST',2);
  assert.equal(first.count,2);
  x.advance(5);
  const edge=await request(x,'GET',2);
  assert.equal(count(edge),2);controls++;
  x.advance(1);
  inspect('expired-'+i,await request(x,'GET',2),'read');tests++;
  assert.equal(x.calls.push.length,0);
  const y=setup({stocks:[stock(patch),second()]}),read=y.context.klineFlowOf;
  y.context.klineFlowOf=async code=>{if(y.now()===at)y.advance(6);return read(code);};
  const late=await request(y,'POST',2);
  assert.ok(y.now()>at+5);
  inspect('during-'+i,late,'post');
  inspect('during-'+i,await request(y,'GET',2),'read');tests++;
  assert.equal(y.calls.push.length,0);
 }
 const vetoes={isST:{isST:true},suspended:{suspended:true},halted:{tradeStatus:'halted'},
  suspend:{tradeStatus:'suspended'},halt:{halt:true},nontradable:{tradable:false},
  confirmedVeto:{quoteScreeningVeto:true},revoked:{revoked:true},blacklisted:{blacklisted:true},risk:{riskBlocked:true}};
 for(const [name,p] of Object.entries(vetoes)){
  const x=setup({stocks:[stock(p),second()]});
  const d=await request(x,'POST',2),read=await request(x,'GET',2);
  assert.ok(selected(d,'600002')&&selected(read,'600002'),'unaffected '+name);
  inspect(name,d,'post');inspect(name,read,'read');tests++;
  assert.equal(x.calls.push.length,0);
 }
 const counts=Object.fromEntries(Object.entries(hits).map(([k,v])=>[k,v.length]));
 console.log(JSON.stringify({isolated:true,controls,negative:tests,counts,hits}));
 if(Object.values(counts).some(n=>n>0))process.exitCode=1;
})().catch(error=>{console.error(error);process.exitCode=1;});
