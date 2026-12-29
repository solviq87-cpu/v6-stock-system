'use strict';
// Evidence-only annotation of an existing publication. No research match
// can create a pool member, change a production score or enter delivery.
const {settings,catalog,evaluateResearch36,declaredProofProblem}=require('../strategy/research36-evaluation');
const {knownOnMarketDay}=require('../core/a-share-calendar');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {barValid,currentClosedLimitPool}=require('../core/learning-outcome-integrity');
const {verifiedRows}=require('../core/fund-history-cache');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {candidateRiskVeto}=require('../core/candidate-entry-receipt');
const {historicalInput}=require('../server/personal-risk');
const {closeAt,security}=require('../server/personal-daily-store');
const {settledSeries}=require('./daily-models');
const {replayedDaily}=require('./supply');
const {observedPool}=require('./relay');
const {boardHeight}=require('./relay-theme');
const {directory}=require('./directory');
const poolIds=new Set(directory.map(p=>p.id));
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const enabled=settings().filter(s=>s.enabled&&s.weight>0).length;

function catalogView(){
 return settings().map(s=>({...s,familyLabel:catalog.families[s.family],researchOnly:true}));
}
function selected(S,view,now){
 const found=new Map();
 for(const pool of view.pools){
  if(!poolIds.has(pool.id)||!['partial','complete'].includes(pool.status)||pool.day!==S.day||
     pool.validUntil!=null&&pool.validUntil<=now)continue;
  for(const row of pool.items){
   const {code,name,day,selectedAt}=row;
   if(!hash(row.signalId)||day!==S.day||!knownOnMarketDay(selectedAt,day,now)||
      row.validUntil!=null&&row.validUntil<=now||row.newsStatus==='blocked'||
      historicalInput(row)||marketEvidenceAdverse(row)||candidateRiskVeto(row)||
      [row.receivedAt,row.sourceAt].some(t=>t!=null&&!knownOnMarketDay(t,day,selectedAt))||
      row.sourceAt>(row.receivedAt??selectedAt))continue;
   const expected=(S.dailyRoster??S.roster)?.names?.get(code)??security(code)?.name;
   if(!expected||expected!==name)continue;
   const old=found.get(code);
   if(!old||old.selectedAt<selectedAt)found.set(code,row);
  }
 }
 return found.values();
}

// research36-observation.js uses the session end as a period label. For a
// revalidated raw history, availability and archival time are separate clocks.
// Never derive either from the worker's evaluation time. Other inputs must
// already carry their own complete per-bar proofs.
function series(S,row,settled,next){
 const {code,name,day,selectedAt}=row,k=S.klines?.get(code);
 if(!k||k.name!==name||k.priceBasis!=='unadjusted'||!knownOnMarketDay(k.receivedAt,day,selectedAt)||
    !settledSeries(k,code,day,selectedAt,settled)||candidateRiskVeto(k)||historicalInput(k))return [];
 const replay=replayedDaily(k),bars=[];
 for(const b of k.rows){
  if(!barValid(b)||(bars.length?next(bars.at(-1).date)!==b.date:!tradeDay(b.date))||
     historicalInput(b)||candidateRiskVeto(b)||b.corporateAction)return [];
  if(replay){
   if(b.knownAt!==k.receivedAt||!knownOnMarketDay(k.archiveRecordedAt,day,selectedAt)||
      k.archiveRecordedAt<b.knownAt)return [];
   bars.push({...b,source:k.source,priceBasis:k.priceBasis,final:true,
    observedAt:closeAt(b.date),availableAt:b.knownAt,recordedAt:k.archiveRecordedAt,
    timeBasis:'session-period-end',finalityBasis:'local-1510-cutoff-not-supplier-certified'});
  }else{
   if(b.source!==(k.source??k.src)||b.observedAt<closeAt(b.date)||b.availableAt>k.receivedAt||
      b.recordedAt>selectedAt||declaredProofProblem(b,code,selectedAt))return [];
   bars.push(b);
  }
 }
 return bars;
}

