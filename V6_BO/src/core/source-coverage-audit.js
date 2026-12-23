'use strict';
/**
 * Lineage control ②: per-stock quote identity and coverage audit, research only.
 * Reuses the validated registry snapshot in ./data-source-lineage. This module
 * does not fetch quotes, does not schedule anything and keeps no registry copy,
 * so it is not a second market/scheduling/data base. Absence is explicit
 * (unknown / stale / legal-close / true-zero), never filled with zero.
 */
const {resolveEvidenceUpstream,validateRegistry}=require('./data-source-lineage');
const ABSENCE_STATES=new Set(['unknown','stale','legal-close','true-zero']);
const IDENTITY_FIELDS=['symbol','sourceId','originClock','receivedAt','firstKnownAt',
 'tradingDay','batchId','unit','adjust'];
function quoteIdentity(row){
 if(!row||typeof row!=='object')return null;
 for(const k of IDENTITY_FIELDS){
  if(typeof row[k]!=='string'||!row[k].trim()||row[k]!==row[k].trim())return null;
 }
 const state=row.state==='observed'?'observed':ABSENCE_STATES.has(row.state)?row.state:null;
 if(state===null)return null;
 const price=row.price;
 if(state==='observed'&&(typeof price!=='number'||!Number.isFinite(price)||price<0))return null;
 if(state!=='observed'&&price!==undefined&&price!==null)return null;
 validateRegistry();
 const evidence=resolveEvidenceUpstream(row.sourceId);
 return Object.freeze({symbol:row.symbol,batchId:row.batchId,tradingDay:row.tradingDay,
  sourceId:row.sourceId,upstreamGroup:evidence.ok?evidence.group:null,
  upstreamKnown:evidence.ok,originClock:row.originClock,receivedAt:row.receivedAt,
  firstKnownAt:row.firstKnownAt,unit:row.unit,adjust:row.adjust,state,
  price:state==='observed'?price:null,imputed:false,
  verifiedIndependent:false,canTrade:false});
}
function auditQuoteCoverage(input){
 const empty=Object.freeze({schemaVersion:1,denominatorKnown:false,denominator:null,
  covered:0,missing:null,invalid:0,conflicts:Object.freeze([]),states:Object.freeze({}),
  primaryFailure:false,undispatched:false,complete:false,
  reason:'UNKNOWN_DENOMINATOR',imputed:false,canTrade:false});
 if(!input||typeof input!=='object')return empty;
 const d=input.denominator;
 if(!Number.isInteger(d)||d<=0)return empty;
 const rows=Array.isArray(input.rows)?input.rows:[];
 const identities=[],conflicts=[],states={};
 let invalid=0;
 const byKey=new Map();
 for(const raw of rows){
  const id=quoteIdentity(raw);
  if(!id){invalid++;continue;}
  identities.push(id);
  states[id.state]=(states[id.state]||0)+1;
  const key=id.symbol+'|'+id.batchId+'|'+id.tradingDay;
  const prior=byKey.get(key);
  if(prior){
   const sameUpstream=prior.upstreamGroup===id.upstreamGroup;
   const samePrice=prior.price===id.price;
   if(!sameUpstream||!samePrice)
    conflicts.push({key,reason:!sameUpstream?'UPSTREAM_CONFLICT':'PRICE_CONFLICT'});
  }else byKey.set(key,id);
 }
 const covered=new Set(identities.filter(x=>x.state==='observed').map(x=>x.symbol)).size;
 const dispatch=Array.isArray(input.dispatchLog)?input.dispatchLog:[];
 const primary=typeof input.primarySourceId==='string'?input.primarySourceId:null;
 const primaryRows=primary?dispatch.filter(x=>x&&x.sourceId===primary):[];
 const primaryFailure=primaryRows.some(x=>x.status==='failed');
 const undispatched=primary!==null&&primaryRows.length===0;
 const missing=Math.max(0,d-covered);
 const reason=invalid>0?'INVALID_IDENTITY':conflicts.length>0?'SOURCE_CONFLICT':
  primaryFailure?'PRIMARY_SOURCE_FAILURE':undispatched?'PRIMARY_NOT_DISPATCHED':
  missing>0?'INCOMPLETE_COVERAGE':null;
 return Object.freeze({schemaVersion:1,denominatorKnown:true,denominator:d,
  covered,missing,invalid,conflicts:Object.freeze(conflicts),states:Object.freeze(states),
  primaryFailure,undispatched,complete:reason===null,reason,
  imputed:false,canTrade:false});
}
module.exports={quoteIdentity,auditQuoteCoverage};
