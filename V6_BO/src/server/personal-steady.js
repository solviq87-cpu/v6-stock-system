'use strict';
// The dated scan is a pure consumer. It cannot upgrade a personal file,
// certify a provider, send a message or publish an intraday recommendation.
const {createHash}=require('node:crypto');
const A=require('../../analysis');
const LEARNALL=require('../../learnall');
const {security,closeAt}=require('./personal-daily-store');
const {barValid,tradeDay,nextDay}=require('../core/learning-outcome-integrity');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {dailyProviderRowsValid,dailySecurityIdentity,createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {barOwnersMatch}=require('../strategy/kline-bar-validation');
const {levelWindow}=require('../core/decision-market-input');
const {projectResearchSnapshot,reviewRecommendationEvidence}=require('../core/recommendation-evidence-review');
const {historicalInput,candidateRisk}=require('./personal-risk');
const {verifiedBoardCoverage}=require('../selection/ranked-roster');
const {snapshotMatchesLast}=require('../selection/daily-coverage');

const strategyVersion='steadyUp-f70ee23781e88556096b0f6855b3511302681466';
const permissions=Object.freeze({canNotify:false,canTrade:false,canRecommend:false,learningEligible:false});
const unknown=new Set(['trNoCache','trNoKline','trBadKline','suMissing','suSource','suCapital','suAmount','suExpired']);

// Port of scanDayReader for an immutable, synchronous per-batch read. Do
// not substitute a receipt for a source clock, or yesterday's bar for today.
function readDay(k,day,now,settled,next,identity){
 const {code,rows,sourceAt,receivedAt}=k;
 if(!identity||identity.name!==k.name||dailySecurityIdentity(k,code)!=='matched'||
    !barOwnersMatch(k,rows)||!dailyProviderRowsValid(rows,now)||rows.at(-1).date!==day||
    rows[0].date<identity.listed||k.priceBasis!=='unadjusted'||k.volumeUnit!=='shares'||
    !Number.isSafeInteger(sourceAt)||sourceAt<closeAt(day)||aShareCalendarDate(sourceAt)!==day||
    !Number.isSafeInteger(receivedAt)||receivedAt<sourceAt||receivedAt>now||
    (k.sourceTimestamp!=null&&k.sourceTimestamp!==sourceAt)||settled(k).length!==rows.length||
    !rows.every((r,i)=>barValid(r)&&Number.isSafeInteger(r.volume)&&
     [r.sourceAt,r.sourceTimestamp].every(t=>t==null||Number.isSafeInteger(t)&&t>=closeAt(r.date)&&t<=sourceAt)&&
     (r.receivedAt==null||Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=Math.max(closeAt(r.date),r.sourceAt??0,r.sourceTimestamp??0)&&r.receivedAt<=receivedAt)&&
     (r.sourceAt==null||r.sourceTimestamp==null||r.sourceAt===r.sourceTimestamp)&&
     (r.volumeUnit==null||r.volumeUnit==='shares')&&(i?next(rows[i-1].date)===r.date:tradeDay(r.date))))return null;
 const window=levelWindow([k,...rows],code,receivedAt,now);
 if(!window||window.validUntil<=now)return null;
 const last=rows.at(-1);
 if(!snapshotMatchesLast(k,last))return null;
 const researchEvidence=projectResearchSnapshot(k,last,day,now);
 if(!reviewRecommendationEvidence({...k,price:last.close,researchEvidence},{purpose:'dated-observation',now}).canObserve)return null;
 return {researchEvidence,validUntil:window.validUntil};
}

// Original scanSteadyUp loop (f70ee237, V6_BO/server.js 4067–4133).
// Every returned key corresponds to the original skip, with an explicit
// unknown for unavailable float capital. No total-cap field is consumed.
function steadyRule({code,name,rows,floatCap},model){
 const i=rows.length-1,last=rows[i];
 if(A.isJunkName(name))return 'trJunk';
 if(!(last.close>=2))return 'trCheap';
 if(A.isNearLimitUp(code,name,last.pct,0.5))return 'trSealed';
 const lb=A.limitUpStreak(rows,i,code,name,0.5,1);
 if(lb>=4)return 'trLianban';
 const limitPct=A.limitPctOf(code,name);
 let run=0;
 for(let j=i;j>=1;j--){
  const c0=rows[j].close,c1=rows[j-1].close;
  if(c0>0&&c1>0&&c0>c1)run++;else break;
 }
 if(run<3)return 'suRun';
 const seg=rows.slice(i-run+1,i+1);
 if(seg.some(r=>!Number.isFinite(r.pct)))return 'suMissing';
 const gentle=seg.every(r=>r.pct>0&&r.pct<=7);
 const noYin=!seg.some(r=>r.pct< -3);
 if(!gentle||!noYin)return 'suGentle';
 const c0=rows[i-run].close,c1=rows[i].close;
 if(!(c0>0))return 'suMissing';
 const cum=+((c1/c0-1)*100).toFixed(1);
 if(cum<2||cum>25)return 'suCum';
 const closes=rows.map(r=>r.close).filter(v=>v>0);
 if(closes.length<21)return 'suMissing';
 const ma20=closes.slice(-20).reduce((s,v)=>s+v,0)/20;
 const ma20p=closes.slice(-21,-1).reduce((s,v)=>s+v,0)/20;
 if(!(c1>ma20)||!(ma20>=ma20p*0.998))return 'suMa';
 const hg=A.trendHygiene(rows,last.close,floatCap);
 const verdict=A.trendVerdict(hg,'温和');
 if(hg.capOk==null)return 'suCapital';
 if(hg.capOk===false||verdict.jumpy)return 'trHyg';
 let s5=0,s20=0;
 for(let j=Math.max(0,i-4);j<=i;j++)s5+=rows[j].volume;
 for(let j=Math.max(0,i-19);j<=i;j++)s20+=rows[j].volume;
 if(!(s20>0)||rows.slice(-20).some(r=>!Number.isFinite(r.volume)||r.volume<0))return 'suMissing';
 const volTrend=+((s5/5)/(s20/20)).toFixed(2);
 let ztP=null,why='';
 if(model){
  const features=LEARNALL.extractFeatures(rows,i,{limitPct,code,name});
  const pz=features&&LEARNALL.predictML(features,model,'zt');
  if(Number.isFinite(pz?.p)&&pz.p>=0&&pz.p<=1){
   ztP=+(pz.p*100).toFixed(1);
   why=(pz.rules||[]).slice(0,2).map(r=>'【'+r.txt+'】历史'+r.n+'例→'+r.rate+'%').join('、');
  }
 }
 return {code,name,price:last.close,pct:+last.pct.toFixed(2),run,cum,volTrend,
  ma20:+ma20.toFixed(2),ztP,why,lb,capYi:hg.capYi,amp20:hg.amp20};
}

function scanSteadyUp({day,now=Date.now(),snapshots=[],scope=snapshots.length,kind,model,dailyRoster}){
 if(!Number.isSafeInteger(scope)||scope<snapshots.length)throw Error('连续收涨扫描范围无效');
 const seen=new Set(),duplicates=new Set(),dates=new Map(),skipped={},items=[];
 const next=date=>{
  if(!dates.has(date))dates.set(date,nextDay(date));
  return dates.get(date);
 };
 let unjudged=0,validUntil=Infinity;
 const skip=(key,n=1)=>{
  skipped[key]=(skipped[key]||0)+n;
  if(unknown.has(key))unjudged+=n;
 };
 if(scope>snapshots.length)skip('trNoCache',scope-snapshots.length);
 for(const k of snapshots){
  if(seen.has(k?.code))duplicates.add(k?.code);
  seen.add(k?.code);
 }
 const settled=createSettledDailyResearchFilter(now);
 const historical=kind==='local'||kind==='archive';
 // A supplied roster must be the original exchange replay. Never fall
 // back to a pinned label when a current name conflicts or disappears.
 const replay=dailyRoster?.day===day&&verifiedBoardCoverage(dailyRoster,now);
 const identity=code=>dailyRoster==null?security(code):replay&&dailyRoster.codes.has(code)?
  {name:dailyRoster.names.get(code),listed:dailyRoster.listedDates.get(code)}:null;
 const modelReady=!!(!historical&&LEARNALL.modelFingerprint(model)&&model.n>0&&
  Number.isSafeInteger(model.updatedAt)&&model.updatedAt>0&&model.updatedAt<=now&&aShareCalendarDate(model.updatedAt)<=day);
 for(const k of snapshots){
  if(!Array.isArray(k?.rows)||k.rows.length<25){skip('trNoKline');continue;}
  if(historical||historicalInput(k)||
     typeof k.source!=='string'||!k.source.trim()||k.src!=null&&k.src!==k.source){skip('suSource');continue;}
  if(k.validUntil<=now||k.expiresAt<=now){skip('suExpired');continue;}
  const receipt=duplicates.has(k.code)?null:readDay(k,day,now,settled,next,identity(k.code));
  if(!receipt){skip('trBadKline');continue;}
  validUntil=Math.min(validUntil,receipt.validUntil??Infinity);
  const tail=k.rows.at(-1);
  // trendHygiene reads all 20 changes; a missing one would default to zero.
  if(k.rows.slice(-20).some(b=>!Number.isFinite(b.pct))){skip('suMissing');continue;}
  if(k.floatCapUnit!=null&&k.floatCapUnit!=='CNY'||!(Number.isFinite(k.floatCap)&&k.floatCap>0)){
   skip('suCapital');continue;
  }
  if(k.amountUnit!=='CNY'||tail.amountUnit!=null&&tail.amountUnit!=='CNY'||
     !Number.isFinite(tail.amount)||tail.amount<=0||k.amount!=null&&k.amount!==tail.amount||
     tail.amount/tail.volume<tail.low-0.01||tail.amount/tail.volume>tail.high+0.01){
   skip('suAmount');continue;
  }
  // Do not merge flags: an explicit false on one side cannot clear the
  // other side's trading suspension, ST or high risk score.
  const unsafe=[k,tail].some(source=>{
   const stock={...source,amount:tail.amount,amountUnit:k.amountUnit,price:tail.close,pctChange:tail.pct};
   return source.riskWarning||!candidateRisk(stock).pass;
  });
  if(unsafe){skip('trRisk');continue;}
  const hit=steadyRule(k,modelReady?model:null);
  if(typeof hit==='string'){skip(hit);continue;}
  const signalId=createHash('sha256').update(JSON.stringify([strategyVersion,day,k.code,k.source,k.sourceAt,k.floatCap,
   k.rows.map(r=>[r.date,r.open,r.high,r.low,r.close,r.volume,r.amount,r.pct])])).digest('hex');
  items.push({...hit,day,strategyVersion,signalId,sourceAt:k.sourceAt,receivedAt:k.receivedAt,
   type:'dated-stock-observation',researchEvidence:receipt.researchEvidence,
   reasons:['连续收涨 '+hit.run+' 天，累计 '+hit.cum+'%','收盘站上 20 日均线 '+hit.ma20,
    '近 5 日与 20 日均量比 '+hit.volTrend,'流通市值 '+hit.capYi+' 亿元'],
   risks:['收盘形态不代表次日延续，仍需核对公告和风险'],
   invalidation:['收涨中断或不再满足原趋势条件','行情过期、撤回或出现证据冲突'],...permissions});
 }
 items.sort((a,b)=>b.run-a.run||(b.ztP??-1)-(a.ztP??-1));
 const status=!snapshots.length?'unavailable':!unjudged?'complete':
  skipped.suExpired===scope?'expired':unjudged===scope?'insufficient':'partial';
 const reason=!snapshots.length?'缺少当日日线':historical?'历史观察缺少经核实的供应商涨跌幅和流通市值':
  status==='expired'?'日线已过期':unjudged?'有证券证据未齐，暂不能确认总数':null;
 // The oldest expiry constrains the ranking, even if on a non-winning row.
 if(Number.isFinite(validUntil))for(const row of items)row.researchEvidence.validUntil=validUntil;
 return {day,scope,status,reason,modelReady,skipped,unjudged,screened:items.length,excluded:scope-unjudged-items.length,
  count:status==='complete'?items.length:null,items:items.slice(0,12),fullMarket:false,...permissions};
}
module.exports={scanSteadyUp};
