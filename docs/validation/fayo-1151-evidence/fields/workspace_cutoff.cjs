'use strict';
// #168 EV15, C24, C40 and FN076. Synthetic research records only.
// From V6_BO: node ../docs/validation/fayo-1151-evidence/fields/workspace_cutoff.cjs
const assert=require('node:assert/strict'),path=require('node:path');
(function check(require){
const failures=[];
let controls=0,negative=0;
function funds(){
const {fixture}=require('./tests/helpers/research-workspace-fixtures');
const {buildWorkspaceDecision}=require('./src/core/research-workspace-decision');
const f=fixture(),days=f.stock.bars.slice(-3).map(b=>b.date),t=f.asOf;
const flow={symbol:f.stock.symbol,source:'eastmoney',unit:'CNY',fundsMethod:'vendor-order-size-estimate',
  retrievedAt:t,records:days.map(tradeDate=>({tradeDate,mainNetInflow:1e8,dailyResearchEligible:true}))};
function run(patch={},index=0){
 const v=structuredClone(flow);
 Object.assign(index>=0?v.records[index]:v,patch);
 const x=fixture();x.marketContext={funds:{stock:v}};
 return buildWorkspaceDecision(x).conditions.find(x=>x.id==='bazi:fund');
}

 const good=run();assert.equal(good.status,'pass');assert.ok(good.value>0);
 assert.equal(run({mainNetInflow:0}).status,'pass');
 assert.equal(run({firstKnownAt:t,withdrawn:false,complete:true}).status,'pass');
 controls+=3;
 const patches={
  futureFirst:{firstKnownAt:t+1},lateRevision:{revisedAt:t+1},lateCapture:{capturedAt:t+1},
  futureKnown:{knownAt:t+1},withdrawn:{withdrawn:true},revoked:{revoked:true},retracted:{retracted:true},
  invalidated:{invalidated:true},state:{status:'withdrawn'},conflict:{sourceConflict:true},
  partial:{status:'partial'},incomplete:{complete:false},unsettled:{final:false},
  feed:{feed:{knownAt:t+1}},quality:{quality:{source:'other'}},sourceReceipt:{sourceReceipt:{withdrawn:true}},
  unit:{currency:'USD'},owner:{symbol:'000001'}
 };
 for(const i of [0,1,2,-1]){
  for(const [key,patch] of Object.entries(patches)){
   const row=run(patch,i);negative++;
   if(row.status!=='unknown')failures.push(['fund',i,key,row.status]);
  }
 }
 for(let i=0;i<3;i++){
  const early=Date.parse(days[i]+'T14:59:59+08:00');
  const row=run({firstKnownAt:early},i);negative++;
  if(row.status!=='unknown')failures.push(['fund',i,'pre-close',row.status]);
 }
}
function prices(){
const fs=require('node:fs'),os=require('node:os');
const W=require('./src/core/research-workspace'),D=require('./src/core/research-workspace-decision');
const Replay=require('./src/core/research-interaction-workbench'),S=require('./src/core/research-workspace-store');
const {fixture,at,dates,event}=require('./tests/helpers/research-workspace-fixtures');
const {archivePriceValid,verifyArchiveView}=require('./public/nova/research-card-archive.mjs');
const symbol='600000',cutoff=at(70),date=dates[70];
function input(){
 const data=fixture();
 for(const b of data.stock.bars)Object.assign(b,{provider:'tencent',source:'tencent',priceBasis:'unadjusted'});
 return data;
}
const original=event({...D.buildWorkspaceDecision(input()),codeVersion:W.codeVersion()});
const root=fs.mkdtempSync(path.join(os.tmpdir(),'archive-input-'));
try{
S.appendEvent(root,'analysis',original.data,{now:cutoff,requestId:'original_price_proof_01'});
const view=W.workspaceView(root,{symbol,asOf:cutoff});
const query=new URLSearchParams({symbol,asOf:String(cutoff)});
const allowed=fn=>{try{return !!fn();}catch{return false;}};
function test(patch,owner=false){
 const i=input(),e=structuredClone(original),v=structuredClone(view);
 for(const root of [i.stock,e.data,v.selectedRun])Object.assign(owner?root:root.bars.at(-1),patch);
 const r=Replay.dailySeries([e],e,[dates[69],date],cutoff);
 return [allowed(()=>D.buildWorkspaceDecision(i)),allowed(()=>W.archiveReceipt(v,symbol)),!!r.rows[1].close,allowed(()=>verifyArchiveView(v,query))].map(x=>+x).join('');
}

 for(const owner of [false,true]){
  for(const patch of [{},{partial:false,withdrawn:false},{status:'available'},{capturedAt:cutoff,revisedAt:cutoff},
                       {quality:{status:'available',withdrawn:false}},{frequency:'1d'}]){
   assert.equal(test(patch,owner),'1111');controls++;
  }
  const patches={
   owner:{quality:{code:'000001'}},provider:{feed:{provider:'eastmoney'}},mode:{frequency:'5m'},
   revoked:{quality:{revoked:true}},withdrawn:{withdrawn:true},feedStatus:{feedStatus:'withdrawn'},
   first:{firstKnownAt:cutoff+1},capture:{capturedAt:cutoff+1},revision:{revisedAt:cutoff+1},
   partial:{partial:true},partialStatus:{status:'partial'},invalid:{status:'invalid'},
   incomplete:{status:'incomplete'},feed:{feed:{status:'partial'}},quality:{feed:{quality:{status:'partial'}}}
  };
  for(const [key,patch] of Object.entries(patches)){
   const value=test(patch,owner);negative++;
   if(value!=='0000')failures.push([owner?'run':'bar',key,value]);
  }
 }
 assert.deepEqual(S.readEvents(root).map(x=>x.kind),['analysis']);
 }finally{fs.rmSync(root,{recursive:true,force:true});}
}
funds();prices();
console.log(JSON.stringify({controls,negative,affected:failures.length,
 bits:['build','receipt','daily-close','page'],failures}));
assert.equal(failures.length,0);
})(require('node:module').createRequire(path.resolve('server.js')));
