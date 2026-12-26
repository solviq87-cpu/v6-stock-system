'use strict';
// Supplementary observations on the original aligned portfolio/exit inputs.
// No account writes, order authority, causal attribution or fitted probabilities.
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const label=x=>typeof x==='string'&&x.trim()===x&&x.length>0&&x.length<=128&&!/[\x00-\x1f\x7f]/.test(x);
const badSource=x=>typeof x==='string'&&/(?:^|[-_:/\.\s])(?:mock|synthetic|fixture|test|demo|simulated)(?:$|[-_:/\.\s])/i.test(x);
const bad=x=>!x||['synthetic','simulated','mock','fixture','testSample','retracted','withdrawn','revoked','expired','sourceConflict','quoteSourceConflict','conflict'].some(k=>x[k]===true)||['conflict','retracted','withdrawn','revoked','expired','invalid'].some(s=>[x.status,x.evidenceStatus,x.quoteStatus].includes(s))||['test','demo','synthetic','simulated','fixture'].includes(x.sampleSet)||badSource(x.source);
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,writesAccount:false,causalPropagationEstablished:false,actualExecutionVerified:false});
const round=x=>finite(x)?+x.toFixed(8):null;
function usableHistoricalObservation(o,asOf){
 if(bad(o)||!clock(asOf)||!clock(o.availableAt)||o.availableAt>asOf)return false;
 const times=['knownAt','receivedAt','recordedAt'];
 for(const k of times)if(Object.hasOwn(o,k)&&(!clock(o[k])||o[k]>asOf))return false;
 if(o.knownAt!==undefined&&o.knownAt>o.availableAt||o.receivedAt!==undefined&&o.receivedAt>o.availableAt||o.recordedAt!==undefined&&o.recordedAt<o.availableAt)return false;
 if(o.knownAt!==undefined&&o.receivedAt!==undefined&&o.knownAt>o.receivedAt)return false;
 return true;
}
function portfolioMarketStress(assets,observations,asOf,returnBasis){
 const base={mode:'aligned-common-downside-stress-v1',status:'unknown',reason:null,sampleCount:0,pairCount:0,exposure:null,scenarios:[],jointDownside:[],historicalWorst:null,...flags};
 if(!clock(asOf)||!['total-return','adjusted-price'].includes(returnBasis)||!Array.isArray(assets)||assets.length<1||assets.length>100||!Array.isArray(observations)||observations.length<60||observations.length>3000)return {...base,reason:'insufficient-aligned-original-evidence'};
 const ids=assets.map(a=>a?.symbol),weights=assets.map(a=>a?.weight),total=weights.reduce((s,w)=>s+w,0);
 if(!ids.every(code)||new Set(ids).size!==ids.length||!weights.every(w=>finite(w)&&w>0&&w<=1)||!finite(total)||total>1+1e-9)return {...base,reason:'invalid-portfolio-weights'};
 let previous='';
 const vectors=[];
 for(const o of observations){
  const close=typeof o?.date==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(o.date)?Date.parse(o.date+'T15:00:00+08:00'):NaN;
  if(!usableHistoricalObservation(o,asOf)||!finite(close)||new Date(close+28800000).toISOString().slice(0,10)!==o.date||o.date<=previous||o.availableAt<close||!label(o.source)||!label(o.dataVersion)||o.evidenceKind!=='historical'||o.returnBasis!==returnBasis||!o.returns||!ids.every(id=>Object.hasOwn(o.returns,id)&&finite(o.returns[id])&&o.returns[id]>=-1&&o.returns[id]<=100))return {...base,reason:'invalid-aligned-return-evidence'};
  previous=o.date;vectors.push(ids.map(id=>o.returns[id]));
 }
 const n=vectors.length,groups=new Map();let unknownIndustryWeight=0;
 for(const [i,a] of assets.entries()){if(!label(a.industry)||['未知','未分类','unknown'].includes(a.industry)){unknownIndustryWeight+=weights[i];continue;}groups.set(a.industry,(groups.get(a.industry)||0)+weights[i]);}
 const exposures=[...groups].map(([industry,weight])=>({industry,weight:round(weight)})).sort((a,b)=>b.weight-a.weight||a.industry.localeCompare(b.industry));
 const scenarios=[.05,.1,.2].map(shock=>({kind:'uniform-market-price-shock',assumedReturn:-shock,portfolioLossFraction:round(total*shock),assumptionOnly:true}));
 for(const g of exposures)scenarios.push({kind:'declared-industry-shock',industry:g.industry,assumedReturn:-.1,portfolioLossFraction:round(g.weight*.1),assumptionOnly:true});
 if(unknownIndustryWeight>0)scenarios.push({kind:'unclassified-holdings-joint-shock',assumedReturn:-.1,portfolioLossFraction:round(unknownIndustryWeight*.1),assumptionOnly:true});
 // Co-decline frequency is descriptive on the same aligned observations.
 // No conditioning on the outcome to claim a causal transmission direction.
 const pairs=[];for(let i=0;i<ids.length;i++)for(let j=i+1;j<ids.length;j++){
  const both=vectors.filter(v=>v[i]<0&&v[j]<0).length;
  const before=vectors.slice(-60,-30).filter(v=>v[i]<0&&v[j]<0).length,after=vectors.slice(-30).filter(v=>v[i]<0&&v[j]<0).length;
  pairs.push({symbols:[ids[i],ids[j]],bothDownCount:both,observations:n,bothDownFraction:round(both/n),previous30Fraction:round(before/30),recent30Fraction:round(after/30),change:round((after-before)/30)});
 }
 pairs.sort((a,b)=>b.bothDownFraction-a.bothDownFraction||b.change-a.change||a.symbols[0].localeCompare(b.symbols[0])||a.symbols[1].localeCompare(b.symbols[1]));
 const returns=vectors.map((v,i)=>({date:observations[i].date,returnFraction:v.reduce((s,r,j)=>s+r*weights[j],0),decliningWeight:v.reduce((s,r,j)=>s+(r<0?weights[j]:0),0)}));
 const worst=returns.reduce((a,b)=>b.returnFraction<a.returnFraction?b:a);
 return {...base,status:'descriptive-unverified',sampleCount:n,pairCount:pairs.length,exposure:{investedWeight:round(total),cashWeight:round(Math.max(0,1-total)),singleNameHHI:round(weights.reduce((s,w)=>s+(w/total)**2,0)),industry:exposures,unknownIndustryWeight:round(unknownIndustryWeight)},scenarios,jointDownside:pairs.slice(0,100),omittedPairs:Math.max(0,pairs.length-100),historicalWorst:{date:worst.date,portfolioReturnFraction:round(worst.returnFraction),decliningWeight:round(worst.decliningWeight)},limitations:['当前固定持仓权重重放历史共同下跌，非历史实际账户收益','行业分类仅为输入声明，未知类别不推定分散','固定压力幅度不是预测、真实跳空幅度或可成交保证']};
}
function exitGapStress(position,price){
 const base={mode:'static-mark-exit-gap-stress-v1',status:'unknown',scenarios:[],guaranteedFill:false,...flags};
 if(!position||!code(position.symbol)||!Number.isSafeInteger(position.quantity)||position.quantity<0||!Number.isSafeInteger(position.sellable)||position.sellable<0||position.sellable>position.quantity||!finite(price)||price<=0||!finite(position.quantity*price))return base;
 return {...base,status:'assumption-only',symbol:position.symbol,mark:price,quantity:position.quantity,sellable:position.sellable,restrictedQuantity:position.quantity-position.sellable,scenarios:[.05,.1,.2].map(loss=>({assumedGapPct:-loss*100,scenarioMark:round(price*(1-loss)),wholePositionMarkLoss:round(position.quantity*price*loss),restrictedMarkLoss:round((position.quantity-position.sellable)*price*loss),actualFillPrice:null,actualFillQuantity:null,executionCost:null})),note:'固定跳空压力不等同于涨跌停规则、订单、止损成交或可卖性认证；不修改原风控。'};
}
// First announcement response must not be interpreted against a restated actual.
function disclosureReactionMechanism({firstDisclosure,basis,priceReaction,matchedPreEvent,matchedIndustry}={}){
 const base={mode:'first-disclosure-response-review-v1',status:'unknown',surpriseDirection:null,responseDirection:null,observation:null,alternatives:[],counterevidence:[],required:['same-definition first disclosure and authorized pre-event expectation','original event-linked price response','independent matched controls'],causalInferenceVerified:false,pricedInConfirmed:false,probability:null,...flags};
 const d=firstDisclosure?.first,cmp=basis?.comparison;
 if(firstDisclosure?.status!=='declared-first-disclosure'||!d||!finite(d.value)||!['declared-issuer-guidance','declared-consensus-entitlement'].includes(basis?.status)||!cmp||!finite(cmp.actual)||cmp.actual!==d.value||![-1,0,1].includes(cmp.direction)||!priceReaction||!finite(priceReaction.returnPct)||!clock(priceReaction.startAt)||!clock(priceReaction.endAt)||priceReaction.startAt<d.announcementAt||priceReaction.endAt<=priceReaction.startAt)return base;
 const surprise=cmp.direction,response=Math.sign(priceReaction.returnPct),opposite=surprise!==0&&response!==0&&surprise!==response;
 const alternatives=opposite?['pre-event pricing or expectation composition','market or industry-wide movement','other simultaneous issuer or liquidity information']:[];
 const counterevidence=[];
 if(matchedPreEvent?.status==='descriptive-unverified'&&finite(matchedPreEvent.placeboGrossExcessPct))counterevidence.push({kind:'pre-event-stock-minus-market',returnPct:matchedPreEvent.placeboGrossExcessPct});
 if(matchedIndustry?.status==='descriptive-unverified'&&finite(matchedIndustry.post?.peerExcessPct))counterevidence.push({kind:'post-event-stock-minus-frozen-peers',returnPct:matchedIndustry.post.peerExcessPct,observation:matchedIndustry.weaknessObservation??null});
 return {...base,status:'descriptive-unverified',surpriseDirection:surprise,responseDirection:response,observation:opposite?'opposite-first-disclosure-response':'no-opposite-sign-observation',alternatives,counterevidence,firstDisclosureValue:d.value,priceReactionReturnPct:priceReaction.returnPct};
}

