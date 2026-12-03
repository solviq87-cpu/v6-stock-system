'use strict';
// Read-only adjacent cross-section research. No new collection requests.
const {classifyQuoteTime, chinaMarketWindowHint}=require('./market-snapshot-quote-time');
const {freezeSectorProjection,advanceCounterFloors,compareAdjacentPath,compareSectorPath}=require('./adjacent-market-path-review');
const CODE=/^\d{6}$/;
const MIN_INTERVAL=30000, MAX_INTERVAL=300000, MAX_ROWS=15000;
const crypto=require('node:crypto');
const digest=(value,fields)=>crypto.createHash('sha256').update(JSON.stringify(value,fields)).digest('hex');
const flags=['synthetic','simulated','mock','fixture','testSample','sourceConflict','quoteSourceConflict','conflict','retracted','withdrawn','revoked','expired'];
const disputed=row=>flags.some(key=>row?.[key]===true)||['conflict','withdrawn','retracted','revoked','expired','invalid'].some(s=>[row?.evidenceStatus,row?.quoteStatus,row?.status].includes(s))||['test','demo','synthetic','fixture'].includes(row?.sampleSet);
const chinaDate=ms=>new Date(ms+28800000).toISOString().slice(0,10);
const clock=value=>{
 if(typeof value!=='string')return null;
 const ms=Date.parse(value);
 return Number.isSafeInteger(ms)&&ms>=946684800000&&ms<4102444800000&&new Date(ms).toISOString()===value?ms:null;
};
function capture(snapshot,minCoverage,evaluatedAt,sectorBreadth){
 const asOf=clock(snapshot?.retrievedAt),startAt=clock(snapshot?.startedAt);
 const {date,source,universeSize,stocks}=snapshot||{};
 if(asOf===null||startAt===null||!Number.isSafeInteger(evaluatedAt)||evaluatedAt<asOf||evaluatedAt-asOf>90000||evaluatedAt>=4102444800000||
    startAt>asOf||asOf-startAt>120000||date!==chinaDate(asOf)||date!==chinaDate(startAt)||date!==chinaDate(evaluatedAt)||
    typeof source!=='string'||!source.trim()||disputed(snapshot)||!Number.isSafeInteger(universeSize)||universeSize<1||universeSize>MAX_ROWS||
    !Array.isArray(stocks)||stocks.length>MAX_ROWS)return null;
 const session=chinaMarketWindowHint(asOf);
 if(!session.continuousTradingWindowHint||chinaMarketWindowHint(startAt).window!==session.window||
    chinaMarketWindowHint(evaluatedAt).window!==session.window)return null;
 const counts=new Map();
 for(const row of stocks){
  const id=row?.code??row?.symbol;
  if(typeof id==='string'&&CODE.test(id))counts.set(id,(counts.get(id)||0)+1);
 }
 if(counts.size>universeSize)return null;
 const rows=new Map();
 for(const row of stocks){
  const id=row?.code??row?.symbol;
  if(counts.get(id)!==1||row.code!=null&&row.symbol!=null&&row.code!==row.symbol||
     row.source!=null&&row.source!==source||row.suspended===true||row.tradable===false||disputed(row)||
     !Number.isFinite(row.pctChange)||row.pctChange < -100||row.pctChange>100||row.limitUp===true&&row.limitDown===true)continue;
  // Keep original receipt separate from the independently supplied decision clock.
  const t=classifyQuoteTime(row,{requestDate:date,retrievedAt:evaluatedAt,originalRetrievedAt:asOf});
  if(t.quoteTimeStatus!=='recent-source-unverified'||chinaMarketWindowHint(t.quoteAt).window!==session.window)continue;
  rows.set(id,{up:row.pctChange>0,pct:row.pctChange,at:t.quoteAt,gap:openingGap(row),price:Number.isFinite(row.latestPrice)&&row.latestPrice>0?row.latestPrice:null,amount:Number.isFinite(row.amount)&&row.amount>=0?row.amount:null,volumeLots:Number.isSafeInteger(row.volumeLots)&&row.volumeLots>=0?row.volumeLots:null});
 }
 if(!rows.size||rows.size/universeSize<minCoverage)return null;
 return {asOf,evaluatedAt,startAt,date,source,universeSize,window:session.window,minCoverage,rows,unit:snapshot.sourceCoverage?.monetaryUnit??null,volumeUnit:snapshot.sourceCoverage?.volumeUnit??null,sectors:freezeSectorProjection(sectorBreadth,{date,source,universeSize,asOf:evaluatedAt,rows})};
}
const positivePrice=x=>typeof x==='number'&&Number.isFinite(x)&&x>0&&x<=1e9;
function openingGap(row){
 if(![row.open,row.preClose,row.latestPrice].every(positivePrice))return null;
 const gap=100*(row.open/row.preClose-1),pct=100*(row.latestPrice/row.preClose-1);
 // Only use matching provider fields. 0.05 percentage points is a declared
 // consistency tolerance, not a calibrated market or execution threshold.
 return Number.isFinite(gap)&&gap>=-100&&gap<=100&&Math.abs(pct-row.pctChange)<=0.05?gap:null;
}
function median(values){
 const sorted=values.slice().sort((a,b)=>a-b),n=sorted.length;
 return n?(sorted[Math.floor((n-1)/2)]+sorted[Math.floor(n/2)])/2:null;
}
const average=values=>values.length?values.reduce((s,x)=>s+x,0)/values.length:null;
const proportion=(values,fn)=>values.length?values.filter(fn).length/values.length:null;
const scenarioFlags={researchOnly:true,canTrade:false,canNotify:false,probability:null,calibrationCertified:false,causalExplanationVerified:false};
function scenarioResearch(current,baseline,metrics){
 const all=Array.from(current.rows.entries()).sort(([a],[b])=>a.localeCompare(b));
 const pairs=all.map(([id,row])=>({id,before:baseline.rows.get(id),row}));
 const unchangedOpen=pairs.filter(p=>p.before.gap!==null&&p.row.gap!==null&&Math.abs(p.before.gap-p.row.gap)<1e-8);
 const gapsComplete=unchangedOpen.length/current.rows.size>=current.minCoverage;
 const g=unchangedOpen.map(p=>p.row.gap);
 const before=pairs.map(p=>p.before.pct),after=pairs.map(p=>p.row.pct);
 const positiveCross=pairs.filter(p=>p.before.pct<=0&&p.row.pct>0).length;
 const negativeCross=pairs.filter(p=>p.before.pct>=0&&p.row.pct<0).length;
 const facts={previousMedianReturnPct:median(before),currentMedianReturnPct:median(after),
  previousEqualWeightReturnPct:average(before),currentEqualWeightReturnPct:average(after),
  improvingShare:proportion(pairs,p=>p.row.pct>p.before.pct),weakeningShare:proportion(pairs,p=>p.row.pct<p.before.pct),
  positiveCross,negativeCross,openingFieldsPaired:unchangedOpen.length,openingFieldCoverage:unchangedOpen.length/pairs.length,
  medianOpeningGapPct:gapsComplete?median(g):null,
  aboveOpeningShare:gapsComplete?proportion(unchangedOpen,p=>p.row.pct>p.row.gap):null,
  belowOpeningShare:gapsComplete?proportion(unchangedOpen,p=>p.row.pct<p.row.gap):null,
  currentUpShare:metrics.currentUpShare,previousUpShare:metrics.previousUpShare,upShareDeltaPctPoints:metrics.upShareDeltaPctPoints};
 const hypothesis=(id,title,required,conditions)=>({
  id,title,status:required?(conditions.every(c=>c.met)?'evidence-consistent':'evidence-inconsistent'):'insufficient-evidence',
  support:required?conditions.filter(c=>c.met).map(c=>c.label):[],
  counterEvidence:required?conditions.filter(c=>!c.met).map(c=>c.label):[],
  confirmationConditions:conditions.map(c=>c.label),
  invalidationConditions:conditions.map(c=>'不再满足：'+c.label),
  implication:'仅供原策略与持仓风险独立复核，不修改排名、权重、推送或交易权限',
  ...scenarioFlags
 });
 const c=(label,met)=>({label,met:met===true});
 const rising=facts.currentMedianReturnPct>facts.previousMedianReturnPct;
 const falling=facts.currentMedianReturnPct<facts.previousMedianReturnPct;
 const expanding=metrics.upShareDeltaPctPoints>0,contracting=metrics.upShareDeltaPctPoints<0;
 const hypotheses=[
  hypothesis('strong-continuation','强势延续',true,[
   c('前一观察中位涨幅为正',facts.previousMedianReturnPct>0),c('当前中位涨幅为正且未下降',facts.currentMedianReturnPct>0&&!falling),
   c('至少半数上涨且上涨广度未收缩',metrics.currentUpShare>=0.5&&!contracting)]),
  hypothesis('high-open-fade','高开回落',gapsComplete,[
   c('同一证券集合开盘缺口中位数为正',facts.medianOpeningGapPct>0),c('超过半数合格股票低于自身开盘涨幅',facts.belowOpeningShare>0.5),c('当前中位涨幅下降且广度收缩',falling&&contracting)]),
  hypothesis('low-open-repair','低开修复',gapsComplete,[
   c('同一证券集合开盘缺口中位数为负',facts.medianOpeningGapPct<0),c('超过半数合格股票高于自身开盘涨幅',facts.aboveOpeningShare>0.5),c('当前中位涨幅改善且广度扩张',rising&&expanding)]),
  hypothesis('range-bound','震荡',false,[c('需要多次连续同口径观察与预先定义的波幅区间',false)]),
  hypothesis('rally-failure','冲高失败或退潮',true,[
   c('前一观察中位涨幅为正',facts.previousMedianReturnPct>0),c('当前中位涨幅转为非正',facts.currentMedianReturnPct<=0),c('上涨广度收缩且负向穿越更多',contracting&&negativeCross>positiveCross)]),
  hypothesis('trend-weakening','趋势转弱',true,[
   c('当前中位涨幅下降',falling),c('上涨广度收缩',contracting),c('超过半数同样本股票涨幅走弱',facts.weakeningShare>0.5)]),
  hypothesis('sector-rotation','板块轮动',false,[c('需要相邻观察的固定板块成员与同口径相对表现',false)]),
  hypothesis('unexpected-reversal','超预期反转',false,[c('需要事前封存的可比较预期与事后独立结果',false)])
 ];
 const body={schemaVersion:1,mode:'matched-market-scenario-evidence-v1',status:'descriptive-only',
  source:current.source,tradeDate:current.date,window:current.window,baselineAt:baseline.asOf,observedAt:current.asOf,decisionAt:current.evaluatedAt,
  universeSize:current.universeSize,observed:pairs.length,coverage:pairs.length/current.universeSize,
  sampleFingerprint:digest(pairs.map(p=>p.id)),observationFingerprint:digest(pairs,['id','before','row','up','pct','at','gap','price','amount']),
  facts,hypotheses,limitations:['仅相邻同样本供应商报价；不是交易所认证、因果归因或趋势预测',
   '开盘缺口使用原f17/f18与当前原报价的一致性；字段不足或版本不一致保持未知',
   '震荡、轮动、预期差及实际确认须独立历史证据，不能由当前两次观察代替',
   '原判断是否长期正确需事前封存、后续反证及真实样本外研究'],...scenarioFlags};
 return body;
}

