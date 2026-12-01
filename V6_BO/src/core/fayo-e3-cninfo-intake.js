'use strict';
// Source-level parser only. No network, persistence, certification or trading.
const {createHash}=require('node:crypto');
const {TextDecoder}=require('node:util');
const sha=x=>createHash('sha256').update(x).digest('hex');
const MAX_BYTES=2*1024*1024, MAX_PAGES=20, MAX_ROWS=100;
const flags=Object.freeze({researchOnly:true,canTrade:false,canNotify:false,canTrain:false,sourceAuthenticated:false,providerLicensed:false});
const instant=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const day=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x))&&new Date(x).toISOString().slice(0,10)===x;
const chinaDay=x=>new Date(x+28800000).toISOString().slice(0,10);
const object=x=>x!==null&&typeof x==='object'&&!Array.isArray(x);
const symbol=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const ident=x=>typeof x==='string'&&/^\d{1,30}$/.test(x);
function parseRow(row,ctx,index,rawHash){
 if(!object(row)||!symbol(row.secCode))throw Error('INVALID_SECURITY_CODE');
 if(row.secCode!==ctx.code)throw Error('OUT_OF_SCOPE_SECURITY');
 if(!ident(row.announcementId))throw Error('INVALID_ANNOUNCEMENT_ID');
 if(typeof row.announcementTitle!=='string'||row.announcementTitle.length>1000)throw Error('INVALID_TITLE');
 const title=row.announcementTitle.replace(/<\/?em>/gi,'').trim();
 if(!title||/[<>\x00-\x1f\x7f]/.test(title))throw Error('UNSAFE_OR_EMPTY_TITLE');
 if(typeof row.adjunctUrl!=='string')throw Error('INVALID_ATTACHMENT');
 const m=/^finalpage\/(\d{4}-\d{2}-\d{2})\/(\d{1,30})\.[pP][dD][fF]$/.exec(row.adjunctUrl);
 if(!m||!day(m[1])||m[1]>chinaDay(ctx.receivedAt))throw Error('INVALID_ATTACHMENT');
 const t=row.announcementTime;
 if(t!==null&&t!==undefined&&(!instant(t)||t>ctx.receivedAt))throw Error('INVALID_OR_FUTURE_PUBLICATION');
 const date=t==null?null:chinaDay(t);
 if(date!==null&&(date<ctx.start||date>ctx.end))throw Error('OUT_OF_SCOPE_PUBLICATION');
 // Midnight/date-only values do not establish an intraday disclosure instant.
 const publicationPrecision=t==null?'unknown':(t+28800000)%86400000===0?'date-only-or-midnight':'provider-instant-unverified';
 const url='https://static.cninfo.com.cn/'+row.adjunctUrl;
 const edition={code:ctx.code,id:row.announcementId,title,url,providerPublicationValue:t??null};
 return {...edition,source:'cninfo',sourceUrl:url,documentDate:m[1],publicationDate:date,publicationPrecision,
  publishedAt:publicationPrecision==='provider-instant-unverified'?t:null,receivedAt:ctx.receivedAt,
  editionHash:sha(JSON.stringify(edition)),rawHash,location:{page:ctx.page,index,jsonPointer:'/announcements/'+index},
  evidenceKind:'disclosure-metadata',bodyScope:'metadata-only',operatingFactConfirmed:false,...flags};
}
function parsePage(input,scope){
 const {page,receivedAt,bytes}=input||{};
 if(!Number.isSafeInteger(page)||page<1||page>MAX_PAGES||!instant(receivedAt)||receivedAt>scope.now||!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>MAX_BYTES)throw Error('INVALID_PAGE_RECEIPT');
 const rawHash=sha(bytes);
 let doc;try{doc=JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(bytes));}catch{throw Error('INVALID_RESPONSE_JSON');}
 if(!object(doc)||!Array.isArray(doc.announcements)||doc.announcements.length>MAX_ROWS)throw Error('INVALID_RESPONSE_SCHEMA');
 const rows=[],rejected=[];
 for(let index=0;index<doc.announcements.length;index++){
  const row=doc.announcements[index];
  try{rows.push(parseRow(row,{...scope,page,receivedAt},index,rawHash));}catch(e){rejected.push({page,index,rawHash,id:ident(row?.announcementId)?row.announcementId:null,reason:e.message});}
 }
 return {page,receivedAt,rawHash,bytes:bytes.length,returnedRows:doc.announcements.length,
  hasMore:typeof doc.hasMore==='boolean'?doc.hasMore:null,totalReported:Number.isSafeInteger(doc.totalAnnouncement)&&doc.totalAnnouncement>=0?doc.totalAnnouncement:null,rows,rejected};
}
function prepareCninfoEvidence(pages,{code,start,end,now}={}){
 if(!symbol(code)||!day(start)||!day(end)||start>end||!instant(now)||end>chinaDay(now)||!Array.isArray(pages)||!pages.length||pages.length>MAX_PAGES)throw Error('INVALID_QUERY_SCOPE');
 const byPage=new Set(),parsed=[],failures=[];
 for(const p of pages){
  if(byPage.has(p?.page))throw Error('DUPLICATE_PAGE_RECEIPT');
  byPage.add(p?.page);
  try{parsed.push(parsePage(p,{code,start,end,now}));}catch(e){failures.push({page:Number.isSafeInteger(p?.page)?p.page:null,reason:e.message});}
 }
 parsed.sort((a,b)=>a.page-b.page);
 const byId=new Map(),byUrl=new Map(),blocked=new Set(),conflicts=[],rejected=parsed.flatMap(p=>p.rejected);
 // A malformed peer with a known ID must not be hidden by a well-formed copy.
 for(const r of rejected)if(r.id)blocked.add(r.id);
 for(const r of parsed.flatMap(p=>p.rows)){
  if(!byId.has(r.id))byId.set(r.id,[]);
  byId.get(r.id).push(r);
  if(!byUrl.has(r.url))byUrl.set(r.url,new Set());
  byUrl.get(r.url).add(r.id);
 }
 for(const [url,ids] of byUrl)if(ids.size>1){for(const id of ids)blocked.add(id);conflicts.push({url,ids:[...ids].sort(),reason:'MULTIPLE_IDS_FOR_DOCUMENT'});}
 const documents=[];
 for(const [id,group] of byId){
  if(new Set(group.map(r=>r.editionHash)).size!==1){blocked.add(id);conflicts.push({id,reason:'CONFLICTING_EDITION'});}
  if(blocked.has(id))continue;
  group.sort((a,b)=>a.receivedAt-b.receivedAt||a.location.page-b.location.page||a.location.index-b.location.index);
  documents.push({...group[0],receipts:group.map(r=>({receivedAt:r.receivedAt,rawHash:r.rawHash,location:r.location}))});
 }
 documents.sort((a,b)=>a.id.localeCompare(b.id));
 const coverage={requestedPages:pages.length,parsedPages:parsed.length,failedPages:failures.length,returnedRows:parsed.reduce((n,p)=>n+p.returnedRows,0),acceptedDocuments:documents.length,rejectedRows:rejected.length,blockedIds:[...blocked].sort(),completeSourceCoverage:false,absenceClaim:null};
 return {schemaVersion:1,source:'cninfo',scope:{code,start,end},asOf:now,status:documents.length?'metadata-observed':failures.length?'source-response-unavailable':'no-qualified-metadata',documents,rejected,conflicts,failures,coverage,pages:parsed.map(({rows,rejected,...p})=>p),...flags};
}
module.exports={prepareCninfoEvidence};
