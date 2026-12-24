'use strict';
// Local append-only evidence, not a source/timestamp attestation or sentiment model.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const {projectNewsAttention}=require('./fayo-news-attention');
const {hasContent}=require('./news-sentiment');
const ROOT=path.resolve(__dirname,'../../data/news-evidence');
const MAX_EVENTS=10000,MAX_FILE=128*1024,MAX_TOTAL=128*1024*1024;
const FLAGS=Object.freeze({canTrade:false,canTrain:false,canNotify:false,
 independentlyVerified:false,externallyTimestampCertified:false});
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==='object'?
 Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(canonical(x))).digest('hex');
const text=(v,max)=>typeof v==='string'&&v.length>0&&v.length<=max&&!/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(v);
const identity=v=>typeof v==='string'&&/^[A-Za-z0-9:._-]{1,120}$/.test(v);
const timestamp=v=>Number.isSafeInteger(v)&&v>=946684800000&&v<4102444800000;
const key=x=>JSON.stringify([x.source,x.eventId]);
function safePath(p){
 if(typeof p!=='string'||!path.isAbsolute(p)||p.includes('\0'))throw Error('PRIVATE_ABSOLUTE_PATH_REQUIRED');
 const full=path.resolve(p);if(full===path.parse(full).root||full.split(path.sep).includes('public'))throw Error('PUBLIC_PATH_FORBIDDEN');
 let part=path.parse(full).root;
 for(const bit of full.slice(part.length).split(path.sep).filter(Boolean)){
  part=path.join(part,bit);try{if(fs.lstatSync(part).isSymbolicLink())throw Error('SYMLINK_FORBIDDEN');}catch(e){if(e.code!=='ENOENT')throw e;}
 }
 return full;
}
function safeUrl(v){
 if(v===null||v===undefined||v==='')return null;
 if(!text(v,2048))throw Error('INVALID_ORIGINAL_URL');
 let u;try{u=new URL(v);}catch{throw Error('INVALID_ORIGINAL_URL');}
 if(!['https:','http:'].includes(u.protocol)||u.username||u.password)throw Error('INVALID_ORIGINAL_URL');
 return u.href;
}
function normalize(input,{now=Date.now()}={}){
 if(!timestamp(now)||!input||typeof input!=='object'||Array.isArray(input))throw Error('INVALID_NEWS_INPUT');
 const allowed=['schemaVersion','source','eventId','sourceRevisionId','kind','supersedes','url','title','body','bodyScope','securities','publishedAt','receivedAt','revisedAt','firstObservedEditionRevisedAt','attachment'];
 if(Object.keys(input).some(k=>!allowed.includes(k))||input.schemaVersion!==1||
 !identity(input.source)||!identity(input.eventId)||!identity(input.sourceRevisionId)||
 !['original','revised','retracted'].includes(input.kind)||!text(input.title,1000)||
 typeof input.body!=='string'||input.body.length>50000||!timestamp(input.receivedAt)||input.receivedAt>now)
  throw Error('INVALID_NEWS_INPUT_OR_FUTURE_RECEIPT');
 if(!Array.isArray(input.securities)||input.securities.length>100||
 Array.from(input.securities,(s,i)=>!Object.hasOwn(input.securities,i)||typeof s!=='string'||!/^\d{6}$/.test(s)).some(Boolean)||new Set(input.securities).size!==input.securities.length)
  throw Error('INVALID_NEWS_SECURITIES');
 const publishedAt=input.publishedAt??null,revisedAt=input.revisedAt??null;
 for(const t of [publishedAt,revisedAt])if(t!==null&&(!timestamp(t)||t>input.receivedAt||t>now))throw Error('INVALID_OR_FUTURE_SOURCE_TIME');
 // A local chain can start with an edition the publisher had already corrected.
 // Keep the source clock independent of the local chain kind and receipt clock.
 const editionClock={};
 if(Object.hasOwn(input,'firstObservedEditionRevisedAt')){
  const at=input.firstObservedEditionRevisedAt;
  if(input.kind!=='original'||!timestamp(at)||at>input.receivedAt||publishedAt!==null&&at<publishedAt)
   throw Error('INVALID_FIRST_OBSERVED_EDITION_TIME');
  editionClock.firstObservedEditionRevisedAt=at;
 }
 if(input.kind==='original'&&(input.supersedes!==null||revisedAt!==null))throw Error('ORIGINAL_CANNOT_SUPERSEDE');
 if(input.kind!=='original'&&(!/^[a-f0-9]{64}$/.test(input.supersedes||'')||
 revisedAt!==null&&publishedAt!==null&&revisedAt<publishedAt))throw Error('INVALID_REVISION_CHAIN_OR_TIME');
 const bodyScope=input.bodyScope||'declared-body';
 if(!['declared-body','provider-summary','pdf-text-layer'].includes(bodyScope))throw Error('INVALID_BODY_SCOPE');
 const documentFields={};
 if(bodyScope==='pdf-text-layer'){
  const a=input.attachment;
  if(!a||Object.keys(a).sort().join(',')!=='catalogueSha256,pages,permissionRef,publicationDate'||
     !/^[a-f0-9]{64}$/.test(a.catalogueSha256)||!identity(a.permissionRef)||!/^\d{4}-\d{2}-\d{2}$/.test(a.publicationDate)||
     !Number.isFinite(Date.parse(a.publicationDate))||new Date(Date.parse(a.publicationDate)).toISOString().slice(0,10)!==a.publicationDate||
     a.publicationDate>new Date(input.receivedAt+28800000).toISOString().slice(0,10)||
     publishedAt!==null&&(new Date(publishedAt+28800000).toISOString().slice(0,10)!==a.publicationDate||(publishedAt+28800000)%86400000===0)||
     !Number.isInteger(a.pages)||a.pages<1||a.pages>300)
   throw Error('INVALID_PDF_PROVENANCE');
  documentFields.attachment={catalogueSha256:a.catalogueSha256,permissionRef:a.permissionRef,pages:a.pages,publicationDate:a.publicationDate};
 }else if(Object.hasOwn(input,'attachment'))throw Error('INVALID_PDF_PROVENANCE');
 const url=safeUrl(input.url),bodyHash=crypto.createHash('sha256').update(input.body).digest('hex');
 const uncertainty=['SOURCE_NOT_INDEPENDENTLY_VERIFIED','LOCAL_CLOCK_NOT_ATTESTED'];
 if(publishedAt===null)uncertainty.push('UNKNOWN_ORIGINAL_PUBLICATION_TIME');
 if(input.kind!=='original'&&revisedAt===null)uncertainty.push('UNKNOWN_SOURCE_REVISION_TIME');
 if(!url)uncertainty.push('MISSING_ORIGINAL_LINK');
 if(bodyScope==='pdf-text-layer')uncertainty.push('UNKNOWN_PDF_VISUAL_COMPLETENESS');
 if(!input.body)uncertainty.push('MISSING_BODY');
 if(bodyScope==='provider-summary')uncertainty.push('SUMMARY_ONLY');
 return {schemaVersion:1,source:input.source,eventId:input.eventId,sourceRevisionId:input.sourceRevisionId,
 kind:input.kind,supersedes:input.supersedes,url,title:input.title,body:input.body,bodyScope,bodyHash,
 securities:input.securities.slice().sort(),publishedAt,receivedAt:input.receivedAt,revisedAt,...editionClock,...documentFields,uncertainty};
}
function readFile(file,remaining=MAX_TOTAL){
 const fd=fs.openSync(safePath(file),fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0)|(fs.constants.O_NONBLOCK||0));
 try{
  const before=fs.fstatSync(fd);if(!before.isFile()||(before.mode&0o077)!==0||before.size<2||before.size>MAX_FILE)throw Error('INVALID_PRIVATE_EVIDENCE_FILE');
  if(before.size>remaining)throw Error('NEWS_ARCHIVE_LIMIT');
  // Size+1 detects growth without first reading or allocating the grown file.
  // O_NONBLOCK lets fstat reject a retained FIFO before it can block HTTP.
  const buffer=Buffer.alloc(before.size+1);let offset=0;
  while(offset<buffer.length){const count=fs.readSync(fd,buffer,offset,buffer.length-offset,offset);if(!count)break;offset+=count;}
  const after=fs.fstatSync(fd),raw=buffer.subarray(0,offset).toString('utf8');
  if(offset!==before.size||before.size!==after.size||before.mtimeMs!==after.mtimeMs||before.ctimeMs!==after.ctimeMs||Buffer.byteLength(raw)!==before.size)throw Error('EVIDENCE_CHANGED_DURING_READ');
  return {data:JSON.parse(raw),bytes:before.size};
 }finally{fs.closeSync(fd);}
}
// Build an ephemeral index only from the verified prefix. Never trust a saved
// index, replace original history, or skip any original record/hash checks.
function indexEvent(index,event){
 const k=key(event.evidence),chain=index.get(k)||{last:null,revisions:new Map()};
 chain.latestTimedRevisionAt=Math.max(chain.latestTimedRevisionAt||0,
  event.evidence.firstObservedEditionRevisedAt||0,event.evidence.revisedAt||0);
 chain.last=event;chain.revisions.set(event.evidence.sourceRevisionId,event);index.set(k,chain);
}
function buildChainIndex(events){const index=new Map();for(const event of events)indexEvent(index,event);return index;}
function checkNext(index,evidence,{readingArchive=false}={}){
 const chain=index.get(key(evidence)),last=chain?.last;
 const same=chain?.revisions.get(evidence.sourceRevisionId);
 if(same){
  const omitReceipt=x=>{const {receivedAt,...rest}=x;return rest;};
  if(hash(omitReceipt(same.evidence))!==hash(omitReceipt(evidence)))throw Error('CONFLICTING_SOURCE_REVISION');
  return same;
 }
 if(!last&&evidence.kind!=='original')throw Error('MISSING_ORIGINAL_OR_WRONG_SOURCE');
 if(last&&(evidence.kind==='original'||last.evidence.kind==='retracted'||evidence.supersedes!==last.eventHash))throw Error('WRONG_SUPERSEDES_OR_TERMINAL_RETRACTION');
 // Existing archives used the immediately preceding edition's clock. Validate
 // their original contract, and enforce the maximum known clock on all new writes.
 const revisionFloor=readingArchive?last?.evidence.revisedAt:chain?.latestTimedRevisionAt;
 if(last&&(evidence.receivedAt<last.evidence.receivedAt||evidence.publishedAt!==last.evidence.publishedAt||
 evidence.revisedAt!==null&&evidence.revisedAt<(revisionFloor||0)))throw Error('REVISION_TIME_OR_ORIGINAL_PUBLICATION_CHANGED');
 return null;
}
function readJournal(root=ROOT,{now=Date.now(),allowLock=false}={}){
 root=safePath(root);if(!timestamp(now))throw Error('INVALID_QUERY_CLOCK');
 if(!fs.existsSync(root))return [];
 const dir=fs.lstatSync(root);if(!dir.isDirectory()||(dir.mode&0o077)!==0)throw Error('PRIVATE_DIRECTORY_REQUIRES_0700');
 if(!allowLock&&fs.existsSync(path.join(root,'.lock')))throw Error('EVIDENCE_WRITER_ACTIVE_OR_RECOVERY_REQUIRED');
 const names=fs.readdirSync(root).filter(n=>n!=='.lock'&&!/^\.stage-[a-f0-9]{24}$/.test(n)).sort();
 if(names.length>MAX_EVENTS||names.some(n=>!/^\d{6}\.json$/.test(n)))throw Error('UNRECOGNIZED_EVIDENCE_ARCHIVE');
 const events=[],index=new Map();let bytes=0;
 for(let i=0;i<names.length;i++){
  if(names[i]!==String(i+1).padStart(6,'0')+'.json')throw Error('NEWS_CHAIN_GAP');
  const read=readFile(path.join(root,names[i]),MAX_TOTAL-bytes);bytes+=read.bytes;if(bytes>MAX_TOTAL)throw Error('NEWS_ARCHIVE_LIMIT');
  const e=read.data,{eventHash,...payload}=e;
  const {bodyHash,uncertainty,...sourceInput}=e.evidence||{};
  if(e.schemaVersion!==1||e.sequence!==i+1||e.previousHash!==(events.at(-1)?.eventHash||null)||
   !timestamp(e.recordedAt)||e.recordedAt>now||e.recordedAt<(events.at(-1)?.recordedAt||0)||
   hash(payload)!==eventHash||Object.entries(FLAGS).some(([k,v])=>e[k]!==v)||
   hash(normalize(sourceInput,{now:e.recordedAt}))!==hash(e.evidence)||checkNext(index,e.evidence,{readingArchive:true}))throw Error('NEWS_CHAIN_INTEGRITY_FAILURE');
  events.push(e);indexEvent(index,e);
 }
 if(fs.lstatSync(root).mtimeMs!==dir.mtimeMs)throw Error('NEWS_ARCHIVE_CHANGED_DURING_QUERY');
 return events;
}
function appendBatch(root=ROOT,inputs,{now=Date.now(),requireCurrent=false}={}){
 if(!Array.isArray(inputs)||inputs.length<1||inputs.length>200)throw Error('NEWS_IMPORT_BATCH_LIMIT');
 const prepared=inputs.map(x=>normalize(x,{now}));root=safePath(root);
 fs.mkdirSync(root,{recursive:true,mode:0o700});
 if((fs.lstatSync(root).mode&0o077)!==0)throw Error('PRIVATE_DIRECTORY_REQUIRES_0700');
 const lock=path.join(root,'.lock'),fd=fs.openSync(lock,'wx',0o600);
 try{
  const events=readJournal(root,{now,allowLock:true}),index=buildChainIndex(events),writes=[],results=[];
  for(const evidence of prepared){
   const same=checkNext(index,evidence);
   if(same && requireCurrent && index.get(key(evidence))?.last?.eventHash!==same.eventHash)
    throw Error('DOCUMENT_SUPERSEDED_OR_EXTRACTION_CONFLICT');
   if(same){results.push({eventHash:same.eventHash,sequence:same.sequence,reused:true});continue;}
   if(events.length>=MAX_EVENTS)throw Error('NEWS_ARCHIVE_LIMIT');
   const payload={schemaVersion:1,sequence:events.length+1,previousHash:events.at(-1)?.eventHash||null,
    recordedAt:now,evidence,...FLAGS};
   const event={...payload,eventHash:hash(payload)},raw=JSON.stringify(event)+'\n';
   if(Buffer.byteLength(raw)>MAX_FILE)throw Error('NEWS_RECORD_LIMIT');
   events.push(event);indexEvent(index,event);writes.push({event,raw});results.push({eventHash:event.eventHash,sequence:event.sequence,reused:false});
  }
  const existingBytes=fs.readdirSync(root).filter(n=>/^\d{6}\.json$/.test(n)).reduce((sum,n)=>sum+fs.lstatSync(path.join(root,n)).size,0);
  if(existingBytes+writes.reduce((sum,x)=>sum+Buffer.byteLength(x.raw),0)>MAX_TOTAL)throw Error('NEWS_ARCHIVE_LIMIT');
  for(const {event,raw} of writes){
   const temp=path.join(root,'.stage-'+crypto.randomBytes(12).toString('hex'));
   let writer;
   try{
    writer=fs.openSync(temp,'wx',0o600);fs.writeFileSync(writer,raw);fs.fsyncSync(writer);fs.closeSync(writer);writer=undefined;
    fs.linkSync(temp,path.join(root,String(event.sequence).padStart(6,'0')+'.json'));
   }finally{if(writer!==undefined)fs.closeSync(writer);try{fs.unlinkSync(temp);}catch{}}
  }
  const parent=fs.openSync(root,'r');try{fs.fsyncSync(parent);}finally{fs.closeSync(parent);}
  return {schemaVersion:1,mode:'local-news-evidence-import',results,...FLAGS};
 }finally{fs.closeSync(fd);fs.unlinkSync(lock);}
}
// First local receipt is not an independently attested publication or a
// policy classification. Revisions/retries never add discovery samples.
function summarizeReceiptTiming(rows){
 const samples=rows.filter(row=>row.evidence.kind==='original'),receipts=[],durable=[];
 let unknown=0;
 for(const row of samples){
  const {publishedAt,receivedAt}=row.evidence,recordedAt=row.recordedAt;
  if(!timestamp(publishedAt)||!timestamp(receivedAt)||!timestamp(recordedAt)||
    publishedAt>receivedAt||receivedAt>recordedAt){unknown++;continue;}
  receipts.push(receivedAt-publishedAt);durable.push(recordedAt-publishedAt);
 }
 const stats=values=>{values.sort((a,b)=>a-b);return {timedSamples:values.length,
  p50Ms:values.length?values[Math.ceil(values.length*.5)-1]:null,p95Ms:values.length?values[Math.ceil(values.length*.95)-1]:null};};
 return {scope:'visible-original-news-events-only',originalEvents:samples.length,unknownPublicationOrReceipt:unknown,
  publicationToFirstLocalReceipt:stats(receipts),publicationToOriginalJournalRecord:stats(durable),
  policyClassificationCertified:false,externallyTimestampCertified:false,realTimeDetectionCertified:false};
}
function query(root=ROOT,{symbol=null,limit=50,now=Date.now(),holdingSymbols=null}={}){
 if(symbol!==null&&(typeof symbol!=='string'||!/^\d{6}$/.test(symbol))||!Number.isSafeInteger(limit)||limit<1||limit>200)throw Error('INVALID_NEWS_QUERY');
 // Keep current and historical reads on the same verified event-chain projection.
 const {asOf,offset,limit:pageLimit,nextOffset,...result}=queryAt(root,{symbol,limit,asOf:now,now,holdingSymbols});
 return result;
}
// Eastmoney wall-clock strings have China timezone, never host-local timezone.
function sourceTime(v){
 if(v===null||v===undefined||v==='')return null;
 if(timestamp(v))return v;
 if(typeof v!=='string')throw Error('INVALID_SOURCE_TIME');
 let value=v;if(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v))value=v.replace(' ','T')+'+08:00';
 if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?(?:Z|\+08:00)$/.test(value))throw Error('AMBIGUOUS_SOURCE_TIME');
 const t=Date.parse(value);if(!timestamp(t))throw Error('INVALID_SOURCE_TIME');
 const local=new Date(t+(value.endsWith('+08:00')?8*3600000:0)).toISOString();
 if(local.slice(0,19)!==value.slice(0,19))throw Error('INVALID_SOURCE_TIME');
 return t;
}
function providerEventId(code){
 // Never coerce arrays or objects into another event's identifier.
 return typeof code==='string'||Number.isSafeInteger(code)?String(code||''):'';
}
function providerInput(raw,last,{now=Date.now(),includeUnchanged=false}={}){
 if(raw.stockList!=null&&(!Array.isArray(raw.stockList)||raw.stockList.some(s=>typeof s!=='string')))
  throw Error('INVALID_NEWS_SECURITIES');
 const base={schemaVersion:1,source:'eastmoney-fast-news',eventId:providerEventId(raw.code),
  title:raw.title||'',body:raw.summary||'',bodyScope:'provider-summary',url:raw.url||raw.link||null,
  securities:[...new Set((raw.stockList||[]).map(s=>/^[013]\.(\d{6})$/.exec(s)?.[1]).filter(Boolean))].sort(),
  publishedAt:sourceTime(raw.showTime),receivedAt:now,revisedAt:sourceTime(raw.revisedAt),
  kind:raw.retracted===true?'retracted':last?'revised':'original',supersedes:last?.eventHash||null};
 // A first local capture cannot erase an explicitly impossible source revision
 // clock. Preserve the existing first-observed edition format for valid input.
 if(base.revisedAt!==null&&(base.revisedAt>now||
    base.publishedAt!==null&&base.revisedAt<base.publishedAt))
  throw Error('INVALID_OR_FUTURE_SOURCE_TIME');
 if(!last&&base.revisedAt!==null){
  base.firstObservedEditionRevisedAt=base.revisedAt;
  base.revisedAt=null;
 }
 const editionContent=(row,retracted)=>({title:row.title,body:row.body,url:row.url,securities:[...row.securities].sort(),
  publishedAt:row.publishedAt,revisedAt:row.firstObservedEditionRevisedAt??row.revisedAt,retracted});
 const edition=hash(editionContent(base,raw.retracted===true));
 base.sourceRevisionId=edition;
 // Preserve historical editions whose hash predated canonical security order.
 const prior=last?.evidence;
 const equivalent=prior&&hash(editionContent(prior,prior.kind==='retracted'))===
   hash(editionContent({...base,url:safeUrl(base.url)},raw.retracted===true));
 if(!includeUnchanged&&(prior?.sourceRevisionId===edition||equivalent))return null;
 return base;
}
// Reconcile all versions of an ID before any append. A conflicting or invalid
// peer must not allow input order to choose an edition or hide a retraction.
function prepareProviderBatch(raw,events,{now=Date.now()}={}){
 if(!Array.isArray(raw)||raw.length>2000)throw Error('PROVIDER_NEWS_BATCH_LIMIT');
 const index=buildChainIndex(events),groups=new Map();
 const inputs=[],rejectedEventIds=[];let rejected=0;
 for(const row of raw){
  const id=providerEventId(row?.code),k=JSON.stringify(['eastmoney-fast-news',id]);
  const group=groups.get(k)||{id,count:0,invalid:false,normalized:null,row:null,last:index.get(k)?.last};
  groups.set(k,group);group.count++;
  try{
   const input=providerInput(row,group.last,{now,includeUnchanged:true});
   const normalized=normalize(input,{now});
   if(group.normalized&&hash(group.normalized)!==hash(normalized))group.invalid=true;
   else if(!group.normalized){group.normalized=normalized;group.row=row;}
  }catch{group.invalid=true;}
 }
 for(const group of groups.values()){
  try{
   if(group.invalid||!group.normalized)throw Error('CONFLICTING_PROVIDER_BATCH_EVENT');
   const input=providerInput(group.row,group.last,{now});if(!input)continue;
   checkNext(index,normalize(input,{now}));inputs.push(input);
  }catch{rejected+=group.count;rejectedEventIds.push(group.id);}
 }
 return {inputs,rejected,rejectedEventIds};
}
function captureProviderBatch(root=ROOT,raw,{now=Date.now()}={}){
 if(!Array.isArray(raw)||raw.length>2000)throw Error('PROVIDER_NEWS_BATCH_LIMIT');
 const events=readJournal(root,{now});
 const {inputs,rejected,rejectedEventIds}=prepareProviderBatch(raw,events,{now});
 let imported=0;
 for(let offset=0;offset<inputs.length;offset+=200)imported+=appendBatch(root,inputs.slice(offset,offset+200),{now}).results.filter(r=>!r.reused).length;
 return {captured:imported,rejected,rejectedEventIds,...FLAGS};
}
// Explicit history query: validate the full original chain at the actual read
// clock, then select only events recorded at/before the requested cutoff.
// A removed-security revision belongs to the same event, never today's state.
function queryAt(root=ROOT,{symbol=null,limit=50,offset=0,asOf=Date.now(),now=Date.now(),holdingSymbols=null}={}){
 if(symbol!==null&&(typeof symbol!=='string'||!/^\d{6}$/.test(symbol))||!Number.isSafeInteger(limit)||limit<1||limit>200||
    !Number.isSafeInteger(offset)||offset<0||offset>MAX_EVENTS||!timestamp(asOf)||!timestamp(now)||asOf>now)
  throw Error('INVALID_NEWS_HISTORY_QUERY');
 const all=readJournal(root,{now}).filter(e=>e.recordedAt<=asOf);
 // Only reuse keys inside this verified prefix. A later revision can remove
 // a security, so determine the full chain before applying the symbol filter.
 const relevant=new Set(),latest=new Map(),keys=[];
 for(const e of all){
  const k=key(e.evidence);
  keys.push(k);latest.set(k,e.eventHash);
  if(symbol!==null&&e.evidence.securities.includes(symbol))relevant.add(k);
 }
 const rows=[];
 for(const [i,e] of all.entries()){
  const k=keys[i];
  if(symbol!==null&&!relevant.has(k))continue;
  const x=e.evidence,current=latest.get(k)===e.eventHash,associated=symbol===null||x.securities.includes(symbol);
  const unknown=!hasContent(x.title)||!hasContent(x.body)||x.uncertainty.some(s=>s.startsWith('UNKNOWN_')||s.startsWith('MISSING_')||s==='SUMMARY_ONLY');
  const usable=current&&associated&&x.kind!=='retracted'&&!unknown;
  rows.push({...e,current,associated,eligibleForResearchSupport:usable,usableAsResearchSupport:usable,
   supportStatus:!current?'superseded':x.kind==='retracted'?'retracted':!associated?'security-removed':unknown?'unknown':'source-declared-unverified'});
 }
 const current=rows.filter(e=>e.current);
 // Count exact complete texts separately from source statements. This is a
 // conservative display-only grouping, not publisher authentication, a vote,
 // or a claim that differently worded stories are independent.
 const groups=new Map();
 let eligibleStatements=0;
 for(const row of rows){
  row.contentGroup=null;
  if(!row.eligibleForResearchSupport)continue;
  const id=hash([row.evidence.title,row.evidence.bodyHash]);
  groups.set(id,(groups.get(id)||0)+1);
  row.contentGroup={id,statementCount:0,independentSourcesVerified:false};
  eligibleStatements++;
 }
 for(const row of current){
  if(row.contentGroup)row.contentGroup.statementCount=groups.get(row.contentGroup.id);
 }
 const contentCoverage={eligibleStatements,distinctExactTexts:groups.size,
  duplicateStatements:eligibleStatements-groups.size,independentSourcesVerified:false};
 // The private risk reader needs a separate bounded view of held issuers.
 // Resolve revisions first: an older association must not survive removal.
 // Keep the ordinary page, summary, attention and pagination unchanged.
 let holdingWindow;
 if(holdingSymbols!==null){
  if(symbol!==null||offset!==0||!Array.isArray(holdingSymbols)||holdingSymbols.length>MAX_EVENTS||
    Array.from(holdingSymbols).some(code=>typeof code!=='string'||!/^\d{6}$/.test(code)))throw Error('INVALID_HOLDING_NEWS_SCOPE');
  const held=new Set(holdingSymbols);
  const matches=current.filter(row=>row.evidence.securities.some(code=>held.has(code)));
  holdingWindow={total:matches.length,rows:matches.slice(-Math.min(limit,50)).reverse()};
 }
 const selectedRows=rows.slice().reverse().slice(offset,offset+limit);
 for(const row of selectedRows){
  if(row.current&&row.associated&&row.evidence.kind==='original'&&
    row.evidence.source==='cninfo-operator-pdf'&&row.evidence.bodyScope==='pdf-text-layer'){
   row.financialReview=require('./fayo-e3-financial-table').reviewArchivedFinancialReport(row.evidence,{knownAt:row.recordedAt,asOf});
   row.issuerBodyReview=require('../strategy/issuer-event-linkage').reviewArchivedIssuerBody(row);
  }
 }
 // Reconcile explicit forecast references against the same visible archive
 // prefix, including originals beyond this page. It cannot fetch or backfill.
 if(selectedRows.some(row=>row.financialReview?.disclosureReview?.symbol)){
  const chains=require('./fayo-e3-financial-table').linkForecastDisclosures(rows,{asOf});
  for(const row of selectedRows){const review=row.financialReview?.disclosureReview;if(!review)continue;
   if(chains.byEventHash[row.eventHash])review.forecastChain=chains.byEventHash[row.eventHash];
   else if(chains.status==='budget-exceeded')review.forecastChain={status:'budget-exceeded',references:[],knownAt:row.recordedAt,...FLAGS};
  }
 }
 return {schemaVersion:1,mode:'news-evidence-readonly',asOf,total:rows.length,offset,limit,contentCoverage,
   nextOffset:offset+limit<rows.length?offset+limit:null,rows:selectedRows,...(holdingWindow?{holdingWindow}:{}),attention:projectNewsAttention(all,{asOf,symbol}),receiptTiming:summarizeReceiptTiming(rows),
   summary:{totalRevisions:rows.length,currentEvents:current.length,retractedEvents:current.filter(e=>e.supportStatus==='retracted').length,
   eligibleForResearchSupport:eligibleStatements,unknownEvents:current.filter(e=>e.supportStatus==='unknown').length},
   headHash:all.at(-1)?.eventHash||null,readonly:true,...FLAGS};
}

module.exports={ROOT,FLAGS,hash,safePath,safeUrl,normalize,readJournal,appendBatch,query,queryAt,sourceTime,providerInput,captureProviderBatch};
