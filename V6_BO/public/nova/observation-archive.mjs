import {isStrictDateString,simulatedMarker,payloadRejection} from './muse-wiring-state.mjs';

function readOnly(r,symbol,provider){
 const h=r?.history;
 return /^\d{6}$/.test(symbol)&&(['tencent','eastmoney'].includes(provider)||provider==='sina'&&
    (r?.status==='empty'||r?.scope==='archive-bars-only'&&h?.source==='sina'&&r.stock?.source==='sina'))&&
  r?.researchOnly===true&&r.canNotify===false&&r.canTrade===false&&r.verifiedLive===false&&
  h?.archiveReadOnly===true&&h.provider===provider&&h.priceBasis==='unadjusted';
}

export function emptyArchiveMatches(r,symbol,provider){
 return readOnly(r,symbol,provider)&&r.status==='empty'&&r.stock===null&&r.observation?.revision===0&&
  r.history.status==='empty'&&r.history.symbol===symbol&&r.history.tradeDate===null;
}

export function archiveMatches(r,symbol,provider,capture){
 if(!readOnly(r,symbol,provider)||r.status!=='captured'||r.history.status!=='stored-observation')return false;
 const {stock,history,observation:obs}=r,bars=stock?.bars;
 if(stock?.symbol!==symbol||stock.provider!==provider||stock.priceBasis!==history.priceBasis||
    !Number.isSafeInteger(obs?.revision)||obs.revision<1||!/^[a-f0-9]{64}$/.test(obs.observationHash)||
    !Array.isArray(bars)||!bars.length||bars.at(-1)?.date!==history.tradeDate||
    simulatedMarker(bars)||payloadRejection(bars))return false;
 if(capture&&(r.scope!=='archive-bars-only'||capture.observation?.revision!==obs.revision||
    capture.observation.observationHash!==obs.observationHash||capture.history?.tradeDate!==history.tradeDate||
    capture.stock?.symbol!==symbol||capture.stock.provider!==provider||capture.stock.priceBasis!==stock.priceBasis||
    !Array.isArray(capture.stock.bars)||capture.stock.bars.length!==bars.length))return false;
 const now=Date.now();
 return bars.every((b,i)=>b?.provider===provider&&b.priceBasis===stock.priceBasis&&
  isStrictDateString(b.date)&&(!i||b.date>bars[i-1].date)&&Number.isFinite(b.close)&&b.close>0&&
  Number.isSafeInteger(b.knownAt)&&b.knownAt>0&&b.knownAt<=now&&
  (!capture||['date','provider','priceBasis','open','high','low','close','volume','amount','knownAt','firstObservedAt','priceKnownAt']
    .every(k=>b[k]===capture.stock.bars[i]?.[k])));
}
