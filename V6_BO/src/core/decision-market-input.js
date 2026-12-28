'use strict';
const {decisionSourceVeto,decisionWindow}=require('./decision-quote-receipt');
const {dailySecurityIdentity,dailyKlineMetadataValid,dailyEvidenceAvailable}=require('./kline-source-continuity');
const {isAShareCalendarDate,aShareCalendarDate,MAX_MARKET_INSTANT}=require('./a-share-calendar');
const {evidenceTimestamp}=require('./research-evidence-timing');
const {researchReceiptLayers}=require('./market-research-context');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<=MAX_MARKET_INSTANT;

// lastPx is the envelope of this particular wire quote. A held price,
// quarantined tick or shorter wrapper deadline must survive projection.
function decisionPriceTick(tick,code,now){
 const wire=tick?.wireQuote;
 if(!wire||wire.code!==code||tick.priceConflict||tick.incompleteWire||
    tick.t!=null&&(!clock(tick.t)||tick.t>now||tick.t<wire.quoteAt||tick.t<wire.receivedAt)||
    tick.p!=null&&tick.p!==wire.price||tick.price!=null&&tick.price!==wire.price||
    tick.mode!=null&&tick.mode!==(wire.quoteMode||wire.mode)||
    ['code','priceBasis','quoteAt','receivedAt','quoteSource','quoteMode'].some(k=>tick[k]!=null&&tick[k]!==wire[k])||
    tick.symbol!=null&&tick.symbol!==code)return null;
 const envelope={...tick,code,price:wire.price,quoteSource:wire.quoteSource,quoteAt:wire.quoteAt};
 if(decisionSourceVeto(envelope,now,{anchor:true})||decisionSourceVeto(wire,now,{anchor:true}))return null;
 return {...wire,...decisionWindow([wire,envelope])};
}

const unavailable=/^(?:invalid(?:ated)?|partial|missing|incomplete|withdrawn|revoked|retracted|superseded|expired|stale|future|unavailable|conflict(?:ing)?)$/i;
// Daily K timestamps are historical, independent of today's quote clock.
// They must already be known in the actual source receipt. A forming daily
// tail is allowed. A withdrawn bar cannot be dropped to synthesize a series.
function levelWindow(rows,code,cutoff,now){
 let end=Infinity;
 if(!clock(cutoff)||cutoff>now)return null;
 for(const row of rows)for(const part of researchReceiptLayers(row)){
  if(part==null)continue;
  if(part!==row&&(part.complete===false||part.valid===false)||!dailyEvidenceAvailable(part,cutoff)||part.code!=null&&part.code!==code||part.symbol!=null&&part.symbol!==code||
    part.partial===true||part.isStale===true||part.stale===true||
    ['status','state','feedStatus','quoteStatus','evidenceStatus'].some(k=>typeof part[k]==='string'&&unavailable.test(part[k].trim())))return null;
  for(const key of ['receivedAt','capturedAt','revisedAt','publishedAt','observedAt','asOf','sourceTimestamp','quoteAvailableAt']){
   if(part[key]==null)continue;
   const t=evidenceTimestamp(part[key]);
   if(!clock(t)||t>cutoff)return null;
  }
  if(part.firstKnownAt!=null&&part.knownAt!=null&&part.firstKnownAt>part.knownAt)return null;
  for(const key of ['expiresAt','validUntil'])if(part[key]!=null){
   const t=evidenceTimestamp(part[key]);
   if(!clock(t)||t<now)return null;
   end=Math.min(end,t);
  }
 }
 return Number.isFinite(end)?{validUntil:end}:{};
}

function decisionDailyInput(history,code,now){
 const source=history?.src||history?.source,sourceAt=history?.receivedAt,bars=history?.rows;
 if(history?.adjust!=='qfq'||typeof source!=='string'||!source.trim()||!clock(sourceAt)||sourceAt>now||
   !Array.isArray(bars)||dailySecurityIdentity(history,code)==='conflict'||
   !dailyKlineMetadataValid(history,{expectedBasis:'qfq'}))return null;
 const latest=aShareCalendarDate(sourceAt);
 if(!bars.every((bar,i)=>isAShareCalendarDate(bar.date)&&bar.date<=latest&&(!i||bar.date>bars[i-1].date)&&
    ['open','high','low','close'].every(k=>Number.isFinite(bar[k])&&bar[k]>0)&&
    bar.high>=Math.max(bar.open,bar.close)&&bar.low<=Math.min(bar.open,bar.close)&&
    (bar.volume==null||Number.isFinite(bar.volume)&&bar.volume>=0)))return null;
 const window=levelWindow([history,...bars],code,sourceAt,now);
 return window&&{source,sourceAt,bars,...window};
}
module.exports={decisionPriceTick,decisionDailyInput,levelWindow};