const validDay=d=>typeof d==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&
 Number.isFinite(Date.parse(d+'T00:00:00Z'))&&
 new Date(d+'T00:00:00Z').toISOString().slice(0,10)===d;
const cnt=x=>Number.isSafeInteger(x)&&x>=0;
const share=(a,b)=>b>0?+(a/b).toFixed(6):null;
/**
 * Extreme-session descriptive projection (11.a/12.a/13.a). Counts and shares
 * come from the supplied same-scope session rows; labels such as panic or
 * crowding are applied only against caller/QS-supplied thresholds, otherwise
 * the verdict stays unknown. Daily limit counts can never prove that a
 * position could exit or that a buy queue would fill: exitability and queue
 * fill are always unknown here, never assumed. Consecutive limit-down
 * streaks need per-symbol rows; without them the streak section is unknown.
 */
function projectExtremeSessions(series,{thresholds=null,symbolLimitRows=null}={}){
 const base={mode:'extreme-session-projection-v1',status:'unknown',sessions:[],
  labelledSessions:null,exitability:'unknown-daily-data-cannot-prove-exit',
  queueFill:'unknown-daily-data-cannot-prove-fill',limitStreaks:null,
  acceptanceClaimed:false,reason:null,...flags};
 if(!Array.isArray(series)||!series.length||series.length>5000)
  return {...base,reason:'series-required'};
 const t=thresholds&&typeof thresholds==='object'?thresholds:{};
 const th=k=>finite(t[k])&&t[k]>0&&t[k]<=1?t[k]:null;
 const sessions=[];let prev=null;
 for(const r of series){
  if(!r||!validDay(r.date)||(prev&&r.date<=prev))return {...base,reason:'invalid-or-unordered-date'};
  prev=r.date;
  const countTotal=cnt(r.advancers)&&cnt(r.decliners)&&cnt(r.flat)?r.advancers+r.decliners+r.flat:null;
  const denom=countTotal>0&&(r.universeCount===undefined||cnt(r.universeCount)&&r.universeCount===countTotal)?countTotal:null;
  const advShare=denom>0?share(r.advancers,denom):null;
  const limitsConsistent=(!cnt(r.limitUp)||r.limitUp<=r.advancers)&&(!cnt(r.limitDown)||r.limitDown<=r.decliners)&&
   (!cnt(r.limitUp)||!cnt(r.limitDown)||r.limitUp+r.limitDown<=denom);
  const ldShare=denom>0&&limitsConsistent&&cnt(r.limitDown)&&r.limitDown<=denom?share(r.limitDown,denom):null;
  const luShare=denom>0&&limitsConsistent&&cnt(r.limitUp)&&r.limitUp<=denom?share(r.limitUp,denom):null;
  const labels=[];
  if(th('broadDeclineMaxAdvShare')!==null&&advShare!==null&&advShare<=th('broadDeclineMaxAdvShare'))labels.push('broad-decline');
  if(th('panicMinLimitDownShare')!==null&&ldShare!==null&&ldShare>=th('panicMinLimitDownShare'))labels.push('panic-selling-observed');
  if(th('limitDownCrowdingMinShare')!==null&&ldShare!==null&&ldShare>=th('limitDownCrowdingMinShare'))labels.push('limit-down-crowding');
  if(th('broadRallyMinAdvShare')!==null&&advShare!==null&&advShare>=th('broadRallyMinAdvShare'))labels.push('broad-rally');
  if(th('limitUpCrowdingMinShare')!==null&&luShare!==null&&luShare>=th('limitUpCrowdingMinShare'))labels.push('limit-up-crowding');
  const fullyEvaluated=['broadDeclineMaxAdvShare','panicMinLimitDownShare','limitDownCrowdingMinShare','broadRallyMinAdvShare','limitUpCrowdingMinShare'].every(k=>th(k)!==null)&&advShare!==null&&ldShare!==null&&luShare!==null;
  sessions.push({date:r.date,advShare,limitDownShare:ldShare,limitUpShare:luShare,fullyEvaluated,
   turnover:finite(r.turnover)&&r.turnover>=0?r.turnover:null,
   suspended:cnt(r.suspended)?r.suspended:null,
   labels,verdict:labels.length?'labelled-by-caller-thresholds':
    (fullyEvaluated?'evaluated-no-extreme-label':advShare===null?'unknown-missing-session-fields':'unknown-qs-thresholds-required')});
 }
 let limitStreaks=null;
 if(Array.isArray(symbolLimitRows)&&symbolLimitRows.length&&symbolLimitRows.length<=200000){
  const bySymbol=new Map();let bad=false;const seen=new Set();
  for(const r of symbolLimitRows){
   const key=r?.symbol+'|'+r?.date;
   if(!code(r?.symbol)||!validDay(r?.date)||seen.has(key)||
      !['limit-down','limit-up','none','suspended','unknown'].includes(r.state)){bad=true;break;}
   seen.add(key);
   if(!bySymbol.has(r.symbol))bySymbol.set(r.symbol,[]);
   bySymbol.get(r.symbol).push(r);
  }
  if(!bad){
   let maxDown=0,maxUp=0,unknownStates=0,missingSessions=0;
   const dateIndex=new Map(series.map((r,i)=>[r.date,i]));
   for(const rows of bySymbol.values()){
    rows.sort((a,b)=>a.date.localeCompare(b.date));
    let down=0,up=0,previous=null;
    for(const r of rows){
     const current=dateIndex.get(r.date);
     if(current===undefined){unknownStates++;down=0;up=0;previous=null;continue;}
     if(previous!==null&&current!==previous+1){missingSessions+=Math.max(0,current-previous-1);down=0;up=0;}
     previous=current;
     if(r.state==='unknown')unknownStates++;
     down=r.state==='limit-down'?down+1:0;
     up=r.state==='limit-up'?up+1:0;
     maxDown=Math.max(maxDown,down);maxUp=Math.max(maxUp,up);
    }
   }
   limitStreaks={symbols:bySymbol.size,maxConsecutiveLimitDown:maxDown,
    maxConsecutiveLimitUp:maxUp,unknownStates,missingSessions,
    note:'连续限停仅按所给逐股状态计数；未知状态中断连板且不推定成交'};
  }
 }
 return {...base,status:sessions.some(s=>s.advShare!==null)?'descriptive-unverified':'unknown',
  sessions,labelledSessions:sessions.every(s=>s.fullyEvaluated)?sessions.filter(s=>s.labels.length).length:null,
  observedLabelledSessions:sessions.filter(s=>s.labels.length).length,unknownSessions:sessions.filter(s=>!s.fullyEvaluated).length,limitStreaks};
}
/**
 * Per-strategy exposure inside extreme sessions (11.b). Error-selected rate
 * uses only matured labels; unmatured/unknown labels stay in their own count
 * and are never treated as success or failure. Filter value is descriptive
 * (filtered-out cohort outcome shown beside kept cohort); it is not causal
 * proof that the filter helped.
 */
