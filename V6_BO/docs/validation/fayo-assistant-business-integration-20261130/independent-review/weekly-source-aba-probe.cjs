'use strict';
// Read-only application audit. All writes are isolated temporary source fixtures.
// Usage: node weekly-source-aba-probe.cjs /absolute/path/to/V6_BO
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const codeRoot=path.resolve(process.argv[2]||'/workspace/scratch/d1231d228727/fayo-integrated/V6_BO');
const {createAssistantWeeklySource}=require(path.join(codeRoot,'src/server/assistant-weekly-source'));
const {createTradingCalendar}=require(path.join(codeRoot,'src/core/trading-calendar'));
const hash=value=>crypto.createHash('sha256').update(value).digest('hex');
const at=Date.parse('2026-11-29T21:00:00+08:00');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'weekly-source-aba-review-'));fs.chmodSync(root,0o700);
const file=path.join(root,'research.json');
const state={scope:'live',revision:1,schemaVersion:1,researchOnly:true,canTrade:false,canNotify:false,
  ...Object.fromEntries(['market','marketHistory','checks','plans','trades','explanations','candidates','versions','notes','bars','corrections','checkins'].map(k=>[k,[]]))};
state.notes=[{id:'original-review-1',date:'2026-11-27',period:'day',kind:'brief',sampleSetFilter:'research',qualityFilter:'standard',
  createdAt:'2026-11-27T08:00:00.000Z',text:'# 日复盘\n\n## 盘面与指数\n\n- A 原始档案。'}];
const bytes=s=>JSON.stringify({digest:hash(JSON.stringify(s)),state:s});
const a=bytes(state),other=structuredClone(state);other.revision=2;
other.notes[0].text='# 日复盘\n\n## 盘面与指数\n\n- B 中途替换资料。';const b=bytes(other);
fs.writeFileSync(file,a,{mode:0o600});
const sessions=[];
for(let d=new Date('2026-11-23T00:00:00Z');d.toISOString().slice(0,10)<='2026-12-06';d.setUTCDate(d.getUTCDate()+1))
  sessions.push({date:d.toISOString().slice(0,10),open:![0,6].includes(d.getUTCDay())});
const calendar=createTradingCalendar({schemaVersion:1,exchange:'SSE',source:'isolated-contract-calendar',
  from:'2026-11-23',to:'2026-12-06',sessions});
const nativeOpen=fs.openSync,nativeClose=fs.closeSync;
let firstFd=null,flipped=false,calendarReads=0;
const replace=raw=>{const tmp=path.join(root,'replacement');fs.writeFileSync(tmp,raw,{mode:0o600});fs.renameSync(tmp,file);};
fs.openSync=function(p,...args){const fd=nativeOpen.call(this,p,...args);if(p===file&&firstFd===null&&!flipped)firstFd=fd;return fd;};
fs.closeSync=function(fd){const result=nativeClose.call(this,fd);if(fd===firstFd&&!flipped){flipped=true;replace(b);}return result;};
(async()=>{
  try{
    const source=createAssistantWeeklySource({root,now:()=>at,
      readCalendar:()=>{if(++calendarReads===2)replace(a);return calendar;}});
    const result=await source.capture(at);
    fs.openSync=nativeOpen;fs.closeSync=nativeClose;
    console.log(JSON.stringify({status:result.status,returnedRevision:result.revision,
      retainedCurrentRevision:JSON.parse(fs.readFileSync(file,'utf8')).state.revision,
      projectedLines:result.weekly?.entries.map(x=>x.line),
      recheckAccepted:source.recheck(result.evidenceId,at,result.weekly),
      currentBytesEqualOriginalA:fs.readFileSync(file,'utf8')===a,
      usedOnlyIsolatedFixture:true,realGateway:false}));
  }finally{
    fs.openSync=nativeOpen;fs.closeSync=nativeClose;fs.rmSync(root,{recursive:true,force:true});
  }
})().catch(error=>{console.error(error.message);process.exitCode=1;});
