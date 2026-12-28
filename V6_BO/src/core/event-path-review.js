'use strict';
const {newsEditionTime}=require('./news-edition-time');
// Projection of the existing research journal's selected events/relations.
// No publisher certification, source fetch, order or notification authority.
const {createHash}=require('node:crypto');
const Journal=require('./news-evidence-journal');
const {industryReview,catalystReview,textBaseline}=require('./industry-catalyst-review');
const time=x=>Number.isSafeInteger(x)&&x>=946684800000&&x<4102444800000;
const str=(x,n=2000)=>typeof x==='string'&&x.trim().length>0&&x.length<=n;
const code=x=>typeof x==='string'&&/^\d{6}$/.test(x);
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const href=x=>{try{const u=new URL(x);return ['https:','http:'].includes(u.protocol)&&!u.username&&!u.password;}catch{return false;}};
const excluded=x=>['synthetic','fixture','simulated','mock','retracted'].some(k=>x?.[k]===true)||['test','demo','synthetic'].includes(x?.sampleSet)||/(?:^|[-_:/\.\s])(?:mock|synthetic|fixture|test|demo|simulated)(?:$|[-_:/\.\s])/i.test(String(x?.source||''));
const proof=(r,at)=>r&&!excluded(r)&&str(r.id,180)&&str(r.source,160)&&Number.isSafeInteger(r.revision)&&r.revision>0&&[r.publishedAt,r.firstKnownAt,r.recordedAt].every(time)&&r.publishedAt<=r.firstKnownAt&&r.firstKnownAt<=r.recordedAt&&r.recordedAt<=at&&(href(r.sourceUrl)||str(r.evidenceId,256));
const ref=r=>({id:r.id,source:r.source,revision:r.revision,evidenceId:r.evidenceId??null,recordedAt:r.recordedAt});
const excerpt=(body,value)=>str(body,50000)&&str(value,1000)&&body.includes(value);
const full=r=>r.bodyScope==='declared-body'&&href(r.sourceUrl)&&str(r.body,50000);
const sameIdentity=r=>JSON.stringify([r.source,r.id]);
const visibleIdentityCounts=(rows,at)=>{const counts=new Map();for(const r of rows){if(!r||!str(r.source,160)||!str(r.id,180)||!time(r.recordedAt)||r.recordedAt>at)continue;const key=sameIdentity(r);counts.set(key,(counts.get(key)||0)+1);}return counts;};
// Imported text remains a declaration. A raw journal entry may only be used
// when its actual archive reference and security association match the event.
function eventText(e,archive){
 const row=archive.get(e.evidenceId),x=row?.evidence,edition=newsEditionTime(x,row?.recordedAt);
 if(x&&e.id===x.eventId+'|'+e.symbol&&row.sequence===e.revision&&row.recordedAt===e.recordedAt&&x.source===e.source&&x.kind!=='retracted'&&x.securities?.includes(e.symbol)&&x.url===e.sourceUrl&&x.title===e.title&&x.receivedAt===e.firstKnownAt&&
    edition?.editionAt===e.publishedAt&&(!Object.hasOwn(e,'originalPublishedAt')||e.originalPublishedAt===edition.originalAt)){
  return {...e,body:x.body,bodyScope:x.bodyScope,originalPublishedAt:edition.originalAt};
 }
 // An explicit archive hash must resolve to the exact journal event, not
 // authorize fallback to the caller's declared full body on mismatch.
 if(typeof e.evidenceId==='string'&&/^[a-f0-9]{64}$/.test(e.evidenceId))return {...e,body:null,bodyScope:'archive-unresolved'};
 return e;
}
function pathsFor(e,relations,{entity,product,region}={}){
 if(!code(e.symbol)||!str(entity,180))return [];
 return relations.filter(r=>proof(r,e.recordedAt)&&str(r.from,180)&&str(r.to,180)&&r.from!==r.to&&str(r.relation,80)&&r.relationClass==='business'&&r.bodyScope==='declared-body'&&href(r.sourceUrl)&&time(r.validFrom)&&r.validFrom<=e.recordedAt&&(r.validUntil==null||time(r.validUntil)&&r.validUntil>e.recordedAt)&&
  (r.from===e.symbol&&r.to===entity||r.to===e.symbol&&r.from===entity)&&
  (product===undefined||r.productId===product)&&(region===undefined||r.marketRegion===region)&&excerpt(r.documentText,r.businessClause))
  .slice(0,20).map(r=>({entity,productId:r.productId??null,marketRegion:r.marketRegion??null,businessClause:r.businessClause,evidence:ref(r)}));
}
function policyPath(e,relations){
 const p=e.policyApplicability,base={status:'unknown',reason:'policy-clause-or-business-document-missing',paths:[],impactDirection:null,benefitAmount:null};
 if(!full(e)||!p||!str(p.productId,180)||!str(p.entityId,180)||!excerpt(e.body,p.clause))return base;
 const paths=pathsFor(e,relations,{entity:p.entityId,product:p.productId});
 return {...base,status:paths.length?'declared-path-review':'unknown',reason:paths.length?null:base.reason,policyClause:p.clause,productId:p.productId,paths};
}
function explicitInstant(value,expected){
 if(typeof value!=='string')return false;
 const m=/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.\d{3})?(Z|([+-])(\d{2}):(\d{2}))$/.exec(value);
 if(!m||+m[2]>23||+m[3]>59||+m[4]>59||m[6]&&(+m[7]>23||+m[8]>59))return false;
 const t=Date.parse(m[1]+'T00:00:00Z');return Number.isFinite(t)&&new Date(t).toISOString().slice(0,10)===m[1]&&Date.parse(value)===expected;
}
function overseasPath(e,relations){
 const p=e.overseasEvent,base={status:'unknown',sourceTime:null,region:null,domesticExposure:null,paths:[],impactDirection:null,exposureAmount:null};
 // Explicit offset (including Z) is required; no host-timezone inference.
 if(!p||!str(p.region,120)||p.region==='CN'||!explicitInstant(p.publishedAtIso,e.publishedAt)||!full(e))return base;
 const paths=pathsFor(e,relations,{entity:p.entityId,region:p.region});
 return {...base,status:paths.length?'declared-path-review':'public-time-only',sourceTime:p.publishedAtIso,region:p.region,domesticExposure:paths.length?'declared-business-path':null,paths};
}
function issuerClue(e){
 const p=e.publisherEvidence;
 return full(e)&&p?.role==='issuing-entity'&&str(p.publisher,180)&&excerpt(e.body,p.clause)&&p.clause.includes(p.publisher)?{status:'declared-issuer-document',publisher:p.publisher,independentlyVerified:false}:{status:'authority-unknown',publisher:null,independentlyVerified:false};
}
function fundContext(e,authority){
 const f=e.fundActivity,base={status:'unknown',plan:null,executionDisclosure:null,executionRecord:null,buyerIdentity:null,amount:null,netSubscriptions:null,mechanisms:['arbitrage','passive-rebalance','hedging','directional-buying','stabilization'].map(kind=>({kind,status:'unknown'}))};
 if(!f||!full(e))return base;
 // A literal plan and a literal execution statement are separate declarations;
 // even an issuer statement is not a verified trade receipt.
 const plan=excerpt(e.body,f.planClause)?{clause:f.planClause,evidence:ref(e)}:null;
 const execute=authority.status==='declared-issuer-document'&&f.executionStatus==='reported-executed'&&excerpt(e.body,f.executionClause)&&f.executionClause!==f.planClause&&time(f.executionAt)&&f.executionAt<=e.publishedAt?{clause:f.executionClause,executionAt:f.executionAt,evidence:ref(e),independentlyVerified:false}:null;
 const mechanisms=base.mechanisms.map(m=>{const text=Array.isArray(f.mechanisms)?f.mechanisms.find(x=>x?.kind===m.kind&&excerpt(e.body,x.clause)):null;return text?{kind:m.kind,status:'declared-text-clue',clause:text.clause}:m;});
 return {...base,status:execute?'declared-execution-statement':plan?'declared-plan':'review-only',plan,executionDisclosure:execute,mechanisms};
}
function projectEventReview({events=[],relations=[],journalRows=[],account,asOf}={}){
 const empty={mode:'event-path-review-v1',status:'unknown',asOf,rows:[],reviewOrder:[],holdingsStatus:'unknown',sourceAuthorityVerified:false,notificationQueueVerified:false,canTrade:false,canNotify:false};
 if(!time(asOf)||!Array.isArray(events)||!Array.isArray(relations)||!Array.isArray(journalRows)||events.length>10000||relations.length>2000||journalRows.length>10000)return empty;
 // The existing versions() reader is authoritative for selected versions.
 // Defensively reject duplicate identities instead of choosing input order.
 const counts=visibleIdentityCounts(events,asOf),relationCounts=visibleIdentityCounts(relations,asOf);
 const uniqueRelations=relations.filter(r=>r&&relationCounts.get(sameIdentity(r))===1);
 const uniqueEvents=events.filter(e=>e&&counts.get(sameIdentity(e))===1);
 const held=account&&['observed-account','incomplete-valuation'].includes(account.status)&&time(account.sourceAt)&&account.sourceAt<=asOf&&asOf-account.sourceAt<=15000&&Array.isArray(account.positions)&&account.positions.length<=1000&&Array.from(account.positions).every(p=>p&&code(p.symbol)&&Number.isSafeInteger(p.shares)&&p.shares>0)&&new Set(account.positions.map(p=>p.symbol)).size===account.positions.length?new Set(account.positions.map(p=>p.symbol)):null;
 const eligible=events.filter(e=>proof(e,asOf)&&(code(e.symbol)||e.symbol==null&&(e.overseasEvent||e.policyApplicability||e.fundActivity))&&counts.get(sameIdentity(e))===1).sort((a,b)=>Number(held?.has(b.symbol)===true)-Number(held?.has(a.symbol)===true)||b.recordedAt-a.recordedAt||a.source.localeCompare(b.source)||a.id.localeCompare(b.id));
 const wanted=new Set(eligible.slice(0,100).map(e=>e.evidenceId).filter(x=>typeof x==='string'&&/^[a-f0-9]{64}$/.test(x)));
 const archive=new Map();
 for(const row of journalRows){
  if(!row||!wanted.has(row.eventHash)||!time(row.recordedAt)||row.recordedAt>asOf||!row.evidence)continue;
  const {eventHash,...payload}=row;
  if(Journal.hash(payload)===eventHash)archive.set(eventHash,row);
 }
 const rows=[],groups=new Map();
 for(const raw of eligible.slice(0,100)){
  const e=eventText(raw,archive),authority=issuerClue(e),holdingRelated=held&&code(e.symbol)?held.has(e.symbol):null;
  const group=['declared-body','provider-summary'].includes(e.bodyScope)&&str(e.title,1000)&&str(e.body,50000)?hash([e.bodyScope,e.title,e.body]):hash([e.source,e.id,e.revision]);
  const row={event:ref(e),symbol:e.symbol??null,originalPublishedAt:Object.hasOwn(e,'originalPublishedAt')?e.originalPublishedAt:e.publishedAt,publishedAt:e.publishedAt,receivedAt:e.firstKnownAt,holdingRelated,authority,policy:policyPath(e,uniqueRelations),overseas:overseasPath(e,uniqueRelations),fund:fundContext(e,authority),industry:industryReview(e,uniqueRelations),catalyst:catalystReview(e,uniqueEvents),textBaseline:textBaseline(e),group};
  rows.push(row);
  const g=groups.get(group)||{group,refs:[],symbols:new Set(),holdingRelated:null,authorityClue:false,latestRecordedAt:0};
  g.refs.push(row.event);if(code(row.symbol))g.symbols.add(row.symbol);if(holdingRelated===true)g.holdingRelated=true;else if(holdingRelated===false&&g.holdingRelated===null)g.holdingRelated=false;if(authority.status==='declared-issuer-document')g.authorityClue=true;g.latestRecordedAt=Math.max(g.latestRecordedAt,e.recordedAt);groups.set(group,g);
 }
 const reviewOrder=[...groups.values()].map(g=>({...g,symbols:[...g.symbols].sort(),sourceAuthorityVerified:false})).sort((a,b)=>Number(b.holdingRelated===true)-Number(a.holdingRelated===true)||Number(b.authorityClue)-Number(a.authorityClue)||b.latestRecordedAt-a.latestRecordedAt||a.group.localeCompare(b.group));
 return {...empty,status:rows.length?'declared-review':'unknown',holdingsStatus:held?'current-account-association':'unknown',rows,reviewOrder,eligibleEvents:eligible.length,truncatedEvents:Math.max(0,eligible.length-100)};
}
module.exports={projectEventReview};