function projectStrategyExtremeExposure(rows,extremeDates){
 const base={mode:'strategy-extreme-exposure-v1',status:'unknown',strategies:[],
  acceptanceClaimed:false,reason:null,...flags};
 if(!Array.isArray(rows)||!rows.length||rows.length>200000||
    !Array.isArray(extremeDates)||!extremeDates.length||
    !extremeDates.every(validDay))return {...base,reason:'rows-and-extreme-dates-required'};
 const extreme=new Set(extremeDates),byStrategy=new Map(),seen=new Set();
 for(const r of rows){
  const key=JSON.stringify([r?.strategyId,r?.symbol,r?.date]);
  if(!label(r?.strategyId)||!code(r?.symbol)||!validDay(r?.date)||seen.has(key)||
     typeof r.selected!=='boolean'||typeof r.filteredOut!=='boolean'||
     (r.selected&&r.filteredOut)||
     !(r.maturedReturnPct===null||(finite(r.maturedReturnPct)&&r.maturedReturnPct>=-100)))
   return {...base,reason:'invalid-or-duplicate-row'};
  seen.add(key);
  if(!extreme.has(r.date))continue;
  if(!byStrategy.has(r.strategyId))byStrategy.set(r.strategyId,[]);
  byStrategy.get(r.strategyId).push(r);
 }
 const cohort=xs=>{
  const matured=xs.filter(x=>x.maturedReturnPct!==null);
  return {count:xs.length,matured:matured.length,unknownLabel:xs.length-matured.length,
   errorSelected:matured.filter(x=>x.maturedReturnPct<0).length,
   errorRate:matured.length?share(matured.filter(x=>x.maturedReturnPct<0).length,matured.length):null,
   meanMaturedReturnPct:matured.length?
    +(matured.reduce((a,x)=>a+x.maturedReturnPct,0)/matured.length).toFixed(6):null};
 };
 const strategies=[...byStrategy].map(([strategyId,xs])=>({strategyId,
  selected:cohort(xs.filter(x=>x.selected)),
  filteredOut:cohort(xs.filter(x=>x.filteredOut)),
  neither:cohort(xs.filter(x=>!x.selected&&!x.filteredOut)),
  filterValueBasis:'descriptive-cohort-comparison-not-causal'}))
  .sort((a,b)=>a.strategyId.localeCompare(b.strategyId));
 return {...base,status:strategies.length?'descriptive-unverified':'unknown',
  extremeSessions:extreme.size,strategies};
}
/**
 * Auction/open intraday window projection (16.a/16.b/17.a). Descriptive
 * measurements from supplied minute rows (auction gap, fade from open,
 * volume-spike reversal). Whether a signal window is "valid" or a breakout
 * is "false" needs QS method thresholds; without them verdicts stay unknown
 * and only measurements are reported. Rows first known after their minute
 * are rejected as look-ahead, not silently used.
 */
