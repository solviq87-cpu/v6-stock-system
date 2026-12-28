const fs=require('node:fs'),path=require('node:path'),root=process.cwd()
const {makeScenario,read,at}=require(root+'/tests/helpers/fayo-forward-fixture.cjs')
const {inspectLearningRuntime}=require(root+'/src/core/learning-runtime-preflight')
const out=[]
const project=async(s,now)=>{
 const r=await inspectLearningRuntime({now,env:{V6_FACTOR_AGENT_CONFIG_FILE:s.file,V6_FACTOR_AGENT_DIR:s.config.outputDir}})
 return {overall:r.overall,current:r.current,reported:r.forward60}
}
;(async()=>{
 for(const mode of ['duplicate-content','duplicate-name','missing-second','missing-current','missing-first','reordered'] ){
  const s=makeScenario({base:__dirname,root})
  try{
   for(const i of [0,1,5])await s.apply(s.prepare(i).now)
   const [a,b,c]=s.archives().map(n=>path.join(s.archivesDir,n))
   if(mode==='duplicate-content')fs.copyFileSync(a,b)
   if(mode==='duplicate-name')fs.renameSync(b,b.replace('2026-11-17','2026-11-16'))
   if(mode==='missing-second')fs.unlinkSync(b)
   if(mode==='missing-first')fs.unlinkSync(a)
   if(mode==='missing-current')fs.unlinkSync(s.currentFile)
   if(mode==='reordered'){const f=fs.readFileSync(a);fs.copyFileSync(b,a);fs.writeFileSync(b,f)}
   const before=await project(s,at(s.days[5])+1)
   const end=s.prepare(60)
   let next
   try{next=await s.apply(end.now)}catch(e){next={status:e.message}}
   out.push({mode,before,next:next.status,result:await project(s,end.now)})
  }finally{s.cleanup()}
 }
 console.log(JSON.stringify(out,null,2))
})().catch(e=>{console.error(e.stack);process.exitCode=1})
