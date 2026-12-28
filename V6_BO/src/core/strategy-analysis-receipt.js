'use strict';
// SYS42. Compare an archived workspace verdict to its own inputs, condition
// copies and content hashes. No live scanner, pack or score is used.
const {isDeepStrictEqual:equal}=require('node:util');
const {digest,FLAGS}=require('./research-workspace-store');
const {decisionReceiptUsable,decisionSignalUsable}=require('./research-workspace-analytics');
const {marketEvidenceAdverse}=require('./market-evidence-quality');
const {workspacePriceReceipt}=require('./research-workspace-decision');
const {clock,fullHash,text}=require('./strategy-match-receipts');
const ids=['fourteen','bazi','gpt','python'];
const list=v=>Array.isArray(v)?v:[];
const score=v=>Number.isFinite(v)&&v>=0&&v<=100;
const timely=(t,cutoff)=>clock(t)&&t<=cutoff;
const obj=v=>v&&typeof v==='object'&&!Array.isArray(v);
function unique(rows,key='id'){
 const map=new Map();
 for(const row of list(rows))if(obj(row))map.set(row[key],map.has(row[key])?null:row);
 return map;
}
// "unknown" is a valid non-vote in the original fourteen-condition report.
// Its source may still be revoked. Only ignore that single business status.
function visible(row,d,cutoff=d.asOf,unknown=false,day=d.tradeDate){
 if(!obj(row)||!decisionReceiptUsable(unknown&&row.status==='unknown'?{...row,status:null}:row,
   d.symbol,cutoff,day))return false;
 return [row,row.quality,row.feed,row.feed?.quality,row.sourceReceipt,row.sourceReceipt?.quality]
  .filter(obj).every(v=>!marketEvidenceAdverse(v,{historical:true})&&
   v.canTrade!==true&&v.canNotify!==true&&v.canTrain!==true&&
   v.researchOnly!==false&&v.productionWeightsChanged!==true&&
   (v.priceBasis==null||v.priceBasis===d.priceBasis)&&
   ['publishedAt','periodEnd','updatedAt','evaluatedAt','completedAt'].every(k=>v[k]==null||timely(v[k],cutoff))&&
   ['validUntil','expiresAt'].every(k=>v[k]==null||clock(v[k])&&v[k]>=cutoff));
}
function nodeOK(node,d){
 if(!node||node.symbol!==d.symbol||node.bundleHash!==d.bundleHash||!fullHash(node.id)||
    !visible(node,d,d.asOf,node.status==='unknown')||!timely(node.receivedAt,d.asOf)||
    !timely(node.availableAt,node.receivedAt)||['sourceTimestamp','periodEnd'].some(k=>
      node[k]!=null&&!timely(node[k],node.availableAt)))return false;
 const {id,...record}=node;
 return digest(record)===id;
}
function originalPrices(d,nodes){
 if(d.priceBasis!=='unadjusted'||!decisionSignalUsable(d,{requireDaily:true})||
    !visible(d,d)||!Object.keys(FLAGS).every(k=>d[k]===FLAGS[k]))return false;
 const last=d.bars.at(-1);
 if(last?.date!==d.tradeDate||d.bars.length>500||d.bars.some((b,i)=>
    i>0&&b.date<=d.bars[i-1].date||!workspacePriceReceipt(b,d,d.asOf,{daily:true})||
    !visible(b,d,d.asOf,false,b.date)))return false;
 // A provider or symbol on an envelope alone cannot rebind a prior close.
 const fields=unique(d.evidence,'field');
 return ['open','high','low','close','volume'].every(field=>{
  const n=fields.get(field);
  return n&&nodes.get(n.id)===n&&nodeOK(n,d)&&n.source===d.provider&&n.status==='observed-unverified'&&
   n.value===last[field]&&n.availableAt===last.knownAt&&n.receivedAt===last.knownAt&&
   n.periodEnd===Date.parse(d.tradeDate+'T15:00:00+08:00')&&n.evidenceRef===(d.observationHash||d.bundleHash);
 });
}
function originalSummary(d,s){
 const a=d.decisionAssessment;
 if(a!=null){
  const item=unique(a.systems,'system').get(s.id);
  if(!item||!visible(a,d)||!visible(item,d)||item.verdict!=='pass'||
     item.evidenceComplete!==(s.known===s.total)||
     list(a.support).filter(k=>k===s.id).length!==1||list(a.opposition).includes(s.id))return false;
 }
 // The optional protocol is frozen at journal insertion, possibly after the
 // decision. Its version for this system must agree with the original checks.
 const p=d.evaluationProtocol;
 if(p!=null){
  const row=unique(p.scope?.systems).get(s.id);
  if(!row||row.version!==s.version||p.signalAt!==d.asOf||p.signalDate!==d.tradeDate||
     p.scope.symbol!==d.symbol||p.scope.provider!==d.provider||p.scope.priceBasis!==d.priceBasis)return false;
 }
 return true;
}
function sourceReceipt(d,id){
 if(id==='bazi')return {source:'v6-native/bazi',at:d.asOf};
 const native=d.nativeInputs,r=native?.[id];
 if(!visible(native,d)||!timely(r?.knownAt,d.asOf)||!visible(r,d,r.knownAt)||
    r.symbol!==d.symbol||r.date!==d.tradeDate)return null;
 const child=v=>visible(v,d,r.knownAt);
 if(id==='python'){
  if(r.observedThrough!==d.tradeDate||!/^python-native\/[\w.-]{1,64}$/.test(r.evaluatorVersion)||
     !/^python-runtime:[\w./:-]{8,160}$/.test(r.provenance)||list(r.rounds).length!==3||
     !r.rounds.every((v,i)=>child(v)&&v.round===i+1&&v.verdict==='pass'&&
       v.observedThrough===d.tradeDate&&typeof v.reason==='string'&&v.reason.trim()))return null;
  return {source:r.provenance,at:r.knownAt,input:r};
 }
 if(typeof r.source!=='string'||!/^\w[\w./:-]{2,159}$/.test(r.source)||r.source.includes('://'))return null;
 if(id==='gpt'){
  if(!child(r.scores)||!child(r.market)||
     !['breadthScore','indexTrendScore','marketVolumeScore','riskScore','volatilityScore','sentimentScore']
       .every(k=>score(r.market[k])))return null;
 }else if(!child(r.stock)||['sector','auction','lhb','aucTicks'].some(k=>r[k]!=null&&!child(r[k]))||
   list(r.aucTicks?.bars).some(v=>!child(v)))return null;
 return {source:r.source,at:r.knownAt,input:r};
}
function recordedTest(c){
 const x=c.value,t=c.threshold;
 if(!score(x))return false;
 if(c.op==='between')return Number.isFinite(t?.min)&&Number.isFinite(t?.max)&&t.min<=t.max&&
    (x>=t.min&&x<=t.max)===(c.status==='pass');
 if(!Number.isFinite(t))return false;
 const outcome={'>=':x>=t,'<=':x<=t,'>':x>t,'<':x<t,'===':x===t}[c.op];
 return outcome===(c.status==='pass');
}
function originalVerdict(s,rows,input){
 const byId=unique(rows);
 if(s.id==='python')return rows.length===3&&s.version.endsWith(':'+input.evaluatorVersion)&&
  input.rounds.every(r=>{
   const field='round-'+r.round,c=byId.get('python:'+field);
   return c?.field===field&&c.status==='pass'&&c.value===r.verdict&&c.reason===r.reason;
  });
 if(s.id==='gpt')return s.known===s.total&&rows.every(c=>
   input.scores[c.field]===c.value&&recordedTest(c));
 if(s.id==='bazi')return s.nativeVerdict==='可介入'&&rows.length===4&&
  ['trend','fund','position','support'].every(k=>{
   const c=byId.get('bazi:'+k);
   return c?.field===k&&c.status==='pass'&&score(c.value);
  });
 // The archive records the original exclusion and assessment. Other gaps
 // can coexist with a genuine pass. Do not reapply today's minimum score.
 const exclusion=byId.get('fourteen:11');
 return rows.length===14&&rows.every(c=>c.id==='fourteen:'+c.field)&&
  exclusion?.status==='pass'&&Number.isSafeInteger(input.stock.limitUpCount)&&
  exclusion.value===input.stock.limitUpCount&&exclusion.op==='<'&&exclusion.value<exclusion.threshold;
}
function analysisReceipt(d){
 const nodes=unique(d.evidence);
 if(!originalPrices(d,nodes))return null;
 const systems=unique(d.systems),conditions=unique(d.conditions);
 return function originalHit(s){
  if(!ids.includes(s.id)||systems.get(s.id)!==s||s.verdict!=='pass'||s.coverageOnly!==(s.id==='bazi')||
     !text(s.label)||!text(s.version)||!s.version.startsWith(s.id+'/')||!visible(s,d)||!originalSummary(d,s))return null;
  const rows=d.conditions.filter(c=>c.system===s.id),source=sourceReceipt(d,s.id);
  if(!source||!rows.length||s.total!==rows.length)return null;
  const hits=rows.filter(c=>c.status==='pass'),unknown=rows.filter(c=>c.status==='unknown');
  if(!hits.length||s.known!==rows.length-unknown.length||!equal(s.missing,unknown)||
     !equal(s.support,s.coverageOnly?[]:hits)||!equal(s.opposition,s.coverageOnly?[]:rows.filter(c=>c.status==='fail')))return null;
  for(const c of rows){
   const missing=c.status==='unknown';
   if(conditions.get(c.id)!==c||!c.id.startsWith(s.id+':')||c.version!==s.version||c.coverageOnly!==s.coverageOnly||
      !visible(c,d,d.asOf,missing)||list(c.evidenceIds).length!==1)return null;
   const n=nodes.get(c.evidenceIds[0]);
   if(!nodeOK(n,d)||n.field!==s.id+':'+c.field||n.source!==source.source||n.availableAt!==source.at||
      n.receivedAt!==d.asOf||n.evidenceRef!==d.bundleHash||!equal(n.value,c.value)||
      n.status!==(missing?'unknown':'derived-unverified')||missing!==(c.value===null))return null;
  }
  return originalVerdict(s,rows,source.input)?hits:null;
 };
}
module.exports={analysisReceipt};
