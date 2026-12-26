'use strict';
// Offline engineering fixture only. "imported" is the existing file contract;
// the provider, dataset and input purpose explicitly identify synthetic data.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const crypto=require('node:crypto')
const hash=bytes=>crypto.createHash('sha256').update(bytes).digest('hex')
const at=(day,time='16:04:00')=>Date.parse(day+'T'+time+'+08:00')
const read=file=>JSON.parse(fs.readFileSync(file,'utf8'))
const write=(file,value)=>fs.writeFileSync(file,JSON.stringify(value),{mode:0o600})
const codes=['600001','600002','600003','000001','000002','000003']
const T='2026-11-16',steps=[0,1,5,59,60]
const withNames=(dir,re)=>fs.existsSync(dir)?fs.readdirSync(dir).filter(n=>re.test(n)).sort():[]
function fixture(marketDay,dates){
 const end=dates.indexOf(marketDay)
 assert.ok(end>=31)
 return {schemaVersion:1,source:'imported',provider:'unit-synthetic-sys46',datasetId:'synthetic-ohlcv-engineering-only',
  purpose:'isolated test only; no real market observations',priceBasis:'unadjusted',asOf:marketDay,observedAt:at(marketDay,'16:03:00'),
  stocks:codes.map((symbol,j)=>({symbol,corporateActions:[],bars:dates.slice(0,end+1).map((date,i)=>{
   const cents=1000+200*j+i*((j%3)+1)
   return {date,open:(cents-1)/100,high:(cents+8)/100,low:(cents-8)/100,close:cents/100,volume:20000+i*25+j,
    priceBasis:'unadjusted',suspended:false}
  })}))}
}
function declarations(){
 const stamp=at(T,'15:00:00'),provider='unit-synthetic-sys46-factors'
 const evidence=code=>({code,source:provider,timestamp:stamp})
 const picks={asOf:at(T,'16:01:15'),board:'all',totalScanned:codes.length,count:codes.length,
   items:codes.map(code=>({code,hit:[{id:1,text:'synthetic SYS46 unit fixture'}],hitIds:[1]}))}
 const factors={schemaVersion:1,feed:{source:'imported',provider,datasetId:'synthetic-sys46-factors-only'},asOf:at(T,'16:01:00'),
  rows:codes.map((code,j)=>({code,feed:{source:provider,timestamp:stamp},sectorHeatScore:25+j*10,leaderStrengthScore:80-j*7,
   industryCode:j<3?'SW_A':'SW_B',industryEvidence:{...evidence(code),classificationVersion:'unit-synthetic-1'},
   factorEvidence:{sectorHeatScore:evidence(code),leaderStrengthScore:evidence(code)}}))}
 return {picks,factors}
}
const fingerprintDir=dir=>hash(JSON.stringify(fs.readdirSync(dir,{recursive:true}).sort().map(n=>{
 const file=path.join(dir,n),st=fs.lstatSync(file)
 return [n,st.mode,st.ino,st.size,st.mtimeMs,st.isFile()?hash(fs.readFileSync(file)):null]
})))
function makeScenario({root=process.cwd(),base=require('node:os').tmpdir()}={}){
 root=path.resolve(root)
 if(fs.existsSync(path.join(root,'V6_BO/scripts/factor-research-agent.js')))root=path.join(root,'V6_BO')
 const {main}=require(path.join(root,'scripts/factor-research-agent.js'))
 const {readResearchCalendar}=require(path.join(root,'src/core/research-calendar-source.js'))
 function research(day,symbol){
  const c=readResearchCalendar({asOf:at(day),symbol})
  assert.equal(c.status,'available',c.reason)
  return c
 }
 // The supplemental 2027 schedule is used by the test driver to choose future
 // clocks. Each actual input contains only the available history through that day.
 const tail=research('2027-02-28',codes[0])
 assert.deepEqual(tail.tradeDates,research('2027-02-28',codes.at(-1)).tradeDates)
 const i=tail.tradeDates.indexOf(T);assert.ok(i>44)
 const days=tail.tradeDates.slice(i,i+61)
 const dir=fs.mkdtempSync(path.join(path.resolve(base),'synthetic-'))
 const cycle={schemaVersion:1,mode:'v6-factor-daily-research-cycle',researchOnly:true,canTrade:false}
 for(const key of ['historyFile','picksFile','factorsFile','marketFile','captureDir','trackingDir','manifestFile','neutralDir','modelDir'])
  cycle[key]=path.join(dir,key+(key.endsWith('File')?'.json':''))
 const config={schemaVersion:1,mode:'v6-factor-research-agent',researchOnly:true,canTrade:false,cycle,outputDir:path.join(dir,'agent')}
 const {picks,factors}=declarations(),file=path.join(dir,'settings.json')
 write(file,config);write(cycle.picksFile,picks);write(cycle.factorsFile,factors)
 function prepare(k,{omit=[]}={}){
  const day=days[k],now=at(day)
  const calendar=research(day,codes[0])
  assert.deepEqual(calendar.tradeDates,research(day,codes.at(-1)).tradeDates)
  const dates=calendar.tradeDates.slice(i-44,calendar.tradeDates.indexOf(day)+1)
  assert.deepEqual(dates,tail.tradeDates.slice(i-44,i+k+1))
  const history=fixture(day,dates.filter(date=>!omit.includes(date)))
  write(cycle.historyFile,history)
  return {k,day,now,calendar:calendar.metadata,history}
 }
 const currentFile=path.join(cycle.trackingDir,T,'current.json')
 const archivesDir=path.join(cycle.trackingDir,T,'forward-tracking-history')
 const receiptFile=path.join(cycle.captureDir,'receipt-'+T+'.json')
 const events=()=>withNames(config.outputDir,/^event-.*\.json$/)
 const captures=()=>withNames(cycle.captureDir,/^receipt-.*\.json$/)
 const archives=()=>withNames(archivesDir,/\.json$/)
 const state=()=>fs.existsSync(currentFile)?read(currentFile):null
 const apply=now=>main(['once',file,'--apply'],{now})
 const preview=now=>main(['once',file],{now})
 const status=now=>main(['status',file],{now})
 const cleanup=()=>fs.rmSync(dir,{recursive:true,force:true})
 prepare(0)
 return {dir,root,main,file,config,cycle,days,prepare,apply,preview,status,events,captures,archives,state,currentFile,archivesDir,receiptFile,cleanup}
}
module.exports={makeScenario,at,read,hash,fingerprintDir,steps,codes,T}
