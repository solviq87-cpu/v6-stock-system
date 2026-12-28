'use strict';
const fs=require('node:fs'),path=require('node:path');
const {targetFor}=require('./probability-contract');
const {createTradingCalendar}=require('./trading-calendar');
const {isAShareCalendarDate}=require('./a-share-calendar');
const finite=Number.isFinite;
// `result.openGap` originates from server.js:2186 as a percentage (-3.5 means
// -3.5%). computeNdOutcome (server.js:14380) uses a fraction instead; the two
// must never be compared without an explicit unit declaration. ±20% price
// limit plus 1% tolerance bounds the only admissible percentage here.
const OPEN_GAP_UNIT='percent';
const MAX_ABS_OPEN_GAP_PCT=21;
const iso=x=>{
 if(typeof x!=='string'&&!Number.isSafeInteger(x))return '';
 const raw=String(x),s=/^\d{8}$/.test(raw)?raw.slice(0,4)+'-'+raw.slice(4,6)+'-'+raw.slice(6):raw;
 return isAShareCalendarDate(s)?s:'';
};
// Only cache a validated version of the operator-selected calendar. A failed
// read, removal or replacement must never keep a previous schedule authoritative.
const MAX_CALENDAR_BYTES=4*1024*1024;
let cachedCalendar=null;
function calendarKey(stat){
 if(!stat.isFile()||stat.size<=0n||stat.size>BigInt(MAX_CALENDAR_BYTES))throw Error('交易日历文件无效');
 return [stat.dev,stat.ino,stat.size,stat.mtimeNs,stat.ctimeNs].join(':');
}
function getCalendar(year=2026){
 let fd;
 try{
  const file=path.resolve(process.env.V6_TRADING_CALENDAR_FILE||path.join(__dirname,'../../config/research-calendar-'+year+'.json'));
  const key=calendarKey(fs.statSync(file,{bigint:true}));
  if(cachedCalendar?.file===file&&cachedCalendar.key===key)
   return cachedCalendar.firstKnown<=Date.now()?cachedCalendar.calendar:null;
  cachedCalendar=null;
  fd=fs.openSync(file,fs.constants.O_RDONLY|fs.constants.O_NONBLOCK);
  const stat=fs.fstatSync(fd,{bigint:true});
  if(calendarKey(stat)!==key)throw Error('读取期间交易日历发生变化');
  const bytes=Buffer.alloc(Number(stat.size));
  let offset=0;
  while(offset<bytes.length){
   const n=fs.readSync(fd,bytes,offset,bytes.length-offset,null);
   if(!n)throw Error('交易日历读取不完整');
   offset+=n;
  }
  let firstKnown=0;
  const data=JSON.parse(bytes.toString('utf8'));
  if(!process.env.V6_TRADING_CALENDAR_FILE&&year===2027){
   if(require('node:crypto').createHash('sha256').update(bytes).digest('hex')!=='77ca32214799ea31689ce6fc2e24fadec3176b7f8ac702785ea999f1c425da1b')return null;
   const observed=Date.parse(data.firstObservedAt);
   firstKnown=observed;
   if(!Number.isFinite(observed)||observed>Date.now()||data.from!=='2027-01-01'||data.to!=='2027-12-31'||
      data.exchange!=='SSE'||!data.supportedExchanges?.includes('SZSE'))return null;
  }
  const calendar=createTradingCalendar(data);
  if(calendarKey(fs.fstatSync(fd,{bigint:true}))!==key||calendarKey(fs.statSync(file,{bigint:true}))!==key)
   throw Error('读取期间交易日历发生变化');
  cachedCalendar={file,key,calendar,firstKnown};
  return calendar;
 }catch{cachedCalendar=null;return null;}
 finally{if(fd!==undefined)fs.closeSync(fd);}
}
function tradeDay(date){try{const d=iso(date);return !!getCalendar(d.startsWith('2027')?2027:2026)?.isOpen(d);}catch{return false;}}
function nextDay(date){
 try{
  const d=iso(date),c=getCalendar(d.startsWith('2027')?2027:2026);
  if(!c||!c.isOpen(d))return null;
  if(!process.env.V6_TRADING_CALENDAR_FILE&&d==='2026-12-31')return getCalendar(2027)?.next('2027-01-01')??null;
  return c.next(d);
 }catch{return null;}
}
const badEvidence=x=>!!x&&(['sourceConflict','quoteSourceConflict','quoteConflict','conflict'].some(k=>Object.hasOwn(x,k)&&x[k]!==false)||
 ['simulated','synthetic','mock','fixture','testSample','retracted','withdrawn','revoked','superseded','invalidated','stale','expired'].some(k=>[true,1,'true','1','是'].includes(x[k]))||
 ['retractedAt','withdrawnAt','revokedAt','invalidatedAt','supersededAt','expiredAt',
   'quoteRetractedAt','quoteWithdrawnAt','quoteRevokedAt','quoteInvalidatedAt','quoteSupersededAt','quoteExpiredAt'].some(k=>x[k]!=null)||
 x.currentSourceConfirmed===false||x.valid===false||x.partial===true||x.complete===false||
 ['status','state','evidenceStatus','quoteStatus','feedStatus','mode'].some(k=>typeof x[k]==='string'&&/^(?:retracted|withdrawn|revoked|superseded|invalidated|conflict|conflicting|stale|expired|simulation|simulated|synthetic|mock|fixture|partial|incomplete|unavailable|invalid|failed)$/i.test(x[k].trim())));
