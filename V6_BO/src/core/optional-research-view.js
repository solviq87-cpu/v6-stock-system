'use strict';
const {readBoundedJson}=require('./bounded-evidence-json');
const {knownMetadata,identityCodes,negativeMetadata,revoked,documentKey,publicationFields}=require('../strategy/issuer-event-linkage');
const instant=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;

function disputed(row){
 return row.sourceConflict===true||row.conflict===true||['conflict','conflicting'].includes(row.status);
}
function hasWithdrawal(row){
 return revoked(row)||['retractedAt','revokedAt','withdrawnAt','supersededAt'].some(field=>row[field]!=null);
}
function announcementView(source,report){
 const rows=source?.data?.announcements;
 if(!source)return {announcements:[],withdrawnAnnouncements:[]};
 if(!Array.isArray(rows)||rows.length>20||!source.data||
    [report,source,source.data].some(item=>negativeMetadata(item)||hasWithdrawal(item)||disputed(item)))throw Error('announcements');
 const documents=[],byId=new Map(),withdrawn=new Set();
 for(const row of rows){
  if(!row||row.code!==report.code||!identityCodes(row)?.includes(report.code)||
     typeof row.id!=='string'||!/^\d{1,64}$/.test(row.id)||typeof row.title!=='string'||
     !row.title.trim()||row.title.length>1000||!instant(row.publishedAt)||row.publishedAt>report.observedAt)throw Error('row');
  const key=typeof row.url==='string'&&documentKey(row.url,report.observedAt);
  const clocks=knownMetadata(row,row.publishedAt,report.observedAt);
  if(!key||!key.endsWith('/'+row.id+'.pdf')||!clocks||disputed(row)||byId.has(row.id)&&byId.get(row.id)!==key)throw Error('document metadata');
  if(negativeMetadata(row))continue;
  byId.set(row.id,key);
  const retracted=hasWithdrawal(row);
  if(retracted)withdrawn.add(key);
  const entry={id:row.id,title:row.title.slice(0,240),direction:'中性',sentimentStatus:'unassessed',reason:'巨潮公告目录记录，正文及影响待核对',
   evidenceLevel:'headline-unverified',bodyVerified:false,...publicationFields(row.publishedAt),
   knownAt:report.observedAt,firstObservedAt:row.firstObservedAt??null,source:'巨潮资讯 · 未独立核验',
   codes:[report.code],url:row.url,verified:false};
  if(retracted)entry.retracted=true;
  documents.push({key,entry});
 }
 return {announcements:documents.filter(doc=>!withdrawn.has(doc.key)).map(doc=>doc.entry),
  withdrawnAnnouncements:documents.filter(doc=>doc.entry.retracted).map(doc=>doc.entry)};
}

function stockFlowView(report,source){
 const block=source.data?.flows,rows=block?.records;
 if(source.provider!=='efinance'||source.status!=='observed'||block?.status!=='observed'||
    (source.data.upstream!=null&&source.data.upstream!=='eastmoney')||!Array.isArray(rows))return null;
 const row=rows.at(-1),day=row?.['日期'],net=row?.['主力净流入'];
 if(!row||row['股票代码']!==report.code||!Number.isFinite(net)||
    [report,source,source.data,block,row].some(x=>negativeMetadata(x)||disputed(x)||hasWithdrawal(x)||!knownMetadata(x,0,report.observedAt))||
    typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day)||!Number.isFinite(Date.parse(day))||
    new Date(day).toISOString().slice(0,10)!==day||day>new Date(report.observedAt+28800000).toISOString().slice(0,10)||
    rows.some((v,i)=>i<rows.length-1&&v?.['股票代码']===report.code&&v['日期']>=day))return null;
 return {code:report.code,date:day,observedAt:report.observedAt,netNative:net,unit:'供应商原始单位，未独立核验'};
}

function optionalResearchView(file,now=Date.now()){
 const catalog=require('../../config/data-source-catalog.json').sources.map(x=>({id:x.id,adapter:x.adapter,upstream:x.upstream,access:x.access}));
 const base={catalog,status:'unconfigured',canTrade:false,verifiedLive:false,sources:[],announcements:[]};if(!file)return base;
 try{const d=readBoundedJson(file,{maxBytes:4*1024*1024});if(![1,2].includes(d.schemaVersion)||d.mode!=='optional-research-sources'||!/^\d{6}$/.test(d.code)||!instant(now)||!instant(d.observedAt)||d.observedAt>now||now-d.observedAt>86400000||d.canTrade!==false||d.verifiedLive!==false||!Array.isArray(d.sources)||d.sources.length<1||d.sources.length>5||new Set(d.sources.map(x=>x.provider)).size!==d.sources.length)throw Error('invalid');
 const sources=d.sources.map(s=>{if(!['mootdx','efinance','cninfo','ashare','baostock'].includes(s.provider)||!['observed','unavailable','timeout','permission-pending'].includes(s.status))throw Error('source');const bars=s.status==='observed'?s.data?.bars:null,flow=stockFlowView(d,s);return {provider:s.provider,status:s.status,barsCount:Array.isArray(bars)?bars.length:null,flow,upstream:s.provider==='efinance'?'eastmoney':s.provider==='mootdx'?'tdx':s.provider==='ashare'?'sina/tencent':s.provider==='baostock'?'baostock':'cninfo'};});
 const original=d.sources.find(s=>s.provider==='cninfo'&&s.status==='observed');
 const {announcements,withdrawnAnnouncements}=announcementView(original,d);
 return {catalog,status:'research-only',observedAt:d.observedAt,code:d.code,canTrade:false,verifiedLive:false,sources,announcements,withdrawnAnnouncements};
 }catch{return {...base,status:'invalid-or-stale'};}
}
module.exports={optionalResearchView};