// Same five-session window and trailing positive streak as the original
// research36-observation adapter, using the worker's verified funds only.
function funds(S,row,bars){
 const {code,day,selectedAt}=row;
 if(bars.length<5)return {};
 const rows=verifiedRows(S.fundDays?.get(code),{code,day,now:selectedAt})?.slice(-5);
 const last=rows?.at(-1);
 if(rows?.length!==5||!hash(last.rawHash)||!hash(last.evidenceHash)||
    !knownOnMarketDay(last.archiveRecordedAt,day,selectedAt)||
    last.archiveRecordedAt<last.retrievedAt||last.retrievedAt<closeAt(day)+600000||
    rows.some((r,i)=>r.date!==bars.at(i-5).date||r.code!==code||r.source!=='eastmoney'||
     !Number.isFinite(r.main)||r.rawHash!==last.rawHash||r.evidenceHash!==last.evidenceHash||
     r.archiveRecordedAt!==last.archiveRecordedAt||r.retrievedAt!==last.retrievedAt))return {};
 let streak=0;
 for(let i=4;i>=0&&rows[i].main>0;i--)streak++;
 const proof=(value,unit)=>({code,value,unit,source:'eastmoney-order-size-estimate',
   evidenceId:last.rawHash,observedAt:closeAt(day),availableAt:last.retrievedAt,
   recordedAt:last.archiveRecordedAt,timeBasis:'session-period-end'});
 return {positiveFlowDays:proof(streak,'trading-days'),flowCoverageDays:proof(rows.length,'trading-days'),
   netFlow5:proof(rows.reduce((sum,r)=>sum+r.main,0),'CNY')};
}

function closedMembers(S,now){
 if(!currentClosedLimitPool(S,S.day,now)||!observedPool(S,now))return new Map();
 const status=S.ztPoolSourceStatus;
 return new Map(S.ztPool.filter(z=>z.src==='em'&&hash(status?.rawHash)&&hash(status.evidenceHash)&&
   status.rawHash===z.poolEvidence?.rawHash&&status.evidenceHash===z.poolEvidence.evidenceHash)
  .map(z=>[z.code,z]));
}
function sealed(row,z){
 if(!z||z.name!==row.name||candidateRiskVeto(z)||!boardHeight(z)||
   z.streak!=null&&z.streak<z.limitUpCount||z.factEvidence?.observedAt!==z.receivedAt||
   !knownOnMarketDay(z.poolEvidence.archiveRecordedAt,row.day,row.selectedAt)||
   z.poolEvidence.archiveRecordedAt<z.receivedAt||!Number.isFinite(z.sealAmount)||z.sealAmount<0||
   !Number.isFinite(z.amount)||z.amount<=0||[z.sealAmountUnit,z.amountUnit].some(u=>u!=null&&u!=='CNY'))return {};
 const proof=(value,unit)=>({code:z.code,value,unit,source:'eastmoney:sealed',
  evidenceId:z.poolEvidence.rawHash,observedAt:z.factEvidence.observedAt,
  availableAt:z.receivedAt,recordedAt:z.poolEvidence.archiveRecordedAt});
 return {limitStreak:proof(boardHeight(z),'trading-days'),sealedAtClose:proof(true,'boolean'),
  sealTurnoverRatio:proof(z.sealAmount/z.amount,'ratio')};
}

// Counts are stock/rule pairs. Missing evidence is never counted as a
// rejection or a zero score. One stock can appear in several parent pools.
function researchSummary(S,view,now){
 const summary={evaluated:0,matches:[],insufficient:0};
 if(!S?.day||!knownOnMarketDay(now,S.day,now)||!tradeDay(S.day)||view?.day!==S.day||
    !Array.isArray(view.pools)||historicalInput(S)||marketEvidenceAdverse(S))return summary;
 const following=new Map(),settled=createSettledDailyResearchFilter(now);
 function next(d){
  if(!following.has(d))following.set(d,nextDay(d));
  return following.get(d);
 }
 const members=closedMembers(S,now);
 for(const row of selected(S,view,now)){
  const {code,name,selectedAt}=row;
  try{
   const bars=series(S,row,settled,next);
   const features={...funds(S,row,bars),...sealed(row,members.get(code))};
   if(!bars.length&&!Object.keys(features).length){summary.insufficient+=enabled;continue;}
   const {evaluations}=evaluateResearch36({stock:{code,bars,features},asOf:selectedAt});
   const ids=[];
   for(const e of evaluations){
    if(e.status==='disabled')continue;
    if(e.status==='insufficient_data'){summary.insufficient++;continue;}
    summary.evaluated++;
    if(e.status==='research_candidate')ids.push(e.id);
   }
   if(ids.length)summary.matches.push({code,name,ids});
  }catch{summary.insufficient+=enabled;}
 }
 return summary;
}
module.exports={catalogView,researchSummary};
