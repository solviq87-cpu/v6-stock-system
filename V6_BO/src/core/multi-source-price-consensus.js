'use strict';
/**
 * Research-only A-share quote consensus. Never create a synthetic execution
 * price, substitute stale prices or imply independent exchange-certified feeds.
 */
const {probePublicQuotes,projectProbe}=require('./public-quote-probe');
const {session}=require('./quote-dual-source-diagnostic');
const {fetchItickStockQuote}=require('./itick-stock-quote');
const {quoteOrigin,pricePairs}=require('./quote-origin');
const {resolveUpstream,sourceLineage}=require('./data-source-lineage');
const PUBLIC_IDS=['tencent','eastmoney','sina'];
const bps=(a,b)=>10000*Math.abs(a-b)/Math.max(a,b);
const chinaDay=t=>new Date(t+8*3600000).toISOString().slice(0,10);
const validCode=code=>typeof code==='string'&&/^(?:60|68|00|30)\d{4}$/.test(code);
// The registered publisher is not necessarily registered for A-share quotes.
// A CN quote-capable or multi-asset route is a research candidate only; the
// existing explicit iTick stock adapter is the reviewed GLOBAL exception.
// Generic global sources, historical bars, macro, funds and announcements
// require a reviewed A-share quote route before they can cast a price vote.
// A reported fresh status cannot override explicit contradictory source evidence.
const badEvidenceKeys=['simulated','synthetic','mock','fixture','testSample','retracted','withdrawn','revoked','invalidated','superseded','stale','expired','conflict','sourceConflict','quoteSourceConflict','readOnlyBackup','suspended','originalEvidenceVeto'];
const negativeDeclaration=value=>typeof value==='string'&&/^(?:simulation|simulated|synthetic|mock|fixture|retracted|withdrawn|revoked|invalidated|superseded|stale|expired|conflict|conflicting|unknown|future|not-realtime|stale-source-time|future-source-time|unknown-source-time|conflicting-quote-evidence|readonly[-_ ]?backup|suspended|historical|imported)$/i.test(value.trim());
const badEvidence=value=>value&&(
 badEvidenceKeys.some(k=>value[k]!=null&&value[k]!==false)||
 ['kind','evidenceType'].some(k=>value[k]==='model-generated')||
 ['mode','evidenceStatus','quoteStatus','quoteFreshness','freshness'].some(k=>negativeDeclaration(value[k]))||
 value.tradable===false||
 ['retractedAt','revokedAt','supersededAt','invalidatedAt'].some(k=>value[k]!=null));
