'use strict';
// SYS46 observes the first frozen factor cohort. The native worker alone
// owns captures, model training, the trial budget and publication decisions.
const fs=require('node:fs'),path=require('node:path');
const {readSnapshot,readJson,writeImmutable,localPath}=require('./forward-tracking-store');
const {readBoundedJson}=require('./bounded-evidence-json');
const {verifyDailyCapture,hash}=require('./factor-maturity-manifest');
const {verifyAndJoin}=require('./factor-shadow-evolution');
const {evaluateForward}=require('./forward-signal-observer');
const {readResearchCalendar,symbolExchange,observedTime}=require('./research-calendar-source');
const {isAShareCalendarDate:validDay,aShareCalendarDate:day}=require('./a-share-calendar');
const {researchBoundary,allowedShadowStatus}=require('./factor-research-boundary');
const {readAgentStatus}=require('./factor-research-agent');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const policy=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,autoPromotion:false,
 eligibleForPromotion:false,productionWeightsChanged:false,prospectiveCertified:false,verifiedLive:false});
const ready='research-cycle-completed-not-certified';
function need(ok){if(!ok)throw Error('forward-progress-unverified');}
const count=n=>Number.isSafeInteger(n)&&n>=0;
const sealed=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
function qualified(event,now){
 return event?.status===ready&&researchBoundary(event)&&event.researchOnly===true&&
  allowedShadowStatus(event.shadowStatus)&&sealed(event.eventFingerprint)&&
  Number.isSafeInteger(event.checkTime)&&event.checkTime>0&&event.checkTime<=now&&
  validDay(event.sourceDay)&&event.sourceDay===day(event.checkTime)&&
  count(event.captureDays)&&event.captureDays>0&&event.captureDays<=400;
}
function target(config,event){
 need(sealed(event?.eventFingerprint));
 return localPath(path.join(config.outputDir,'forward-60',event.eventFingerprint+'.json'));
}
// Examine explicit provenance on the input, its feed and individual
// securities before conversion strips those fields. Never infer a feed
// identity from a provider name, free text or a numerical score.
const clocks=['knownAt','firstKnownAt','firstObservedAt','receivedAt','availableAt','observedAt',
 'recordedAt','retrievedAt','timestamp','publishedAt'];
