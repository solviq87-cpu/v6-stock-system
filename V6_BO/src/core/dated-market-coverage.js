'use strict';
// Keep exchange membership tied to the observed day. A change between two
// directories is not, by itself, evidence of a delisting or a corporate event.
const {createHash}=require('node:crypto');
const path=require('node:path');
const {readRoster,reconcile,quoteCounts}=require('../server/exchange-roster');
const {readBoundedJsonEvidence}=require('./bounded-evidence-json');
const {quoteObservationView}=require('./quote-observation-view');
const {aShareIdentity,barOwnersMatch}=require('../strategy/kline-bar-validation');
const {isAShareCalendarDate:day,aShareCalendarDate}=require('./a-share-calendar');
const {auditFundBatch}=require('./fund-batch-coverage');
const {FLAGS,digest}=require('./research-workspace-store');
const exchanges=new Map([['沪市主板','SSE'],['科创板','SSE'],['深市主板','SZSE'],['创业板','SZSE'],['北交所','BSE']]);

function datedRoster(root,date,asOf){
 if(!day(date)||!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now()||date>aShareCalendarDate(asOf))
  throw Error('名册时点无效');
 const roster=readRoster(root,date);
 if(!roster||roster.receivedAt>asOf)return null;
 const {data,raw}=readBoundedJsonEvidence(path.join(root,date,'roster.json'),{maxBytes:8000000,rejectPublic:true,localOnly:true});
 if(createHash('sha256').update(raw).digest('hex')!==roster.sha256||roster.codes.size>10000)throw Error('名册读取期间变更或超限');
 const members=new Map();
 for(const code of roster.codes){
  const [board,name,listedOn,delistedOn=null]=data.securities[code],{exchange}=aShareIdentity(code);
  if(exchanges.get(board)!==exchange||typeof name!=='string'||!name.trim()||name.length>128||
    !day(listedOn)||delistedOn!==null&&!day(delistedOn))throw Error('名册交易所、名称或上市区间无效');
  members.set(code,{code,name,exchange,board,listedOn,delistedOn});
 }
 return {...roster,members};
}

function compareDatedRosters({root,from,to,asOf}){
 if(!day(from)||!day(to)||from>=to)throw Error('名册比较窗口无效');
 const left=datedRoster(root,from,asOf),right=datedRoster(root,to,asOf);
 if(!left||!right)return {status:'missing-dated-roster',missing:[!left&&from,!right&&to].filter(Boolean),...FLAGS};
 const changes=[];
 for(const code of new Set([...left.codes,...right.codes])){
  const before=left.members.get(code)??null,after=right.members.get(code)??null;
  if(digest(before)===digest(after))continue;
  changes.push({code,before,after,observation:!before?'appeared':!after?'absent':
   before.listedOn!==after.listedOn?'identity-review':'metadata-change'});
 }
 return {status:'observed',from,to,asOf,changes,knownAt:Math.max(left.receivedAt,right.receivedAt),
  snapshots:[left,right].map(r=>({day:r.day,receivedAt:r.receivedAt,hash:r.sha256,size:r.codes.size})),
  verifiedExternal:false,...FLAGS};
}

function auditDatedMarket({root,asOf,quotes,funds}){
 if(!Array.isArray(quotes)||quotes.length>20000)throw Error('报价行超限');
 const date=aShareCalendarDate(asOf),roster=datedRoster(root,date,asOf);
 if(!roster)return {status:'missing-dated-roster',date,...FLAGS};
 const scope=reconcile(roster,quotes,date,asOf),rows=new Map(),totals={};
 const fundsReport=funds?auditFundBatch({...funds,asOf,roster:[...roster.codes]}):null;
 if(fundsReport&&aShareCalendarDate((funds.coverage??funds.rows.fundsCoverage).startedAt)!==date)
  throw Error('资金批次与名册错日');
 for(const row of quotes)if(roster.codes.has(row?.code))rows.set(row.code,rows.has(row.code)?null:row);
 const gaps=[];
 let i=0;
 for(const {code,board,exchange} of roster.members.values()){
  const group=totals[board]??={listed:0,recent:0,eligible:0,validEstimates:0,timelyEstimates:0};
  const row=rows.get(code),quote=quoteObservationView(row,asOf);
  const reason=row===undefined?'absent':!row||!barOwnersMatch({code},[row])?'identity-conflict':
   quote.missingReason??(quote.quoteStatus==='recent-unverified'?null:quote.quoteStatus);
  const flow=fundsReport?.details[i++];
  group.listed++;if(!reason)group.recent++;
  if(flow&&flow.reason!=='not-applicable'){
   group.eligible++;if(flow.valid)group.validEstimates++;if(flow.timely)group.timelyEstimates++;
  }
  if(reason||flow?.reason&&flow.reason!=='not-applicable')
   gaps.push({code,exchange,board,quote:reason,funds:flow?.reason??null});
 }
 return {status:'observed',scope,asOf,totals,gaps,datedBreadth:quoteCounts(roster,quotes,asOf).totals,
  funds:fundsReport?.total??null,marketWideCertified:false,...FLAGS};
}
module.exports={datedRoster,compareDatedRosters,auditDatedMarket};
