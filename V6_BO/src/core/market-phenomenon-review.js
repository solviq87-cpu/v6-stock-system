'use strict';
// Read-only evidence projection from the SAME capture and existing research
// consumers. No additional source, scheduler, store, score or authorization.
const {createHash}=require('node:crypto');
const {snapshotCaptureWindow,classifyQuoteTime,chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const {aShareCalendarDate}=require('./a-share-calendar');
const SOURCE='eastmoney-clist-unverified-live',MAX_ROWS=15000;
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const stamp=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const pct=x=>finite(x)&&x>=-100&&x<=100;
const fraction=x=>finite(x)&&x>=0&&x<=1;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const seal=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
const digest=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const flags=['synthetic','simulated','mock','fixture','testSample','sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','expired'];
const invalid=x=>!x||flags.some(k=>x[k]===true)||['conflict','retracted','withdrawn','revoked','expired','synthetic','invalid'].some(s=>[x.status,x.quoteStatus,x.evidenceStatus].includes(s))||['test','demo','synthetic','fixture'].includes(x.sampleSet);
const round=x=>+x.toFixed(8);
const rights={researchOnly:true,canTrade:false,canNotify:false,canApprove:false,autoPromotion:false,productionWeightsChanged:false,causalInferenceVerified:false,independentValueVerified:false};
function reviewMarketPhenomena(snapshot,{asOf,minCoverage=.8,expansion,crowding,sectorBreadth,blocked=false}={}){
 const observations=[],unknown=[],hypotheses=[];
 const missing=(type,reason,required)=>unknown.push({type,reason,required});
 const base={schemaVersion:1,mode:'same-capture-market-phenomena-v1',status:'unknown',asOf:stamp(asOf)?asOf:null,source:null,tradeDate:null,receiptAt:null,observed:null,coverage:null,captureFingerprint:null,flowCoverage:null,observations,unknown,hypotheses,statisticalAnomalyCertified:false,exchangeCalendarVerified:false,...rights};
 // Explicitly retain missing phenomena even if an entire capture is unusable.
 const unsupported=()=>{
  missing('index-weight-contribution','no-same-time-index-and-frozen-weight-evidence',['independently sourced index return','as-known constituent index weights','same-time constituent returns']);
  missing('multi-period-trend-conflict','no-aligned-completed-multi-period-bars',['completed bars','original availability clocks','fixed horizons']);
  missing('event-expectation','no-point-in-time-event-and-expectation-archive-in-this-capture',['first event version','pre-event expectation','matched outcome and controls']);
  missing('causal-transmission','cross-section-does-not-establish-leadership-or-causality',['frozen membership','ordered historical samples','counterexamples and control cohorts']);
  missing('persistent-research-loop','read-projection-not-a-durable-approved-trial',['original archive append receipt','registered hypothesis','independent mature outcomes','controlled approval']);
 };
 const allUnavailable=reason=>{for(const type of ['cross-section-divergence','provider-flow-price-disagreement','same-sample-expansion','price-turnover-progression','sector-transition','leader-concentration','turnover-crowding'])missing(type,reason,['qualified same-capture evidence']);unsupported();return base;};
 if(blocked||invalid(snapshot)||snapshot.source!==SOURCE||!stamp(asOf)||!fraction(minCoverage)||minCoverage<.8||!Number.isSafeInteger(snapshot.universeSize)||snapshot.universeSize<1||snapshot.universeSize>MAX_ROWS||!Array.isArray(snapshot.stocks)||snapshot.stocks.length>MAX_ROWS)return allUnavailable('capture-or-policy-unavailable');
 const {originalRetrievedAt:end,startedAt:start,invalidStart}=snapshotCaptureWindow(snapshot);
 if(invalidStart||!stamp(start)||!stamp(end)||start>end||end-start>120000||end>asOf||aShareCalendarDate(start)!==snapshot.date||aShareCalendarDate(end)!==snapshot.date||aShareCalendarDate(asOf)!==snapshot.date)return allUnavailable('capture-clock-unavailable');
 const window=chinaMarketWindowHint(asOf);
 if(!window.continuousTradingWindowHint||chinaMarketWindowHint(start).window!==window.window||chinaMarketWindowHint(end).window!==window.window)return allUnavailable('current-session-unavailable');
 const counts=new Map();for(const r of snapshot.stocks){const id=r?.code??r?.symbol;if(code(id))counts.set(id,(counts.get(id)||0)+1);}
 if(counts.size>snapshot.universeSize)return allUnavailable('universe-identity-conflict');
 const rows=[];
 for(const r of snapshot.stocks){
  const id=r?.code??r?.symbol;
  if(!code(id)||counts.get(id)!==1||invalid(r)||r.code!=null&&r.symbol!=null&&r.code!==r.symbol||r.source!=null&&r.source!==SOURCE||r.suspended===true||r.tradable===false||r.limitUp===true&&r.limitDown===true||!pct(r.pctChange))continue;
  const t=classifyQuoteTime(r,{requestDate:snapshot.date,retrievedAt:asOf,originalRetrievedAt:end});
  if(t.quoteTimeStatus!=='recent-source-unverified'||chinaMarketWindowHint(t.quoteAt).window!==window.window)continue;
  const estimate=finite(r.mainNetInflow)?r.mainNetInflow:null,ratio=pct(r.mainNetInflowPct)?r.mainNetInflowPct:null;
  rows.push({code:id,at:t.quoteAt,pct:r.pctChange,amount:finite(r.amount)&&r.amount>=0?r.amount:null,estimate,ratio});
 }
 rows.sort((a,b)=>a.code.localeCompare(b.code));
 Object.assign(base,{source:SOURCE,tradeDate:snapshot.date,receiptAt:end,observed:rows.length,coverage:rows.length/snapshot.universeSize});
 if(!rows.length||base.coverage<minCoverage)return allUnavailable('qualified-original-quote-coverage-insufficient');
 const captureFingerprint=digest([SOURCE,snapshot.date,start,end,snapshot.universeSize,rows]);
 base.captureFingerprint=captureFingerprint;base.status='descriptive-unverified';
 function observe(type,values,pattern,alternatives,confirmation,invalidatedBy,required){
  const id=digest([type,captureFingerprint,values,pattern]);
  observations.push({id,type,status:'descriptive-unverified',pattern,values,captureFingerprint,source:SOURCE,tradeDate:snapshot.date,receiptAt:end,asOf,...rights});
  if(alternatives.length)hypotheses.push({observationId:id,status:'unregistered-hypothesis',alternatives,confirmation,invalidatedBy,required,probability:null,registered:false,...rights});
 }
 const sorted=rows.map(r=>r.pct).sort((a,b)=>a-b),n=rows.length,i=Math.floor(n/2),median=n%2?sorted[i]:(sorted[i-1]+sorted[i])/2;
 const mean=rows.reduce((s,r)=>s+r.pct/n,0),up=rows.filter(r=>r.pct>0).length,down=rows.filter(r=>r.pct<0).length;
 const divergence=mean>0&&median<0?'positive-mean-negative-median':mean<0&&median>0?'negative-mean-positive-median':'no-opposite-sign-observation';
 observe('cross-section-divergence',{equalWeightReturnPct:round(mean),medianReturnPct:round(median),up,down,flat:n-up-down,observed:n,universeSize:snapshot.universeSize},divergence,divergence==='no-opposite-sign-observation'?[]:['上涨或下跌集中于少数观察股票','成分结构或当时有效覆盖造成分布差异'],['同一冻结样本多次有效观测','与独立同口径市场指数对照'],['相同成分范围和新鲜时点下不再出现相反符号'],['真实指数权重','连续同口径快照']);
 // f62/f184 are provider estimates, not actual institution or investor identity.
 const qualifiedFlow=snapshot.sourceCoverage?.monetaryUnit==='provider-CNY-unverified'?rows.filter(r=>r.estimate!==null&&r.ratio!==null&&r.amount!==null&&r.amount>0&&Math.abs(r.estimate)<=r.amount&&(Math.sign(r.estimate)===Math.sign(r.ratio)||r.ratio===0)):[];
 base.flowCoverage=qualifiedFlow.length/snapshot.universeSize;
 if(qualifiedFlow.length&&base.flowCoverage>=minCoverage){
  const groups={positiveEstimateNegativeReturn:0,negativeEstimatePositiveReturn:0,positiveEstimateFlatReturn:0,negativeEstimateFlatReturn:0,zeroEstimate:0,other:0};
  for(const r of qualifiedFlow){const k=r.estimate>0&&r.pct<0?'positiveEstimateNegativeReturn':r.estimate<0&&r.pct>0?'negativeEstimatePositiveReturn':r.estimate>0&&r.pct===0?'positiveEstimateFlatReturn':r.estimate<0&&r.pct===0?'negativeEstimateFlatReturn':r.estimate===0?'zeroEstimate':'other';groups[k]++;}
  const disagreement=groups.positiveEstimateNegativeReturn+groups.negativeEstimatePositiveReturn;
  observe('provider-flow-price-disagreement',{...groups,observed:qualifiedFlow.length,unknown:snapshot.universeSize-qualifiedFlow.length,basis:'eastmoney-f62-f184-estimates; calculation and provenance not independently verified'},disagreement?'opposite-sign-observations':'no-opposite-sign-observation',disagreement?['供应商分类估算与价格变化口径不同','成交承接与报价变化并不一一对应']:[],['同口径重复观测','获得已授权方法说明和独立成交证据'],['估算字段或原始时点修正','独立同口径比较不支持假设'],['资金估算方法与成交方向证据']);
 }else missing('provider-flow-price-disagreement','insufficient-comparable-provider-estimates',['same-provider f62/f184 estimates','declared units','qualified amount and quote coverage']);
 if(expansion?.status==='observed-unverified'&&expansion.mode==='adjacent-same-sample-expansion-v1'&&expansion.source===SOURCE&&expansion.date===snapshot.date&&expansion.asOf===end&&expansion.evaluatedAt===asOf&&expansion.freshnessBasis==='decision-cutoff'&&expansion.canTrade===false&&expansion.canNotify===false&&stamp(expansion.baselineAt)&&end-expansion.baselineAt===expansion.sampleElapsedMs&&expansion.sampleElapsedMs>=30000&&expansion.sampleElapsedMs<=300000&&fraction(expansion.previousUpShare)&&fraction(expansion.currentUpShare)&&expansion.observed===n&&expansion.universeSize===snapshot.universeSize&&finite(expansion.upShareDeltaPctPoints)&&Math.abs(expansion.upShareDeltaPctPoints-100*(expansion.currentUpShare-expansion.previousUpShare))<1e-7){
  const delta=expansion.upShareDeltaPctPoints;
  observe('same-sample-expansion',{baselineAt:expansion.baselineAt,sampleElapsedMs:expansion.sampleElapsedMs,upShareDeltaPctPoints:delta},delta<0?'up-share-contracting':delta>0?'up-share-expanding':'up-share-unchanged',delta<0?['样本内部上涨范围收缩','局部轮动或正常盘中噪声']:[],['后续同口径采样和对照组'],['后续同样本恢复','样本成员变化或原始时点冲突'],['独立历史检验','交易所日历']);
 }else missing('same-sample-expansion','no-current-compatible-pair',['two accepted captures with fixed members and advanced quotes']);
 const path=expansion?.priceTurnoverPath;
 if(expansion?.status==='observed-unverified'&&path?.status==='descriptive-unverified'&&path.mode==='paired-original-price-turnover-v1'&&path.canTrade===false&&path.canNotify===false&&path.baselineAt===expansion.baselineAt&&path.through===end&&expansion.asOf===end&&expansion.evaluatedAt===asOf&&expansion.source===SOURCE&&seal(path.evidenceHash)&&Number.isSafeInteger(path.usablePairs)&&path.usablePairs>0&&path.usablePairs<=n&&finite(path.coverage)&&path.coverage>=minCoverage&&path.coverage<=1&&finite(path.turnoverDeltaCny)&&path.turnoverDeltaCny>=0&&finite(path.meanPriceReturnPct)&&finite(path.meanAbsolutePriceReturnPct)){
  const volume=path.volume;
  const volumeVerified=volume?.unit==='provider-lots-not-shares'&&Number.isSafeInteger(volume.deltaLots)&&volume.deltaLots>=0&&
   Number.isSafeInteger(volume.usablePairs)&&volume.usablePairs>0&&volume.usablePairs<=n&&volume.coverage===volume.usablePairs/snapshot.universeSize&&volume.coverage>=minCoverage&&seal(volume.evidenceHash);
  observe('price-turnover-progression',{baselineAt:path.baselineAt,through:path.through,usablePairs:path.usablePairs,coverage:path.coverage,turnoverDeltaCny:path.turnoverDeltaCny,volumeDeltaLots:volumeVerified?volume.deltaLots:null,volumeEvidenceHash:volumeVerified?volume.evidenceHash:null,meanPriceReturnPct:path.meanPriceReturnPct,meanAbsolutePriceReturnPct:path.meanAbsolutePriceReturnPct,returnPerMillionCny:path.returnPerMillionCny,patterns:path.patterns,evidenceHash:path.evidenceHash},'paired-price-turnover-observation',['成交活动与价格变化关系可能因市场深度或环境变化','原累计成交额口径、报价时点及正常噪声可能造成差异'],['固定样本及同口径连续路径','独立成交和流动性证据'],['同口径重复观察不支持原假设','价格或累计成交额被修订'],['多时段完整路径','盘口与成交证据']);
 }else missing('price-turnover-progression','no-qualified-paired-price-and-turnover',['same-symbol prices and cumulative CNY amount from two advanced original quotes']);
 const transitions=expansion?.sectorTransitions;
 if(expansion?.status==='observed-unverified'&&transitions?.status==='descriptive-unverified'&&transitions.mode==='adjacent-frozen-sector-transition-v1'&&transitions.canTrade===false&&transitions.canNotify===false&&transitions.baselineAt===expansion.baselineAt&&transitions.through===end&&expansion.evaluatedAt===asOf&&expansion.source===SOURCE&&seal(transitions.evidenceHash)&&Array.isArray(transitions.rows)&&transitions.rows.length<=300){
  const selected=transitions.rows.filter(r=>r?.leaderChanged===true||r?.pattern==='positive-sector-breadth-contraction'||r?.pattern==='positive-to-nonpositive');
  observe('sector-transition',{comparableSectors:transitions.comparableSectors,unknownSectors:transitions.unknownSectors,matched: selected.slice(0,20),omitted:Math.max(0,selected.length-20),evidenceHash:transitions.evidenceHash},selected.length?'leader-change-or-breadth-contraction':'no-selected-transition',selected.length?['板块内部轮动或跟随股转弱','短期波动或分类范围局限']:[],['冻结成员重复观察','先后时序及对照样本'],['随后同成员恢复或新领先关系未重复'],['独立跨板块传导样本']);
 }else missing('sector-transition','no-compatible-frozen-sector-pair',['two full-coverage same-member sector projections']);
 if(sectorBreadth?.status==='imported-unverified'&&sectorBreadth.quoteProvider===SOURCE&&sectorBreadth.tradeDate===snapshot.date&&sectorBreadth.observedAt===asOf&&sectorBreadth.canTrade===false&&Array.isArray(sectorBreadth.study?.sectors)&&sectorBreadth.study.sectors.length<=300){
  const qualified=sectorBreadth.study.sectors.filter(r=>['imported-unverified','partial-evidence'].includes(r?.status)&&seal(r.memberSetHash)&&pct(r.changePct)&&pct(r.medianPct)&&finite(r.upPct)&&r.upPct>=0&&r.upPct<=100&&finite(r.coveragePct)&&r.coveragePct>=80&&r.coveragePct<=100&&r.observedStocks>=5);
  const concentrated=qualified.filter(r=>r.state==='leader-concentrated'&&r.changePct>0).map(r=>({code:r.code,category:r.category,memberSetHash:r.memberSetHash,changePct:r.changePct,medianPct:r.medianPct,upPct:r.upPct,coveragePct:r.coveragePct}));
  if(qualified.length)observe('leader-concentration',{evaluated:qualified.length,concentrated:concentrated.slice(0,20),omitted:Math.max(0,concentrated.length-20)},concentrated.length?'positive-sector-concentrated':'no-concentrated-sector-observation',concentrated.length?['领涨集中，跟随股没有同步走强','板块等权代理的少数极端值影响均值']:[],['后续冻结成员的板块扩散与反例'],['同一成员样本转为普涨或原分类撤回'],['有时点的板块成分和连续路径']);
  else missing('leader-concentration','no-qualified-frozen-sector',['original qualified sector rows']);
 }else missing('leader-concentration','no-current-frozen-sector-projection',['original sector breadth and frozen member hashes']);
 if(crowding?.mode==='same-slot-turnover-hhi-v1'&&['insufficient-history','observed-unverified'].includes(crowding.status)&&crowding.asOf===end&&crowding.source===SOURCE&&crowding.date===snapshot.date&&crowding.canTrade===false&&crowding.canNotify===false&&crowding.universeSize===snapshot.universeSize&&fraction(crowding.currentHHI)){
  const rank=crowding.status==='observed-unverified'&&crowding.referenceDays===20&&finite(crowding.empiricalPercentile)&&crowding.empiricalPercentile>=0&&crowding.empiricalPercentile<=100?crowding.empiricalPercentile:null;
  observe('turnover-crowding',{hhi:crowding.currentHHI,priorComparableDays:crowding.referenceDays,empiricalPercentile:rank},rank===null?'concentration-only-history-unknown':'historical-concentration-comparison',[],[],[],[]);
  if(rank===null)missing('crowding-reversal','no-mature-historical-reference',['comparable historical slots','subsequent independently observed outcomes']);
  else missing('crowding-reversal','concentration-does-not-prove-reversal',['independent forward outcomes','matched controls']);
 }else missing('turnover-crowding','no-qualified-original-concentration',['full-coverage original crowding result']);
 unsupported();return base;
}
module.exports={reviewMarketPhenomena};
