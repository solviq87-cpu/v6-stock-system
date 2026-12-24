'use strict';
const fs=require('node:fs');

function validDate(day){
  return typeof day==='string'&&/^\d{4}-\d\d-\d\d$/.test(day)&&new Date(day+'T00:00:00Z').toJSON()?.slice(0,10)===day;
}

function recentCloseDays(latest,previousDay){
  const days=[];
  let day=latest;
  while(days.length<5&&validDate(day)){
    days.push(day);
    const prior=previousDay(day);
    if(!prior||prior>=day)break;
    day=prior;
  }
  return days;
}

// Read the names only. The owning reader validates the file contents on selection.
function archivedDays(directories,latest,isTradingDay){
  const result=new Set();
  for(const dir of directories){
    let entries;
    try{entries=fs.readdirSync(dir,{withFileTypes:true});}catch{continue;}
    for(const entry of entries){
      if(!entry.isFile()||!entry.name.endsWith('.json'))continue;
      const day=entry.name.slice(0,-5);
      if(validDate(day)&&day<=latest&&isTradingDay(day))result.add(day);
    }
  }
  return [...result].sort().reverse().slice(0,120);
}

// A dated rejection is evidence, not an empty response eligible for substitution.
function poolDenials(value,day){
 if(!value||value.day!==day)return null;
 const flags=['sealed','broken','previousSealed','archiveUnavailable'];
 const result={day,...Object.fromEntries(flags.map(k=>[k,value[k]===true]))};
 return flags.some(k=>result[k])?result:null;
}
function applyPoolDenials(report,day,readCore,previous){
 const fromReport=poolDenials(report?.poolRejections,day),live=poolDenials(readCore.denials?.(day,previous),day);
 if(!live&&!fromReport)return report;
 const denied={day,...Object.fromEntries(['sealed','broken','previousSealed','archiveUnavailable'].map(k=>[k,Boolean(live?.[k]||fromReport?.[k])]))};
 const sealed=denied.sealed||denied.archiveUnavailable,broken=denied.broken||denied.archiveUnavailable;
 return {...report,day,poolRejections:denied,
  ...(sealed?{sealed:null}:{}),...(broken?{broken:null}:{}),
  ...(sealed||denied.previousSealed?{promotion:null}:{}),
  ...(sealed||broken?{sealRate:null,poolPair:{compatible:false,basis:'source-rejected-or-archive-unavailable',quoteTimeVerified:false,canTrade:false}}:{})};
}
function hasCloseEvidence(report,day){
  if(!report||report.day!==day)return false;
  return Boolean(poolDenials(report.poolRejections,day))||[report.sealed,report.broken].some(p=>p?.tradeDate===day&&p.complete)||
    Number.isSafeInteger(report.down)||Number.isFinite(report.marketTurnover)||Number.isFinite(report.northTurnover)||
    report.thsBrief?.day===day||Boolean(report.reasons?.length||report.seats?.length);
}

function retainedClose(day,readCore,readStudy,previous){
  if(!validDate(day))return null;
  const report=applyPoolDenials(readCore.retained(day),day,readCore,previous),extra=readStudy.peek(day);
  const core=hasCloseEvidence(report,day)?report:null,study=extra?.day===day?extra:null;
  return core||study?{...core,day,dabanke:study}:null;
}

async function selectedClose({day,latest,recent,previousDay,seatsReady,readCore,readStudy,serveAfterMs,maxWaitMs}){
  if(!validDate(day)||!latest||day>latest)return null;
  const archived=day<latest;
  const prior=previousDay(day);
  const retained=retainedClose(day,readCore,readStudy,prior);
  if(archived&&!recent.includes(day))return retained;
  const core=hasCloseEvidence(retained,day)?retained:null;
  let report=core,extra=retained?.dabanke||null,signalReceipt;
  const available=new Promise(resolve=>{signalReceipt=resolve;});
  const compose=()=>{
    const checked=applyPoolDenials(report,day,readCore,prior);
    return checked||extra?{...checked,day,dabanke:extra}:null;
  };
  if(compose())signalReceipt();
  const completed=Promise.allSettled([
    (async()=>{
      const fresh=archived&&core?.sealed?.complete&&core.retryAfterMs===null?core:await readCore(day,prior,{seatsReady});
      if(hasCloseEvidence(fresh,day)){report=fresh;signalReceipt();}
    })(),
    (async()=>{
      const fresh=await readStudy.refresh(day);
      if(fresh?.day===day){extra=fresh;signalReceipt();}
    })()
  ]).then(compose);
  if(!Number.isFinite(serveAfterMs))return completed;
  // A slow supplier must not keep an already received same-day report off screen.
  let timer,deadline;
  const grace=new Promise(resolve=>{timer=setTimeout(resolve,serveAfterMs);});
  try{
    const candidates=[completed,Promise.all([grace,available]).then(()=>({...compose(),refreshPending:true}))];
    // A cold miss must not stall the HTTP read. Existing supplier jobs stay
    // single-flight and can populate the next read. Null means unavailable.
    if(Number.isFinite(maxWaitMs))candidates.push(new Promise(resolve=>{
      deadline=setTimeout(()=>resolve(null),Math.max(maxWaitMs,serveAfterMs));
    }));
    return await Promise.race(candidates);
  }finally{clearTimeout(timer);clearTimeout(deadline);}

}
module.exports={validDate,recentCloseDays,archivedDays,retainedClose,selectedClose};
