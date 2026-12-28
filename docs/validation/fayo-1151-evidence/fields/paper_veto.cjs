#!/usr/bin/env node
'use strict';
// #168 STATE01 / SYS06 / C03. Exercise only the repository's temporary,
// isolated paper ledger. No transport, real credentials or trading accounts.
// The same symbol and provider publish a new explicit rejection. A second,
// otherwise identical run also places the old row in lastPx first.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),req=require('node:module').createRequire(file);
const suite=fs.readFileSync(path.resolve('tests/paper-coherent-row.test.js'),'utf8'),end=suite.indexOf("\ntest('");
assert.ok(end>0);
const {harness,section,wire,now}=Function('require','__dirname','process',suite.slice(0,end)+
 '\nreturn {harness,section,wire,now}')(req,path.resolve('tests'),{env:{}});
const code='600000',stamp=now-250,prior=wire();
function check(patch,layout,{same=false,newer=false,older=false}={}){
 const callbacks=[];
 const time=older?prior.quoteAt-1:same?prior.quoteAt:stamp;
 try{
  const x=harness({after:f=>callbacks.push(f)},{stocks:layout==='late'?[]:[prior]});
  const c=x.c,declared=wire({quoteAt:time,receivedAt:now-100,...patch});
  if(layout==='cached')c.ingestPx([prior]);
  if(layout==='stocks')c.S.stocks=[prior,declared];
  else c.ingestPx([declared]);
  if(layout==='retry'||layout==='late')c.ingestPx([prior]);
  if(newer)c.ingestPx([wire({quoteAt:stamp+1,receivedAt:now-50})]);
  const row=c.paperAuthorityQuotes()[code];
  const marks=c.paperPrices(),before=fs.readFileSync(x.file);
  const fresh=c.paperPxFresh(code);
  x.buy();
  const count=x.app.read().account.events.length;
  if(!count)assert.deepEqual(fs.readFileSync(x.file),before);
  assert.equal(x.notices.length,count);assert.equal(x.failures.length,0);
  return {available:!!row,mark:marks.has(code),fresh:fresh>0,bought:count>0};
 }finally{callbacks.forEach(f=>f());}
}

const vetoes={suspended:{suspended:true},halt:{halt:true},tradable:{tradable:false},withdrawn:{withdrawn:true},
 revoked:{revoked:true},expired:{expired:true},superseded:{superseded:true},invalidated:{invalidated:true},
 retracted:{retracted:true},status:{status:'withdrawn'},'quality.withdrawn':{quality:{withdrawn:true}},
 'feed.revoked':{feed:{revoked:true}},'quality.suspended':{quality:{suspended:true}}};
const layouts=['cached','stocks','mixed','retry','late'];
const misses={available:[],fresh:[],bought:[]};
let controls=0,n=0;
for(const layout of layouts){
 for(const [input,opts] of [[{revoked:true},{newer:true}],[{revoked:true},{older:true}],
      [{quoteSource:'sina',revoked:true},{}],[{receivedAt:now+1,revoked:true},{}],[{simulated:true,revoked:true},{}]]){
  const r=check(input,layout,opts);
  assert.ok(r.available&&r.fresh&&r.bought,'control '+layout+' '+JSON.stringify({input,opts}));
  controls++;
 }
 for(const [key,decl] of Object.entries(vetoes)){
  for(const same of [true,false]){
   const r=check(decl,layout,{same});
   n++;
   for(const k of Object.keys(misses))if(r[k])misses[k].push([layout,key,same?'same':'later'].join('/'));
  }
 }
}
const counts=Object.fromEntries(Object.entries(misses).map(([k,v])=>[k,v.length]));
console.log(JSON.stringify({isolated:true,controls,negative:n,counts,misses}));
if(Object.values(counts).some(n=>n>0))process.exitCode=1;
