#!/usr/bin/env node
'use strict';
// #168 STATE01 SYS06 C03. Exercise original buy, sell, frozen entry and
// authoritative staging with the repository’s isolated paper-account fixture.
// No outbound calls or real identity. Only counts leave the temporary root.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const file=path.resolve('server.js'),req=require('node:module').createRequire(file);
const suite=fs.readFileSync(path.resolve('tests/paper-coherent-row.test.js'),'utf8'),end=suite.indexOf("\ntest('");
assert.ok(end>0);
const {harness,section,wire,now}=Function('require','__dirname','process',suite.slice(0,end)+
 '\nreturn {harness,section,wire,now}')(req,path.resolve('tests'),{env:{}});
const code='600000',day='2026-11-06',id='plan-a1234567-a123-4abc-9adc-123456789abc';
const {createPaperApplicationService}=req('./src/core/paper-application-service');
const {createPlanEntryBinding}=req('./src/core/paper-plan-entry-binding');
function run(action,source,ms) {
 const callbacks=[],open=fs.openSync,sync=fs.fsyncSync;
 let clock=now,fdSnapshot=null,delayed=false;
 try {
  const x=harness({after:f=>callbacks.push(f)},{holdings:action==='sell',stocks:[]});
  const before=fs.readFileSync(x.file),make=()=>createPaperApplicationService({file:x.file,clock:()=>clock,calendar:{isOpen:d=>d===day}});
  const c=x.c;
  c.Date=class extends Date {constructor(...args){super(...(args.length?args:[clock]));}static now(){return clock;}};
  c._paperAuthority.pool=make();
  c.ingestPx([wire(source==='plan'||source==='candidate'?{}:{[source]:now+5})]);
  const quote=c.paperAuthorityQuotes()[code];
  assert.ok(quote&&quote.canTrade===true);
  if(source!=='plan'&&source!=='candidate')assert.equal(quote.validUntil,now+5);
  const binding=action==='plan'?createPlanEntryBinding({plan:{id,code,intendedDate:day,decisionId:'a'.repeat(64)},
    card:{code,day,decisionId:'b'.repeat(64)},book:x.app.read(),quote,now,validUntil:source==='plan'?now+5:now+100}):null;
  fs.openSync=(target,...args)=>{
   const fd=open(target,...args);
   if(typeof target==='string'&&path.dirname(target)===path.dirname(x.file)&&
      path.basename(target).startsWith('.'+path.basename(x.file)+'.')&&target.endsWith('.tmp'))fdSnapshot=fd;
   return fd;
  };
  fs.fsyncSync=fd=>{
   const result=sync(fd);
   if(!delayed&&fd===fdSnapshot){delayed=true;clock+=ms;}
   return result;
  };
  if(action==='sell')c.paperSell('pool',code,10,'test sell');
  else c.paperBuy('pool',[wire(source==='candidate'?{validUntil:now+5}:{})],new Map([[code,10]]),
    ()=>binding?'作战台计划['+id+'] '+code+' · 原账户风控':'test buy',binding);
  assert.ok(delayed,'must reach final fsync');
  const restart=make().read(),events=restart.account.events.length;
  assert.equal(restart.legacy.trades.length,events);
  assert.equal(c.PAPER.pool.cash,restart.account.cash);
  assert.equal(c.PAPER.pool.trades.length,events);
  assert.equal(x.notices.length,events,'only accepted executions may trigger local stub');
  assert.equal(before.equals(fs.readFileSync(x.file)),!events);
  assert.deepEqual(fs.readdirSync(path.dirname(x.file)).filter(f=>f.endsWith('.tmp')||f.startsWith('.legacy-stage-')),[]);
  return events;
 } finally {fs.openSync=open;fs.fsyncSync=sync;for(const f of callbacks.reverse())f();}
}
const hits=[],valid=[];
for(const action of ['buy','sell','plan'])for(const source of ['expiresAt','validUntil',...(action==='plan'?['plan']:action==='buy'?['candidate']:[])]){
 const key=action+'/'+source;
 assert.equal(run(action,source,5),1,key+' at exact boundary');
 valid.push(key);
 if(run(action,source,6))hits.push(key);
}
console.log(JSON.stringify({isolated:true,controls:valid.length,negative:valid.length,hits}));
assert.deepEqual(hits,[]);
