#!/usr/bin/env node
'use strict';
// #168 STATE01. Drive one temporary candidate row from screening to
// the actual consumer branches. Nothing binds a network port or sends.
// Reuse the isolated setup from the companion publication check. Its
// assertions remain separate. This exercise follows a failed and a restored
// observation through a repeated invocation of the same live branches.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(path.resolve('../docs/validation/fayo-1151-evidence/fields/governance_publication.cjs'),'utf8');
function part(first,last){
 const lo=source.indexOf(first),hi=source.indexOf(last,lo);
 assert.ok(lo>=0&&hi>lo,first);
 return source.slice(lo,hi);
}
const factory=Function('require',part("const fs=require(","(async()=>{")+
 '\nreturn async function build(t,delay){\n const admitted=true;\n'+
 part(' const rules=await load(',' const results=[];')+
 part('   const pub=producers.setup(','   const rows=[row]')+
 part('   const sender=req(','   const branch=section(')+
 `
   vm.runInContext(section('const MOD_DAY_CAP = {','function pushGovStat()')+
     governance.fn(governance.source,'modDayRelease'),c);
   const branch=section('  const prev = S.prevPoolCodes;','  const trend = [];')+'\\n'+
    section('  const prevT = S.prevTrendCodes;','  S.trendRej = trendRej;')+'\\n'+
    section('  return finishWithheld();','  } finally { factors.end();strategies.end(); }');
   const processRows=vm.runInContext('(function(picked,trend){\\n'+branch+'\\n})',c);
   const service=()=>createPaperApplicationService({file:x.file,clock:()=>now,calendar:{isOpen:d=>d===day}});
   const review=()=>dailyReview({...pub.cfg,day,now:now+1000,save:false}).producerReview;
   const snapshot=q=>({...row,...c.reviewSnapshotFields(q)});
   const screenRows=rows=>screen.selectResearchPicks({trading:true,pool:rows,poolDay:day},{now});
   const learn=()=>JSON.parse(fs.readFileSync(stats)).signals;
   const publish=rows=>pub.publish(rows,{strategyVersion:c.productionSignalVersion(),ruleFingerprint:manifest.fingerprint});
   const evidence=id=>J.readEvidence(g.dir,{date:day,code,id}).records[0]?.evidence;
   const refused=()=>req('./src/core/pool-notice-evidence').read(g.dir,{date:day,code});
   return {refused,c,x,pub,stats,now,code,day,source,row,wire,rule:manifest.fingerprint,decisions,notices,
    processRows,service,review,snapshot,screenRows,learn,publish,evidence,journal:g.dir};
 }`)(require);
const plain=v=>JSON.parse(JSON.stringify(v));
const req=require('node:module').createRequire(path.resolve('server.js'));
async function using(delay,run){
 const clean=[];
 try{return await run(await factory({after:f=>clean.push(f)},delay));}
 finally{for(const release of clean)release();}
}
async function main(){
 const results=[];
 for(const kind of ['pool','trend','pair','mixed'])for(const failAt of (['pair','mixed'].includes(kind)?[0,1,2]:[0,1])){
  await using(false,async h=>{
   const {c,row,wire,now,day,x}=h;
   const second={...row,code:'000001',name:'隔离候选乙'},trendRow={...second,trendScore:90,ma5:9.8,flags:['趋势复核']};
   const selected=kind==='pair'?[row,second]:kind==='trend'?[]:[row];
   const trend=kind==='mixed'||kind==='trend'?[trendRow]:[];
   const expected=selected.length+trend.length;
   const save=c.saveLearn;let writes=0;
   c.saveLearn=()=>++writes===failAt?false:save();
   c.ingestPx([wire({quoteAt:now-50,receivedAt:now-10,canNotify:true})]);
   c.S.candidatePool=selected;
   const snapshots=[];
   for(let attempt=0;attempt<3;attempt++){
    if(selected.length){
     await h.publish(selected);
     await c.followSystemPicks(selected,day);
    }
    let error=false;
    try{await h.processRows(selected,trend);}
    catch(e){if(!/信号样本保存失败/.test(e.message))throw e;error=true;}
    const samples=fs.existsSync(h.stats)?h.learn():[];
    assert.deepEqual(samples,plain(c.S.learn.signals));
    const book=h.service().read();
    assert.equal(book.account.events.length,selected.length?1:0);
    if(selected.length){
     const link=book.account.events[0].fillEvidence.candidateReceipt;
     assert.ok(h.review().rows.some(r=>r.signalId===link.signalId&&r.firstFreezeHash===link.freezeHash));
    }
    const references=h.notices.flatMap(n=>n.send.signalRefs??[]);
    for(const ref of references){
     const original=req('./src/core/production-signal-journal').readEvidence(h.journal,{date:day,code:ref.code,id:ref.signalId});
     assert.equal(original.total,1);
    }
    const used=c.modDayStat().used;
    snapshots.push({error,samples:samples.length,offers:references.length,reserved:c.PUSH_GOV.total,
     pool:used.pool??0,trend:used.trend??0,unique:new Set(references.map(r=>r.type+'|'+r.code)).size,
     duplicateRejection:h.decisions.some(v=>v.decision.reason==='SAME_TYPE_RESERVED')});
   }
   const [first,again,last]=snapshots;
   const restored=last.samples===expected&&last.offers===expected&&last.unique===expected&&
    last.reserved===expected&&last.pool===Number(selected.length>0)&&last.trend===Number(trend.length>0);
   const released=first.offers===first.reserved&&(first.offers>0||(!first.pool&&!first.trend));
   const stable=JSON.stringify(again)===JSON.stringify(last);
   assert.ok(writes>=Math.max(1,failAt));
   results.push({kind,failAt,restored,released,stable,first,last});
  });
 }
 console.log(JSON.stringify({controlled:true,dispatch:false,results}));
 assert.ok(results.every(x=>x.released&&x.stable&&x.restored),'unprepared batch retained reservations or failed to recover');
}
main().catch(e=>{console.error(e.name,e.message?.slice(0,105),e.stack?.split('\n').filter(r=>r.includes(__filename)));process.exitCode=1;});
