#!/usr/bin/env node
'use strict';
// Companion to the installed scheduler. This process only requests a local
// evidence mirror. It has no account, provider, delivery or service controls.
const fs=require('node:fs'),path=require('node:path');
const timers=require('node:timers/promises');
const {aShareCalendarDate}=require('../src/core/a-share-calendar');
const {createTradingCalendar}=require('../src/core/trading-calendar');
const {tradeDay}=require('../src/core/settled-calendar');
const {readBoundedJson,readBoundedJsonEvidence}=require('../src/core/bounded-evidence-json');
const {directory}=require('../src/server/personal-evidence');
const {permitted}=require('../src/selection/market-intake');
const {digest}=require('../src/selection/checkpoint');
const {readRoster,verifiedBoardCoverage}=require('../src/selection/ranked-roster');
const {summarize}=require('./personal-opening-metrics.cjs');
const local={localOnly:true,rejectPublic:true};
const privateFile={...local,requireMode600:true};
const clock=(day,t)=>Date.parse(day+'T'+t+'+08:00');
const milestones=['09:15:00','09:25:20','09:30:00','09:40:00','09:45:00'];
function argumentsOf(args){
 const flags=args.filter(x=>x.startsWith('--root='));
 const ops=args.filter(x=>['--observe','--summary','--preflight'].includes(x));
 if(ops.length!==1||flags.length>1||ops.length+flags.length!==args.length)throw Error('参数无效');
 const raw=flags.length?flags[0].slice(7):process.cwd();
 if(!path.isAbsolute(raw))throw Error('工作目录必须是绝对路径');
 const root=path.resolve(raw);
 if(!fs.lstatSync(root).isDirectory()||root!==fs.realpathSync(root)||
   root.split(path.sep).some(p=>['www','public','htdocs'].includes(p.toLowerCase())))throw Error('私有目录不符');
 return {op:ops[0].slice(2),root};
}
function calendar(root,day){
 try{
  const file=process.env.V6_TRADING_CALENDAR_FILE||path.join(root,'config','research-calendar-'+day.slice(0,4)+'.json');
  const c=createTradingCalendar(readBoundedJson(file,{...local,maxBytes:4*1024*1024}));
  if(c.isOpen(day)!==tradeDay(day))return 'unknown';
  return c.isOpen(day)?'open':'closed';
 }catch{return 'unknown';}
}
function check(root,day){
 const now=Date.now();
 if(day!==aShareCalendarDate(now))throw Error('观察期间发生跨日');
 let indexSource='unknown',source='unknown',dataDirectory=false,privateDirectory=false;
 try{
  const catalog=readBoundedJson(path.join(root,'config','data-source-catalog.json'),{...local,maxBytes:256*1024});
  indexSource=permitted(catalog,'tencent')?'enabled-private-research':'not-permitted';
  source=permitted(catalog)?'enabled-private-research':'not-permitted';
 }catch{ /* Missing policy cannot enable a collector. */ }
 try{
  const data=path.join(root,'data'),st=fs.lstatSync(data);
  dataDirectory=st.isDirectory()&&data===fs.realpathSync(data)&&!(st.mode&0o022);
  if(dataDirectory)privateDirectory=!!directory(root,day);
 }catch(e){if(e.code!=='ENOENT')throw e;}
 const roster=dataDirectory?readRoster(path.join(root,'data','exchange-roster'),day,{privateOnly:true}):null;
 return {day,checkedAt:new Date(now+28800000).toISOString().replace('Z','+08:00'),
  calendar:calendar(root,day),source,indexSource,readOnlyMarket:process.env.V6_LOCAL_READONLY_MARKET==='1',
  rosterCount:verifiedBoardCoverage(roster,now)?roster.names.size:null,
  dataDirectory,privateDirectory,ownerInstance:null};
}
function windowOf(dir,day,now){
 const value=readBoundedJson(path.join(dir,'window.json'),{...privateFile,maxBytes:1024});
 if(!Number.isSafeInteger(value?.from)||value.from<clock(day,'09:10:00')||
    value.from>now||value.to!==clock(day,'09:45:00')||value.from>=value.to)throw Error('观察窗口不匹配');
 return value;
}
function begin(root,info){
 const {day}=info;
 const from=Date.now(),to=clock(day,'09:45:00');
 if(from<clock(day,'09:10:00')||from>=to||info.calendar!=='open'||!info.dataDirectory||info.readOnlyMarket)return false;
 const dir=directory(root,day,true);
 // An overlapping observer can reuse the original window, but cannot
 // truncate it, replace it, extend it, or claim evidence from an earlier time.
 try{
  fs.writeFileSync(path.join(dir,'window.json'),JSON.stringify({from,to}),{mode:0o600,flag:'wx'});
 }catch(e){if(e.code!=='EEXIST')throw e;}
 windowOf(dir,day,Date.now());
 return true;
}
function replay(root,info){
 const {day}=info,now=Date.now(),records=[];
 let indexRecords=0,validIndexBatches=0;
 if(info.privateDirectory){
  const dir=directory(root,day);
  const names=fs.readdirSync(dir).filter(n=>n!=='window.json'&&!(n.startsWith('.')&&n.endsWith('.tmp')));
  if(names.length>6000)throw Error('取证文件数量异常');
  const bounds=names.length||fs.existsSync(path.join(dir,'window.json'))?windowOf(dir,day,now):null;
  let bytes=0;
  for(const name of names){
   const m=/^(\d{13})-([a-f0-9]{64})\.json$/.exec(name);
   if(!m)throw Error('凭证文件名无效');
   const {raw,data}=readBoundedJsonEvidence(path.join(dir,name),{...privateFile,maxBytes:6*1024*1024});
   bytes+=raw.length;
   if(bytes>256*1024*1024)throw Error('凭证体积超出核查范围');
   const at=data?.type==='scan'?data.completedAt:data?.sample?.receivedAt;
   if(!['scan','focus','base','index'].includes(data?.type)||at!==Number(m[1])||
      at<bounds.from||at>bounds.to||at>now||digest(data)!==m[2]||!raw.equals(Buffer.from(JSON.stringify(data))))
    throw Error('原件日期、时间或摘要不符');
   if(data.type==='index'){
    indexRecords++;
    if(require('../src/core/session-index-quote').indices(data.sample,day,at))validIndexBatches++;
   }
   else records.push(data);
  }
 }
 const metrics=summarize(records,day,now);
 const layers=[metrics.auction,metrics.continuous,metrics.focus].filter(Boolean);
 const status=layers.some(r=>r.usableObservations>0)?
  '有同日行情观察，正式信号与送达须另行核实':'未实测到可用行情，主实例或合规供数尚未核实';
 return {status,indexRecords,validIndexBatches,metrics};
}
function write(value){process.stdout.write(JSON.stringify(value)+'\n');}
async function main(args,emit=write){
 const {op,root}=argumentsOf(args),day=aShareCalendarDate(Date.now());
 const initial=check(root,day);
 if(op==='preflight')return emit({op,...initial,status:'只读检查，未实测行情或飞书送达'});
 if(op==='summary')return emit({op,...initial,...replay(root,initial)});
 const observing=begin(root,initial);
 const start=Date.now();
 if(!observing&&(initial.calendar!=='open'||start<clock(day,'09:10:00')||start>=clock(day,'09:45:00')))return emit({op,...initial,status:'未实测，当前不满足北京时间 09:10 至 09:45 的本地观察条件'});
 const report=checkpoint=>{
  const info=check(root,day);
  emit({op,checkpoint,observing,...info,...replay(root,info)});
 };
 const started=Date.now();
 report('start');
 for(const target of milestones){
  const due=clock(day,target);
  if(due<=started)continue;
  while(Date.now()<due)await timers.setTimeout(Math.min(60000,due-Date.now()));
  report(target);
 }
}
if(require.main===module)main(process.argv.slice(2)).catch(()=>{
 console.error('开盘复核未完成。请检查操作参数、私有目录、原件权限与摘要。');
 process.exitCode=1;
});
module.exports={main};
