'use strict';
// Read stored public observations through the existing job. No selection
// price, simulated trade, or retroactive signal is supplied to the window.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),assert=require('node:assert/strict');
const {readObservedStock}=require('../src/core/stock-observation-store');
const {buildWorkspaceDecision}=require('../src/core/research-workspace-decision');
const {reviewStored}=require('../src/core/research-workspace');
const {readEvents}=require('../src/core/research-workspace-store');
const {reviewOriginalPriceWindow}=require('../src/core/daily-pick-review');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
async function verify(observationRoot){
 const {reviewWindowText}=await import('../public/nova/daily-pick-review.mjs');
 const evidence=[];
 for(const symbol of fs.readdirSync(observationRoot).filter(s=>/^\d{6}$/.test(s)).sort()){
  const workspaceRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-close-observation-'));
  try{
   const asOf=Date.now(),priceType='unadjusted';
   const providers=['tencent','eastmoney','sina'].filter(provider=>
    readObservedStock(observationRoot,symbol,{provider,priceBasis:priceType,asOf}).stock);
   assert.equal(providers.length,1);
   const [provider]=providers;
   if(provider==='sina'){
    const r=readObservedStock(observationRoot,symbol,{provider,priceBasis:priceType,asOf});
    const observationHash=r.observations.at(-1).observationHash;
    const decision=buildWorkspaceDecision({stock:r.stock,asOf,observation:{observationHash}},{},{publicHistory:true});
    assert.equal(decision.provider,provider);
    evidence.push({symbol,provider,observationHash,bars:decision.bars.length,
     declarations:decision.bars.filter(b=>typeof b.corporateAction==='boolean').length,
     scope:'public-research-only',states:{}});
    continue;
   }
   const run=await reviewStored({symbol,provider,requestId:'origin_'+symbol},{workspaceRoot,observationRoot});
   assert.equal(run.ok,true,symbol);
   const events=readEvents(workspaceRoot),record=events.find(e=>e.hash===run.runId);
   const {bars,observationHash,priceBasis}=record.data;
   assert.equal(priceBasis,'unadjusted');
   assert.equal(record.data.symbol,symbol);
   assert.equal(record.data.provider,provider);
   const now=Date.now(),target=bars.at(-1).date,calendar=readResearchCalendar({asOf:now,symbol});
   assert.equal(calendar.status,'available');
   const dates=calendar.tradeDates.filter(d=>d<=target);
   assert.equal(dates.at(-1),target);
   const identity={code:symbol,source:provider,priceBasis};
   const states={};
   for(const days of [1,3,5,10,20]){
    const sessions=dates.slice(-days);
    const w=reviewOriginalPriceWindow(identity,sessions,days,events,now);
    assert.equal(w.changePct,null);assert.equal(w.netReturn,null);
    assert.equal(w.touches??null,null);
    if(w.status==='corporate-action-unknown'){
     assert.equal(w.observationHash,observationHash);
     assert.deepEqual(w.corporateActionUnknownDates,sessions);
     const shown=reviewWindowText(identity,w);
     assert.ok(shown.includes('声明待核日 '+sessions.join('、')));
     assert.ok(!shown.includes('已回验'));
    }else assert.ok(['missing-bar','suspended-or-no-volume','volume-unknown'].includes(w.status),symbol+'/'+w.status);
    states[days]=w.status;
   }
   evidence.push({symbol,provider,target,observationHash,archiveHash:run.runId,bars:bars.length,
    declarations:bars.filter(b=>typeof b.corporateAction==='boolean').length,states});
  }finally{fs.rmSync(workspaceRoot,{recursive:true,force:true});}
 }
 return {scope:'historical original observation coverage only',live:false,performanceCertified:false,
  symbols:evidence.length,bars:evidence.reduce((n,e)=>n+e.bars,0),evidence};
}
verify(path.resolve(process.argv[2])).then(r=>console.log(JSON.stringify(r,null,2))).catch(e=>{console.error(e);process.exitCode=1;});
