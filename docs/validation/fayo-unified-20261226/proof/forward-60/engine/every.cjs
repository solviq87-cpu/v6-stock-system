'use strict';
const {makeScenario}=require(process.cwd()+'/tests/helpers/fayo-forward-fixture.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
async function run(){
 const s=makeScenario(),result={started:new Date(),simulated:true,realForwardDays:0,daily:[]};
 const start=performance.now();
 try{
  for(let k=0;k<=60;k++){
   const {day,now}=s.prepare(k),t=performance.now();
   const r=await s.apply(now),p=r.forward60;
   assert.equal(r.status,'research-cycle-completed-not-certified');
   assert.equal(p.status,'recorded');assert.equal(p.recorded,k);
   assert.equal(p.missing,0);assert.equal(p.observed,k===60?6:0);
   assert.equal(p.eligibleForPromotion,false);assert.equal(p.autoPromotion,false);assert.equal(p.canTrade,false);
   assert.equal(r.productionWeightsChanged,false);
   result.daily.push({day,k,milliseconds:Math.round(performance.now()-t),shadow:r.shadowStatus,
    recorded:p.recorded,observed:p.observed,source:r.eventFingerprint});
   if(k%10===0)console.log(k,r.status,r.shadowStatus);
  }
  result.elapsedMs=Math.round(performance.now()-start);
  result.final=(await s.status(s.prepare(60).now));
  result.events=s.events().length;result.captures=s.captures().length;result.archives=s.archives().length;
  result.ended=new Date();
  assert.equal(result.captures,1);assert.equal(result.archives,61);
  assert.equal(result.final.productionWeightsChanged,false);
  fs.writeFileSync(path.join(__dirname,'every.json'),JSON.stringify(result,null,2)+'\n');
 }finally{s.cleanup();}
}
run().catch(e=>{console.error(e);process.exitCode=1});
