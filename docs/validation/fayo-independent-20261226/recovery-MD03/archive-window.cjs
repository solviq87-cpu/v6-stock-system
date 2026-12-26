// Reopen two private copies of the SAME candidate archive tree and its genuine learningLoop diagnostics.
'use strict'
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict'),crypto=require('node:crypto')
const sha=cp.execFileSync('git',['rev-parse','HEAD']).toString().trim(),h=b=>crypto.createHash('sha256').update(b).digest('hex')
const moduleAt=n=>require(path.resolve('V6_BO/src/core',n))
const T=moduleAt('total-taskbook-closure-runtime.cjs'),root=process.cwd(),L=moduleAt('wb129-learning-ledger.cjs')
const input=T.learningLoop(root,T.marketFoundation(root),T.businessLoop(root)).dailyLearning.trialLedger.entries
const output={sha,at:new Date(),input:h(JSON.stringify(input)),count:input.length,exercise:'Replay of 114 actual diagnostic outputs in temporary native archive layout. Not a live trial registry. No consumer writes or production changes.',cases:[]}
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'rehearse-archive-'))
try{
 const dir=path.join(temp,'docs','validation')
 fs.cpSync('docs/validation',dir,{recursive:true,force:false,errorOnExist:true})
 const inspect=condition=>{
  const records=L.persistentRecords({root:temp})
  const r=L.buildLearningDailyLedger(temp)
  const last=r.dailyReports.at(-1)
  const currentNames=fs.readdirSync(dir,{recursive:true}).filter(k=>/\.json$/i.test(k))
  const observed=currentNames.filter(k=>/^([az]{3})-trial-/.test(k)).map(n=>h(fs.readFileSync(path.join(dir,n)))).sort()
  output.cases.push({condition,docs:currentNames.length,files:observed.length,inputs:h(JSON.stringify(observed)),scan:records.filesScanned,found:records.trialArchives.length,latest:last.trialBudget,history:L.queryLearningDailyHistory(r,{from:last.day,to:last.day}).rows?.at(-1)?.trialBudget,used:r.dailyReports.filter(x=>x.shadowTrial.consumedTrialThisDay).map(x=>x.day)})
 }
 inspect('source copy, no added receipts')
 const fn=i=>'-trial-'+String(i).padStart(3,'0')+'.json'
 input.forEach((v,i)=>fs.writeFileSync(path.join(dir,'zzz'+fn(i)),JSON.stringify(v),{flag:'wx',mode:0o600}))
 inspect('same generated reports, zzz-trial')
 input.forEach((_,i)=>fs.renameSync(path.join(dir,'zzz'+fn(i)),path.join(dir,'aaa'+fn(i))))
 inspect('same directory and bytes, aaa-trial')
 assert.equal(output.cases[1].inputs,output.cases[2].inputs)
}finally{fs.rmSync(temp,{recursive:true,force:true})}
console.log(JSON.stringify(output,null,1))