// DTL 23.a consumer, wired into buildDeepResearchEvidence: same-window
// outcome projection over the original event review rows, driven by the
// derived archive outcomes and the authorized trading calendar. A window
// is observed only when the horizon has actually matured on that
// calendar (start = first session open after receipt, end = horizon
// session close, outcomeKnownAt >= end close and <= asOf), prices
// recompute the reported returns, and benchmark shares window/basis.
// Immature windows stay pending, invalid ones unknown; no causal impact,
// direction or amount is claimed for policy/announcement/shock.
function projectEventOutcomeWindows({review=null,outcomes=[],calendar=[],expectedHorizons=null,asOf}={}){
 const rows=Array.isArray(review?.rows)?review.rows:[];
 const base={mode:'dtl-event-outcome-windows',originalConditions:['23.a'],asOf,
  causalClaim:false,impactDirection:null,impactAmount:null,
  canTrade:false,canNotify:false,sourceAuthorityVerified:false};
 const validDay=x=>typeof x==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(x)
  &&Number.isFinite(Date.parse(x+'T00:00:00Z'))
  &&new Date(Date.parse(x+'T00:00:00Z')).toISOString().slice(0,10)===x;
 const cal=Array.isArray(calendar)?calendar:[];
 const calValid=cal.length<=5000&&cal.every(validDay)
  &&cal.every((d,i)=>i===0||d>cal[i-1]);
 const horizons=Array.isArray(expectedHorizons)&&expectedHorizons.length
  ?[...new Set(expectedHorizons.filter(h=>Number.isSafeInteger(h)&&h>=1&&h<=250))].sort((a,b)=>a-b)
  :[...new Set((Array.isArray(outcomes)?outcomes:[])
     .map(o=>o?.horizonDays).filter(h=>Number.isSafeInteger(h)&&h>=1&&h<=250))].sort((a,b)=>a-b);
 if(!time(asOf)||!Array.isArray(outcomes)||outcomes.length>10000||rows.length>10000||!calValid)
  return {...base,status:'invalid',reason:'input-over-budget-calendar-or-asof-invalid',
   denominator:0,windows:[],nextAction:'provide-authorized-trading-calendar-and-outcomes'};
 const keyOf=(source,id,revision,symbol,horizon,priceSource)=>
  JSON.stringify([source,id,revision,symbol??null,horizon,priceSource??null]);
 const byKey=new Map(),dup=new Set();
 for(const o of outcomes){if(!o||typeof o!=='object')continue;
  const k=keyOf(o.source,o.id,o.revision,o.symbol,o.horizonDays,o.priceSource);
  if(byKey.has(k))dup.add(k);else byKey.set(k,o);}
 const fin=x=>typeof x==='number'&&Number.isFinite(x)&&x>=-100&&x<=1000;
 const price=x=>typeof x==='number'&&Number.isFinite(x)&&x>0;
 const pct=(a,b)=>100*(b/a-1);
 const closeOf=d=>Date.parse(d+'T15:00:00+08:00'),openOf=d=>Date.parse(d+'T09:30:00+08:00');
 const windows=[];
 for(const row of rows){
  const e=row?.event||{};
  for(const horizon of horizons.length?horizons:[null]){
   const unknown={event:e,symbol:row?.symbol??null,status:'unknown',horizonDays:horizon,
    startDate:null,endDate:null,preReturnPct:null,postReturnPct:null,
    benchmarkPostPct:null,excessPostPct:null};
   // Calendar-derived maturity, independent of any caller claim.
   const startIdx=time(row?.receivedAt)?cal.findIndex(d=>openOf(d)>row.receivedAt):-1;
   const startDate=startIdx>=0?cal[startIdx]:null;
   const endDate=startIdx>=0&&horizon?cal[startIdx+horizon-1]??null:null;
   const mature=endDate!=null&&closeOf(endDate)<=asOf;
   // Match any price source for this event/horizon; duplicates of the
   // exact identity (incl. price source) invalidate that window.
   const matches=[...byKey.entries()].filter(([k])=>{
    const [source,id,revision,symbol,h]=JSON.parse(k);
    return source===e.source&&id===e.id&&revision===e.revision
     &&symbol===(row?.symbol??null)&&h===horizon;});
   if(matches.some(([k])=>dup.has(k))){
    windows.push({...unknown,startDate,endDate,reason:'duplicate-outcome-identity'});continue;}
   if(!matches.length){
    windows.push({...unknown,startDate,endDate,
     status:mature?'unknown':'pending',
     reason:mature?'outcome-missing':'window-not-mature'});continue;}
   if(matches.length>1){
    windows.push({...unknown,startDate,endDate,reason:'multiple-price-sources-unresolved'});continue;}
   const o=matches[0][1];
   const invalid=reason=>windows.push({...unknown,startDate,endDate,reason});
   if(!str(e.source,160)||!str(e.id,180)||!Number.isSafeInteger(e.revision)||e.revision<1
      ||!code(row?.symbol)||row?.retracted===true||!time(row.receivedAt)||row.receivedAt>asOf)
    {invalid('event-identity-or-receipt-invalid');continue;}
   if(!mature){windows.push({...unknown,startDate,endDate,status:'pending',
     reason:'window-not-mature'});continue;}
   if(o.startDate!==startDate||o.endDate!==endDate
      ||!time(o.outcomeKnownAt)||o.outcomeKnownAt<closeOf(endDate)||o.outcomeKnownAt>asOf
      ||!str(o.priceBasis,80)||!str(o.priceSource,160)
      ||!/^[a-f0-9]{64}$/.test(o.receiptHash||'')
      ||!price(o.startPrice)||!price(o.endPrice)||!fin(o.postReturnPct)
      ||Math.abs(o.postReturnPct-pct(o.startPrice,o.endPrice))>1e-6)
    {invalid('outcome-window-maturity-or-price-evidence-invalid');continue;}
   let benchmarkPostPct=null;
   if(o.benchmark!=null){
    const b=o.benchmark;
    if(!str(b.symbol,80)||!str(b.source,160)||b.startDate!==startDate||b.endDate!==endDate
       ||b.priceBasis!==o.priceBasis||!price(b.startPrice)||!price(b.endPrice)
       ||!fin(o.benchmarkPostPct)
       ||Math.abs(o.benchmarkPostPct-pct(b.startPrice,b.endPrice))>1e-6
       ||!time(b.knownAt)||b.knownAt<closeOf(endDate)||b.knownAt>asOf)
     {invalid('benchmark-window-or-basis-mismatch');continue;}
    benchmarkPostPct=o.benchmarkPostPct;}
   let preReturnPct=null;
   if(o.preReturnPct!=null){
    const pre=o.preWindow;
    if(!pre||!validDay(pre.startDate)||!validDay(pre.endDate)
       ||pre.endDate>=startDate||!price(pre.startPrice)||!price(pre.endPrice)
       ||!fin(o.preReturnPct)
       ||Math.abs(o.preReturnPct-pct(pre.startPrice,pre.endPrice))>1e-6
       ||!time(pre.knownAt)||pre.knownAt>row.receivedAt)
     {invalid('pre-window-future-leakage-or-evidence-invalid');continue;}
    preReturnPct=o.preReturnPct;}
   windows.push({...unknown,status:'observed',startDate,endDate,
    priceBasis:o.priceBasis,priceSource:o.priceSource,receiptHash:o.receiptHash,
    preReturnPct,postReturnPct:o.postReturnPct,benchmarkPostPct,
    excessPostPct:benchmarkPostPct==null?null:o.postReturnPct-benchmarkPostPct,
    outcomeKnownAt:o.outcomeKnownAt});
  }}
 const observed=windows.filter(w=>w.status==='observed').length;
 const pending=windows.filter(w=>w.status==='pending').length;
 return {...base,status:observed?'descriptive-only':pending?'pending':'unknown',
  denominator:windows.length,observedWindows:observed,pendingWindows:pending,
  unknownWindows:windows.length-observed-pending,windows,
  nextAction:pending?'await-event-window-maturity-and-archive-outcomes'
   :observed?'review-event-windows-descriptively-no-causal-claim'
   :'obtain-legal-event-archive-calendar-and-price-evidence',
  limitations:['仅合法历史资料支持的事件行进入原review；本层不认证来源权威',
   '同窗后效为描述性对照，不证明政策/公告/外围冲击的因果影响']};
}
module.exports.projectEventOutcomeWindows=projectEventOutcomeWindows;
