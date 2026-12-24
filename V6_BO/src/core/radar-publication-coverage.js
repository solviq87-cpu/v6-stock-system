'use strict';
// Track only the exact groups admitted by an ORIGINAL committed market publication.
// A monitor replacement, later publication, duplicate, stale quote or failed
// queue must never inflate that publication's dated listing denominator.
const {aShareCalendarDate:dayOf,isAShareCalendarDate:dayOK,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {createPatternBatch,projectPatternBatch}=require('./radar-pattern-execution');
const {RULES}=require('./radar-rule-execution');
const LIMIT=6500;
const MODES=Object.freeze(['evaluated','reused','duplicate','quote-blocked','older-quote']);
const KEYS=Object.freeze(['pending',...MODES,'superseded','abandoned']);
const time=v=>Number.isSafeInteger(v)&&v>0&&v<=MAX_MARKET_INSTANT;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const codeOK=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const count=v=>Number.isSafeInteger(v)&&v>=0&&v<=LIMIT;
const pct=(n,d)=>+(100*n/d).toFixed(2);
function projectPublicationCoverage(r,{day,now}={}){
 if(!dayOK(day)||!time(now)||dayOf(now)!==day||r?.schemaVersion!==1||
    r.scope!=='original-market-publication-dated-listing'||r.day!==day||
    !hash(r.snapshotVersion)||!hash(r.rosterSha256)||
    ![r.rosterReceivedAt,r.receivedAt,r.checkedAt].every(t=>time(t)&&t<=now&&dayOf(t)===day)||
    r.rosterReceivedAt>r.receivedAt||r.receivedAt>r.checkedAt||
    ![r.listed,r.receivedListed,r.outsideRoster].every(count)||r.listed===0||r.receivedListed>r.listed||
    r.receivedListed+r.outsideRoster>LIMIT||r.fullMarketCertified!==false||r.allRulesCertified!==false||
    r.canTrade!==false||r.tradablePopulation!==null||
    !r.counts||!KEYS.every(k=>count(r.counts[k]))||
    KEYS.reduce((n,k)=>n+r.counts[k],0)!==r.receivedListed)return null;
 const counts=Object.fromEntries(KEYS.map(k=>[k,r.counts[k]]));
 const processed=MODES.reduce((n,k)=>n+counts[k],0),evaluated=counts.evaluated,accounted=evaluated+counts.reused;
 const branches=r.branches;
 if(branches!==undefined&&(!['checked','notChecked','missing','withMatch'].every(k=>count(branches?.[k]))||
    branches.checked+branches.notChecked+branches.missing!==accounted||branches.withMatch>branches.checked))return null;
 const patterns=!counts.pending&&projectPatternBatch(r.patternExecution,counts,{publication:true});
 return {schemaVersion:1,...(patterns?{patternExecution:patterns}:{}),...(branches?{branches:{checked:branches.checked,notChecked:branches.notChecked,
   missing:branches.missing,withMatch:branches.withMatch}}:{}),scope:r.scope,day,snapshotVersion:r.snapshotVersion,rosterSha256:r.rosterSha256,
  rosterReceivedAt:r.rosterReceivedAt,receivedAt:r.receivedAt,checkedAt:r.checkedAt,
  listed:r.listed,receivedListed:r.receivedListed,outsideRoster:r.outsideRoster,missingListed:r.listed-r.receivedListed,
  counts,processedListed:processed,evaluatedListed:evaluated,evaluationAccountedListed:accounted,
  processedPct:pct(processed,r.listed),evaluatedPct:pct(evaluated,r.listed),evaluationAccountedPct:pct(accounted,r.listed),
  status:counts.pending?'pending':accounted===r.listed?'settled-received-scope':'settled-with-gaps',
  fullMarketCertified:false,allRulesCertified:false,tradablePopulation:null,canTrade:false};
}
function createRadarPublicationCoverage({receivedAt,snapshotVersion,roster,groups,now=receivedAt}={}){
 if(!time(receivedAt)||!time(now)||now<receivedAt||dayOf(now)!==dayOf(receivedAt)||!hash(snapshotVersion))return null;
 const day=dayOf(receivedAt);
 if(roster?.day!==day||!time(roster.receivedAt)||dayOf(roster.receivedAt)!==day||roster.receivedAt>receivedAt||
    !hash(roster.sha256)||roster.changes?.status==='differences-pending'||
    !(roster.codes instanceof Set)||!count(roster.codes.size)||!roster.codes.size||![...roster.codes].every(codeOK)||
    !(groups instanceof Map)||!count(groups.size))return null;
 const pending=new Map();
 for(const [code,group] of groups){
  if(!codeOK(code)||!Array.isArray(group)||!group.length||group.length>2||!group.every(q=>q?.code===code))return null;
  if(roster.codes.has(code))pending.set(code,group);
 }
 const counts=Object.fromEntries(KEYS.map(k=>[k,0]));counts.pending=pending.size;
 const meta={schemaVersion:1,scope:'original-market-publication-dated-listing',day,snapshotVersion,rosterSha256:roster.sha256,
  rosterReceivedAt:roster.receivedAt,receivedAt,listed:roster.codes.size,receivedListed:pending.size,outsideRoster:groups.size-pending.size,
  fullMarketCertified:false,allRulesCertified:false,tradablePopulation:null,canTrade:false};
 let checkedAt=now,invalid=false;
 function advance(at){
  if(!time(at)||at<checkedAt||dayOf(at)!==day){invalid=true;return false;}
  checkedAt=at;return true;
 }
 // A producer invocation may return before checking even one branch.
 // Count distinct listed symbols and never turn a missing receipt into a miss.
 const patterns=createPatternBatch({publication:true});
 let patternError=false;
 const branches={checked:0,notChecked:0,missing:0,withMatch:0};
 function record(code,group,mode,at,checks){
  if(invalid||!pending.has(code)||pending.get(code)!==group||!MODES.includes(mode)&&mode!=='superseded'||
     mode!=='superseded'&&group.length!==(mode==='duplicate'?2:1))return false;
  if(!advance(at))return false;
  if(mode==='evaluated'||mode==='reused'){
   try{patterns.record(mode,checks?.patternChecks);}catch{patternError=true;}
   const results=RULES.map(id=>checks?.[id]);
   if(!results.every(x=>['matched','checked-no-hit','not-checked'].includes(x)))branches.missing++;
   else if(results.every(x=>x==='not-checked'))branches.notChecked++;
   else{branches.checked++;if(results.includes('matched'))branches.withMatch++;}
  }
  pending.delete(code);counts.pending--;counts[mode]++;return true;
 }
 function abandon(at){
  if(invalid||!pending.size)return false;
  if(!advance(at))return false;
  counts.abandoned+=pending.size;counts.pending=0;pending.clear();return true;
 }
 function receipt(){return invalid?null:{...meta,checkedAt,counts:{...counts},branches:{...branches},
   ...(!patternError&&!counts.pending?{patternExecution:patterns.finish()}:{})};}
 return {record,abandon,receipt};
}
module.exports={createRadarPublicationCoverage,projectPublicationCoverage};
