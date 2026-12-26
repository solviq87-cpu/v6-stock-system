const fs=require('node:fs'),path=require('node:path'),root=process.cwd()
const {makeScenario,read,at}=require(root+'/tests/helpers/fayo-forward-fixture.cjs')
const {inspectLearningRuntime}=require(root+'/src/core/learning-runtime-preflight')
const out=[]
;(async()=>{
 for(const [key,field,value] of [
 ['factorsFile','simulated',true],['factorsFile','synthetic',true],['factorsFile','feed.simulated',true],['factorsFile','feed.source','simulated'],['factorsFile','rows.0.synthetic',true],['factorsFile','rows.0.feed.synthetic',true],['factorsFile','rows.0.feed.simulated',true],['factorsFile','rows.0.factorEvidence.sectorHeatScore.synthetic',true],
 ['picksFile','simulated',true],['picksFile','synthetic',true],['picksFile','items.0.simulated',true],['picksFile','items.0.synthetic',true],
 ['historyFile','synthetic',true],['historyFile','stocks.0.bars.44.synthetic',true]
 ]){
 const s=makeScenario({base:__dirname,root})
 try{
  const {now}=s.prepare(0),file=s.cycle[key],input=read(file),parts=field.split('.'),prop=parts.pop()
  parts.reduce((a,k)=>a[k],input)[prop]=value;fs.writeFileSync(file,JSON.stringify(input))
  const r=await s.apply(now)
  const result={key,field,value,status:r.status,entry:r.forward60?.status,captures:s.captures().length,observed:s.archives().length}
  if(r.forward60?.status==='recorded'){
   const event=await s.apply(s.prepare(60).now)
   const report=await inspectLearningRuntime({now:at(s.days[60]),env:{V6_FACTOR_AGENT_CONFIG_FILE:s.file,V6_FACTOR_AGENT_DIR:s.config.outputDir}})
   result.end={status:event.status,recorded:report.forward60?.status,observed:report.forward60?.observed}
  }
  out.push(result)
 }finally{s.cleanup()}
 }
 console.log(JSON.stringify(out,null,2))
})().catch(e=>{console.error(e.stack);process.exitCode=1})
