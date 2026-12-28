'use strict';

const {createPublicMarket}=require('./public-market');
const {projectProbe}=require('./public-quote-probe');
const {fuseMultiSourcePrices}=require('./multi-source-price-consensus');
const {session}=require('./quote-dual-source-diagnostic');
const {marketRequests}=require('./market-request-governor');

const PROVIDERS=['tencent','eastmoney','sina'];
const INTERVAL_MS=30000;
const QUOTE_MAX_AGE_MS=15000;
// Consensus receipts are bounded, plain JSON data. Copy at the publication
// boundary, including when the module runs in a restricted VM context.
const copyReceipt=value=>JSON.parse(JSON.stringify(value));
const supportsQuoteCheck=code=>typeof code==='string'&&/^(?:60|68|00|30)\d{4}$/.test(code);

function createQuoteCrossCheck({isOpenDay, clock=Date.now, governor=marketRequests, fetchImpl=globalThis.fetch, readIfind}) {
  let active=null, last=null, nextStart=0,lastSeenAt=0,clockFaults=0;
  // Request cooldown and original quote freshness are separate constraints.
  // A backwards or malformed clock must not resurrect expired evidence.
  function readClock(){
    let at;try{at=clock();}catch{at=null;}
    if(!Number.isSafeInteger(at)||at<=0||at>8e15||at<lastSeenAt){clockFaults++;return null;}
    lastSeenAt=at;return at;
  }
  function captureClock(){
    const at=readClock();
    if(at===null)throw Error('Invalid or regressing quote check clock');
    return at;
  }
  const open=at=>session(at)&&isOpenDay(at);
  const status=(code,state,at)=>({code,status:state,checkedAt:at===null?null:new Date(at).toISOString(),
    sourceStatuses:[],referencePrice:null,canTrade:false,canNotify:false});

  function reuse(result,at){
    const original=Date.parse(result.checkedAt||'');
    if(!Number.isSafeInteger(original)||original>at)return status(result.code,'clock-invalid',null);
    const eligible=result.sourceStatuses.filter(row=>row?.status==='eligible-for-comparison'||row?.inConsensus===true);
    if(eligible.some(row=>!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>original||at-row.quoteAt>QUOTE_MAX_AGE_MS)||
       result.referencePrice!==null&&eligible.length<2){
      // Preserve the original check time, not a new receipt or current price.
      // Do not mutate the original report; downstream cannot reuse old votes.
      return {...status(result.code,'cached-evidence-expired',original),cacheEvaluatedAt:new Date(at).toISOString()};
    }
    // The optional comparison must independently respect original quote ages.
    if(result.ifindResearch?.sourceStatuses?.some(row=>(row.status==='eligible-for-comparison'||row.inConsensus===true)&&
       (!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>original||at-row.quoteAt>QUOTE_MAX_AGE_MS))){
      return {...result,ifindResearch:null,ifindProbe:{...result.ifindProbe,status:'expired',reason:'quote-expired'}};
    }
    return result;
  }

  async function compare(code,faultMark,freshOnly) {
    // Reuse the existing cadence, single flight and request governor.
    const extra=typeof readIfind==='function'?Promise.resolve().then(()=>readIfind(code,{clock:captureClock,isOpenDay:open}))
      .catch(()=>({id:'ifind',status:'unavailable',reason:'provider-or-contract-failure',requestAttempted:false})):null;
    const capture=await createPublicMarket({code,providers:PROVIDERS,clock:captureClock,timeoutMs:5500,
      fetchImpl:(url,options)=>governor.run(url,async receipt=>{
        options.signal.throwIfAborted();
        if(!open(captureClock()))throw Error('Outside market session');
        receipt?.fetchStart?.();
        const response=await fetchImpl(url,freshOnly?{...options,cache:'no-store'}:options);
        receipt?.fetchStatus?.(response.status);
        try{governor.checkResponse(url,response.status,response.headers);}
        catch(error){
          // Keep the actual response for the public parser to reject. A later
          // admission refusal has no HTTP receipt and remains a local cooldown.
          if(error.code!=='MARKET_RESTRICTED'||error.stateUnavailable||![403,429].includes(response.status))throw error;
        }
        return response;
      },{signal:options.signal})}).sync();
    const ifind=extra?await extra:null;
    const at=captureClock();
    if(clockFaults!==faultMark)return status(code,'clock-invalid',null);
    if(!open(at))return status(code,'session-closed',at);
    const projected=projectProbe({...capture,code,mode:'public-quote-probe',probeOnly:true,paidServicesUsed:false},at);
    // The validated projection keeps the original per-provider receipt for
    // both current and dated quotes. Unknown remains unknown; never restamp.
    const sources=projected.sources.map(s=>({...s,receivedAt:s.receivedAt??null}));
    const result=fuseMultiSourcePrices({code,now:at,sources});
    // Retain only the probe's normalized failure category and HTTP status.
    // Do not forward exception messages, request parameters or response bodies.
    for(const row of result.sourceStatuses){
      const source=sources.find(s=>s.id===row.provider);
      if(source?.status==='unavailable'&&source.failureKind){
        row.failureKind=source.failureKind;
        row.httpStatus=source.httpStatus;
      }
    }
    if(!ifind)return result;
    const reasons=['replica-disabled','credentials-required','invalid-credential-format','free-entitlement-or-budget-unconfirmed','free-budget-unavailable','outside-weekday-session','trading-calendar-unavailable','outside-research-trading-calendar','provider-request-blocked','provider-or-contract-failure'];
    const safe=ifind.id==='ifind'&&['unconfigured','unavailable','dated-snapshot','fresh-unverified'].includes(ifind.status);
    let research=null;
    // The original public decision result remains separate from iFinD.
    if(safe&&ifind.quote){
      try{research=fuseMultiSourcePrices({code,now:at,sources:[...sources,ifind]});}catch{}
    }
    return {...result,ifindResearch:research,ifindProbe:{
      status:safe?(research?.sourceStatuses.find(row=>row.provider==='ifind')?.status??ifind.status):'unavailable',
      reason:reasons.includes(ifind.reason)?ifind.reason:null,requestAttempted:ifind.requestAttempted===true,
      dataVol:Number.isSafeInteger(ifind.dataVol)&&ifind.dataVol>=0&&ifind.dataVol<=4?ifind.dataVol:null,
      canTrade:false}};

  }

  return async function check(code,options) {
    if(!supportsQuoteCheck(code))throw Error('需要沪深A股六位代码');
    const at=readClock();
    if(at===null)return status(code,'clock-invalid',null);
    if(!open(at))return status(code,'session-closed',at);
    // Never expose the original shared or cached receipt to a mutable caller.
    // Manual checks and anomaly probes must start a new read. No joining a
    // pre-trigger comparison, no cached answer and no extra governor slots.
    const freshOnly=options?.freshOnly===true;
    if(freshOnly&&(active||at<nextStart))return status(code,'rate-limited',at);
    if(active?.code===code)return copyReceipt(await active.promise);
    if(last?.code===code&&at<last.reuseUntil)return copyReceipt(reuse(last.result,at));
    if(active||at<nextStart)return status(code,'rate-limited',at);
    nextStart=at+INTERVAL_MS;
    const faultMark=clockFaults;
    // Preserve the start of the actual shared comparison, not the time at
    // which a later caller joined or consumed its cached result.
    const promise=compare(code,faultMark,freshOnly).then(result=>result?.mode==='multi-source-price-consensus-research'?
      {...result,comparisonStartedAt:at}:result).catch(()=>{
      const ended=readClock();
      return ended===null||clockFaults!==faultMark?status(code,'clock-invalid',null):status(code,'unavailable',ended);
    }).then(result=>{
      if(result.status!=='clock-invalid')last={code,result,reuseUntil:nextStart};
      return result;
    }).finally(()=>{active=null;});
    active={code,promise};
    return copyReceipt(await promise);
  };
}


