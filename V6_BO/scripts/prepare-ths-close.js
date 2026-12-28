#!/usr/bin/env node
'use strict';
// Bounded offline supplement for *absent* reported files. Does not modify the
// live cache or fill a failed THS field from another provider.
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const {readBoundedJson}=require('../src/core/bounded-evidence-json');
const {localReviewContext}=require('../src/core/local-close-breadth');
const {readResearchCalendar}=require('../src/core/research-calendar-source');
const {assessDailyBarFinality}=require('../src/core/a-share-calendar');
const {withThsSessionClose}=require('../src/core/ths-close-history');
const {completedHistory}=require('./prepare-scan-history');
const limit={maxBytes:2*1024*1024,localOnly:true,rejectPublic:true,requireMode600:true};
async function prepare(directory,day,dest,codes,provider=require('../em')){
 const now=Date.now();
 if(!assessDailyBarFinality(day,{observedAt:now,now}).usable||!codes.length||codes.length>32||
    new Set(codes).size!==codes.length||codes.some(code=>!/^\d{6}$/.test(code)))throw Error('仅接受已收盘交易日及 1 至 32 个不重复证券');
 const state={marketClock:{trading:false},closeSession:{day,archiveOnlyRead:true}};
 const context=localReviewContext(state,directory);
 if(!context)throw Error('原收盘批次不可用');
 const quotes=new Map([...context.observations()].map(q=>[q.code,q]));
 if(!fs.existsSync(dest))fs.mkdirSync(dest,{mode:0o700});
 if(!fs.lstatSync(dest).isDirectory()||(fs.statSync(dest).mode&0o077)||path.resolve(dest)!==fs.realpathSync(dest)||
    path.resolve(dest).split(path.sep).some(x=>['www','htdocs','public','.kline_cache'].includes(x.toLowerCase())))
  throw Error('需要独立私有收盘目录');
 const report={day,retained:[],added:[],missing:[],paused:false},jobs=[];
 for(const code of codes){
  const q=quotes.get(code),file=path.join(dest,code+'.json');
  const days=readResearchCalendar({symbol:code,asOf:now}).tradeDates||[],index=days.indexOf(day);
  if(!q||index<=0)throw Error(code+' 无交易日历或原收盘报价');
  if(!fs.lstatSync(file,{throwIfNoEntry:false})){jobs.push({code,q,file,previous:days[index-1]});continue;}
  const data=readBoundedJson(file,limit);
  if(data.kind==='ths-close-input-v1'){
   if(data.code!==code||data.day!==day||!withThsSessionClose(data.history,data.head,q,day,now))throw Error('收盘凭据不符');
  }else if(!completedHistory(data,code,'ths',day,now))throw Error('日线归属或时点不符');
  report.retained.push(code);
 }
 let failures=0;
 for(const {code,q,file,previous} of jobs){
  let data;
  try{
   const history=await provider.fetchKlineThs(code,140);
   if(completedHistory(history,code,'ths',day))data=history;
   else if(completedHistory(history,code,'ths',previous)){
    const head=await provider.fetchThsCloseHead(code);
    if(withThsSessionClose(history,head,q,day))data={kind:'ths-close-input-v1',day,code,history,head};
   }
  }catch(error){
   if(error.code==='MARKET_RESTRICTED'||[401,403,429].includes(error.status)){report.paused=true;break;}
   if(!error.code)throw error;
  }
  if(!data){
   report.missing.push(code);
   if(++failures>=4){report.paused=true;break;}
  }else{
   failures=0;
   const tmp=path.join(dest,'.'+randomUUID()+'.partial');
   fs.writeFileSync(tmp,JSON.stringify(data),{flag:'wx',mode:0o600,flush:true});
   try{fs.linkSync(tmp,file);}finally{fs.unlinkSync(tmp);}
   report.added.push(code);
  }
 }
 return {...report,remaining:codes.length-report.retained.length-report.added.length};
}
module.exports={prepare};
if(require.main===module){
 const [dir,day,dest,...codes]=process.argv.slice(2);
 prepare(dir,day,dest,codes).then(r=>{console.log(r);if(r.remaining)process.exitCode=2;})
  .catch(e=>{console.error(e.message);process.exitCode=1;});
}
