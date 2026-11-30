'use strict';

const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {privateRoot}=require('../core/research-workspace-store');
const {aShareCalendarDate,MAX_MARKET_INSTANT}=require('../core/a-share-calendar');
const {assistantWeekWindow,projectAssistantWeeklyArchive}=require('../core/investment-assistant-weekly');
const hash=value=>crypto.createHash('sha256').update(typeof value==='string'||Buffer.isBuffer(value)?value:JSON.stringify(value)).digest('hex');
const instant=value=>Number.isSafeInteger(value)&&value>0&&value<=MAX_MARKET_INSTANT;
const MAX_ARCHIVE_BYTES=64*1024*1024;
function freeze(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freeze(child);Object.freeze(value);}return value;}

// Read the original archive bytes, not a second data store. The original
// shortlineJob validates the native digest/schema and returns an opt-in receipt
// for its actual input bytes; outer before/after stamps alone cannot detect ABA.
function archiveStamp(root){
  const file=path.join(privateRoot(root),'research.json');
  let fd;
  try{
    fd=fs.openSync(file,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    const before=fs.fstatSync(fd);
    if(!before.isFile()||before.mode&0o077||before.size<=0||before.size>MAX_ARCHIVE_BYTES)throw Error('archive unavailable');
    const bytes=fs.readFileSync(fd),after=fs.fstatSync(fd),current=fs.lstatSync(file);
    if(bytes.length!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||
      before.ctimeMs!==after.ctimeMs||!current.isFile()||current.dev!==after.dev||current.ino!==after.ino)
      throw Error('archive changed');
    return {sha256:hash(bytes),bytes:bytes.length};
  }finally{if(fd!==undefined)fs.closeSync(fd);}
}

function calendarStamp(calendar,day){
  const metadata=calendar?.metadata,window=assistantWeekWindow(day,calendar);
  if(!metadata||typeof metadata.source!=='string'||!metadata.source.trim()||
    !/^[a-f0-9]{64}$/.test(metadata.sha256||'')||!window?.week.calendarKnown||
    calendar.isOpen(day)!==false)throw Error('weekly calendar unavailable');
  return {signature:hash({metadata,window}),window};
}

/**
 * readCalendar(at) returns the existing createTradingCalendar result
 * {metadata:{source,sha256,...}, isOpen(day), next(day)} or throws when unknown.
 * capture(at) is read-only and asynchronous because it reuses shortlineJob.
 * recheck(id,at) is synchronous for the original dispatch guard. IDs exist only
 * for captures made by this reader, and never authorize a message or strategy.
 */
function createAssistantWeeklySource({root,readCalendar,now=Date.now}={}){
  if(typeof root!=='string'||!root||typeof readCalendar!=='function'||typeof now!=='function')
    throw TypeError('原周研究读取依赖缺失');
  const captures=new Map();
  function current(at){
    if(!instant(at))throw Error('weekly clock unavailable');
    const day=aShareCalendarDate(at),calendar=readCalendar(at);
    if(calendar&&typeof calendar.then==='function'){Promise.resolve(calendar).catch(()=>{});throw Error('calendar must be synchronous');}
    return {day,calendar,calendarSignature:calendarStamp(calendar,day).signature,archive:archiveStamp(root)};
  }
  async function capture(at=now()){
    try{
      const before=current(at);
      const [{shortlineJob},{isTestSample,evidenceVisibleAt,sampleEvidenceTime,uniqueEvidenceRows}]=await Promise.all([
        import('../research/shortline/store.mjs'),import('../../public/nova/shortline/sample-quality.mjs')
      ]);
      const read=await shortlineJob({root,book:'main',replica:true,includeReadReceipt:true});
      const state=read?.state;
      if(read?.ok!==true||state?.scope!=='live'||state.book?.id!=='main'||
        !Number.isSafeInteger(state.revision)||state.revision<1||!Array.isArray(state.notes)||!Array.isArray(state.plans)||
        state.notes.length>10000||state.plans.length>10000)throw Error('original weekly scope unavailable');
      const receipt=read.readReceipt;
      if(receipt?.schemaVersion!==1||receipt.revision!==state.revision||
        receipt.sha256!==before.archive.sha256||receipt.bytes!==before.archive.bytes)
        throw Error('original weekly read bytes changed');
      // Unknown clocks do not prove that an identity collision is later. Run
      // the original conflict reducer before dropping malformed current rows.
      const clean=(records,timeKey)=>uniqueEvidenceRows(records.filter(row=>row&&
        !(sampleEvidenceTime(row[timeKey])!==null&&sampleEvidenceTime(row[timeKey])>at)),{requireIdentity:true}).rows
        .filter(row=>!isTestSample(row)&&evidenceVisibleAt(row,at)&&sampleEvidenceTime(row[timeKey])!==null&&sampleEvidenceTime(row[timeKey])<=at)
        .map(row=>({...row,sourceAt:sampleEvidenceTime(row[timeKey])}));
      const reviews=clean(state.notes,'createdAt'),plans=clean(state.plans,'frozenAt');
      const weekly=projectAssistantWeeklyArchive({day:before.day,now:at,reviews,plans,calendar:before.calendar});
      const checkedAt=now();
      if(!instant(checkedAt)||checkedAt<at)throw Error('weekly clock changed');
      const after=current(checkedAt);
      if(before.day!==after.day||before.calendarSignature!==after.calendarSignature||
        JSON.stringify(before.archive)!==JSON.stringify(after.archive))throw Error('weekly source changed during read');
      const evidenceId=hash({day:before.day,revision:state.revision,archive:before.archive,calendar:before.calendarSignature,weekly});
      // Bound the process-local source receipts. A restart has no captured
      // receipt to reuse; the existing message journal still owns deduplication.
      while(captures.size>=32)captures.delete(captures.keys().next().value);
      captures.set(evidenceId,{day:before.day,at,revision:state.revision,archive:before.archive,
        calendarSignature:before.calendarSignature,projectionHash:hash(weekly)});
      return freeze({status:'available',weekly,evidenceId,revision:state.revision,authorizesDelivery:false,canTrade:false});
    }catch{return {status:'unavailable',weekly:null,evidenceId:null,reason:'ORIGINAL_WEEKLY_ARCHIVE_OR_CALENDAR_UNAVAILABLE',authorizesDelivery:false,canTrade:false};}
  }
  function recheck(evidenceId,at=now(),weekly){
    try{
      const capture=captures.get(evidenceId);
      if(!capture||!instant(at)||at<capture.at)return false;
      const value=current(at);
      return value.day===capture.day&&value.calendarSignature===capture.calendarSignature&&
        JSON.stringify(value.archive)===JSON.stringify(capture.archive)&&
        (weekly===undefined||hash(weekly)===capture.projectionHash);
    }catch{return false;}
  }
  return Object.freeze({capture,recheck});
}

module.exports={createAssistantWeeklySource};
