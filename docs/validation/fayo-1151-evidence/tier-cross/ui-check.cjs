'use strict';
// Reuse the unmodified minimal DOM fixture, original rendering routes and
// original shortlineResult fixture. Standalone offline timer controls only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||process.cwd());
const fixture=fs.readFileSync(path.resolve(root,'tests/fayo-simple-picks.test.js'),'utf8');
const domStart=fixture.indexOf('class El {'),domEnd=fixture.indexOf("test('system picks refresh");
assert.ok(domStart>0&&domEnd>domStart);
const {dom,text,find,context,tick}=new Function(fixture.slice(domStart,domEnd)+';return {dom,text,find,context,tick};')();
const shortFile=path.join(root,'tests/shortline-close.test.js'),short=fs.readFileSync(shortFile,'utf8');
const batchStart=short.indexOf('function originalBatch('),batchEnd=short.indexOf("test('shortline isolates");
assert.ok(batchStart>0&&batchEnd>batchStart);
const originalBatch=new Function('require','day',short.slice(batchStart,batchEnd)+';return originalBatch;')(require('node:module').createRequire(shortFile),'2026-12-18');
async function run(){
 const {renderAllOpportunities,renderOpportunities}=await import(path.resolve(root,'public/nova/market.js'));
 const {at,read}=originalBatch(1),shortline=read(),until=at+599000;
 // Original card (1s old at publication), held through >15s to 600s exactly.
 const auction={asOf:at,stockSnapshotAt:at-400,stockSnapshotVersion:'b'.repeat(64),board:'all',
  baseResearchUntil:until,count:1,totalScanned:1,items:[{code:'600010',name:'离线竞价甲',price:10,quoteAt:at-1000,canTrade:false,canNotify:false}]};
 const intraday={...auction,baseResearchUntil:undefined,momentumScope:{validUntil:until},items:[{...auction.items[0],code:'600020',name:'离线动量乙'}]};
 const wash={...auction,items:[{...auction.items[0],code:'600030',name:'离线洗盘丙'}]};
 const held={code:'600040',name:'独立常驻丁'};
 let now=until,seq=0;
 const clock=Date.now,later=global.setTimeout,clear=global.clearTimeout;
 const timers=new Map();
 const advance=t=>{
  now=t;
  for(const [id,{when,fn}] of [...timers])if(timers.has(id)&&when<=now){timers.delete(id);fn();}
 };
 const calls=[];
 const control=[];
 try{
  Date.now=()=>now;
  global.setTimeout=(fn,ms)=>{timers.set(++seq,{when:now+ms,fn});return seq;};
  global.clearTimeout=id=>timers.delete(id);
  for(const sub of ['auction','all']){
   now=until;
   dom();const ctx=context({trading:true,dashboard:{rows:[held]}});
   const targets={'/api/auction-resonance':auction,'/api/intraday-strong':intraday,'/api/wash-trend':wash,'/api/shortline':shortline};
   ctx.api=async url=>{calls.push(url);return targets[url.split('?')[0]]||{items:[]};};
   const view=sub==='all'?renderAllOpportunities(ctx):renderOpportunities({sub},ctx);await tick();
   const readPanel=()=>{
    const t=text(view);
    return {auction:t.includes('离线竞价甲'),intraday:t.includes('离线动量乙'),wash:t.includes('离线洗盘丙'),
      shortline:t.includes('sample'),other:t.includes('独立常驻丁'),expired:t.includes('初筛已过期'),
      count:t.match(/已汇总 [0-9]+ 只候选/)?.[0],calls:calls.length,now};
   };
   const initial=readPanel();
   advance(until+1);await tick();const expired=readPanel();
   const ok=initial.auction&&!expired.auction&&initial.calls===expired.calls&&
    (sub==='all'?initial.intraday&&initial.wash&&initial.shortline&&!expired.intraday&&!expired.wash&&!expired.shortline&&expired.other:expired.expired);
   console.log(JSON.stringify({sub,initial,expired,ok}));
   if(!ok&&(!initial.auction||sub==='all'&&!initial.shortline))console.log(text(view).slice(0,500));
   control.push(ok);
   ctx.controller.abort();
  }
  console.log(JSON.stringify({control,offline:true,calls}));
  assert.ok(control.every(Boolean));
 }finally{Date.now=clock;global.setTimeout=later;global.clearTimeout=clear;}
}
run().catch(e=>{console.error(e.stack);process.exitCode=1;});
