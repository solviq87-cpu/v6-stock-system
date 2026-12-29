'use strict';
// One bounded pass of the existing owner poll. All writes use the original
// observation journal, raw-response quota and evidence revision chain.
const path=require('node:path');
const access=require('./market-intake');
const {files}=require('./supply');
const {readRoster,verifiedBoardCoverage}=require('./ranked-roster');
const {aShareCalendarDate,assessDailyBarFinality,knownOnMarketDay}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {fetchPublicStockHistory,isPublicAshareSymbol}=require('../core/public-stock-history');
const {archiveRawEvidence,historySummary,retainStockObservation}=require('../core/stock-observation-store');
const {freezeResearchEvidenceBundle,readResearchEvidenceBundle}=require('../core/research-evidence-bundle');

const provider='eastmoney',priceBasis='unadjusted';
function resolveDay(clock,check){
 if(process.env.V6_LOCAL_READONLY_MARKET==='1'||check?.()!==true||!access.permitted())return null;
 const now=clock(),day=aShareCalendarDate(now);
 return tradeDay(day)&&assessDailyBarFinality(day,{observedAt:now,now}).usable?day:null;
}
function accepted(history,code,roster,day,now){
 const {stock,provenance,rawEvidence,retrievedAt}=history;
 return history.status==='observed-unverified'&&!history.clockInvalid&&history.researchOnly===true&&
  history.canNotify===false&&history.canTrade===false&&history.verifiedLive===false&&
  history.source===provider&&history.provider===provider&&history.priceBasis===priceBasis&&
  stock?.symbol===code&&stock.name===roster.names.get(code)&&stock.priceBasis===priceBasis&&
  stock.source===provider&&stock.provider===provider&&stock.observedAt===retrievedAt&&
  stock.bars.at(-1)?.date===day&&history.futureCount===0&&history.duplicateCount===0&&
  provenance?.rawHash===rawEvidence?.sha256&&history.rawHash===rawEvidence?.sha256&&
  history.units?.volume==='shares'&&history.units.amount==='CNY'&&
  knownOnMarketDay(retrievedAt,day,now)&&assessDailyBarFinality(day,{observedAt:retrievedAt,now}).usable;
}

function createDailySupply(root,{clock=Date.now,requestJson}={}){
 const evidence=path.join(root,files[0]),observations=path.dirname(path.join(root,files[1]));
 const published=(symbol,day)=>{
  const existing=readResearchEvidenceBundle(evidence,{symbol,provider,asOf:clock()});
  // Never supersede a separate manual capture, its withdrawal or market
  // context just to get a second copy of the same history.
  return !!existing&&aShareCalendarDate(existing.decisionAt)===day;
 };
 let stats={status:'idle'},processed=new Set(),running=false;
 const status=()=>({...stats});
 async function poll({check,changed,focus=[]}={}){
  if(running)return status();
  const day=resolveDay(clock,check);
  if(!day)return {status:'standby'};
  if(day!==stats.day){
   stats={day,status:'pending',attempted:0,archived:0,existing:0,unavailable:0,expected:null};
   processed=new Set();
  }
  if(stats.status==='storage-blocked'||stats.status==='finished-pass'||stats.resumeAt>clock())return status();
  running=true;
  let stop=false;
  try{
   const roster=readRoster(path.join(root,'data','exchange-roster'),day,{privateOnly:true});
   if(!verifiedBoardCoverage(roster,clock())){
    stats.status='roster-missing';return status();
   }
   if(stats.roster&&stats.roster!==roster.sha256){
    stats.status='roster-conflict';return status();
   }
   stats.roster=roster.sha256;
   stats.expected=roster.codes.size;
   const todo=[...new Set([...focus,...roster.codes])].filter(code=>roster.codes.has(code)&&!processed.has(code));
   const assertCurrent=()=>{
    if(resolveDay(clock,check)!==day){stop=true;throw Error('收盘采集时段、权限或主实例已变化');}
   };
   stats.status='collecting';
   stats.resumeAt=null;
   let newlyArchived=0;
   for(const code of todo.slice(0,16)){
    assertCurrent();
    if(!isPublicAshareSymbol(code)){stats.unavailable++;processed.add(code);continue;}
    if(published(code,day)){stats.existing++;processed.add(code);continue;}
    stats.attempted++;
    const history=await fetchPublicStockHistory({symbol:code,provider},{now:clock,requestJson,assertCurrent});
    assertCurrent();
    const refusal=history.errors.find(e=>e.code==='MARKET_RESTRICTED');
    if(refusal){
     stats.status='supplier-restricted';
     stats.resumeAt=Number.isSafeInteger(refusal.resumeAt)?refusal.resumeAt:Number.MAX_SAFE_INTEGER;
     break;
    }
    if(!accepted(history,code,roster,day,clock())){
     stats.unavailable++;processed.add(code);continue;
    }
    // Another original writer may have won while this request was queued.
    if(published(code,day)){stats.existing++;processed.add(code);continue;}
    const rawEvidence=archiveRawEvidence(observations,history.rawEvidence,assertCurrent);
    const {stock,retrievedAt:observedAt,provenance:sourceEvidence,units}=history;
    const trigger='personal-daily';
    const {observationHash}=retainStockObservation(observations,
     {stock,observedAt,context:{sourceEvidence,units,rawEvidence,trigger}},assertCurrent);
    const sourceRefs=[{...rawEvidence,source:provider,url:sourceEvidence.requestUrl,receivedAt:observedAt}];
    freezeResearchEvidenceBundle(evidence,{symbol:code,provider,priceBasis,decisionAt:clock(),
     observationHash,history:historySummary(history),trigger,sourceRefs},assertCurrent);
    processed.add(code);
    stats.archived++;
    if(++newlyArchived===1)await changed?.();
   }
   if(newlyArchived>1)await changed?.();
   if(stats.status==='collecting')stats.status=processed.size===stats.expected?'finished-pass':'pending';
  }catch{
   // Refuse further acquisition on any integrity, quota or persistence error.
   // No automatic deletion of receipts, rotation or supplier fallback.
   stats.status=stop?'standby':'storage-blocked';
  }finally{running=false;}
  return status();
 }
 return {poll,status};
}
module.exports={createDailySupply};
