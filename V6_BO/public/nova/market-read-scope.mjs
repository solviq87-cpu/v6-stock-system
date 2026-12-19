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
 // A dashboard-wide rejection still vetoes indices. Only the independently
 // produced mood block may be removed before validating the remaining data.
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
