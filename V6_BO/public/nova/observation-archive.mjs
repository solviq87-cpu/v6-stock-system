import {isStrictDateString,simulatedMarker,payloadRejection} from './muse-wiring-state.mjs';
import {archivePriceMetadataValid,archivePriceValid} from './research-card-archive.mjs';

const stamp=(x,upper)=>Number.isSafeInteger(x)&&x>0&&x<=upper;
const hash=x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x);
function scoped(r,symbol,provider){
 const h=r?.history,owner={symbol,provider,priceBasis:'unadjusted'};
 return /^\d{6}$/.test(symbol)&&(['tencent','eastmoney'].includes(provider)||provider==='sina'&&
    (r?.status==='empty'||r?.scope==='archive-bars-only'))&&
  r?.schemaVersion===1&&stamp(r.asOf,Date.now())&&r.researchOnly===true&&r.canNotify===false&&r.canTrade===false&&
  r.verifiedLive===false&&r.productionWeightsChanged===false&&r.autoPromotion===false&&
  h?.provider===provider&&h.priceBasis==='unadjusted'&&
  [r,h,r.observation].every(x=>archivePriceMetadataValid(x,owner,r.asOf));
}

export function emptyArchiveMatches(r,symbol,provider){
 const h=r?.history,obs=r?.observation;
 return scoped(r,symbol,provider)&&r.status==='empty'&&r.stock===null&&obs.revision===0&&
  h.archiveReadOnly===true&&h.status==='empty'&&h.symbol===symbol&&h.tradeDate===null&&
  obs.observationHash==null&&obs.recordedAt==null&&obs.observedAt==null&&(obs.observationCount??0)===0&&
  h.rawHash==null&&h.retrievedAt==null&&h.sourceTimestamp==null&&r.analysis===null&&r.currentFormation===null;
}

function captureMatches(c,symbol,provider,r){
 const {stock,history:h,observation:obs}=c;
 // A repeated download may have a newer receipt than its unchanged price.
 return scoped(c,symbol,provider)&&c.status==='captured'&&c.scope==null&&c.asOf<=r.asOf&&
  h.archiveReadOnly!==true&&h.status==='observed-unverified'&&hash(h.rawHash)&&h.source===provider&&
  h.tradeDate===r.history.tradeDate&&stamp(h.retrievedAt,c.asOf)&&h.retrievedAt>=r.stock.observedAt&&
  obs.revision===r.observation.revision&&obs.observationHash===r.observation.observationHash&&
  stock?.symbol===symbol&&stock.source===provider&&stock.provider===provider&&stock.priceBasis===r.stock.priceBasis&&
  stock.observedAt===r.stock.observedAt&&archivePriceMetadataValid(stock,r.stock,c.asOf)&&
  Array.isArray(stock.bars)&&stock.bars.length===r.stock.bars.length&&
  !simulatedMarker(stock.bars)&&!payloadRejection(stock.bars);
}

export function archiveMatches(r,symbol,provider,capture){
 if(!scoped(r,symbol,provider)||r.status!=='captured'||r.history.archiveReadOnly!==true||
    r.history.status!=='stored-observation'||r.history.source!==provider)return false;
 const {stock,history,observation:obs}=r,bars=stock?.bars,raw=r.scope==='archive-bars-only';
 if(r.scope!=null&&!raw||stock?.symbol!==symbol||stock.provider!==provider||stock.source!==provider||
    stock.priceBasis!==history.priceBasis||!archivePriceMetadataValid(stock,stock,r.asOf)||
    !stamp(stock.observedAt,r.asOf)||history.retrievedAt!==stock.observedAt||
    !Number.isSafeInteger(obs.revision)||obs.revision<1||!hash(obs.observationHash)||obs.observationCount!==obs.revision||
    (raw||obs.observedAt!=null||obs.recordedAt!=null)&&
      (obs.observedAt!==stock.observedAt||!stamp(obs.recordedAt,r.asOf)||obs.recordedAt<obs.observedAt)||
    !Array.isArray(bars)||!bars.length||bars.at(-1)?.date!==history.tradeDate||
    simulatedMarker(bars)||payloadRejection(bars)||capture&&(!raw||!captureMatches(capture,symbol,provider,r)))return false;
 return bars.every((b,i)=>b?.provider===provider&&b.source===provider&&b.priceBasis===stock.priceBasis&&
  isStrictDateString(b.date)&&(!i||b.date>bars[i-1].date)&&archivePriceValid(b,stock,stock.observedAt)&&
  ['open','high','low'].every(k=>Number.isFinite(b[k])&&b[k]>0)&&
  b.high>=Math.max(b.open,b.close,b.low)&&b.low<=Math.min(b.open,b.close)&&Number.isSafeInteger(b.volume)&&b.volume>=0&&
  b.firstObservedAt===b.knownAt&&stamp(b.priceKnownAt,b.knownAt)&&
  (b.amount==null?b.amountKnownAt==null:Number.isFinite(b.amount)&&b.amount>=0&&(provider==='sina'||stamp(b.amountKnownAt,b.knownAt)))&&
  (b.provenance==null||archivePriceMetadataValid(b.provenance,stock,stock.observedAt,b))&&
  (!capture||archivePriceValid(capture.stock.bars[i],stock,stock.observedAt)&&
    (capture.stock.bars[i].provenance==null||archivePriceMetadataValid(capture.stock.bars[i].provenance,stock,stock.observedAt,b))&&
    ['date','source','provider','priceBasis','open','high','low','close','volume','amount','knownAt','firstObservedAt','priceKnownAt','amountKnownAt']
     .every(k=>b[k]===capture.stock.bars[i]?.[k])));
}