// Diagnostics only. One original public verdict per retained security, never
// one vote per request, alias, private provider, cache read or missing source.
function publicComparisonSummary(checks,at){
  const out={scope:'retained-public-comparisons',retained:checks.size,compared:0,
    agreement:0,partial:0,conflict:0,ambiguous:0,unknown:0,conflictPct:null,firstAt:null,lastAt:null};
  for(const [code,r] of checks){
    const t=Date.parse(r?.checkedAt);
    if(!supportsQuoteCheck(code)||code!==r?.code||r.mode!=='multi-source-price-consensus-research'||
       !Number.isSafeInteger(at)||!Number.isSafeInteger(t)||t<=0||t>at||new Date(t).toISOString()!==r.checkedAt||
       r.canTrade!==false||r.canNotify!==false||r.certifiedLive!==false||
       r.maxAgeMs!==15000||r.timeGapMs!==5000||r.priceToleranceBps!==30||r.previousCloseToleranceBps!==5||
       !Array.isArray(r.sourceStatuses))continue;
    const voters=r.sourceStatuses.filter(s=>s?.status==='eligible-for-comparison');
    if(voters.length<2||voters.length!==r.cataloguedPublisherCandidates||
       new Set(voters.map(s=>s.provider)).size!==voters.length||
       new Set(voters.map(s=>s.upstreamGroup)).size!==voters.length||
       voters.some(s=>!PROVIDERS.includes(s.provider)||!s.publisherCandidate||!s.upstreamGroup||
         !Number.isSafeInteger(s.quoteAt)||s.quoteAt>t||t-s.quoteAt>r.maxAgeMs))continue;
    // Classify the original verdict. Partial agreement is not a total conflict.
    switch(r.status){
      case 'sources-agree-unverified':out.agreement++;break;
      case 'partial-source-agreement-unverified':out.partial++;break;
      case 'source-price-or-time-conflict':out.conflict++;break;
      case 'ambiguous-price-groups':out.ambiguous++;break;
      default:continue;
    }
    out.compared++;
    out.firstAt=Math.min(out.firstAt??t,t);
    out.lastAt=Math.max(out.lastAt??t,t);
  }
  out.unknown=out.retained-out.compared;
  if(out.compared)out.conflictPct=Math.round(10000*out.conflict/out.compared)/100;
  return out;
}
module.exports={createQuoteCrossCheck,supportsQuoteCheck,publicComparisonSummary};