const sameDomain=(a,b)=>a.date===b.date&&a.source===b.source&&a.universeSize===b.universeSize&&a.window===b.window&&a.minCoverage===b.minCoverage;
const sameMembers=(a,b)=>a.rows.size===b.rows.size&&[...a.rows.keys()].every(id=>b.rows.has(id));
function createRecentMarketExpansion(){
 let previous=null,lastCompletion=null,lastCounterGap=null;
 // Order by the originating request. A late failure cannot invalidate a new capture.
 function markCounterGap(requestAt){
  if(Number.isSafeInteger(requestAt)&&(lastCounterGap===null||requestAt>lastCounterGap))lastCounterGap=requestAt;
 }
 function observe(snapshot,minCoverage=0.8,options={}){
  const decisionCutoff=Object.hasOwn(options,'asOf');
  const completion=clock(snapshot?.retrievedAt);
  const evaluatedAt=decisionCutoff?options.asOf:completion;
  const empty=(status,current=null,baseline=null)=>({mode:'adjacent-same-sample-expansion-v1',status,
    source:current?.source??null,date:current?.date??null,asOf:current?.asOf??null,baselineAt:baseline?.asOf??null,
    observed:current?.rows.size??null,universeSize:current?.universeSize??null,coverage:current?current.rows.size/current.universeSize:null,
    evaluatedAt:Number.isSafeInteger(evaluatedAt)&&evaluatedAt>=946684800000&&evaluatedAt<4102444800000?evaluatedAt:null,
    freshnessBasis:decisionCutoff?'decision-cutoff':'historical-capture-cutoff',
    minCoverage:Number.isFinite(minCoverage)?minCoverage:null,sampleElapsedMs:null,previousUpShare:null,currentUpShare:null,enteredUp:null,leftUp:null,
    upShareDeltaPctPoints:null,upShareDeltaPctPointsPerMinute:null,scenarioResearch:null,exchangeCalendarVerified:false,canTrade:false,canNotify:false});
  if(!Number.isFinite(minCoverage)||minCoverage<=0||minCoverage>1){previous=null;return empty('invalid-coverage-policy');}
  if(completion===null){previous=null;return empty('invalid-snapshot');}
  // Delayed concurrent requests must not replace a more recent baseline.
  if(lastCompletion!==null&&completion<lastCompletion)return empty('out-of-order');
  // A valid but earlier decision clock must not discard an otherwise admissible baseline.
  if(Number.isSafeInteger(evaluatedAt)&&evaluatedAt<completion)return empty('invalid-decision-clock');
  const current=capture(snapshot,minCoverage,evaluatedAt,options.sectorBreadth);
  if(completion===lastCompletion){
   if(previous?.asOf===completion&&(!current||!sameDomain(previous,current)||!sameMembers(previous,current)||
      [...previous.rows].some(([id,r])=>r.at!==current.rows.get(id).at||r.pct!==current.rows.get(id).pct||r.gap!==current.rows.get(id).gap||r.price!==current.rows.get(id).price||r.amount!==current.rows.get(id).amount)))previous=null;
   if(previous?.asOf===completion&&current){
    if(previous.volumeUnit!==current.volumeUnit||[...previous.rows].some(([id,row])=>row.volumeLots!==current.rows.get(id).volumeLots))previous.volumeUnit=null;
    if(previous.unit!==current.unit)previous.unit=null;if(previous.sectors?.fingerprint!==current.sectors?.fingerprint)previous.sectors=null;}
   return empty('repeated-completion',current);
  }
  if(!current){previous=null;return empty('invalid-snapshot');}
  lastCompletion=completion;
  if(!previous){previous=current;return empty('baseline-required',current);}
  const baseline=previous,elapsed=current.asOf-baseline.asOf;
  if(!sameDomain(baseline,current)||elapsed>MAX_INTERVAL||!sameMembers(baseline,current)){
   const sameSession=sameDomain(baseline,current)&&elapsed<=MAX_INTERVAL;
   // A new comparison window never computes a cross-break difference. A known
   // fall in the same provider's day counters still requires reconciliation.
   if(current.date===baseline.date&&current.source===baseline.source)current.counterFloors=advanceCounterFloors(baseline,current);
   previous=current;
   return empty(sameSession?'sample-changed':'baseline-reset',current);
  }
  if(current.startAt<baseline.asOf)return empty('overlapping-capture',current,baseline);
  // A backwards or contradictory original tick is not a new observation.
  let advanced=true;
  for(const [id,row] of current.rows){
   const old=baseline.rows.get(id);
   if(row.at<old.at||row.at===old.at&&(row.pct!==old.pct||row.gap!==old.gap||row.price!==old.price||row.amount!==old.amount)){previous=null;return empty('disputed-quote',current,baseline);}
   if(row.at===old.at){
    if(row.volumeLots!==old.volumeLots)baseline.volumeUnit=null;
    advanced=false;
   }
  }
  if(elapsed<MIN_INTERVAL)return empty('interval-too-short',current,baseline);
  if(!advanced)return empty('quotes-not-advanced',current,baseline);
  let before=0,after=0,enteredUp=0,leftUp=0;
  for(const [id,row] of current.rows){
   const old=baseline.rows.get(id);
   before+=Number(old.up);after+=Number(row.up);
   if(row.up&&!old.up)enteredUp++;
   if(!row.up&&old.up)leftUp++;
  }
  const afterGap=lastCounterGap!==null&&lastCounterGap>=baseline.startAt&&lastCounterGap<=current.asOf;
  current.counterFloors=advanceCounterFloors(baseline,current);
  previous=current;
  const n=current.rows.size,delta=100*(after-before)/n;
  const result={...empty('observed-unverified',current,baseline),sampleElapsedMs:elapsed,
    previousUpShare:before/n,currentUpShare:after/n,enteredUp,leftUp,
    upShareDeltaPctPoints:delta,upShareDeltaPctPointsPerMinute:delta/(elapsed/60000),
    priceTurnoverPath:compareAdjacentPath(baseline,current,afterGap),sectorTransitions:compareSectorPath(baseline,current)};
  return {...result,scenarioResearch:scenarioResearch(current,baseline,result)};
 }
 return {observe,markCounterGap};
}
module.exports={createRecentMarketExpansion};