const validClock=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
// Optional normalized same-quote fields are not required by price-only feeds.
// Explicit contradictions still veto this publisher before any schema projection.
function quoteBarConsistent(quote){
 if(!quote||typeof quote!=='object')return false;
 const prices=['open','high','low','close'];
 if(prices.some(k=>quote[k]!=null&&(!Number.isFinite(quote[k])||quote[k]<=0))||
    ['volume','amount'].some(k=>quote[k]!=null&&(!Number.isFinite(quote[k])||quote[k]<0)))return false;
 const observations=[quote.price,...['open','close'].map(k=>quote[k])].filter(v=>v!=null);
 if(quote.high!=null&&observations.some(v=>v>quote.high)||
    quote.low!=null&&observations.some(v=>v<quote.low)||
    quote.high!=null&&quote.low!=null&&quote.low>quote.high)return false;
 // previousClose is a different session; a lawful opening gap may exceed it.
 return true;
}
function receiptEvidence(source,quote,now){
 const claims=[source,quote].filter(x=>x&&Object.hasOwn(x,'receivedAt')).map(x=>x.receivedAt);
 const values=claims.filter(v=>v!=null);
 if(!values.length)return {status:'missing',receivedAt:null};
 // Explicit unknown and a numeric alias are conflicting declarations, not corroboration.
 if(claims.length!==values.length)return {status:'conflict',receivedAt:null};
 if(values.some(v=>!validClock(v)||v>now||validClock(quote?.quoteAt)&&v<quote.quoteAt))return {status:'invalid',receivedAt:null};
 if(new Set(values).size!==1)return {status:'conflict',receivedAt:null};
 return {status:'bounded-local-receipt-unverified',receivedAt:values[0]};
}
function ashareQuoteClass(lineage){
 return lineage?.known===true&&(
  lineage.market==='CN'&&['a-share-quote','cn-multi-asset','cn-quote-execution'].includes(lineage.dataClass)||
  lineage.market==='GLOBAL'&&lineage.dataClass==='global-quote'&&
   lineage.id==='itick'&&lineage.adapter==='itick-stock-quote.js');
}
// The calendar is explicit operator-provided evidence, never inferred from weekdays.
function operatorTradingDay(now,tradingDates){
 if(tradingDates===undefined)return null;
 if(!Array.isArray(tradingDates)||tradingDates.length<1||tradingDates.length>4096)
  throw Error('导入交易日历格式或覆盖范围无效');
 let previous=null;
 for(const d of tradingDates){
  if(typeof d!=='string'||!/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(d)||
   !Number.isFinite(Date.parse(d+'T00:00:00Z'))||
   new Date(d+'T00:00:00Z').toISOString().slice(0,10)!==d||
   (previous!==null&&d<=previous))
   throw Error('导入交易日历存在非法、重复或倒序日期');
  previous=d;
 }
 return tradingDates.includes(chinaDay(now));
}
function options({priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs}){
 if(!Number.isFinite(priceToleranceBps)||priceToleranceBps<0||priceToleranceBps>100||
  !Number.isFinite(previousCloseToleranceBps)||previousCloseToleranceBps<0||previousCloseToleranceBps>100||
  !Number.isSafeInteger(timeGapMs)||timeGapMs<0||timeGapMs>15000||
  !Number.isSafeInteger(maxAgeMs)||maxAgeMs<1000||maxAgeMs>30000)
  throw Error('多源报价核对阈值无效');
}
// Callers bound the input to 2–8 eligible publisher rows.
function compareQuoteGroups(voting,{priceToleranceBps,previousCloseToleranceBps,timeGapMs}){
 const quorum=voting.length<=3?2:Math.floor(voting.length/2)+1;
 const groups=[];
 for(let mask=1;mask<(1<<voting.length);mask++){
  const group=voting.filter((_,i)=>(mask&(1<<i))!==0);
  if(group.length<quorum)continue;
  const times=group.map(x=>x.quoteAt),prices=group.map(x=>x.price),closes=group.map(x=>x.previousClose);
  if(Math.max(...times)-Math.min(...times)>timeGapMs||
     bps(Math.min(...prices),Math.max(...prices))>priceToleranceBps||
     bps(Math.min(...closes),Math.max(...closes))>previousCloseToleranceBps)continue;
  groups.push(group);
 }
 if(!groups.length)return {status:'source-price-or-time-conflict',matched:[]};
 const size=Math.max(...groups.map(x=>x.length));
 const best=groups.filter(g=>g.length===size);
 // Equally sized but different coherent sets have no unambiguous winner.
 if(best.length!==1)return {status:'ambiguous-price-groups',matched:[]};
 return {status:best[0].length===voting.length?'sources-agree-unverified':'partial-source-agreement-unverified',matched:best[0]};
}
function fuseMultiSourcePrices({code,now,sources,priceToleranceBps=30,previousCloseToleranceBps=5,timeGapMs=5000,maxAgeMs=15000,tradingDates}={}){
 if(!validCode(code)||!validClock(now)||
  !Array.isArray(sources)||sources.length<1||sources.length>8)
  throw Error('股票代码、时间或来源列表无效');
 options({priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs});
 const operatorDay=operatorTradingDay(now,tradingDates);
 const providers=new Set(),valid=[],sourceStatuses=[];
 const expectedExchange=code.startsWith('6')?'SH':'SZ';
 for(const s of sources){
  if(!s||typeof s.id!=='string'||!/^[a-z][a-z0-9-]{0,39}$/.test(s.id)||providers.has(s.id))
   throw Error('来源缺失或重复');
  providers.add(s.id);
  // A renamed wrapper around one vendor is not a second independent quote.
  // This identity is operator-declared and is NOT vendor authentication.
  const identity=resolveUpstream(s.id,s.upstreamGroup);
  const origin=quoteOrigin(s.id,code,s.quote?.quoteAt,now,[s,s.quote]);
  const upstreamGroup=origin.upstreamGroup??identity.group;
  const lineage=sourceLineage(s.id);
  const publisherCandidate=identity.known&&identity.catalogGroup!==null&&ashareQuoteClass(lineage);
  // Provider aliases without a known upstream cannot vote on independence.
  // Registered routes use their canonical raw publisher, not SDK names.
  if(upstreamGroup!==null&& !/^[a-z][a-z0-9-]{0,63}$/.test(upstreamGroup))
   throw Error('上游身份标记无效');
  const q=s.quote,receipt=receiptEvidence(s,q,now);
  let reason='unavailable';
  if(s.status==='unconfigured')reason='unconfigured';
  else if(s.status==='cost-unverified')reason='cost-unverified';
  else if(s.status==='dated-snapshot')reason='dated-snapshot';
  else if(s.status==='fresh-unverified'){
   if(!q||q.code!==code||q.exchange!==expectedExchange||q.currency!=='CNY'||
    q.adjustment!=='unadjusted'||!['normal','market-state-unverified'].includes(q.status)||
    !Number.isFinite(q.price)||q.price<=0||!Number.isFinite(q.previousClose)||
    q.previousClose<=0||!quoteBarConsistent(q)||!Number.isSafeInteger(q.quoteAt)||q.quoteAt<=0)
    reason='invalid-quote';
   else if(origin.originalEvidenceVeto||badEvidence(s)||badEvidence(q))reason='contradictory-quote-evidence';
   else if(q.quoteAt>now)reason='future-quote';
   else if(now-q.quoteAt>maxAgeMs)reason='stale-quote';
   else if(chinaDay(q.quoteAt)!==chinaDay(now))reason='different-market-day';
   else if(receipt.status==='invalid'||receipt.status==='conflict')reason='invalid-original-reception-time';
   else if(identity.ambiguous||(!identity.known&&!identity.declared))reason='unknown-upstream';
   else {
    // A user-declared alias may group sources MORE conservatively, never
    // split two catalogued wrappers of the same underlying publisher.
    reason=publisherCandidate?'eligible-for-comparison':
     identity.known&&identity.catalogGroup!==null?'incompatible-quote-source-class':'unregistered-upstream';
    valid.push({id:s.id,upstreamGroup,catalogGroup:identity.catalogGroup,
     publisherCandidate,price:q.price,previousClose:q.previousClose,quoteAt:q.quoteAt,receipt});
   }
  }else if(s.status==='unavailable')reason='unavailable';
  else reason='invalid-status';
  const quoteAt=Number.isSafeInteger(q?.quoteAt)&&q.quoteAt>0?q.quoteAt:null;
  const observedPrice=Number.isFinite(q?.price)&&q.price>0?q.price:null;
  const observedPreviousClose=Number.isFinite(q?.previousClose)&&q.previousClose>0?q.previousClose:null;
  sourceStatuses.push({provider:s.id,upstreamGroup,upstreamCatalogued:identity.known,
   publisherCandidate,sourceDataClass:lineage?.dataClass??null,sourceMarket:lineage?.market??null,
   sourceIdentityVerified:false,status:reason,
   quoteAt,quoteAgeMs:quoteAt===null?null:now-quoteAt,
   receiptStatus:receipt.status,receivedAt:receipt.receivedAt,
   observedPrice,observedPreviousClose,inConsensus:false});
 }
 const base={schemaVersion:1,mode:'multi-source-price-consensus-research',
  code,checkedAt:new Date(now).toISOString(),referencePrice:null,representativeProvider:null,
  supportingProviders:[],sourceCount:sources.length,eligibleCount:valid.length,
  // Keep the legacy eligibleCount (shape/time/identity evidence) for diagnostics.
  // Only the class-qualified catalogued subset can contribute price votes.
  cataloguedPublisherCandidates:valid.filter(s=>s.publisherCandidate).length,
  incompatibleQuoteSourceCount:sourceStatuses.filter(s=>s.status==='incompatible-quote-source-class').length,
  sourceStatuses,pricePairs:pricePairs(valid.filter(s=>s.publisherCandidate)),
  priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs,
  receiptCoverage:{declaredSources:sources.length,comparableSources:valid.filter(q=>q.publisherCandidate).length,
   comparableWithLocalReceipt:valid.filter(q=>q.publisherCandidate&&q.receipt.status==='bounded-local-receipt-unverified').length,
   supportingWithLocalReceipt:0,supportingWithin15Seconds:0,allSupportingReceiptsKnown:false,independentReceiptVerification:false},
  operatorCalendarProvided:operatorDay!==null,operatorCalendarMatch:operatorDay,
  exchangeCalendarVerified:false,providerLicensed:false,certifiedLive:false,
  upstreamIdentityVerified:false,
  canTrade:false,canNotify:false,
  note:'仅比较逐股、同交易日且时间接近的供应商报价；最新价与前收盘价均需跨源一致，逐源保留原价/原时点；异常价格不自动乘除比例或取平均；冲突时不输出统一价格，不认证独立性或许可。'};
 // This checks weekday clocks only; a statutory holiday can look like a session.
 if(!session(now))return {...base,status:'outside-weekday-session-window'};
 if(operatorDay===false)return {...base,status:'outside-provided-trading-calendar',
  note:base.note+'；操作者导入的日期列表不包含当前北京时间日期，禁止发布参考价，不能据此推断法定休市'};
 // Count independent declared upstream identities, not merely distinct labels.
 // Fail closed rather than arbitrarily picking one of multiple aliases.
 const byUpstream=new Map();
 for(const q of valid){
  // Preserve both declarations and canonical registry identities. The same
  // underlying Eastmoney tape can never be split by a renamed gateway.
  for(const group of new Set([q.upstreamGroup,q.catalogGroup].filter(Boolean))){
   if(!byUpstream.has(group))byUpstream.set(group,[]);
   byUpstream.get(group).push(q.id);
  }
 }
 const duplicateUpstreamGroups=[...byUpstream.entries()]
  .filter(([,ids])=>ids.length>1)
  .map(([upstreamGroup,providers])=>({upstreamGroup,providers:providers.sort()}))
  .sort((a,b)=>a.upstreamGroup.localeCompare(b.upstreamGroup));
 if(duplicateUpstreamGroups.length)return {...base,status:'duplicate-upstream-evidence',
  duplicateUpstreamGroups,
  note:base.note+'；本轮存在同一上游多个有效来源别名，不能将它们当独立票数'};
 // Only an exact registered A-share quote-class single-publisher route can provide a distinct
 // research vote. Unregistered or multi-upstream declarations remain visible
 // as evidence, but they never create an apparently corroborated price.
 const voting=valid.filter(s=>s.publisherCandidate);
 if(voting.length<2)return {...base,status:'insufficient-comparable-sources'};
 const {status,matched}=compareQuoteGroups(voting,{priceToleranceBps,previousCloseToleranceBps,timeGapMs});
 if(!matched.length)return {...base,status};
 const ids=new Set(matched.map(x=>x.id));
 for(const status of sourceStatuses)status.inConsensus=ids.has(status.provider);
 const representative=[...matched].sort((a,b)=>b.quoteAt-a.quoteAt||a.id.localeCompare(b.id))[0];
 return {...base,status,
  // An observed price from one confirming provider, NEVER an invented average.
  referencePrice:representative.price,representativeProvider:representative.id,
  quoteAt:representative.quoteAt,
  supportingProviders:[...ids].sort(),
  receiptCoverage:{...base.receiptCoverage,
   supportingWithLocalReceipt:matched.filter(q=>q.receipt.status==='bounded-local-receipt-unverified').length,
   supportingWithin15Seconds:matched.filter(q=>now-q.quoteAt<=15000&&q.receipt.status==='bounded-local-receipt-unverified').length,
   allSupportingReceiptsKnown:matched.every(q=>q.receipt.status==='bounded-local-receipt-unverified')},
  matchedCount:matched.length,disagreeingProviders:voting.filter(x=>!ids.has(x.id)).map(x=>x.id).sort(),
  maxMatchedPriceGapBps:Number(bps(Math.min(...matched.map(x=>x.price)),Math.max(...matched.map(x=>x.price))).toFixed(3)),
  maxMatchedPreviousCloseGapBps:Number(bps(Math.min(...matched.map(x=>x.previousClose)),Math.max(...matched.map(x=>x.previousClose))).toFixed(3))};
}
async function checkMultiPublicPrices(config={}){
 const {code,now=Date.now(),probe=probePublicQuotes,
  extraSources=[],itickToken,fetchItick=fetchItickStockQuote,
  priceToleranceBps=30,previousCloseToleranceBps=5,timeGapMs=5000,maxAgeMs=15000,
  tradingDates}=config;
 // An explicitly supplied clock is a deliberate deterministic test/replay clock.
 // Live diagnostics must evaluate freshness after network work, not at request start.
 const currentClock=Object.hasOwn(config,'clock')?config.clock:
  (Object.hasOwn(config,'now')?()=>now:Date.now);
 if(!validCode(code)||!Number.isSafeInteger(now)||now<=0||
  typeof probe!=='function'||typeof fetchItick!=='function'||
  typeof currentClock!=='function'||
  !Array.isArray(extraSources)||extraSources.length>4)
  throw Error('多源股票诊断参数无效');
 // Never probe outside a weekday session or a supplied operator trading day.
 // This calendar is operator-entered and never independently exchange-certified.
 const allowedDay=operatorTradingDay(now,tradingDates);
 if(!session(now)||allowedDay===false)return fuseMultiSourcePrices({code,now,tradingDates,
  sources:PUBLIC_IDS.map(id=>({id,status:'unavailable'}))
   .concat([{id:'itick',status:'unconfigured'}],extraSources),
  priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs});
 // A single optional adapter or public probe exception must not abort the
 // complete research result. Errors are downgraded to explicitly unavailable.
 let projected,originalVetoes=new Set(),originalQuoteReceipts=new Map();
 try{
  const raw=await probe({code,providers:PUBLIC_IDS});
  // The projection retains each validated provider receipt, including dated
  // observations; its batch clock never substitutes for missing receipts.
  // Structural projection drops extras; inspect each original quote first.
  // This does not make absent OHLC mandatory or attach another source's veto.
  for(const row of Array.isArray(raw?.sources)?raw.sources:[]){
   const original=row.snapshot?.quotes?.[0]??row.lastQuote;
   if([raw,row,row.snapshot,original].some(badEvidence)||original&&!quoteBarConsistent(original))originalVetoes.add(row.id);
   if(original&&Object.hasOwn(original,'receivedAt'))originalQuoteReceipts.set(row.id,original.receivedAt);
  }
  projected=projectProbe(raw,currentClock());
 }catch{projected={sources:[]};originalVetoes=new Set();originalQuoteReceipts=new Map();}
 const sources=PUBLIC_IDS.map(id=>{
  const s=projected.sources.find(item=>item.id===id);
  const quote=s?.quote&&originalQuoteReceipts.has(id)?{...s.quote,receivedAt:originalQuoteReceipts.get(id)}:s?.quote;
  return s?{id,status:s.status,quote,receivedAt:s.receivedAt??null,
   ...(s.upstreamGroup?{upstreamGroup:s.upstreamGroup}:{}),
   ...(s.originalEvidenceVeto||originalVetoes.has(id)?{originalEvidenceVeto:true}:{})}: {id,status:'unavailable'};
 });
 // Public-source work can span an exchange lunch or close boundary.
 // Do not contact a paid/quota-limited optional provider after the window ends.
 const publicFinishedAt=currentClock();
 if(!session(publicFinishedAt))
  return fuseMultiSourcePrices({code,now:publicFinishedAt,tradingDates,
   sources:[...sources,{id:'itick',status:'unconfigured'},...extraSources],
   priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs});
 // B43: a credential is not trusted evidence of a zero-cost plan or allowance.
 // Never forward it to an optional provider. Keep credential-free fixture/replay
 // injection and the original public-source comparison available.
 let itick;
 if(typeof itickToken==='string'&&itickToken.trim()!=='')
  itick={id:'itick',status:'cost-unverified',requestAttempted:false};
 else {
  try{itick=await fetchItick({code,now:currentClock()});}
  catch{itick=null;}
  if(!itick||itick.id!=='itick'||!['fresh-unverified','dated-snapshot','unavailable','unconfigured'].includes(itick.status))
   itick={id:'itick',status:'unavailable'};
 }
 return fuseMultiSourcePrices({code,now:currentClock(),tradingDates,sources:[...sources,itick,...extraSources],
  priceToleranceBps,previousCloseToleranceBps,timeGapMs,maxAgeMs});
}
module.exports={fuseMultiSourcePrices,checkMultiPublicPrices,compareQuoteGroups,ashareQuoteClass,badEvidence};
