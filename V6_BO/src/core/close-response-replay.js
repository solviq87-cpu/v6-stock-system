'use strict';

// Arithmetic replay on an already validated, one-stock, gap-free close series.
// Each named rule observes a prefix. Outcomes have separate forward dates and
// enter the descriptive denominator only after their actual archived receipts.
const HORIZONS = [1,3,5];
const mean = values => values.reduce((s,x)=>s+x,0)/values.length;
const dispersion = values => {
  const m=mean(values);
  return Math.sqrt(mean(values.map(x=>(x-m)**2)));
};
const counters=()=>({mature:0,positive:0,flat:0,negative:0,pending:0});
function countOutcome(group, bars, i, h) {
  const target=bars[i+h];
  if (!target) { group.pending++; return; }
  group.mature++;
  if (target.close>bars[i].close) group.positive++;
  else if (target.close===bars[i].close) group.flat++;
  else group.negative++;
}
function responseReplay(bars, returns, {clocks,calendarAt,source}) {
  const makeRule=()=>({starts:0,completeEpisodes:0,completedSessionTotal:0,ongoingSessions:0,
    availableAtOriginalDecision:0,firstStart:null,horizons:Object.fromEntries(HORIZONS.map(h=>[h,counters()]))});
  const rules={positiveRun3:makeRule(),priorHigh20:makeRule()};
  const active={positiveRun3:null,priorHigh20:null},strata=new Map(),comparison=new Map();
  let previous=null,run=0,comparableBaselines=0,runLeadDays=0;
  let amountPairs=0,volumePairs=0,eligibleSessions=0;
  for(let i=0;i<bars.length;i++){
    const bar=bars[i];
    if(i>0)run=bar.close>bars[i-1].close?run+1:0;
    if(i<20)continue;
    const flags={positiveRun3:run>=3,priorHigh20:bar.close>Math.max(...bars.slice(i-20,i).map(b=>b.close))};
    if(previous)for(const key of Object.keys(flags)){
      const rule=rules[key];
      if(flags[key]&&!previous[key]){
        active[key]=i;rule.starts++;
        const lookback=key==='positiveRun3'?4:21;
        const knownAt=Math.max(calendarAt,...clocks.slice(i-lookback,i+1));
        if(knownAt<=Date.parse(bar.date+'T15:30:00+08:00')) rule.availableAtOriginalDecision++;
        if(!rule.firstStart)rule.firstStart={session:bar.date,asReportedKnownAt:knownAt,signalClose:bar.close};
        for(const h of HORIZONS)countOutcome(rule.horizons[h],bars,i,h);
        if(key==='priorHigh20' && active.positiveRun3!==null){
          comparableBaselines++;runLeadDays+=i-active.positiveRun3;
        }
      }
      if(!flags[key]&&active[key]!==null){
        rule.completedSessionTotal+=i-active[key];rule.completeEpisodes++;active[key]=null;
      }
    }
    previous=flags;
    // Need twenty full PRIOR returns before assigning the volatility stratum.
    if(i<21)continue;
    eligibleSessions++;
    const prior=returns.slice(i-21,i-1), recentVol=dispersion(prior.slice(-5)), usualVol=dispersion(prior);
    const volatility=recentVol>usualVol?'higher':'at-or-below';
    const direction=bar.close>bars[i-1].close?'up':bar.close<bars[i-1].close?'down':'flat';
    for(const field of ['amount','volume']){
      const prev=bars[i-1];
      // Both normalized public daily-bar adapters use the same field unit for a pair.
      // Other producers must explicitly identify it; preserve field-specific receipt clocks.
      const unit=b=>field==='amount'?(b.amountUnit??(source==='eastmoney'?'CNY':null)):
        (b.volumeUnit??(['sina','eastmoney','tencent'].includes(source)?'shares':null));
      const compatible=(b,index)=>(b[field+'Source']==null||b[field+'Source']===source)&&
        (b[field+'KnownAt']==null||(Number.isSafeInteger(b[field+'KnownAt'])&&
          b[field+'KnownAt']>=Date.parse(b.date+'T15:00:00+08:00')&&b[field+'KnownAt']<=clocks[index]))&&
        Number.isFinite(b[field])&&b[field]>=0;
      if(!compatible(bar,i)||!compatible(prev,i-1)||unit(bar)!==unit(prev)||
        !(field==='amount'?unit(bar)==='CNY':['shares','lots'].includes(unit(bar))))continue;
      if(field==='amount')amountPairs++;else volumePairs++;
      const increase=bar[field]>prev[field]?'increased':'flat-or-decreased';
      const key=[field,direction,volatility,increase].join('/');
      if(!strata.has(key))strata.set(key,counters());
      countOutcome(strata.get(key),bars,i,5);
    }
    // Fixed five-day return buckets compare like gross movement within the
    // SAME security. They never assert the existence of matched peers.
    const gain=bar.close/bars[i-5].close-1;
    const strength=gain<-.02?'below-minus-2pct':gain<=.02?'within-2pct':'above-2pct';
    let changes=0;
    for(let j=i-3;j<=i;j++) {
      // Compare signs directly; multiplying tiny price changes can underflow to zero.
      const current=Math.sign(bars[j].close-bars[j-1].close);
      const priorSign=Math.sign(bars[j-1].close-bars[j-2].close);
      if(current && priorSign && current!==priorSign)changes++;
    }
    const key=strength+'/'+(changes<=1?'at-most-one-flip':'multiple-flips');
    if(!comparison.has(key))comparison.set(key,counters());
    countOutcome(comparison.get(key),bars,i,5);
  }
  for(const [key,index] of Object.entries(active))
    if(index!==null)rules[key].ongoingSessions=bars.length-index;
  return {version:'fayo.close-response.v1',eligibility:'first rising edge after both rules have a complete prior-20-close reference',
    label:'later session close vs signal close; gross unadjusted-or-declared-price-basis observation',
    sampleUnit:'one stock/session/rule start; horizon cohorts overlap',decisionCutoff:'15:30 Asia/Shanghai',
    eligibleSessions,rules,sameRun:{comparableBaselines,averageLeadSessions:comparableBaselines?runLeadDays/comparableBaselines:null},
    fiveSessionConditionalResponse:{amountPairs,volumePairs,missingComparableAmount:eligibleSessions-amountPairs,
      previousVol:'previous five vs previous twenty close log-return population volatility before the signal day',
      breadthStatus:'no-point-in-time-matched-market-breadth',groups:Object.fromEntries(strata)},
    withinStockStrengthControl:{grouping:'five-session return in frozen ±2% bands and sign flips; descriptive, no cross-stock matches',
       groups:Object.fromEntries(comparison)},canTrain:false,canNotify:false,canTrade:false};
}
module.exports={responseReplay};
