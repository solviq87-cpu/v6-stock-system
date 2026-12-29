'use strict';

const fs=require('node:fs');
const path=require('node:path');
const {privateRoot}=require('../core/research-workspace-store');
const {createSessionMinutes}=require('./drawer-session-minutes');
const {createShortlineQuoteFallback,checkReference}=require('./shortline-quote-fallback');
const {normalizeDay}=require('../core/limit-reason-evidence');
const {assessDailyBarFinality}=require('../core/a-share-calendar');
const {minuteEnd,saveMinuteBars,readTurnoverSession}=require('./shortline-minute-archive');

// Only complete, single-receipt sessions belong in the public chart cache.
// Keep native bars: derived periods can be rebuilt without another download.
function completePacket(rows,code,day,period,reference){
 if(!['1m','5m'].includes(period)||rows.length!==(period==='1m'?240:48))return null;
 const {source:src,knownAt:receivedAt,rawHash,secid}=rows[0];
 if(!['V6/sina','V6/tencent','V6/eastmoney'].includes(src)||!/^[a-f0-9]{64}$/.test(rawHash)||
    secid!==(code.startsWith('6')?'1.':'0.')+code||
    rows.some(r=>r.source!==src||r.period!==period||r.knownAt!==receivedAt||r.rawHash!==rawHash||
      r.secid!==secid||r.volumeUnit!=='shares'||r.priceBasis!=='unadjusted'))return null;
 checkReference(reference,{code,secid},day,rows,receivedAt,src==='V6/sina');
 return {bars:rows,period,receivedAt,src,secid};
}

