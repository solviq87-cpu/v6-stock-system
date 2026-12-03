'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||path.join(__dirname,'../../..')),mode=process.argv[3]||'fixed';
assert.ok(['baseline','fixed'].includes(mode));
const {freezeBoard,dailyReview,frozenRevision}=require(path.join(root,'V6_BO/src/core/daily-pick-review.js'));
const {createDailyPickRuntime}=require(path.join(root,'V6_BO/src/server/daily-pick-runtime.js'));
(async()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-control-audit-'));
 try{
  const day='2026-11-20',at=Date.parse(day+'T10:10:00+08:00'),authorize=()=>true;
  const snapshot={authority:'fayo-decision-center',schemaVersion:1,day,calculatedAt:at,sessionOpen:true,ruleVersion:'original-audit-rule',
   scan:{status:'finished',validQuotes:1,examined:1},weather:{status:'green',canConsider:true},reasons:[],cards:[],reviewControls:[{
    code:'600000',role:'blocked',reason:'隔离复现同一原因',score:60,price:9.5,priceBasis:'unadjusted',quoteAt:at-500,receivedAt:at-200,source:'tencent'
   }]};
  const p=path.join(dir,'picks'),a=freezeBoard(p,snapshot,{now:at,authorize});
  const changed={...snapshot,calculatedAt:at+1000,reviewControls:[{...snapshot.reviewControls[0],price:9.6,score:61,quoteAt:at+500,receivedAt:at+800}]};
  const b=freezeBoard(p,changed,{now:at+1000,authorize});
  const x=dailyReview({root:p,workspaceRoot:path.join(dir,'workspace'),day,now:at+2000});
  assert.equal(a.hash===b.hash,mode==='baseline');assert.equal(x.rows[0].price,9.5);
  const revised=frozenRevision({root:p,day,code:'600000',revision:b.hash,now:at+2000});
  assert.equal(revised.price,mode==='baseline'?9.5:9.6);
  let clock=at,attempts=0,jobs=0;
  const due={symbol:'600000',provider:'tencent'};
  const rt=createDailyPickRuntime({enabled:()=>true,session:()=>({openDay:false,minute:1000}),now:()=>clock,options:()=>({}),job:async()=>{jobs++;return {ok:true,result:{day,needed:[due]}};},collect:async()=>{attempts++;return {ok:false,code:'WORKSPACE_BUSY'};}});
  await rt.tick();clock+=60000;await rt.tick();assert.equal(jobs,2);assert.equal(attempts,mode==='baseline'?1:2);
  const before=attempts;clock+=6*3600000;await rt.tick();assert.equal(attempts,mode==='baseline'?2:3);
  console.log(JSON.stringify({sha:require('node:child_process').execFileSync('git',['-C',root,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),synthetic:true,mode,controls:{inputPrices:[9.5,9.6],inputScores:[60,61],hashes:[a.hash,b.hash],retainedVersions:x.rows[0].versions.length,retainedPrice:x.rows[0].price,revisedFrozenPrice:revised.price},historyDispatch:{firstResult:'WORKSPACE_BUSY',jobsAt60s:2,launchesAt60s:before,launchesAfter6h:attempts}},null,2));
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1});