const badWithQuality=x=>evidenceLayers(x).some(badEvidence);
const hasBadIdentity=(row,signal)=>{const aliases=[row?.code,row?.symbol].filter(x=>x!=null);const expected=signal?.code??signal?.symbol;return new Set(aliases).size>1||expected!=null&&aliases.some(x=>x!==expected);};
const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const receipts=['receivedAt','knownAt','recordedAt','availableAt','firstKnownAt','retrievedAt','revisedAt','firstObservedAt','capturedAt','publishedAt','quoteAvailableAt'];
const sourceClocks=['sourceTimestamp','observedAt','quoteAt','vendorQuoteAt','asOf'];
const visibilityClocks=[...receipts,...sourceClocks];
// resolved/nd.quality can be the established price-outcome classification.
// Only structured quality records describe the evidence source.
function evidenceLayers(row){
 if(row==null)return [];
 if(row.quality==null&&row.feed==null&&row.sourceReceipt==null)return [row];
 const quality=['strong','ok','fake','miss'].includes(row.quality)?null:row.quality;
 return [row,quality,row.feed,row.feed?.quality,row.sourceReceipt,row.sourceReceipt?.quality].filter(x=>x!=null);
}
// Missing status is a legacy sample. A failed publication is retained under
// its own ID, never repaired by a later observation or an inherited label.
function archiveUnavailable(signal){
 return evidenceLayers(signal).some(x=>x.evidenceArchiveStatus!==undefined&&x.evidenceArchiveStatus!=='archived');
}
function incomplete(row){
 return ['partial','suspended','halt','halted','isSuspended','corporateAction'].some(k=>[true,1,'1','true','是'].includes(row[k]))||
  ['closed','complete','final','isClosed','tradable'].some(k=>Object.hasOwn(row,k)&&row[k]!==true)||
  ['status','evidenceStatus','quoteStatus'].some(k=>/^(?:halt|halted|suspended|partial|incomplete|停牌)$/i.test(String(row[k]??'').trim()));
}
function compatible(row,signal,day,{final=true}={}){
 return evidenceLayers(row).every(layer=>typeof layer==='object'&&!Array.isArray(layer)&&
  !hasBadIdentity(layer,signal)&&!badEvidence(layer)&&(!final||!incomplete(layer))&&
  (!day||['tradeDate','tradeDay','date','sourceTradeDate'].every(k=>!Object.hasOwn(layer,k)||iso(layer[k])===day)));
}
function validThrough(layer,cutoff){
 return ['expiresAt','validUntil'].every(k=>layer[k]==null||time(layer[k])&&layer[k]>=cutoff);
}
function clocksThrough(row,cutoff){
 return time(cutoff)&&evidenceLayers(row).every(layer=>
  visibilityClocks.every(k=>!Object.hasOwn(layer,k)||time(layer[k])&&layer[k]<=cutoff)&&
  !(layer.firstKnownAt>layer.knownAt)&&validThrough(layer,cutoff));
}
// A label may be collected days later. A predictive signal must already
// have existed before the target was settled. A missing old clock stays
// unknown and a historical import keeps its original classification.
function originConsistent(signal){
 if(!signal||signal.hist===true||signal.type==='histzt'||signal.nd?.mode==='历史回测'||signal.resolved?.mode==='历史回测')return true;
 const origin=iso(signal.date),auction=signal.type==='auczt';
 const end=auction?Date.parse(origin+'T15:00:00+08:00'):Date.parse(origin+'T00:00:00+08:00')+86400000;
 for(const layer of evidenceLayers(signal)){
  for(const key of ['ts','firstKnownAt','firstObservedAt','publishedAt']){
   if(!Object.hasOwn(layer,key))continue;
   const at=layer[key];
   if(!time(at)||at>=end||!origin||new Date(at+28800000).toISOString().slice(0,10)!==origin)return false;
  }
 }
 return true;
}
function signalVisible(signal,now){
 if(!time(now)||archiveUnavailable(signal))return false;
 const live=signal?.hist!==true&&signal?.type!=='histzt';
 const registration=live&&time(signal?.ts)?signal.ts:now;
 return registration<=now&&originConsistent(signal)&&compatible(signal,signal,iso(signal?.date),{final:false})&&clocksThrough(signal,registration);
}
function historyVisible(k,signal,now){
 return time(k?.receivedAt)&&k.receivedAt<=now&&compatible(k,signal,null)&&clocksThrough(k,k.receivedAt);
}
function barReceiptValid(b,receivedAt){
 if(!time(receivedAt)||!iso(b?.date)||!compatible(b,b,iso(b.date))||!clocksThrough(b,receivedAt))return false;
 const closeAt=Date.parse(iso(b.date)+'T15:00:00+08:00');
 for(const layer of evidenceLayers(b)){
  if([...receipts,'quoteAt','vendorQuoteAt'].some(k=>Object.hasOwn(layer,k)&&layer[k]<closeAt))return false;
 }
 const keys=['knownAt','firstKnownAt','availableAt','receivedAt','recordedAt','retrievedAt'];
 for(const layer of evidenceLayers(b)){
  const original=['sourceTimestamp','observedAt'].filter(k=>Object.hasOwn(layer,k));
  if(original.some(k=>keys.some(r=>Object.hasOwn(layer,r)&&layer[r]<layer[k])))return false;
  if(Object.hasOwn(layer,'recordedAt')&&keys.some(k=>k!=='recordedAt'&&Object.hasOwn(layer,k)&&layer[k]>layer.recordedAt))return false;
  if(layer.sourceTimestamp>layer.observedAt)return false;
 }
 return true;
}
function barValid(b){return !!b&&compatible(b,b,iso(b.date))&&!badWithQuality(b)&&b.complete!==false&&b.tradable!==false&&b.corporateAction!==true&&(!Object.hasOwn(b,'final')||b.final===true)&&b.closed!==false&&b.isClosed!==false&&['open','high','low','close','volume'].every(k=>finite(b[k])&&b[k]>0)&&b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close,b.high)&&b.suspended!==true&&b.status!=='suspended';}
// The original pattern engines use successive recorded bars. Do not infer
// zero returns for missing labels or skip over an unverified observation.
function trainingBar(row,code,now=Date.now()){
 const day=iso(row?.date);
 if(!day||!time(now)||!compatible(row,{code},day)||!barReceiptValid(row,now)||
    now<Date.parse(day+'T15:10:00+08:00'))return false;
 const price=(...keys)=>{
  const fields=keys.filter(k=>Object.hasOwn(row,k));
  if(!fields.length)return undefined;
  const first=row[fields[0]];
  return fields.every(key=>row[key]===first)?first:NaN;
 };
 const open=price('open','o'),close=price('close','c'),low=price('low','l'),high=price('high','h');
 const volume=price('volume','v','vol');
 const amount=price('amount','amt');
 if(amount!==undefined&&(!finite(amount)||amount<0))return false;
 return [open,high,low,close,volume].every(v=>finite(v)&&v>0)&&high>=Math.max(open,close)&&
   low<=Math.min(open,close)&&finite(row.pct);
}
function dailyTrainingRows(rows){
 if(!Array.isArray(rows)||!rows.some(r=>/^\d{8}$/.test(String(r?.date))))return rows;
 return rows.map(r=>r&&{...r,date:iso(r.date)});
}
function trainingOrder(rows){
 return rows.every((r,i)=>typeof r?.date==='string'&&isAShareCalendarDate(r.date)&&
   (!i||r.date>rows[i-1].date));
}
function trainingSource(source,code,now=Date.now()){
 // No new timestamp is required on an older in-memory array. If the
 // producer did publish one, a later read cannot extend its evidence.
 const at=source?.receivedAt??source?.sourceReceipt?.receivedAt??now;
 return time(now)&&time(at)&&at<=now&&!!source&&compatible(source,{code},null)&&clocksThrough(source,at)&&
   require('./kline-source-continuity').dailyKlineMetadataValid(source);
}
// Auction labels use the same original source identity, finality and receipt
// contract as next-day labels, without borrowing a later session or duplicate.
function usableSameDayBar(signal,k,now=Date.now()){
 return retainedBar(signal,k,iso(signal?.date),now);
}
function usableFollowingBar(signal,k,now=Date.now()){
 return retainedBar(signal,k,nextDay(signal?.date),now);
}
function retainedBar(signal,k,day,now){
 if(!signalVisible(signal,now)||!historyVisible(k,signal,now))return null;
 if(!day||!tradeDay(day)||badWithQuality(signal)||badWithQuality(k)||hasBadIdentity(signal,signal)||hasBadIdentity(k,signal)||
  !Array.isArray(k?.rows)||!['qfq','unadjusted'].includes(k.adjust)||typeof k.src!=='string'||!k.src.trim()||
  !time(now)||!time(k.receivedAt)||k.receivedAt<Date.parse(day+'T15:10:00+08:00')||k.receivedAt>now)return null;
 if(k.rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||!iso(r.date)))return null;
 const rows=k.rows.filter(r=>iso(r.date)===day),bar=rows[0];
 if(rows.length!==1||!barValid(bar)||!compatible(bar,signal,day)||!barReceiptValid(bar,k.receivedAt)||
   bar.priceBasis!=null&&bar.priceBasis!==k.adjust||!finite(bar.pct))return null;
 return bar;
}
function usableBars(signal,k,now=Date.now()){
 if(!signalVisible(signal,now)||!historyVisible(k,signal,now))return null;
 const target=nextDay(signal?.date);if(!target||badWithQuality(signal)||badWithQuality(k)||hasBadIdentity(signal,signal)||hasBadIdentity(k,signal)||!Array.isArray(k?.rows)||!['qfq','unadjusted'].includes(k.adjust)||typeof k.src!=='string'||!k.src||!Number.isSafeInteger(k.receivedAt)||k.receivedAt<Date.parse(target+'T15:10:00+08:00')||k.receivedAt>now)return null;
 const rows=k.rows;if(rows.some(r=>!r||typeof r!=='object'||Array.isArray(r)||!iso(r.date)))return null;
 const day=iso(signal.date),base=rows.filter(r=>iso(r.date)===day),next=rows.filter(r=>iso(r.date)===target);
 if(base.length!==1||next.length!==1||!barValid(base[0])||!barValid(next[0])||[base[0],next[0]].some(b=>!compatible(b,signal,iso(b.date))||!barReceiptValid(b,k.receivedAt)||b.priceBasis!=null&&b.priceBasis!==k.adjust)||!finite(next[0].pct)||!Number.isSafeInteger(now)||now<Date.parse(target+'T15:10:00+08:00'))return null;
 return {base:base[0],next:next[0],target};
}
// A retained label can arrive later than the close. Respect the original
// receipt when present, and never replace a missing timestamp with read time.
function outcomeWindow(signal,sameDay,now=Date.now()){
 if(archiveUnavailable(signal))return 'invalid';
 const result=sameDay?signal?.resolved:signal?.nd;
 if(!result)return 'pending';
 const day=iso(result.date);
 if(!day||!time(now)||badWithQuality(signal)||badWithQuality(result)||badWithQuality(result.integrity)||
    hasBadIdentity(signal,signal)||hasBadIdentity(result,signal)||!finite(result.nextPct)||!finite(result.maxGain))return 'invalid';
 if(!compatible(signal,signal,iso(signal.date),{final:false})||!compatible(result,signal,day)||
    !compatible(result.integrity,signal,day))return 'invalid';
 for(const layer of evidenceLayers(signal)){
  for(const key of visibilityClocks){
   if(!Object.hasOwn(layer,key))continue;
   if(!time(layer[key]))return 'invalid';
   if(layer[key]>now)return 'pending';
   if(signal.hist!==true&&signal.type!=='histzt'&&time(signal.ts)&&layer[key]>signal.ts)return 'invalid';
  }
  if(layer.firstKnownAt>layer.knownAt||time(signal.ts)&&!validThrough(layer,signal.ts))return 'invalid';
 }
 if(sameDay){
  if(iso(signal.date)!==day||!tradeDay(day)||typeof result.hit!=='boolean'||typeof result.limitUp!=='boolean')return 'invalid';
 }else if(result.integrity?.version!=='calendar-final-ohlcv-v1'||result.integrity.targetDate!==day||
   !finite(result.closeGain)||(result.openGap!==null&&(!finite(result.openGap)||
    Math.abs(result.openGap)>MAX_ABS_OPEN_GAP_PCT))||nextDay(signal.date)!==day)return 'invalid';
 const finalAt=Date.parse(day+'T15:10:00+08:00');
 let knownAt=finalAt;
 const resultLayers=[...evidenceLayers(result),...evidenceLayers(result.integrity)];
 for(const row of resultLayers){
  if(row.firstKnownAt>row.knownAt)return 'invalid';
  for(const key of sourceClocks){
   if(!Object.hasOwn(row,key))continue;
   if(!time(row[key]))return 'invalid';
   knownAt=Math.max(knownAt,row[key]);
  }
  for(const key of receipts){
   if(!Object.hasOwn(row,key))continue;
   if(!time(row[key])||row[key]<finalAt)return 'invalid';
   knownAt=Math.max(knownAt,row[key]);
  }
 }
 if(time(signal.ts)&&signal.ts>now)return 'pending';
 if(!originConsistent(signal)||!resultLayers.every(layer=>validThrough(layer,knownAt)))return 'invalid';
 return now<knownAt?'pending':'matured';
}
function temporalNext(signal,now=Date.now()){return outcomeWindow(signal,false,now)==='matured';}
function validNext(signal,now=Date.now()){return temporalNext(signal,now)&&typeof signal.nd.hit==='boolean';}
function validSameDay(signal,now=Date.now()){return outcomeWindow(signal,true,now)==='matured';}
function hasOutcome(s,now=Date.now()){return s?.type==='auczt'?validSameDay(s,now):validNext(s,now);}
// A retained incomplete label can be retried after its authoritative session
// closes. Checking before then only spends the history fetch budget.
function dueForDeepReview(signal,now=Date.now()){
 if(!signal||typeof signal!=='object'||Array.isArray(signal)||signal.void||
   typeof signal.code!=='string'||!/^\d{6}$/.test(signal.code)||
   badWithQuality(signal)||hasBadIdentity(signal,signal)||!time(now)||hasOutcome(signal,now))return false;
 if(!signalVisible(signal,now))return false;
 const day=iso(signal.date);
 const target=signal.type==='auczt'&&tradeDay(day)?day:nextDay(day);
 return !!target&&now>=Date.parse(target+'T15:10:00+08:00');
}
function closedPoolReceipt(z,state,d,now){
 const original=z.researchEvidence,source=state.ztPoolSourceStatus;
 if(!require('./limit-pool-observation').memberReceipt(z,state,d,now,{closed:true}))return false;
 // A receipt before this session closed can still describe an intraday seal.
 if(original.tradeDate!==d||!time(original.receivedAt)||original.receivedAt>now||
    original.receivedAt<Date.parse(d+'T15:00:00+08:00')||
    ['tradeDate','sourceTradeDate'].some(k=>Object.hasOwn(z,k)&&iso(z[k])!==d)||
    Object.hasOwn(z,'receivedAt')&&z.receivedAt!==original.receivedAt)return false;
 // Supplementary market snapshots have their own source receipt, distinct
 // from the Eastmoney pool and its generation.
 if(z.src==='em'){
  return original.source==='em'&&z.sourceTradeDate===d&&z.tradeDate===d&&z.receivedAt===original.receivedAt&&
   state.ztPoolFetchOk===true&&source?.status==='ready'&&!badWithQuality(source)&&
   (!Object.hasOwn(state,'ztPoolFetchedAt')||state.ztPoolFetchedAt===original.receivedAt)&&
   source.sourceTradeDate===d&&source.requestedTradeDate===d&&source.receivedAt===original.receivedAt;
 }
 return z.src==='derive'&&z.quoteSource===original.source&&
  require('./limit-up-supplement').eligibleSupplementRows([z],d,now).length===1;
}
// The missed-seal denominator is a pool, not a filtered shortlist. A bad row
// invalidates the observation for this tick instead of shrinking its scope.
function currentClosedLimitPool(state,registrationDay,now){
 const d=iso(registrationDay),seen=new Set();
 if(!d||!tradeDay(d)||!time(now)||new Date(now+28800000).toISOString().slice(0,10)!==d||
    iso(state?.ztDay)!==d||!Array.isArray(state.ztPool)||!state.ztPool.length)return false;
 for(const z of state.ztPool){
  if(typeof z?.code!=='string'||!/^\d{6}$/.test(z.code)||seen.has(z.code)||!z.researchEvidence||
     badWithQuality(z)||badWithQuality(z.researchEvidence)||hasBadIdentity(z,z)||hasBadIdentity(z.researchEvidence,z)||
     !closedPoolReceipt(z,state,d,now))return false;
  seen.add(z.code);
 }
 return true;
}
// A dated card may remain visible after a failed or empty refresh. Only
// register members of this exact day's original pool, without retiming them.
function currentRelayRows(type,rows,state,registrationDay,now){
 const d=iso(registrationDay),yi=type==='yier';
 if(!d||(!yi&&type!=='lianban')||!time(now)||new Date(now+28800000).toISOString().slice(0,10)!==d||
    iso(state?.ztDay)!==d||
    iso(yi?state.yierAsOf:state.lianbanAsOf)!==d||!Array.isArray(rows)||!Array.isArray(state.ztPool))return [];
 const {observed}=require('./limit-pool-observation');
 const {sameResearchBatch}=require('./market-research-context');
 const pool=new Map(),duplicates=new Set(),seen=new Set();
 for(const x of rows){if(seen.has(x?.code))duplicates.add(x?.code);seen.add(x?.code);}
 for(const z of state.ztPool)if(z?.code)pool.set(z.code,pool.has(z.code)?null:z);
 return rows.filter(x=>{
  const z=pool.get(x?.code),original=z?.researchEvidence,card=x?.researchEvidence;
  if(!z||!original||!card||duplicates.has(x.code)||!observed(x,d,now,x.code,{snapshot:true})||
     !observed(card,d,original.receivedAt,x.code)||!sameResearchBatch(z,original,card,x)||
     !/^\d{6}$/.test(x.code)||badWithQuality(z)||badWithQuality(original)||badWithQuality(card)||
     hasBadIdentity(z,x)||hasBadIdentity(original,x)||!finite(x.price)||x.price<=0||x.price!==z.price||
     x.level!==z.limitUpCount||!(yi?x.level===1:[2,3].includes(x.level)))return false;
  return card.tradeDate===d&&card.receivedAt===original.receivedAt&&!!card.source&&
   card.source===original.source&&closedPoolReceipt(z,state,d,now);
 });
}
// Registration provenance is separate from the price outcome: a failed
// target remains a failed target even if the original board is disputed.
function postCloseRelayTime(s,d){
 return !!d&&time(s.ts)&&s.ts>=Date.parse(d+'T15:30:00+08:00')&&
  new Date(s.ts+28800000).toISOString().slice(0,10)===d;
}
function reviewRelayBase(s,base,now){
 if(s.type!=='yier'&&s.type!=='lianban')return;
 const d=iso(s.date);
 if(!postCloseRelayTime(s,d)){base.otherOrUnknownClock++;return;}
 base.postClose++;
 if(!validSameDay(s,now)){base.unknown++;return;}
 if(s.resolved.limitUp){base.sealed++;return;}
 base.notSealed++;
 if(validNext(s,now))base.notSealedWithNext++;
}
// Research-label reporting only. Do not use this to admit training samples.
// Today's seal is an input to the two post-close relays, not their next seal.
function statusCategory(s,now=Date.now()){
 if(!s||typeof s!=='object'||Array.isArray(s))return 'malformed';
 if(s.void||archiveUnavailable(s))return 'void';
 if(s.hist===true||s.type==='histzt'||s.resolved?.mode==='历史回测'||s.nd?.mode==='历史回测')return 'backtest';
 if(['zt','ztsent','review'].includes(s.type))return 'posthoc';
 if(s.type==='auczt'&&time(s.ts)&&s.ts<=now&&s.ts>=Date.parse(iso(s.date)+'T15:00:00+08:00'))return 'posthoc';
 if(s.type==='yier'||s.type==='lianban'){
  const d=iso(s.date);
  if(!d||badWithQuality(s)||hasBadIdentity(s,s)||
     [s.eventTarget,s._fz?.target].some(event=>
      (event!=null&&typeof event!=='string')||targetFor(s.type,event)!=='ztNext'))return 'invalid';
  if(!time(now)||!time(s.ts)||s.ts>now)return 'pending';
  if(new Date(s.ts+28800000).toISOString().slice(0,10)>d)return 'posthoc';
  if(!postCloseRelayTime(s,d)||!s.nd)return 'pending';
  const state=outcomeWindow(s,false,now);
  return state==='matured'&&(typeof s.nd.hit!=='boolean'||typeof s.nd.limitUp!=='boolean')?'invalid':state;
 }
 if((s.type!=='auczt'||validSameDay(s,now))&&s.resolved?.limitUp&&Number(s.resolved.maxGain||0)<=.5)return 'posthoc';
 const state=outcomeWindow(s,s.type==='auczt',now);
 return state==='matured'&&s.type!=='auczt'&&typeof s.nd.hit!=='boolean'?'invalid':state;
}
function status(signals,operation,now=Date.now()){
 const relayBase={postClose:0,sealed:0,notSealed:0,unknown:0,notSealedWithNext:0,otherOrUnknownClock:0};
 const counts={total:0,pending:0,matured:0,live:0,backtest:0,posthoc:0,void:0,invalid:0,malformed:0},byType=Object.create(null);
 for(const s of Array.isArray(signals)?signals:[]){
  counts.total++;
  const key=statusCategory(s,now);counts[key]++;
  if(['malformed','void','backtest'].includes(key))continue;
  reviewRelayBase(s,relayBase,now);
  if(key==='posthoc')continue;
  counts.live++;const type=typeof s.type==='string'&&/^[A-Za-z0-9_-]{1,64}$/.test(s.type)?s.type:'other',row=byType[type]||(byType[type]={total:0,matured:0,pending:0,invalid:0});row.total++;
  row[key]++;
 }
 return {counts,byType,operation:{...operation},outcomeVersion:'calendar-final-ohlcv-v1',
  evidenceReview:{scope:'legacy-label-and-calendar-integrity',relayBase,maturedLabels:counts.matured,invalidRetainedLabels:counts.invalid,
   independentlyVerifiedStrategyEffect:null,verifiedProductionImprovement:null,sourceAuthenticityCertified:false,
   autoPromotionApproved:false,canTrade:false,note:'标签时序及结构完整不等于真实收益或独立样本外改善；原失败、旧标签及缺口保留'}};
}
module.exports={archiveUnavailable,trainingBar,dailyTrainingRows,trainingOrder,trainingSource,outcomeWindow,currentClosedLimitPool,currentRelayRows,nextDay,tradeDay,barValid,usableSameDayBar,usableFollowingBar,usableBars,temporalNext,validNext,validSameDay,hasOutcome,dueForDeepReview,statusCategory,status,OPEN_GAP_UNIT,MAX_ABS_OPEN_GAP_PCT};
