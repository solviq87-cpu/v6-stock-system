'use strict';
// Original #1151 consumer. No earlier firstKnownAt injection. Native event windows start after this audit's actual recording.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [repo,local,raw]=process.argv.slice(2).map(x=>path.resolve(x));
const read=p=>JSON.parse(fs.readFileSync(p));
const src=repo+'/V6_BO/src/',input=read(__dirname+'/events.json'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const hashes={};
const load=p=>{hashes[p]=sha(fs.readFileSync(src+p));return require(src+p);};
const {createShortlineQuoteFallback}=load('research/shortline-quote-fallback.js');
const {readResearchCalendar}=load('core/research-calendar-source.js');
const {buildDeepResearchEvidence}=load('core/deep-research-evidence.js');
const j=load('core/news-evidence-journal.js');
(async()=>{
 const b=fs.readFileSync(raw+'/allshare-index.json'),m=read(raw+'/allshare-index.json.meta');
 assert.equal(sha(b),m.sha256);assert.equal(m.sha256,input.receipts['allshare-index'].sha);
 const receivedAt=Date.parse(m.knownAt);
 const query=createShortlineQuoteFallback({clock:()=>receivedAt,request:async url=>{
   assert.equal(url,m.url);return {status:200,url,raw:b};
 }});
 const answer=await query.readIndex({secid:'1.000985',day:'2026-12-25',count:145});
 assert.equal(answer.name,'中证全指',JSON.stringify(answer.attempts));assert.equal(answer.rows.length,145);
 assert.equal(answer.rawHash,m.sha256);assert.equal(answer.receivedAt,receivedAt);
 const bars=read(local+'/event-bars.json'),knownBook=new Map(Object.values(input.receipts).map(r=>[r.sha,Date.parse(r.knownAt)]));
 assert(bars.every(x=>knownBook.get(x.receiptHash)===x.knownAt));
 const archive={bars,market:[{indexEvidence:{name:answer.name,source:answer.src,priceBasis:'unadjusted',receivedAt,rows:answer.rows}}]};
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-event-'));
 try{
  const seen=new Map(),inserted=[];
  for(const e of input.sourceDocs){
   const old=seen.get(e.chain);
   const row={schemaVersion:1,source:'operator-szse-excerpts',kind:old?'revised':'original',
    supersedes:old??null,eventId:e.chain,sourceRevisionId:e.bodySha,url:e.issuer,title:e.title,
    body:'本地核对摘要。'+e.operatorNote,bodyScope:'declared-body',
    publishedAt:e.publishedAt,receivedAt:e.pairKnownAt,revisedAt:e.revisedAt??null,securities:[e.symbol]};
   const record=j.appendBatch(root,[row]).results[0];
   seen.set(e.chain,record.eventHash);
   inserted.push({document:e.id,...record});
  }
  const newsJournalRows=j.readJournal(root);
  const calendar=readResearchCalendar({asOf:Date.now(),symbol:'300756'});
  assert.equal(calendar.status,'available');
  const cut=Date.now();
  function report(asOf){
   const x=buildDeepResearchEvidence({newsJournalRows,eventCalendar:calendar,archive},{asOf}).modules[67];
   const w=x.eventOutcomeWindows;
   assert(!w.canNotify&&!w.canTrade&&!w.causalClaim&&!w.sourceAuthorityVerified);
   return {asOf,selected:x.eventReview.rows.map(r=>({symbol:r.symbol,event:r.event,receivedAt:r.receivedAt})),
    sourceAuthorityVerified:x.eventReview.sourceAuthorityVerified,
    pending:w.pendingWindows,observed:w.observedWindows,unknown:w.unknownWindows,
    starts:[...new Set(w.windows.map(x=>x.startDate))],ends:[...new Set(w.windows.map(x=>x.endDate))],
    reasons:[...new Set(w.windows.map(x=>x.reason))],
    originalReasons:[...new Set(x.archiveDerivation.pending.map(x=>x.reason))],
    thresholds:x.archiveDerivation.policy};
  }
  const historical=report(Date.parse('2026-08-31T15:30:00+08:00'));
  const before=report(newsJournalRows[0].recordedAt-1),now=report(cut);
  assert.equal(historical.selected.length,0);assert.equal(before.selected.length,0);
  assert.equal(now.selected.length,5);assert.equal(now.observed,0);assert.equal(now.pending,20);
  assert.equal(now.selected.find(r=>r.symbol==='300756').event.revision,7);
  assert.deepEqual(now.starts,['2026-12-28']);
  console.log(JSON.stringify({codeHashes:hashes,stockBars:bars.length,stockBarsSha:sha(fs.readFileSync(local+'/event-bars.json')),
   calendarMetadataSha:calendar.metadata.sha256,index:{rows:answer.rows.length,name:answer.name,src:answer.src,sha256:answer.rawHash,receivedAt},
   inserted,historical,before,now,interpretation:'No recovery of an August FAYO receipt. Original consumer selects five current statements after seven editions. Publication windows in event-prices.csv remain separate retrospective observations.'},null,2));
 }finally{fs.rmSync(root,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
