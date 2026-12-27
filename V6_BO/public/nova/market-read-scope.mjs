import {batchCoverage,coverageKey} from './market-batch-timing.mjs';
import {radarItemReceipt} from './radar-card-check.mjs';
import {assertAuthoritySnapshot} from './client.js';
import {payloadRejection,simulatedMarker,readableSection} from './muse-wiring-state.mjs';

// Native state is a composite of independently refreshed feeds. A stale
// feed must not hide the session clock or become evidence for another feed.
const feeds=new Set(['marketAcquisition','dashboard','needRule','learn','mood','taskState','remedy','doneRule','staleState',
 'staleRule','ztPreProg','trendScanProg','badNews','goodNews','systemReadiness','closeSession','abMove','extLink','ztReviewVerification','ztReviewPoolMeta','closeTrendBoards','exchangeListing']);
export function projectStateRead(raw){
 if(raw?.snapshotSchemaVersion!==1)return {state:raw,excluded:[]};
 assertAuthoritySnapshot(raw);
 const state={...raw,dashboard:{...raw.dashboard}},excluded=[];
 // Expired quote counts are diagnostics, not a veto on unrelated feeds.
 // Keep timings and display-only aggregate text. Leave the raw server receipt intact.
 delete state.acquisitionBinding;
 const receipt=raw.marketAcquisition;
 if(receipt?.canTrade===false&&receipt.canNotify===false&&receipt.fullMarketCertified===false&&
    readableSection(receipt)&&!receipt.error&&!receipt.stale&&!receipt.conflict&&!simulatedMarker(receipt)){
  const {startedAt,stockSnapshotAt,publishedAt,snapshotVersion,batchTimings}=receipt;
  // Retain only the matching process identity if a separate business
  // section later vetoes the dashboard. Never restore its quote rows.
  if(snapshotVersion===raw.dashboard.snapshotVersion&&stockSnapshotAt===raw.dashboard.observedAt)
   state.acquisitionBinding={snapshotVersion,observedAt:stockSnapshotAt};
  state.marketAcquisition={startedAt,stockSnapshotAt,publishedAt,snapshotVersion,batchTimings,
   canTrade:false,canNotify:false,fullMarketCertified:false};
  const coverage=batchCoverage(receipt,raw.marketClock?.day);
  if(coverage)state.marketAcquisition[coverageKey]=coverage;
 }
 // The diagnostics envelope is screened separately. Carry its veto forward
 // without copying held candidates into the projected state.
 for(const key of ['pre','buzhang']){
  if(raw.staleState?.[key]?.kind==='held')state[key]={items:[],boardHeld:true};
 }
 if(Object.hasOwn(raw,'opportunityRadar')){
  const date=(raw.snapshotDay||raw.localCloseBreadth?.day||raw.marketClock?.day||'');
  const radar=radarItemReceipt(raw.opportunityRadar,String(date).replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3'));
  if(radar)state.opportunityRadar=radar;
  else{
   delete state.opportunityRadar;
   excluded.push({key:'opportunityRadar',reason:'原档、角色或日期待核'});
  }
 }
 delete state.singleExchangeMargin;
 // A dashboard-wide rejection still vetoes indices. Only the independently
 // produced mood block may be removed before validating the remaining data.
 // Some providers fail independently of the public exchange summary.
 if(raw.external?.items&&typeof raw.external.items==='object'){
  const {items,separateMargin,...header}=raw.external;
  // A failed refresh invalidates that supplier's retained item. The
  // independent dated exchange pair is a separate historical disclosure.
  const failed=new Set();
  if(header.fail&&typeof header.fail==='object'&&!Array.isArray(header.fail)&&
    Object.entries(header.fail).every(([k,v])=>['north','south','commodities','financials','margin'].includes(k)&&typeof v==='string'&&v)){
   for(const key of Object.keys(header.fail)){
    failed.add(key);
    excluded.push({key:'external.fail.'+key,reason:'rejected'});
   }
   delete header.fail;
  }
  // The collector also returns a per-source success map, not a boolean
  // envelope. Only consume the documented shape, never accept ok:false.
  if(header.ok&&Object.getPrototypeOf(header.ok)===Object.prototype&&
     Object.entries(header.ok).every(([k,v])=>['north','south','commodities','financials','margin'].includes(k)&&
       v===true&&!failed.has(k)&&Object.hasOwn(items,k)))delete header.ok;
  const inputs=separateMargin?{...items,separateMargin}:items;
  const kept=Object.create(null);
  for(const key of Object.keys(inputs)){
   if(!['north','south','commodities','financials','margin','separateMargin'].includes(key)){kept[key]=items[key];continue;}
   const pair=key==='margin'&&separateMargin?.canTrade===false&&separateMargin.canNotify===false&&
    items.margin?.source==='sse+eastmoney-szse'&&items.margin.partial===false&&items.margin.canTrade===false&&
    items.margin.canNotify===false&&items.margin.verifiedLive===false&&items.margin.date<=raw.localCloseBreadth?.day&&
    raw.marketClock?.trading===false;
   if(failed.has(key)&&!pair)continue;
   const section={[key]:inputs[key]};
   const why=payloadRejection(section)||(simulatedMarker(section)?'unverified':null);
   if((key==='margin'||key==='separateMargin')&&why==='rejected'){
    const m=inputs[key];
    if(m?.error==='沪深同日两融余额暂缺'&&m.partial===true&&m.source==='sse+szse'&&m.unit==='CNY'&&
       m.canNotify===false&&m.canTrade===false&&m.verifiedLive===false&&m.sourceQuoteAt===null&&
       m.rzBalance===null&&m.rqBalance===null&&m.totalBalance===null&&m.date===raw.localCloseBreadth?.day&&
       raw.marketClock?.trading===false&&Number.isSafeInteger(m.receivedAt)&&m.receivedAt<=Date.now()&&
       m.receivedAt>=Date.parse(m.date+'T15:00:00+08:00')&&!m.stale){
     const {error,partial,...detail}=m;
     if(!payloadRejection(detail)&&!simulatedMarker(detail)){
      const name=m.scope==='sse-only-partial-ex-bse'?'sse':m.scope==='szse-only-partial-ex-bse'?'szse':null;
      const x=m.exchanges?.[name];
      if(name&&x?.exchange===name&&x.date===m.date&&x.unit==='CNY'&&!x.stale&&
         m.exchanges[name==='sse'?'szse':'sse']===null&&
         [x.rzBalance,x.rqBalance].every(n=>Number.isFinite(n)&&n>=0)){
       state.singleExchangeMargin={day:x.date,exchange:name,rzBalance:x.rzBalance,rqBalance:x.rqBalance,
        receivedAt:m.receivedAt,canTrade:false,canNotify:false};
      }
     }
    }
   }
   if(why)excluded.push({key:key==='margin'?'external.items.margin':'external.items',reason:why});
   else if(key!=='separateMargin')kept[key]=items[key];
  }
  state.external={...header,items:kept};
 }
 const mood=payloadRejection({mood:state.dashboard.mood});
 if(mood){
  delete state.dashboard.mood;
  excluded.push({key:'dashboard.mood',reason:mood});
 }
 for(const key of feeds){
  if(!Object.hasOwn(state,key))continue;
  const section={[key]:state[key]};
  const reason=payloadRejection(section)||(simulatedMarker(section)?'unverified':null);
  if(reason){
   excluded.push({key,reason});
   delete state[key];
   if(key==='ztReviewVerification'||key==='ztReviewPoolMeta'){
    delete state.ztReviewPool;
   }
  }
 }
 return {state,excluded};
}

// For explicit historical review surfaces only. Keep the calendar clock
// separate and never present scored candidates as the live strategy rows.
export function historicalDisplay(state,excluded=[]){
 const d=state?.reviewDashboard,b=state?.localCloseBreadth;
 const current=state?.dashboard;
 // Normal startup has an explicit no-observation dashboard. Never replace
 // a retained quote or an observed index, even if the other rows are empty.
 const blank=current?.trading===false&&current.verifiedLive===false&&current.canTrade===false&&
   current.snapshotRetained===false&&current.isSnapshot===true&&current.snapshotDay===''&&
   current.observedAt===null&&current.indexObservedAt==null&&
   [current.rows,current.indices].every(rows=>Array.isArray(rows)&&rows.length===0);
 // In an explicit review, a stale dashboard may already have been
 // removed. Expose the independent same-day review, never the excluded
 // values. Normal startup and a retained dashboard keep their priority.
 const staleReview=!current&&typeof b?.day==='string'&&state.snapshotDay===b.day.replaceAll('-','')&&
   excluded.some(x=>x.key==='dashboard'&&x.reason==='stale');
 if((current&&!blank)||(state?.snapshotDay&&!staleReview)||state?.marketClock?.trading!==false||
   !d||d.historicalOnly!==true||d.canTrade!==false||d.canNotify!==false||d.decisionUsable!==false||
   !b||b.kind!=='local-close-breadth'||d.snapshotDay!==b.day||d.snapshotId!==state.closeScan?.snapshotId||
   d.observedAt!==b.quoteAt||d.knownAt!==state.closeScan.knownAt||d.knownAt>Date.now()||
   b.observed!==b.adv+b.dec+b.flat||b.observed<=0||d.mood?.upRatio!==100*b.adv/b.observed||
   payloadRejection(d)||simulatedMarker(d))return state;
 const session=state.reviewSession;
 const historical=session?.day===b.day&&session.tradeDate===b.day&&session.historicalOnly===true&&
  session.canTrade===false&&session.canNotify===false&&session.cards?.matches?.snapshotId===d.snapshotId&&
  !payloadRejection(session)&&!simulatedMarker(session);
 return {...state,dashboard:d,snapshotDay:b.day.replaceAll('-',''),
  ...(!state.closeSession&&historical?{closeSession:session}:{})};
}