function projectAuctionIntradayWindows(rows,{thresholds=null}={}){
 const base={mode:'auction-intraday-window-v1',status:'unknown',symbols:[],
  acceptanceClaimed:false,reason:null,...flags};
 if(!Array.isArray(rows)||!rows.length||rows.length>200000)
  return {...base,reason:'rows-required'};
 const t=thresholds&&typeof thresholds==='object'?thresholds:{};
 const fadeTh=finite(t.fadePct)&&t.fadePct>0?t.fadePct:null;
 const spikeTh=finite(t.volumeSpikeMultiple)&&t.volumeSpikeMultiple>1?t.volumeSpikeMultiple:null;
 const byKey=new Map(),seen=new Set();
 for(const r of rows){
  const key=r?.symbol+'|'+r?.date+'|'+r?.minute;
  if(!code(r?.symbol)||!validDay(r?.date)||!Number.isSafeInteger(r?.minute)||
     !(r.phase==='auction'?r.minute>=555&&r.minute<=565:
       r.phase==='open'?r.minute===570:r.phase==='minute'&&
       (r.minute>=570&&r.minute<=690||r.minute>=780&&r.minute<=900))||
     seen.has(key)||!finite(r.price)||r.price<=0||
     !finite(r.volume)||r.volume<0||!clock(r.knownAt)||
     Math.floor((r.knownAt-Date.parse(r.date+'T00:00:00+08:00'))/60000)!==r.minute)
   return {...base,reason:'invalid-duplicate-or-lookahead-row'};
  seen.add(key);
  const k=r.symbol+'|'+r.date;
  if(!byKey.has(k))byKey.set(k,[]);
  byKey.get(k).push(r);
 }
 const symbols=[];
 for(const [k,xs] of byKey){
  const [symbol,date]=k.split('|');
  xs.sort((a,b)=>a.minute-b.minute);
  const auction=xs.find(x=>x.phase==='auction'&&x.minute===565)||null;
  // An arbitrary later quote cannot supply the missing opening price.
  const openRow=xs.find(x=>x.phase==='open')||null;
  const prevCloses=new Set(xs.map(x=>x.prevClose).filter(v=>finite(v)&&v>0));
  const prevClose=prevCloses.size===1?[...prevCloses][0]:null;
  const auctionGapPct=auction&&prevClose?+((auction.price/prevClose-1)*100).toFixed(6):null;
  let fadeMinute=null,maxFadePct=null,spikeMinute=null,reversalAfterSpike=null;
  if(openRow){
   const after=xs.filter(x=>x.minute>=openRow.minute&&x.phase!=='auction');
   maxFadePct=+Math.min(...after.map(x=>(x.price/openRow.price-1)*100)).toFixed(6);
   if(fadeTh!==null){
    const hit=after.find(x=>(x.price/openRow.price-1)*100<=-fadeTh);
    fadeMinute=hit?hit.minute-openRow.minute:null;
   }
   if(spikeTh!==null){
    // Retain the upper median of positive volumes, with the baseline
    // frozen before each minute. Later volume can never move a past spike.
    const prior=[];
    let spike=null;
    for(const row of after){
     if(row.volume<=0)continue;
     if(prior.length&&row.volume>=prior[Math.floor(prior.length/2)]*spikeTh){spike=row;break;}
     let lo=0,hi=prior.length;
     while(lo<hi){
      const mid=(lo+hi)>>1;
      if(prior[mid]<row.volume)lo=mid+1;
      else hi=mid;
     }
     prior.splice(lo,0,row.volume);
    }
    if(spike){spikeMinute=spike.minute;
     const later=after.filter(x=>x.minute>spike.minute);
     reversalAfterSpike=later.length?
      +(Math.min(...later.map(x=>(x.price/spike.price-1)*100))).toFixed(6):null;}
   }
  }
  symbols.push({symbol,date,auctionGapPct,
   openPrice:openRow?openRow.price:null,maxFadeFromOpenPct:maxFadePct,
   fadeWithinMinutes:fadeMinute,volumeSpikeMinute:spikeMinute,volumeBaseline:'prior-positive-upper-median',
   reversalAfterSpikePct:reversalAfterSpike,
   verdict:fadeTh===null||spikeTh===null?'unknown-qs-method-thresholds-required':
    'measured-against-caller-thresholds'});
 }
 symbols.sort((a,b)=>a.date.localeCompare(b.date)||a.symbol.localeCompare(b.symbol));
 return {...base,status:'descriptive-unverified',symbols};
}
module.exports={usableHistoricalObservation,portfolioMarketStress,exitGapStress,disclosureReactionMechanism,projectExtremeSessions,projectStrategyExtremeExposure,projectAuctionIntradayWindows};