function contradictory(row,cutoff,symbol,bar=false){
 if(!row||typeof row!=='object'||Array.isArray(row))return false;
 if(!researchBoundary(row)||symbol&&['symbol','code'].some(k=>Object.hasOwn(row,k)&&String(row[k])!==symbol))return true;
 for(const k of clocks){
  if(!Object.hasOwn(row,k))continue;
  const value=row[k],at=observedTime(value);
  if(!Number.isFinite(at)||at>cutoff||typeof value==='string'&&/\.\d{4,}/.test(value))return true;
  if(bar&&k==='firstObservedAt'&&at<Date.parse(row.date+'T15:00:00+08:00'))return true;
 }
 return false;
}
// Check the actual capture fields against their own snapshot, before the
// market adapter and hit/factor projections can omit those declarations.
// Nested diagnostics and exchange eligibility are not execution permissions.
function sourceMismatch(root,kind){
 const cutoff=kind==='historyFile'?root.observedAt:root.asOf;
 if(contradictory(root,cutoff)||contradictory(root.feed,cutoff))return true;
 const list=rows=>Array.isArray(rows)?rows:[];
 if(kind==='historyFile')return list(root.stocks).some(stock=>{
  const symbol=String(stock?.symbol??stock?.code??'');
  return contradictory(stock,cutoff,symbol)||list(stock?.bars).some(b=>contradictory(b,cutoff,symbol,true));
 });
 if(kind==='picksFile')return list(root.items).some(item=>
  contradictory(item,cutoff,item?.code)||list(item?.hit).some(hit=>contradictory(hit,cutoff,item?.code)));
 return list(root.rows).some(row=>{
  const symbol=String(row?.code??row?.symbol??'');
  if(row?.feed?.datasetId!==undefined&&row.feed.datasetId!==root.feed?.datasetId)return true;
  return [row,row?.feed,row?.industryEvidence,...Object.values(row?.factorEvidence??{})]
   .some(proof=>contradictory(proof,cutoff,symbol));
 });
}
function adverse(root,kind){
 if(sourceMismatch(root,kind))return true;
 const pending=[root];
 while(pending.length){
  const row=pending.pop();
  if(!row||typeof row!=='object')continue;
  if(!Array.isArray(row)&&(marketEvidenceAdverse(row)||
    Object.hasOwn(row,'isMock')&&row.isMock!==false||
    Object.hasOwn(row,'stale')&&row.stale!==false||
    [row.status,row.feedStatus].some(v=>typeof v==='string'&&
      /^(?:stale|retracted|withdrawn|revoked|invalidated|superseded|expired|conflict(?:ing)?|simulat(?:ed|ion)|synthetic|fixture|mock)$/i.test(v.trim()))||
    [row.source,row.mode].some(v=>typeof v==='string'&&/^(?:simulated|simulation|synthetic|fixture|mock|demo)$/i.test(v.trim()))))return true;
  for(const key of Object.keys(row)){
   const value=row[key];
   if(value&&typeof value==='object')pending.push(value);
  }
 }
 return false;
}
// Equal bars across symbols can still omit an open day or include a holiday.
// Check each exchange before allowing either CLI to write. Missing inputs
// remain the responsibility of the original, more specific source preflight.
function inputBlock(cycle,now,mode){
 let history;
 try{history=readJson(cycle.historyFile);}catch{return null;}
 if(history?.asOf!==day(now))return null;
 const rejected={status:'blocked-research-provenance',stage:'input',sourceDay:history.asOf,
  nextAction:'check-research-provenance',...policy};
 if(adverse(history,'historyFile'))return rejected;
 if(mode==='capture'||mode!=='observe'&&!fs.existsSync(path.join(cycle.captureDir,'receipt-'+history.asOf+'.json'))){
  for(const kind of ['picksFile','factorsFile']){
   let data;
   try{data=readJson(cycle[kind]);}catch{continue;}
   if(Number.isSafeInteger(data?.asOf)&&day(data.asOf)===history.asOf&&adverse(data,kind))return rejected;
  }
 }
 let market;
 try{market=require('./factor-authorized-market-bridge').adaptAuthorizedHistory(history,{now});}
 catch{return null;}
 const blocked={status:'blocked-session-calendar',stage:'input',sourceDay:market.asOf,
  nextAction:'check-session-calendar',...policy};
 const exchanges=new Set();
 for(const {symbol} of market.stocks){
  const exchange=symbolExchange(symbol);
  if(!['SSE','SZSE'].includes(exchange))return blocked;
  if(exchanges.has(exchange))continue;
  exchanges.add(exchange);
  const c=readResearchCalendar({symbol,asOf:now});
  // Keep pre-vintage historical replays on their original research contract.
  // No progress receipt is certified by a calendar that was then unknown.
  if(c.status!=='available'){
   if(Date.parse(c.metadata?.observedAt)>now)continue;
   return blocked;
  }
  const from=market.calendar[0]>c.calendar.from?market.calendar[0]:c.calendar.from;
  const observed=market.calendar.filter(d=>d>=from);
  const expected=c.tradeDates.filter(d=>d>=from&&d<=market.asOf);
  if(!expected.length||hash(observed)!==hash(expected))return blocked;
 }
 return null;
}
function tradingDays(cohort,asOf,now){
 const exchanges=new Map();
 for(const {symbol} of cohort.signals){
  const exchange=symbolExchange(symbol);
  need(['SSE','SZSE'].includes(exchange));
  if(exchanges.has(exchange))continue;
  const calendar=readResearchCalendar({symbol,asOf:now});
  need(calendar.status==='available');
  const days=calendar.tradeDates.filter(d=>d>=cohort.signals[0].signalDate&&d<=asOf);
  need(days[0]===cohort.signals[0].signalDate&&days.at(-1)===asOf);
  exchanges.set(exchange,days);
 }
 const [first,...others]=exchanges.values();
 need(first&&others.every(rows=>hash(rows)===hash(first)));
 return first;
}
// Only independently recorded observation days count. A single import
// containing 60 bars supplies one observation, even when T+60 has matured.
function observedDays(dir,capture,current,days,now){
 const history=localPath(path.join(dir,'forward-tracking-history'));
 const files=fs.readdirSync(history).filter(n=>/^\d{8}-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
 need(files.length===current.revision&&files.length<=1500);
 const expected=new Set(days.slice(1,61)),seen=new Set();
 let last=0;
 for(const [i,name] of files.entries()){
  need(Number(name.slice(0,8))===i+1);
  const date=name.slice(9,-5);
  if(date>days[60]&&i+1!==files.length)continue;
  const snap=readSnapshot(path.join(history,name)),r=snap?.report;
  need(r&&snap.revision===i+1&&r.asOf===date&&r.observedAt>=last&&day(r.observedAt)===date);
  if(i+1===files.length)need(current.integrity===snap.integrity);
  verifyAndJoin(capture.features,r,now);
  last=r.observedAt;
  if(expected.has(date))seen.add(date);
 }
 return {elapsed:expected.size,recorded:seen.size,missing:expected.size-seen.size};
}
// Recheck the event's configured cycle and the archive inventory on reads.
// No outcomes are opened by the preflight. The analysis worker alone verifies
// payloads, so a status read cannot inspect an unregistered test set.
function inventory(config,event){
 const {cycle}=config,asOf=event.sourceDay;
 const receipts=fs.readdirSync(localPath(cycle.captureDir)).filter(n=>/^receipt-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
 need(receipts.length===event.captureDays);
 // Verify every counted day and include the original input identity, even
 // when two captures produced the same signals and feature values.
 let first;
 const frozen=receipts.map(name=>{
  const entry=verifyDailyCapture(path.join(cycle.captureDir,name),{now:event.checkTime});
  const {integrity,...receipt}=readJson(entry.receiptFile);
  need(integrity===hash(receipt)&&receipt.canTrade===false&&receipt.signalDay===entry.date&&
   receipt.cohortFingerprint===entry.cohort.fingerprint&&receipt.featureFingerprint===entry.features.fingerprint);
  first??=entry;
  return [name,integrity];
 });
 const days=tradingDays(first.cohort,asOf,event.checkTime);
 const dir=localPath(path.join(cycle.trackingDir,first.date));
 const history=localPath(path.join(dir,'forward-tracking-history'));
 need(!fs.existsSync(path.join(dir,'forward-tracking-history.pending')));
 const files=fs.readdirSync(history).filter(n=>/^\d{8}-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
 need(files.length&&files.length<=1500&&files.at(-1).slice(9,-5)===asOf);
 const describe=file=>{
  const st=fs.lstatSync(localPath(file),{bigint:true});
  need(st.isFile()&&st.size>0n&&st.nlink===1n);
  return [String(st.size),String(st.mtimeNs),String(st.ctimeNs),String(st.ino)];
 };
 const slots=files.map((name,i)=>{
  need(Number(name.slice(0,8))===i+1&&days.includes(name.slice(9,-5)));
  return [name,...describe(path.join(history,name))];
 });
 const due=days.slice(1,61),sessions=new Set(files.map(n=>n.slice(9,-5)));
 const inventoryHash=hash({cycle:hash(cycle),frozen,cohort:first.cohort.fingerprint,
  factors:first.features.fingerprint,days,slots,current:describe(path.join(dir,'current.json'))});
 return {first,days,dir,inventoryHash,recorded:due.filter(d=>sessions.has(d)).length};
}
function build(config,event){
 const {cycle}=config,now=event.checkTime,asOf=event.sourceDay;
 const {first,days,dir,inventoryHash}=inventory(config,event);
 const current=readSnapshot(path.join(dir,'current.json'));
 const market=readJson(cycle.marketFile);
 need(market.asOf===asOf&&day(market.observedAt)===asOf&&market.observedAt<=now&&
  hash(market.calendar.filter(d=>d>=first.date))===hash(days));
 const bySymbol=new Map(market.stocks.map(s=>[s.symbol,s]));
 need(bySymbol.size===market.stocks.length);
 const symbols=[...new Set(first.cohort.signals.map(s=>s.symbol))];
 const report=evaluateForward(first.cohort,{...market,stocks:symbols.map(s=>bySymbol.get(s))},{now});
 need(current?.report&&hash(report)===hash(current.report));
 const clock=observedDays(dir,first,current,days,now);
 const labels={observed:0,missingOrSuspended:0,corporateAction:0,immature:0};
 for(const r of report.records){
  const w=r.windows.find(x=>x.tradingDays===60);
  need(w&&w.targetDate===(days[60]??null));
  if(!days[60]){need(w.status==='calendar-incomplete'&&w.priceReturnPct===null);labels.immature++;}
  else if(w.status==='observed'&&Number.isFinite(w.priceReturnPct))labels.observed++;
  else if(w.status==='missing-or-suspended')labels.missingOrSuspended++;
  else if(w.status==='corporate-action-unresolved')labels.corporateAction++;
  else need(false);
 }
 return {schemaVersion:1,inventoryHash,eventFingerprint:event.eventFingerprint,checkTime:now,
  firstDay:first.date,asOf,targetDay:days[60]??null,frozenDays:event.captureDays,signals:report.records.length,
  ...clock,...labels,...policy};
}
function validate(p,event){
 need(p?.schemaVersion===1&&p.eventFingerprint===event.eventFingerprint&&p.checkTime===event.checkTime&&
  p.asOf===event.sourceDay&&p.frozenDays===event.captureDays&&validDay(p.firstDay)&&p.firstDay<=p.asOf&&
  Object.keys(policy).every(k=>p[k]===policy[k])&&
  [p.elapsed,p.recorded,p.missing,p.signals,p.immature,p.observed,p.missingOrSuspended,p.corporateAction].every(count)&&
  p.elapsed<=60&&p.elapsed===p.recorded+p.missing&&p.signals>=5&&p.signals<=500&&
  p.signals===p.immature+p.observed+p.missingOrSuspended+p.corporateAction&&
  (p.elapsed===60?validDay(p.targetDay)&&p.targetDay>p.firstDay&&p.targetDay<=p.asOf&&p.immature===0:
   p.targetDay===null&&p.immature===p.signals));
 const {firstDay,asOf,targetDay,frozenDays,signals,elapsed,recorded,missing,observed,missingOrSuspended,corporateAction,immature}=p;
 return {status:'recorded',firstDay,asOf,targetDay,frozenDays,signals,elapsed,recorded,missing,
  observed,missingOrSuspended,corporateAction,immature,...policy};
}
function readProgress(config,event,now=Date.now()){
 try{
  if(!qualified(event,now))return {status:'unavailable',...policy};
  const file=target(config,event);
  const {integrity,...p}=readBoundedJson(file,{maxBytes:4096,requireMode600:true,rejectPublic:true});
  need(integrity===hash(p));
  // Old projections without a worker receipt stay unverified. The reader
  // cannot reconstruct these counts by opening held-out outcomes.
  const receipt=readBoundedJson(file+'.counts',{maxBytes:512,requireMode600:true,rejectPublic:true});
  need(receipt?.event===event.eventFingerprint&&receipt.projection===integrity);
  const evidence=inventory(config,event);
  need(p.inventoryHash===evidence.inventoryHash&&p.firstDay===evidence.first.date&&
   p.signals===evidence.first.cohort.signals.length&&p.targetDay===(evidence.days[60]??null)&&
   p.elapsed===Math.min(evidence.days.length-1,60)&&p.recorded===evidence.recorded);
  return validate(p,event);
 }catch{return {status:'unverified',...policy};}
}
// A progress projection must never change the committed worker's outcome
// or authorize a second trial if its own write fails.
function recordProgress(config,event,now){
 if(event?.status!==ready)return event;
 try{
  need(qualified(event,now)&&event.checkTime===now);
  need(readAgentStatus(config.outputDir).eventFingerprint===event.eventFingerprint);
  const p=build(config,event);
  validate(p,event);
  const file=target(config,event),dir=path.dirname(file);
  fs.mkdirSync(dir,{recursive:true,mode:0o700});
  need((fs.lstatSync(dir).mode&0o077)===0&&readAgentStatus(config.outputDir).eventFingerprint===event.eventFingerprint);
  const integrity=hash(p);
  writeImmutable(file,JSON.stringify({...p,integrity})+'\n');
  writeImmutable(file+'.counts',JSON.stringify({event:event.eventFingerprint,projection:integrity})+'\n');
  return {...event,forward60:readProgress(config,event,now)};
 }catch{return {...event,forward60:{status:'unverified',...policy}};}
}
module.exports={recordProgress,readProgress,inputBlock};
