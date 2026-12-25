'use strict';
// Closed-bar, point-in-time research hypotheses. No official scoring or orders.
const {barsToIndicators}=require('./historical-indicators');
const {validateHistoricalBars}=require('./feed-quality');
const {contextVisible,closedResearchBarClock}=require('./research-context-evidence');
const {researchInstant}=require('../core/observed-market-timing');
const {aShareCalendarDate,isAShareCalendarDate}=require('../core/a-share-calendar');
const RULE_VERSION='early-opportunity-v2';
// Observation-only gates for the two remaining bottoming clues. These are
// descriptive thresholds on the existing 60 closed bars, not scoring weights.
const MA_CONVERGENCE_MAX=0.02;
const MACD_ZERO_AXIS_MAX_RATIO=0.01;
const MACD_HIST_ZERO_RATIO=0.01;
const MACD_HIST_CONTRACTION_MAX=1;
const flags=()=>({researchOnly:true,canTrade:false,canNotify:false,effectVerified:false,probability:null});
const digest=x=>require('node:crypto').createHash('sha256').update(JSON.stringify(x)).digest('hex');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const avg=xs=>xs.reduce((a,b)=>a+b,0)/xs.length;
const round=x=>Math.round(x*10000)/10000;
const high=rows=>Math.max(...rows.map(b=>b.high)),low=rows=>Math.min(...rows.map(b=>b.low));
const range=rows=>(high(rows)-low(rows))/avg(rows.map(b=>b.close));
const returnPct=(a,b)=>(b/a-1)*100;
const sourceBasis=x=>typeof x==='string'&&['unadjusted','raw','none','不复权'].includes(x.toLowerCase());
const visibleTime=(b,t)=>closedResearchBarClock(b,t);
const badSource=x=>typeof x==='string'&&/(?:simulat|synthetic|fixture|mock|demo|(?:^|[-_:])test(?:$|[-_:]))/i.test(x);
function evaluateEarlyOpportunity({stock={},quality={},blockedBySafety=false,patterns,issuerEvidence,linkageResearch,sectorResearch,volumeResearch,asOf}={}){
 const t=researchInstant(asOf),symbol=stock.symbol??stock.code;
 const empty=reason=>({symbol:typeof symbol==='string'?symbol:null,status:'unknown',stage:'unknown',reason,signals:[],riskSignals:[],metrics:null,...flags()});
 if(t===null||typeof symbol!=='string'||!/^\d{6}$/.test(symbol)||stock.code!=null&&stock.symbol!=null&&stock.code!==stock.symbol)return empty('invalid-clock-or-security');
 const day=aShareCalendarDate(t),bars=Array.isArray(stock.bars)?stock.bars.slice(-60):[];
 if(quality.usable!==true||quality.fresh!==true||quality.simulated!==false||!contextVisible(stock,t)||
  typeof quality.source!=='string'||!quality.source||badSource(quality.source)||researchInstant(quality.timestamp)===null||quality.timestamp>t||aShareCalendarDate(quality.timestamp)!==day||
  bars.length!==60||!validateHistoricalBars(bars,{requireDates:true}).usable)return empty('missing-qualified-sixty-bar-history');
 const last=bars.at(-1),prev=bars.at(-2),basis=stock.priceBasis??bars[0].priceBasis,closeAt=Date.parse(day+'T15:00:00+08:00');
 if(last.date!==day||t<closeAt||quality.timestamp<closeAt||!(last.closed===true||last.isClosed===true)||
  visibleTime(last,t)===null||!sourceBasis(basis)||
  bars.some(b=>b.date>day||visibleTime(b,t)===null||
   (b.priceBasis!=null&&b.priceBasis!==basis)||(b.corporateAction!=null&&b.corporateAction!==false)||
   (b.adjustmentEvent!=null&&b.adjustmentEvent!==false)||b.exRights===true||
   !Number.isSafeInteger(b.volume)||b.volume<=0))
  return empty('bar-time-price-basis-or-volume-unconfirmed');
 const previous20=bars.slice(-21,-1),recent5=bars.slice(-5),previous15=bars.slice(-20,-5),priorVol=avg(previous20.map(b=>b.volume));
 const resistance=high(previous20),position=(last.close-low(bars))/(high(bars)-low(bars)||last.close);
 const compression=range(previous15)>0?range(recent5)/range(previous15):null;
 const volumeContraction=avg(recent5.map(b=>b.volume))/avg(previous15.map(b=>b.volume));
 const relativeVolume=last.volume/priorVol,distPct=(resistance/last.close-1)*100;
 const dayReturn=returnPct(prev.close,last.close),fiveReturn=returnPct(bars.at(-6).close,last.close);
 const metrics={resistance,position:round(position),compression:compression===null?null:round(compression),volumeContraction:round(volumeContraction),
  relativeVolume:round(relativeVolume),distanceToResistancePct:round(distPct),dayReturnPct:round(dayReturn),fiveReturnPct:round(fiveReturn)};
 const signals=[],riskSignals=[];
 const push=(arr,id,label,detail,side)=>arr.push({id:'early_'+id,label,detail,side,status:'matched'});
 const risk=(id,label,detail)=>push(riskSignals,id,label,detail,'bearish');
 const positive=(id,label,detail)=>push(signals,id,label,detail,'bullish');
 const bodyRange=last.high-last.low,closeLocation=bodyRange>0?(last.close-last.low)/bodyRange:0;
 if(last.high>resistance*1.005&&last.close<resistance&&relativeVolume>=1.3)
  risk('failed_breakout','冲破平台后回落','盘中超过此前20日高点0.5%，收盘失守且量≥1.3倍');
 if(last.open>=prev.close*1.025&&last.close<last.open*.975&&closeLocation<=.35)
  risk('gap_fade','高开冲高回落','较昨收高开≥2.5%，从开盘回落≥2.5%，收盘接近日内低位');
 if(position>=.8&&relativeVolume>=1.8&&Math.abs(dayReturn)<=1.5&&closeLocation<=.55)
  risk('volume_stall','高位放量滞涨','60日位置≥80%，当日量≥1.8倍，涨跌幅有限且承接偏弱');
 const prev5=bars.slice(-7,-2),repairAttempt=prev.close>bars.at(-3).close*1.015&&prev.close>prev.open&&prev.close<high(prev5);
 if(repairAttempt&&last.close<prev.low)
  risk('repair_failure','反弹后失守','前一日反弹未收复参考高点，随后收盘跌破反弹日低点');
 const existingRisks=Array.isArray(patterns?.matched)?patterns.matched.filter(x=>x?.status==='matched'&&x.side==='bearish'):[];
 const independentRisk=blockedBySafety===true||stock.isST===true||stock.suspended===true||stock.tradable===false||
  existingRisks.length>0||(issuerEvidence?.riskClues?.length||0)>0||(issuerEvidence?.conflicts?.length||0)>0||linkageResearch?.riskConflict===true||sectorResearch?.riskReview===true;
 const quiet=compression!==null&&compression<=.65&&volumeContraction<=.8;
 const nonChase=dayReturn<=3&&fiveReturn<=8&&relativeVolume<=2.5;
 const orderly=last.close>=avg(recent5.map(b=>b.close))&&last.close>=prev.close;
 if(quiet&&position<=.45&&orderly&&nonChase)
  positive('low_base','低位收敛蓄势观察','60日位置≤45%，短期区间收敛、缩量且收盘稳定');
 if(quiet&&distPct>=0&&distPct<=4&&orderly&&nonChase)
  positive('pre_breakout','平台突破前观察','距此前20日高点0~4%，区间收敛、缩量且未大幅拉升');
 const impulse=bars.slice(-40,-10),pullback=bars.slice(-10,-1),peak=high(impulse);
 const peakIndex=impulse.findIndex(b=>b.high===peak),trough=peakIndex>0?low(impulse.slice(0,peakIndex)):null;
 const drawdownPct=(peak-low(pullback))/peak*100,pullVol=avg(pullback.map(b=>b.volume)),impulseVol=avg(impulse.map(b=>b.volume));
 const pullbackReady=trough!==null&&peak/trough>=1.15&&drawdownPct>=3&&drawdownPct<=15&&high(pullback)<=peak&&pullVol<=impulseVol*.85;
 if(pullbackReady&&last.close>prev.close&&nonChase&&last.close<=peak)
  positive('second_leg_watch','首波后的二波观察','先有≥15%阶段涨幅，再有3~15%缩量回调；当日尝试转强');
 if(pullbackReady&&last.close>high(pullback.slice(-5))&&relativeVolume>=1.2&&nonChase&&last.close<=peak*1.03)
  positive('repair_confirmation','回调后条件确认','收盘收复前5日高点，量能恢复；不代表洗盘结束或买入许可');
 // Original headline clues are only usable when the original local receipt
 // was known before this decision; a publication-only title is not a trigger.
 const visibleEvents=issuerEvidence?.status==='headline-research-only'&&issuerEvidence.symbol===symbol&&issuerEvidence.asOf===t?
  (Array.isArray(issuerEvidence.strengthClues)?issuerEvidence.strengthClues:[]).filter(e=>{
   const pub=researchInstant(e.publishedAt),known=researchInstant(e.knownAt);
   return e.code===symbol&&e.category==='strength-clue'&&e.timeBasis==='declared-publication-and-local-availability'&&
    typeof e.id==='string'&&typeof e.source==='string'&&e.source.trim()&&typeof e.url==='string'&&/^https:\/\/static\.cninfo\.com\.cn\/finalpage\//i.test(e.url)&&
    pub!==null&&known!==null&&pub<=known&&known<=t&&t-pub<=3*86400000;
  }).slice(0,5):[];
 if(visibleEvents.length&&orderly&&nonChase&&relativeVolume>=1&&(distPct>=-1&&distPct<=4||pullbackReady))
  positive('event_watch','公告线索与价格结构共振','原公告标题及已知时点可追溯，价格同步转强；未核对正文和事件因果');
 // G1/G2: reuse the original indicator engine on the same 60 closed bars.
 // A missing/invalid indicator stays unknown; zeros are never substituted.
 const indicators=barsToIndicators(bars),priorIndicators=barsToIndicators(bars.slice(0,-1));
 const mas=[indicators?.ma5,indicators?.ma10,indicators?.ma20];
 const maReady=indicators?.valid===true&&indicators.ready===true&&mas.every(finite)&&indicators.ma20>0;
 const maSpread=maReady?(Math.max(...mas)-Math.min(...mas))/indicators.ma20:null;
 if(quiet&&position<=.45&&orderly&&nonChase&&maSpread!==null&&maSpread<=MA_CONVERGENCE_MAX)
  positive('ma_convergence','均线收拢观察',
   '收敛度=(max(ma5,ma10,ma20)-min(ma5,ma10,ma20))/ma20≤'+MA_CONVERGENCE_MAX+
   ' ('+round(maSpread)+')；60日位置≤45%且区间收敛、缩量、未追高；指标不可得不补零');
 const dif=indicators?.macd?.dif,dea=indicators?.macd?.dea,hist=indicators?.macd?.hist,priorHist=priorIndicators?.macd?.hist;
 const macdReady=indicators?.valid===true&&indicators.ready===true&&priorIndicators?.valid===true&&
  [dif,dea,hist,priorHist].every(finite)&&finite(last.close)&&last.close>0;
 const difRatio=macdReady?Math.abs(dif)/last.close:null,deaRatio=macdReady?Math.abs(dea)/last.close:null,
  histRatio=macdReady?Math.abs(hist)/last.close:null,
  histContraction=macdReady&&priorHist!==0?Math.abs(hist)/Math.abs(priorHist):macdReady&&hist===0?0:null;
 if(quiet&&orderly&&nonChase&&macdReady&&difRatio!==null&&
  difRatio<=MACD_ZERO_AXIS_MAX_RATIO&&deaRatio<=MACD_ZERO_AXIS_MAX_RATIO&&histRatio<=MACD_HIST_ZERO_RATIO&&
  histContraction!==null&&histContraction<=MACD_HIST_CONTRACTION_MAX)
  positive('macd_near_zero','MACD 靠近零轴观察',
   '|DIF|/现价与|DEA|/现价均≤'+MACD_ZERO_AXIS_MAX_RATIO+' ('+round(difRatio)+'/'+round(deaRatio)+')，'+
   '|柱|/现价≤'+MACD_HIST_ZERO_RATIO+' 且柱体不较前一日放大(×'+MACD_HIST_CONTRACTION_MAX+')；沿用原 12/26/9 公式，不改 aboveWater/gold');
 const volumeRisks=volumeResearch?.status==='original-engine-research'&&volumeResearch.symbol===symbol&&
  volumeResearch.asOf===t&&volumeResearch.signalDate===day&&typeof volumeResearch.evidenceFingerprint==='string'&&/^[a-f0-9]{64}$/.test(volumeResearch.evidenceFingerprint)?
  (Array.isArray(volumeResearch.riskIds)?volumeResearch.riskIds:[]).filter(x=>['price_volume_divergence','high_volume_stall','false_breakout','expanded_support_break'].includes(x)):[];
 for(const id of new Set(volumeRisks))risk('original_volume_'+id,'原量价研究风险','复用原量价引擎的同一证据家族：'+id);
 const context={eventClues:visibleEvents.map(e=>({id:e.id,url:e.url,source:e.source,publishedAt:e.publishedAt,knownAt:e.knownAt})),
  volumeRiskIds:[...new Set(volumeRisks)],market:linkageResearch?.marketStatus==='observed-unverified'?linkageResearch.marketBreadth:null,
  sector:linkageResearch?.sectorStatus==='observed-unverified'?linkageResearch.sectorStrength:null,
  sectorPhase:sectorResearch?.status==='descriptive-unverified'?sectorResearch.phase:null,
  issuerStrengthClues:issuerEvidence?.status&&Array.isArray(issuerEvidence.strengthClues)?issuerEvidence.strengthClues.length:null,
  fundingFlow:null,chipDistribution:null,actualIntent:null};
 const riskReview=independentRisk||riskSignals.length>0;
 const stage=riskReview?'risk-review':signals.some(x=>x.id==='early_repair_confirmation')?'confirmation-candidate':signals.length?'observe':'none';
 const evidenceFingerprint=digest({version:RULE_VERSION,symbol,asOf:t,source:quality.source,basis,
  bars:bars.map(b=>[b.date,b.open,b.high,b.low,b.close,b.volume,b.closed??b.isClosed??b.complete??null,visibleTime(b,t)]),
  independentRisk,signals:signals.map(s=>s.id),riskSignals:riskSignals.map(s=>s.id),context});
 return {symbol,status:'observed-unverified',asOf:t,tradeDate:day,priceBasis:basis,source:quality.source,barKnownAt:visibleTime(last,t),
  ruleVersion:RULE_VERSION,evidenceFingerprint,
  stage,alert:['observe','confirmation-candidate','risk-review'].includes(stage)?{
   eventKey:digest([RULE_VERSION,symbol,day,stage,signals.map(x=>x.id).sort(),riskSignals.map(x=>x.id).sort()]),
   stage,sourceAt:visibleTime(last,t),asOf:t,ruleIds:signals.map(x=>x.id),riskIds:riskSignals.map(x=>x.id),
   invalidation:['独立风险触发','结构失守','原始数据失效'],researchOnly:true,canTrade:false,canNotify:false}:null,
  signals,riskSignals,independentRisk,context,metrics:{...metrics,drawdownPct:round(drawdownPct)},...flags(),
  note:'仅为收盘研究假设，资金、持仓成本和主力意图未知；风险独立且不允许由看涨条件抵消'};
}
function opportunityLifecycleItems(items){
 return items.map(item=>{
  const e=item.earlyResearch,s=item.sectorRotationResearch,sectorRisk=s?.status==='descriptive-unverified'&&s.riskReview===true;
  const positives=e?.status==='observed-unverified'&&['observe','confirmation-candidate'].includes(e.stage)?e.signals:[];
  const risks=e?.status==='observed-unverified'?e.riskSignals:[];
  if(!positives.length&&!risks.length&&!sectorRisk)return item;
  const p=item.patterns||{usable:false,matched:[]};
  return {...item,patterns:{...p,matched:[...(Array.isArray(p.matched)?p.matched:[]),...positives,...risks,
   ...(sectorRisk?[{id:'early_sector_phase_risk',side:'bearish',status:'matched',label:'板块阶段风险'}]:[])]}};
 });
}
function replayEarlyOpportunity({stock,tradeDates,horizon=5,targetPct=6,asOf:replayCutoff}={}){
 if(!stock||!Array.isArray(stock.bars)||stock.bars.length>3000||!Array.isArray(tradeDates)||tradeDates.length!==stock.bars.length||
  !Number.isSafeInteger(horizon)||horizon<1||horizon>20||!finite(targetPct)||targetPct<=0||targetPct>100||
  tradeDates.some((d,i)=>d!==stock.bars[i]?.date||!isAShareCalendarDate(d)||i>0&&d<=tradeDates[i-1]))
  return {status:'unknown',reason:'explicit-aligned-history-required',samples:[],...flags()};
 const cutoff=replayCutoff===undefined?Date.parse(tradeDates.at(-1)+'T23:59:59+08:00'):researchInstant(replayCutoff);
 if(cutoff===null||!Number.isFinite(cutoff))return {status:'unknown',reason:'invalid-replay-cutoff',samples:[],...flags()};
 // Future sessions must not inflate attempts, alter window boundaries or
 // invalidate the previously visible OHLC history. A closed session can
 // supply an outcome only when its original receipt is visible at cutoff.
 const bars=stock.bars.filter(b=>Date.parse(b.date+'T15:00:00+08:00')<=cutoff);
 if(!validateHistoricalBars(bars,{requireDates:true}).usable)
  return {status:'unknown',reason:'explicit-aligned-history-required',samples:[],...flags()};
 const samples=[];
 for(let i=59;i<bars.length;i++){
  const b=bars[i],asOf=Date.parse(b.date+'T15:30:00+08:00'),prefix=bars.slice(0,i+1);
  if(asOf>cutoff)break;
  const raw={symbol:stock.symbol??stock.code,priceBasis:stock.priceBasis,bars:prefix,isST:b.isST,suspended:b.suspended,tradable:b.tradable};
  const evidence=asOf<=cutoff&&contextVisible(stock,asOf)&&['isST','suspended','tradable'].every(k=>typeof b[k]==='boolean')?
   evaluateEarlyOpportunity({stock:raw,quality:{usable:true,fresh:true,simulated:false,source:'imported',timestamp:visibleTime(b,asOf)},issuerEvidence:require('./issuer-event-linkage').linkIssuerEvents({symbol:raw.symbol,announcements:stock.announcements??[],now:asOf}),asOf}):{stage:'unknown',signals:[],riskSignals:[]};
  const selected=['observe','confirmation-candidate'].includes(evidence.stage),future=bars.slice(i+1,i+1+horizon);
  const labelReady=future.length===horizon&&future.every(x=>visibleTime(x,Math.min(cutoff,Date.parse(x.date+'T23:59:59+08:00'))) !== null&&
   ['isST','suspended','tradable'].every(k=>typeof x[k]==='boolean')&&
   (x.priceBasis==null||x.priceBasis===(stock.priceBasis??prefix[0].priceBasis))&&(x.corporateAction==null||x.corporateAction===false)&&x.exRights!==true&&x.volume>0&&x.suspended!==true);
  const lead=labelReady?future.findIndex(x=>returnPct(b.close,x.close)>=targetPct):-1;
  const failureClass=evidence.stage==='unknown'?'data-unavailable':!labelReady?'not-mature-or-label-unavailable':
   evidence.stage==='risk-review'?'independent-risk-veto':selected?(lead>=0?'event-observed':'false-discovery'):
   lead>=0?'unselected-event':'unselected-no-event';
  samples.push({date:b.date,asOf,stage:evidence.stage,selected,ruleVersion:evidence.ruleVersion??RULE_VERSION,
   evidenceFingerprint:evidence.evidenceFingerprint??null,failureClass,signalIds:evidence.signals.map(x=>x.id),riskIds:evidence.riskSignals.map(x=>x.id),
   outcome:!labelReady?'unknown':lead>=0?'event':'no-event',leadSessions:lead>=0?lead+1:null,maxAdversePct:labelReady?round(Math.min(0,...future.map(x=>returnPct(b.close,x.low)))):null});
 }
 const mature=samples.filter(x=>x.outcome!=='unknown'&&x.stage!=='unknown'),eligibleMature=mature.filter(x=>x.stage!=='risk-review'),events=eligibleMature.filter(x=>x.outcome==='event'),selected=eligibleMature.filter(x=>x.selected);
 const hits=selected.filter(x=>x.outcome==='event'),falsePositives=selected.length-hits.length,misses=events.length-hits.length;
 return {status:'descriptive-replay',samples,protocol:{horizon,targetPct,replayCutoff:cutoff,decisionClock:'15:30 Asia/Shanghai',label:'future-close-rise-from-signal-close',missRateBasis:'mature-known-non-veto-decisions',overlappingWindows:true,executionVerified:false},
  review:summarizeOpportunityReplay(samples,horizon),
  metrics:{mature:mature.length,eligibleMature:eligibleMature.length,riskVetoMature:mature.length-eligibleMature.length,riskVetoEvents:mature.filter(x=>x.stage==='risk-review'&&x.outcome==='event').length,unknown:samples.length-mature.length,events:events.length,selected:selected.length,hits,falsePositives,misses,
   precision:selected.length?round(hits.length/selected.length):null,falseDiscoveryRate:selected.length?round(falsePositives/selected.length):null,
   missRate:events.length?round(misses/events.length):null,meanLeadSessions:hits.length?round(avg(hits.map(x=>x.leadSessions))):null},...flags()};
}

