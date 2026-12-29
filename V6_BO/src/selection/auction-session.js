'use strict';
// f70ee237 server.js 14545–14599, 25292–25322, 25376–25417.
// Keep the first event for review and the most recent single-batch score
// separately. A later page cannot rewrite the first discovery timestamp.
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {tradeDay}=require('../core/settled-calendar');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {auctionReviewScope}=require('../core/auction-review-read');
const {verifiedBoardCoverage}=require('./ranked-roster');
const {auctionPhase,captureAuction}=require('./auction-capture');
const {restoreOpening}=require('./inputs');
const prepared=Symbol('auction evaluated');
function validBatch(S,now){
 const at=S?.stocksAt;
 return !S?.imported&&!S?.readOnlyBackup&&!marketEvidenceAdverse(S)&&Number.isSafeInteger(now)&&now>0&&now<=8e15&&
  tradeDay(S?.day)&&S.day===aShareCalendarDate(now)&&Number.isSafeInteger(at)&&at>0&&at<=now&&
  aShareCalendarDate(at)===S.day&&Array.isArray(S.stocks)&&S.stocks.length>0&&/^[a-f0-9]{64}$/.test(S.stocksVersion);
}
function originalRound(S,phase){
 const r=S.round;
 return r?.active===true&&Number.isSafeInteger(r.startedAt)&&r.startedAt>0&&r.startedAt<=S.stocksAt&&
  r.receivedAt===S.stocksAt&&aShareCalendarDate(r.startedAt)===S.day&&auctionPhase(r.startedAt)===phase;
}
function digestScope(au,round,day,now){
 const cutoff=Date.parse(day+'T09:25:00+08:00');
 const preview=now>=cutoff-270000&&now<cutoff;
 const main=now>=cutoff+20000&&now<cutoff+60000;
 const late=now>=cutoff+60000&&now<cutoff+300000;
 const window=preview?'preview':main?'main':late?'late':null;
 if(!window)return null;
 const minimum=preview?100:200;
 const same=au?.date===day.replaceAll('-','')&&au.phase===(preview?2:3)&&
  au.coverageScope===(preview?'typed-indicative-observations':'same-session-provider-opening-fields');
 const received=same?au.validCount:0;
 // The 09:25 digest forces a new wide refresh. A 09:25:00 snapshot
 // combined with a later focus quote is not such a refresh.
 const refreshed=!!round&&round.pages>0&&!round.disputed&&
  (preview||round.startedAt>=cutoff+20000)&&round.receivedAt===au?.signalObservedAt;
 return {window,minimum,received,refreshed,scopeMet:refreshed&&received>=minimum,
  canNotify:false,canRecommend:false};
}
function firstObservations(auction,records){
 const {date,phase,publishedAt:recordedAt,signalObservedAt:observedAt}=auction;
 for(const x of auction.strong){
  const p=x.fourteenAuctionEvidence;
  if(!p||p.code!==x.code||p.price!==x.price||records.has(x.code))continue;
  const row={date,code:x.code,name:x.name,auctionPct:x.auctionPct,score:x.score,why:x.why,
   auctionSignalEvidence:{status:'observed-unverified',phase,kind:x.auctionEvidenceKind,observedAt,recordedAt,
    quoteAt:p.quoteAt,receivedAt:p.receivedAt,source:p.quoteSource,price:p.price}};
  if(auctionReviewScope(row,recordedAt)!=='unknown')records.set(row.code,row);
 }
}
// One daily worker serves one owner directory. The in-memory witness is
// never serialized, or rebuilt from a recovery file after worker restart.
function createOpeningSession(){
 let session=null;
 return function prepareAuction(S,now){
  if(!validBatch(S,now)||S[prepared])return S;
  const {day,stocksAt:at,auctionObservationRoot:root}=S;
  const phase=auctionPhase(now);
  const active=originalRound(S,phase);
  const roster=verifiedBoardCoverage(S.roster,at)?S.roster:null;
  let auction=S.auction||restoreOpening(S,S.openingArchive,now);
  let recent=null;
  if(typeof root==='string'&&root){
   if(session?.root!==root||session.day!==day)session={root,day,records:new Map()};
   recent=session.auction;
   if(recent&&recent.publishedAt<=now&&recent.signalObservedAt<=at&&
      (!auction||recent.signalObservedAt>auction.signalObservedAt))auction=recent;
  }
  // A same-phase private snapshot can still be screened as an observation.
  // Only an active intake can add it to this worker's first-event journal.
  if(phase&&phase===auctionPhase(at)&&(active||!S.round)&&
     (!auction||auction.phase!==phase||auction.signalObservedAt<at||
      active&&session?.version!==S.stocksVersion)){
   const stocks=active?S.stocks.filter(r=>r.receivedAt>=S.round.startedAt&&r.receivedAt<=at):S.stocks;
   const captured=captureAuction({...S,stocks,roster},at,now);
   if(captured){
    auction=captured;
    if(active&&root&&(!recent||recent.signalObservedAt<=at)){
     session.auction=auction;
     session.version=S.stocksVersion;
     firstObservations(auction,session.records);
    }
   }
  }
  const out={...S,[prepared]:true,auction,auctionDigest: digestScope(auction,active?S.round:null,day,now)};
  if(root&&session.records.size){
   const records=new Map((S.auctionLog||[]).map(x=>[x.code,x]));
   for(const [code,row] of session.records)if(!records.has(code)&&
     auctionReviewScope(row,now)!=='unknown')records.set(code,row);
   out.auctionLog=[...records.values()];
  }
  return out;
 };
}
module.exports={prepareAuction:createOpeningSession(),createOpeningSession,validBatch};