// Read-only view of the same public minutes used by shortline research. Never
// read a private workbook, start a research capture, or touch holdings on GET.
function createDrawerMinutes({reader=createShortlineQuoteFallback(),clock=Date.now,session,referenceOf,archiveRoot,intraday}={}){
 const cache=new Map();let active=0,epoch=0,lastClock=null;
 function sample(){
  let n;try{n=clock();}catch{n=null;}
  const valid=Number.isSafeInteger(n)&&n>0&&Number.isFinite(new Date(n+28800000).getTime());
  if(!valid||lastClock!==null&&n<lastClock){cache.clear();epoch++;}
  lastClock=valid?n:null;return lastClock;
 }
 // Preserve cache identity and receipts without sharing mutable rows with readers.
 const copy=result=>structuredClone(result);
 // Both paths share one admission limit and single-flight map. A pending
 // intraday job never writes a partial archive or reuses a prior day's data.
 function run(key,now,work){
  const previous=cache.get(key);
  if(previous&&(previous.pending||previous.until>now))return previous.job.then(copy);
  if(active>=2)return {status:'busy'};
  for(const [k,v] of cache)if(!v.pending&&(v.until<=now||cache.size>=64))cache.delete(k);
  const slot={pending:true,until:0,epoch};active++;
  slot.job=Promise.resolve().then(work).then(data=>{
   const finished=sample();
   if(finished===null||slot.epoch!==epoch||finished<now)throw Error('分钟读取时间已变更');
   slot.until=data?.minuteBars?.length?Math.floor(now/60000)*60000+60000:finished+15000;
   return data;
  }).finally(()=>{active--;slot.pending=false;});
  cache.set(key,slot);
  return slot.job.then(copy);
 }
 function historyRange(code,day,now){
  // Report only verified, restorable sessions. A directory or an unrelated
  // stock's file cannot attest to available history. Bound work on a miss.
  try{
   const dir=privateRoot(path.join(privateRoot(archiveRoot),'minutes-v1'));
   const dates=fs.readdirSync(dir).filter(d=>/^\d{4}-\d\d-\d\d$/.test(d)&&d<day).sort().slice(-8);
   const available=dates.filter(d=>{
    try{
     if(session(d)!==true)return false;
     for(const period of ['1m','5m']){
      const saved=readTurnoverSession(archiveRoot,{code,day:d,period,observedAtMs:now});
      if(saved.status==='missing-session')continue;
      return saved.status==='available'&&!!completePacket(saved.rows,code,d,period,referenceOf?.(code,d));
     }
    }catch{/* Incomplete or disputed dates are never advertised. */}
    return false;
   });
   if(available.length)return {first:available[0],last:available.at(-1),days:available};
  }catch{/* A missing or invalid archive is not a data source. */}
 }
 const current=intraday&&createSessionMinutes({session,sample,run,historyRange,intraday});
 return async function read(code,day,authorized,localOnly=false){
  const empty=(status)=>({code,day,status,minuteBars:[]}),now=sample();
  if(now===null||typeof code!=='string'||!/^(?:60|68|00|30|92)\d{4}$/.test(code)||typeof day!=='string'||!day||day!==normalizeDay(day))return empty('no-closed-session');
  const finality=assessDailyBarFinality(day,{observedAt:now,now});
  if(!finality.usable&&!(current&&session&&finality.status==='intraday-unfinished'))return empty('no-closed-session');
  // Finality only verifies a clock boundary. Check the same trading
  // calendar as the daily path before a cache hit or supplier dispatch.
  if(session!==undefined){
   try{if(session(day)!==true)return empty('no-closed-session');}
   catch{return empty('no-closed-session');}
  }
  if(!finality.usable)return current(code,day,now,authorized,localOnly);
  // A corrected or withdrawn close cannot reuse an earlier corroboration.
  let reference;
  try{reference=referenceOf?.(code,day)??undefined;}
  catch{return empty('unavailable');}
  const key=code+'/'+day+'/'+(reference?JSON.stringify(reference):''),previous=cache.get(key);
  if(previous&&(previous.pending||previous.until>now))return previous.job.then(copy);
  if(active>=2)return empty('busy');
  for(const [k,value] of cache)if(!value.pending&&(value.until<=now||cache.size>=64))cache.delete(k);
  const slot={pending:true,until:0,epoch};active++;
  let restored=false,durable=false;
  if(archiveRoot)try{
    const dir=fs.lstatSync(archiveRoot);
    durable=dir.isDirectory()&&!(dir.mode&0o077);
  }catch{/* A missing mount is never created by a chart read. */}
  slot.job=Promise.resolve().then(()=>{
    if(durable){
      for(const period of ['1m','5m']){
        const saved=readTurnoverSession(archiveRoot,{code,day,period,observedAtMs:now});
        if(saved.status==='missing-session')continue;
        if(saved.status!=='available')throw Error('分钟档案待核实');
        const packet=completePacket(saved.rows,code,day,period,reference);
        if(!packet)throw Error('分钟来源不一致');
        restored=true;
        return packet;
      }
    }
    return reader.readIntraday({secid:(code.startsWith('6')?'1.':'0.')+code,day,...(reference?{reference}:{})});
  })
   .then(data=>{
    const finished=sample();
    if(finished===null||slot.epoch!==epoch||finished<now)return empty('unavailable');
    const expectedSecid=(code.startsWith('6')?'1.':'0.')+code;
    if(data?.secid!=null&&data.secid!==expectedSecid||data?.period!=null&&!['1m','5m'].includes(data.period)||
       data?.priceBasis!=null&&data.priceBasis!=='unadjusted'||data?.volumeUnit!=null&&data.volumeUnit!=='shares'||
       data?.receivedAt!=null&&(!Number.isSafeInteger(data.receivedAt)||data.receivedAt<Date.parse(day+'T15:00:00+08:00')||data.receivedAt>finished)||
       Array.isArray(data?.bars)&&data.bars.length>1500){
      slot.until=finished+30000;return empty('unavailable');
    }
    const byKey=new Map(),conflicts=new Set();
    for(const row of Array.isArray(data?.bars)?data.bars:[]){
     if(row?.role!=='stock'||row.code!==code||!Number.isSafeInteger(row.knownAt)||row.knownAt>finished||
       row.knownAt<Date.parse(day+'T15:00:00+08:00')||!Number.isFinite(minuteEnd(row.date,day,row.period))||
       !Number.isFinite(row.close)||row.close<=0||typeof row.source!=='string'||!row.source.trim()||
       (data.period!=null&&row.period!==data.period)||(row.priceBasis!=null&&row.priceBasis!=='unadjusted')||
       (row.volumeUnit!=null&&row.volumeUnit!=='shares')||(row.secid!=null&&row.secid!==expectedSecid)||
       (data?.src!=null&&row.source!==data.src)||(data?.receivedAt!=null&&row.knownAt!==data.receivedAt))continue;
     // Legacy close-only display rows stay readable. Explicit OHLC/volume/
     // receipt metadata must be internally consistent, never silently ignored.
     const values=[row.open,row.high,row.low];
     if(values.some(v=>v!==undefined)&&(!values.every(v=>Number.isFinite(v)&&v>0)||
        row.high<Math.max(row.open,row.close)||row.low>Math.min(row.open,row.close)))continue;
     if(row.volume!==undefined&&(!Number.isSafeInteger(row.volume)||row.volume<0)||
        row.amount!=null&&(!Number.isFinite(row.amount)||row.amount<0))continue;
     if(row.availableAt!==undefined){
      const available=typeof row.availableAt==='string'&&/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(row.availableAt)?
       Date.parse(row.availableAt.replace(' ','T')+':00+08:00'):NaN;
      if(!Number.isSafeInteger(available)||available>row.knownAt||row.knownAt-available>=60000||
        new Date(available+28800000).toISOString().slice(0,16).replace('T',' ')!==row.availableAt||
        available<Date.parse(day+'T15:00:00+08:00'))continue;
     }
     const key=JSON.stringify([row.source,row.period,row.date]),previous=byKey.get(key);
     if(previous&&['open','high','low','close','volume','amount','priceBasis','volumeUnit','secid'].some(k=>previous[k]!==row[k])){conflicts.add(key);byKey.delete(key);}
     if(!conflicts.has(key)&&!previous)byKey.set(key,structuredClone(row));
    }
    const minuteBars=[...byKey.values()].sort((a,b)=>a.date.localeCompare(b.date));
    slot.until=finished+(minuteBars.length?900000:30000);
    // A rejected packet (including an entire series of conflicting
    // duplicates) cannot establish that the security had no observations.
    const status=minuteBars.length?'observed':
     !Array.isArray(data?.bars)||data.bars.length||data.attempts?.some(a=>a.status==='unavailable')?'unavailable':'empty';
    let archiveStatus;
    if(archiveRoot&&minuteBars.length){
      archiveStatus=restored?'restored':'memory-only';
      if(durable&&!restored&&minuteBars.length===data.bars.length&&completePacket(minuteBars,code,day,data.period,reference)){
        try{
          // A removed external volume must never be silently recreated.
          if(fs.lstatSync(archiveRoot).isDirectory()){
            const saved=saveMinuteBars(archiveRoot,{day,code,observedAtMs:finished},minuteBars);
            if(saved.conflicts){slot.until=finished+30000;return empty('disputed-session');}
            archiveStatus='stored';
          }
        }catch{/* A failed cache write must not erase the verified response. */}
      }
    }
    return {code,day,status,minuteBars,...(archiveStatus?{archiveStatus}:{})};
   }).catch(()=>{const finished=sample();if(finished!==null&&slot.epoch===epoch)slot.until=finished+30000;return empty('unavailable');})
   .finally(()=>{active--;slot.pending=false;});
  cache.set(key,slot);
  return slot.job.then(copy);
 };
}
module.exports={createDrawerMinutes};
