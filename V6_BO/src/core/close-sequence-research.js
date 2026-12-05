'use strict';

const {readResearchCalendar} = require('./research-calendar-source');
const {responseReplay} = require('./close-response-replay');
const {returnDistribution} = require('./return-distribution');
const {logRatio} = require('./high-low-spread-review');
const {assessDailyBarFinality} = require('./a-share-calendar');

// The OHLC diagnostic has already checked units, bounded size, dates, prices,
// suspensions, corporate actions and the query cutoff. The sequence additionally
// needs every exchange session and a post-close receipt for every observation.
function closeSequenceResearch(bars, returns, {symbol, asOf, source}) {
  const formulaVersion='fayo.close-sequence.v1';
  const unavailable = reason => ({formulaVersion,status:'not-evaluated', reason});
  if (!/^\d{6}$/.test(symbol) || !source || source === 'unknown') return unavailable('证券或原始来源缺失');
  if (bars.some(b => (b.code != null && b.code !== symbol) || (b.symbol != null && b.symbol !== symbol) ||
      (b.provider != null && b.provider !== source) || (b.provider == null && b.source != null && b.source !== source) ||
      b.retracted === true || b.sourceConflict === true || b.closed === false || b.isClosed === false ||
      b.tradingStatus === '停牌' || b.adjustmentEvent === true)) return unavailable('证券身份、交易状态或证据冲突');
  const calendar = readResearchCalendar({symbol, asOf});
  if (calendar.status !== 'available') return unavailable(calendar.reason);
  const sessions = calendar.tradeDates.filter(d => d >= bars[0].date && d <= bars.at(-1).date);
  if (sessions.length !== bars.length || sessions.some((d,i) => d !== bars[i].date)) return unavailable('窗口含休市日、缺少交易日或超出日历范围');
  const calendarAt=Date.parse(calendar.metadata.knowledgeAvailableAt), receipts=[];
  let firstAvailableAt = calendarAt;
  for (const b of bars) {
    const clocks = ['knownAt','receivedAt','recordedAt','availableAt'].filter(k => Object.hasOwn(b,k)).map(k => b[k]);
    if (!clocks.length || clocks.some(t => !Number.isSafeInteger(t) || t > asOf ||
        !assessDailyBarFinality(b.date,{observedAt:t,now:asOf}).usable)) return unavailable('日收盘或可用时点无法核验');
    receipts.push(Math.max(...clocks));
    firstAvailableAt = Math.max(firstAvailableAt,receipts.at(-1));
  }

  const simpleReturns = returns.map(r => 100*Math.expm1(r));
  if (!simpleReturns.every(Number.isFinite)) return unavailable('收益率超出可表示范围');
  const returnSpread = returnDistribution(simpleReturns.sort((a,b)=>a-b));
  const n = returns.length;
  const average = returns.reduce((a,b) => a+b,0) / n;
  const centered = returns.map(r => r-average);
  const sumSquares = centered.reduce((s,r) => s+r*r,0);
  const serial = [];
  let ljungBoxSum = 0;
  for (let lag=1; lag<=Math.min(5,Math.floor(n/5)); lag++) {
    let covariance = 0;
    for (let i=lag; i<n; i++) covariance += centered[i]*centered[i-lag];
    const autocorrelation = sumSquares > 0 ? covariance/sumSquares : null;
    if (autocorrelation !== null) ljungBoxSum += autocorrelation**2/(n-lag);
    serial.push({lag,autocorrelation,ljungBoxQ:autocorrelation === null ? null : n*(n+2)*ljungBoxSum});
  }
  // Lo-MacKinlay finite-sample denominator for overlapping q-session changes.
  // Report the ratio only; no IID, homoskedasticity or p-value claim.
  const varianceRatios = [2,5].filter(q => n>=5*q).map(q => {
    let window=0, squares=0;
    for (let i=0; i<n; i++) {
      window += centered[i];
      if (i>=q) window -= centered[i-q];
      if (i>=q-1) squares += window*window;
    }
    const denominator = q*(n-q+1)*(1-q/n);
    return {q, overlappingWindows:n-q+1, ratio:sumSquares>0 ? (squares/denominator)/(sumSquares/(n-1)) : null};
  });

  let previousSign=0, flips=0, comparablePairs=0, positiveRun=0, negativeRun=0, longestPositive=0, longestNegative=0;
  let bestGain=0, bestGainDate=null, totalLog=0;
  const patterns = new Map();
  let ties=0;
  for (let i=0; i<n; i++) {
    const sign = Math.sign(bars[i+1].close-bars[i].close);
    if (sign && previousSign) { comparablePairs++; if (sign!==previousSign) flips++; }
    previousSign=sign;
    positiveRun=sign>0?positiveRun+1:0; negativeRun=sign<0?negativeRun+1:0;
    longestPositive=Math.max(positiveRun,longestPositive); longestNegative=Math.max(negativeRun,longestNegative);
    totalLog+=returns[i];
    if (returns[i]>bestGain) { bestGain=returns[i];bestGainDate=bars[i+1].date; }
    // Dimension three on close levels, not differences. Equal ticks have no
    // strict ordering; the denominator excludes them and discloses their count.
    if (i>=1) {
      const a=bars[i-1].close,b=bars[i].close,c=bars[i+1].close;
      if (a===b || a===c || b===c) ties++;
      else { const key=(a<b?4:0)+(b<c?2:0)+(a<c?1:0); patterns.set(key,(patterns.get(key)||0)+1); }
    }
  }
  // Only an observed close at/above the pre-existing peak completes a recovery.
  // Keep the latest completed episode separate from the still-open drawdown.
  let peak=0, trough=0, latestRecovery=null, completedRecoveries=0;
  for (let i=1; i<bars.length; i++) {
    if (bars[i].close >= bars[peak].close) {
      if (trough>peak) {
        completedRecoveries++;
        latestRecovery={peak:bars[peak].date,trough:bars[trough].date,confirmedAtClose:bars[i].date,
          declineSessions:trough-peak,recoverySessions:i-trough,newClosingHigh:bars[i].close>bars[peak].close,
          declineLogPerSession:logRatio(bars[trough].close,bars[peak].close)/(trough-peak),
          recoveryLogPerSession:logRatio(bars[i].close,bars[trough].close)/(i-trough)};
      }
      peak=trough=i;
    } else if (bars[i].close < bars[trough].close) trough=i;
  }
  const usableTriplets=n-1-ties;
  let entropy=0;
  for(const count of patterns.values()){ const p=count/usableTriplets;entropy -= p*Math.log(p); }
  return {
    formulaVersion,status:'descriptive-only',observations:n,firstAvailableAt,calendarSha256:calendar.metadata.sha256,
    from:bars[0].date,to:bars.at(-1).date,longestPositive,longestNegative,flips,comparablePairs,
    flipFraction:comparablePairs ? flips/comparablePairs : null,
    permutationEntropy:{embedding:3,delay:1,usableTriplets,tiedTriplets:ties,minimumUsable:30,
      normalized:usableTriplets>=30 ? entropy/Math.log(6) : null},
    serial,varianceRatios,returnSpread,completedRecoveries,latestRecovery,
    responseReplay:responseReplay(bars,returns,{clocks:receipts,calendarAt,source}),
    ongoingDrawdown:trough>peak ? {peak:bars[peak].date,lowestObserved:bars[trough].date,sessions:n-peak} : null,
    largestGainDate:bestGainDate,largestPositiveLogReturn:bestGainDate ? bestGain : null,
    logReturnExcludingLargestGain:bestGainDate ? totalLog-bestGain : null
  };
}
module.exports={closeSequenceResearch};
