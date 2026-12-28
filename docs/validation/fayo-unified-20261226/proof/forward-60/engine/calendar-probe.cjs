'use strict';
const {makeScenario,steps,read}=require('./scenario.cjs')
const fs=require('node:fs'),assert=require('node:assert/strict')
async function probe(mode,{root=process.cwd(),keep=false}={}){
 const s=makeScenario({root}),runs=[]
 try{
  for(const k of steps){
   const omit=mode==='missing-open'&&k>=59?['2027-01-04']:mode==='sparse'?s.days.filter((_,x)=>x<k&&!steps.includes(x)):[]
   const {now,history,day}=s.prepare(k,{omit})
   if(mode==='holiday'&&k>=59){
    for(const stock of history.stocks){
     const i=stock.bars.findIndex(b=>b.date==='2026-12-31')
     assert.ok(i>=0);assert.equal(stock.bars[i+1].date,'2027-01-04')
     stock.bars.splice(i+1,0,{...stock.bars[i],date:'2027-01-01'})
    }
    fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history))
   }
   if(mode==='declared-simulated'){
    history.simulated=true
    fs.writeFileSync(s.cycle.historyFile,JSON.stringify(history))
   }
   const preview=s.preview(now),result=await s.apply(now)
   const state=s.state(),report=state?.report
   runs.push({k,day,preview:preview.status,status:result.status,declaredSessionsSinceT:history.stocks[0].bars.length-45,
    revision:state?.revision??null,reportAsOf:report?.asOf??null,signal:report?.records[0]?.symbol,
    h60:report?.records[0]?.windows.find(w=>w.tradingDays===60)??null,
    countObserved60:report?.groups[0]?.windows.find(w=>w.tradingDays===60)?.observedCount??null,
    canTrade:result.canTrade,prospectiveCertified:report?.prospectiveCertified??null,events:s.events().length,
    captures:s.captures().length,archives:s.archives().length})
   if(result.status!=='research-cycle-completed-not-certified')break
  }
  return {mode,runs,artifactDirectory:keep?require('node:path').basename(s.dir):null}
 }finally{if(!keep)s.cleanup()}
}
module.exports={probe}
if(require.main===module)(async()=>{
 const results=[]
 for(const m of ['holiday','missing-open','sparse','declared-simulated'])results.push(await probe(m,{keep:process.argv.includes('--keep')&&m==='holiday'}))
 console.log(JSON.stringify({type:'isolated-synthetic-test-only',expected60:'2027-02-17',results},null,2))
})().catch(e=>{console.error(e.stack);process.exitCode=1})
