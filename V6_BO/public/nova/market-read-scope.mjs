import {assertAuthoritySnapshot} from './client.js';
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';

// Native state is a composite of independently refreshed feeds. A stale
// feed must not hide the session clock or become evidence for another feed.
const feeds=new Set(['dashboard','needRule','learn','mood','taskState','remedy','doneRule','staleState',
 'staleRule','ztPreProg','trendScanProg','badNews','goodNews','systemReadiness','closeSession']);
export function projectStateRead(raw){
 if(raw?.snapshotSchemaVersion!==1)return {state:raw,excluded:[]};
 assertAuthoritySnapshot(raw);
 const state={...raw,dashboard:{...raw.dashboard}},excluded=[];
 delete state.singleExchangeMargin;
 // A dashboard-wide rejection still vetoes indices. Only the independently
 // produced mood block may be removed before validating the remaining data.
 // Some providers fail independently of the public exchange summary.
 if(raw.external?.items&&typeof raw.external.items==='object'){
  const {items,...header}=raw.external;
  const kept=Object.create(null);
  for(const key of Object.keys(items)){
   if(!['north','south','commodities','financials','margin'].includes(key)){kept[key]=items[key];continue;}
   const section={[key]:items[key]};
   const why=payloadRejection(section)||(simulatedMarker(section)?'unverified':null);
   if(key==='margin'&&why==='rejected'){
    const m=items[key];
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
   else kept[key]=items[key];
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
  }
 }
 return {state,excluded};
}