// Review reconstructed hypotheses using predeclared horizons. A risk veto
// is not an error even if a stock subsequently rises. No automatic learning.
function summarizeOpportunityReplay(samples,horizon){
 const classes=['data-unavailable','not-mature-or-label-unavailable','independent-risk-veto','event-observed','false-discovery','unselected-event','unselected-no-event'];
 const counts=Object.fromEntries(classes.map(k=>[k,samples.filter(s=>s.failureClass===k).length]));
 const ruleIds=[...new Set(samples.flatMap(s=>s.signalIds))].sort();
 const rules=ruleIds.map(id=>{const all=samples.filter(s=>s.signalIds.includes(id)),mature=all.filter(s=>s.selected&&s.outcome!=='unknown'&&s.stage!=='unknown');
  return {id,observations:all.length,eligibleMature:mature.length,unknownOrRiskVeto:all.length-mature.length,
   events:mature.filter(s=>s.outcome==='event').length,precision:mature.length?round(mature.filter(s=>s.outcome==='event').length/mature.length):null};});
 // Pick non-overlapping windows by original row index, never by label or
 // profitability. Later windows cannot change the prior sample's decision.
 const paired=samples.filter((s,i)=>i%(horizon+1)===0);
 const window=rows=>{const selected=rows.filter(s=>s.selected&&s.outcome!=='unknown'&&s.stage!=='unknown');
  return {attempted:rows.length,mature:rows.filter(s=>s.outcome!=='unknown'&&s.stage!=='unknown').length,
   selected:selected.length,precision:selected.length?round(selected.filter(s=>s.outcome==='event').length/selected.length):null};};
 const prior=window(paired.slice(-40,-20)),recent=window(paired.slice(-20));
 const comparable=prior.attempted===20&&recent.attempted===20&&prior.mature>=16&&recent.mature>=16&&prior.selected>=10&&recent.selected>=10;
 const change=comparable?round(recent.precision-prior.precision):null;
 return {status:comparable?'descriptive-decay-review':'insufficient-independent-windows',ruleVersion:RULE_VERSION,
  sampleScope:'reconstructed-history-not-original-live-judgment',failureClasses:counts,rules,nonOverlappingWindowCount:paired.length,
  prior,recent,precisionChange:change,reviewRequired:comparable&&change<=-.15,
  attributionScope:'descriptive-noncausal',rollbackReviewSuggested:comparable&&change<=-.15,
  attribution:{missingData:counts['data-unavailable'],immature:counts['not-mature-or-label-unavailable'],independentRisk:counts['independent-risk-veto'],falseDiscovery:counts['false-discovery'],missedEligibleEvent:counts['unselected-event']},
  automaticLearning:false,weightsChanged:false,rollbackAuthorized:false,canTrain:false,canTrade:false,effectVerified:false};
}
module.exports={RULE_VERSION,evaluateEarlyOpportunity,opportunityLifecycleItems,replayEarlyOpportunity,summarizeOpportunityReplay};
