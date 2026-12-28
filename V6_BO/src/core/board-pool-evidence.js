'use strict';
// Board lists establish membership, never price, trading permission or risk
// for a different security. Keep omissions unknown and reject contradictions.
const {watchQuoteBatch}=require('./quote-batch-watch');
const {aShareCalendarDate}=require('./a-share-calendar');
const {researchReceiptLayers,validResearchContext,sameResearchBatch}=require('./market-research-context');
const {researchInstant}=require('./observed-market-timing');
const {sourceQuoteTimeSeconds}=require('./market-snapshot-quote-time');
const {BASE_QUOTE_MAX_AGE_MS}=require('./quote-observation-view');
const {normalizeDay}=require('./limit-reason-evidence');
const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const atDay=(t,day,at)=>Number.isSafeInteger(t)&&t>0&&t<=at&&aShareCalendarDate(t)===day;
const validDate=(day,value)=>value==null||normalizeDay(value)===day;
function expiry(...rows){
 let end=Infinity;
 for(const row of rows)for(const item of researchReceiptLayers(row)){
  for(const key of ['validUntil','expiresAt'])if(item?.[key]!=null)
   end=Math.min(end,researchInstant(item[key])??0);
 }
 return end;
}
function usable(row,day,at){
 if(!row||typeof row!=='object'||Array.isArray(row)||!validResearchContext(row,day,at))return false;
 for(const item of researchReceiptLayers(row)){
  if(!item||typeof item!=='object')continue;
  if(item.stale===true||item.currentSourceConfirmed===false||item.source==='local-cache'||
     item.membershipStatus==='invalid'||item.fieldIssues?.f124||item.complete===false)return false;
  for(const key of ['effectiveFrom','effectiveTo','effectiveThrough']){
   if(item[key]==null)continue;
   const date=normalizeDay(item[key]);
   if(!date||(key==='effectiveFrom'?date>day:date<day))return false;
  }
  for(const key of ['publishedAt','sourceTimestamp','quoteAt','membershipQuoteAt']){
   if(item[key]==null)continue;
   const receipt=item.receivedAt==null?at:researchInstant(item.receivedAt);
   if(receipt==null||!atDay(researchInstant(item[key]),day,Math.min(at,receipt)))return false;
  }
 }
 return true;
}
function membershipFields(response,raw,boardCode,receivedAt){
 const day=aShareCalendarDate(receivedAt);
 const tick=sourceQuoteTimeSeconds(raw?.f124);
 const validUntil=expiry(response,response?.data,raw);
 const valid=(response?.rc==null||response.rc===0)&&response?.success!==false&&
  [response,response?.data,raw].every(x=>usable(x,day,receivedAt)&&
    (x.boardCode==null||x.boardCode===boardCode))&&sameResearchBatch(response,response?.data,raw)&&
    [raw?.code,raw?.symbol].every(v=>v==null||v===raw.f12)&&
    (raw.f124==null||raw.f124==='-'||atDay(tick,day,receivedAt))&&
    (raw.quoteAt==null||tick===researchInstant(raw.quoteAt));
 return {boardCode,membershipQuoteAt:tick,membershipStatus:!valid?'invalid':tick===null?'unverified':'observed',
  source:'eastmoney',receivedAt,stale:!valid,...(Number.isFinite(validUntil)?{validUntil}:{})};
}
function memberValid(row,board,day,at){
 return codeOK(row?.code)&&usable(row,day,at)&&
  (row.boardCode==null||row.boardCode===board)&&
  [row.receivedAt,row.membershipQuoteAt].every(t=>t==null||atDay(t,day,at)&&at-t<=BASE_QUOTE_MAX_AGE_MS)&&
  (row.membershipStatus!=='observed'||observedMember(row,board,day,at));
}
function observedMember(row,board,day,at){
 return row?.boardCode===board&&row.source==='eastmoney'&&row.membershipStatus==='observed'&&
  atDay(row.receivedAt,day,at)&&atDay(row.membershipQuoteAt,day,row.receivedAt);
}
function limitRowValid(row,receipt,day,at){
 const fact=row?.factEvidence,research=row?.researchEvidence,pool=row?.poolEvidence;
 return codeOK(row?.code)&&Number.isSafeInteger(row.limitUpCount)&&row.limitUpCount>0&&row.streakCont!==false&&
  usable(row,day,at)&&sameResearchBatch(row,receipt,fact,research,pool)&&
  (row.receivedAt==null||receipt?.receivedAt==null||row.receivedAt===receipt.receivedAt)&&
  (pool==null||pool.receivedAt===row.receivedAt&&validDate(day,pool.requestedDay))&&
  (row.sourceEventAt==null||atDay(row.sourceEventAt,day,row.receivedAt??at))&&
  (fact==null||fact.kind==='provider-limit-up-pool-record'&&fact.observedAt===row.receivedAt)&&
  (research==null||research.receivedAt===row.receivedAt)&&
  [fact,research,pool].every(item=>item==null||usable(item,day,at)&&item.source===row.src&&
   (item.code==null||item.code===row.code)&&(item.symbol==null||item.symbol===row.code));
}
function sectorWindow(state,sector,at){
 const day=aShareCalendarDate(at),original=state.ztPool||[],group=sector.arr||[];
 const receipt=state.ztPoolSourceStatus;
 if(!group.length)return {day,observed:!!sector.sectorFlow,leader:null,limitAt:null,validUntil:expiry(sector.sectorFlow)};
 if(!validDate(day,state.ztDay)||state.ztDayProbed===false||state.ztPoolFetchOk===false||
   receipt!=null&&(receipt.status!=='ready'||!usable(receipt,day,at)||
     !validDate(day,receipt.requestedTradeDate)||receipt.receivedAt!=null&&state.ztPoolFetchedAt!=null&&
       receipt.receivedAt!==state.ztPoolFetchedAt))return null;
 let validUntil=expiry(receipt);
 const seen=new Set();
 for(const row of group){
  if(!limitRowValid(row,receipt,day,at)||seen.has(row.code)||row.sector!=null&&row.sector!==sector.sec)return null;
  seen.add(row.code);
  const matches=original.filter(r=>r.code===row.code);
  for(const item of [row,...matches])validUntil=Math.min(validUntil,
   expiry(item,item.factEvidence,item.researchEvidence,item.poolEvidence));
  if(original.length&&(matches.length!==1||!limitRowValid(matches[0],receipt,day,at)||
     matches[0].sector!=null&&matches[0].sector!==sector.sec||matches[0].limitUpCount!==row.limitUpCount||matches[0].receivedAt!==row.receivedAt||
     !sameResearchBatch(row,matches[0])))return null;
 }
 const leader=sector.leader||group.find(item=>item.limitUpCount===sector.lb)||null;
 if(leader&&(!seen.has(leader.code)||!limitRowValid(leader,receipt,day,at)||
    group.find(x=>x.code===leader.code).limitUpCount!==sector.lb))return null;
 const observed=original.length>0&&state.ztDayProbed===true&&state.ztPoolFetchOk===true&&
   receipt?.sourceTradeDate===day&&receipt.requestedTradeDate===day&&atDay(receipt.receivedAt,day,at)&&
   group.every(r=>r.src==='em'&&r.sourceTradeDate===day&&r.tradeDate===day&&r.receivedAt===receipt.receivedAt);
 return {day,observed,leader:leader?.code??null,limitAt:receipt?.receivedAt??null,validUntil};
}
function boardWindow(state,sector,board,members,at){
 const window=sectorWindow(state,sector,at);
 if(!window||!Array.isArray(members)||!members.length)return null;
 const {day,leader}=window,byCode=new Map(),invalid=new Set();
 for(const row of members){
  const code=row?.code;
  if(byCode.has(code)||!memberValid(row,board,day,at))invalid.add(code);
  else byCode.set(code,row);
 }
 if(leader&&invalid.has(leader))return null;
 const lead=leader&&byCode.get(leader);
 const leaderBound=!leader||observedMember(lead,board,day,at);
 const sealed=new Set([...(state.ztPool||[]),...(sector.arr||[])].map(r=>r.code));
 let validUntil=window.validUntil;
 for(const [code,row] of byCode)if(!invalid.has(code)){
  validUntil=Math.min(validUntil,expiry(row));
  for(const t of [row.membershipQuoteAt,row.receivedAt])if(t!=null)validUntil=Math.min(validUntil,t+BASE_QUOTE_MAX_AGE_MS);
 }
 const unchanged=watchQuoteBatch(members);
 if(lead&&members.some(row=>row&&row!==lead&&!sameResearchBatch(row,lead)))return null;
 function current(now){
  if(now<at||now>validUntil||!unchanged()||aShareCalendarDate(now)!==day)return false;
  const latest=sectorWindow(state,sector,now);
  if(!latest||latest.observed!==window.observed||latest.limitAt!==window.limitAt||latest.leader!==leader)return false;
  for(const [code,row] of byCode)if(!invalid.has(code)&&!memberValid(row,board,day,now))return false;
  return true;
 }
 const accepts=code=>!invalid.has(code)&&byCode.has(code);
 function read(stock){
  const member=byCode.get(stock.code);
  if(!accepts(stock.code)||!memberValid(member,board,day,at)||lead&&!memberValid(lead,board,day,at))return null;
  const observed=window.observed&&leaderBound&&observedMember(member,board,day,at)&&
   (!leader||sameResearchBatch(member,lead)&&member.receivedAt===lead.receivedAt);
  return {status:observed?'observed':'unverified',code:stock.code,sector:sector.sec,boardCode:board,tradeDate:day,
   membershipSource:member.source??null,observedAt:at,memberAt:member.membershipQuoteAt??null,receivedAt:member.receivedAt??null,quoteAt:stock.quoteAt??null,
   leaderCode:leader,leaderMemberAt:lead?.membershipQuoteAt??null,limitAt:window.limitAt,
   researchOnly:true,canTrade:false,canNotify:false,historicalMembershipVerified:false};
 }
 return {sealed,accepts,read,current,validUntil};
}
function exclude(coverage,reason,code){
 const groups=coverage.excluded??={};
 (groups[reason]??=[]).push(codeOK(code)?code:null);
 return false;
}
function screenMember(stock,scope,coverage,low,high,junk){
 if(scope.sealed.has(stock.code))return exclude(coverage,'sealed',stock.code);
 if(!Number.isFinite(stock.pct)||stock.pct<low||stock.pct>high)return exclude(coverage,'returnRange',stock.code);
 if(junk(stock.name))return exclude(coverage,'namePolicy',stock.code);
 return true;
}
function finishBoardRows(rows,coverage){
 const names=new Set(),unique=[];
 for(const row of rows){
  if(names.has(row.code)){exclude(coverage,'repeat',row.code);continue;}
  names.add(row.code);
  if(unique.length>=12)exclude(coverage,'displayLimit',row.code);
  unique.push(row);
 }
 rows.splice(0,rows.length,...unique);
 coverage.selected=Math.min(unique.length,12);
 return unique.slice(0,12);
}
module.exports={membershipFields,boardWindow,exclude,screenMember,finishBoardRows};
