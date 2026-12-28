'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const Journal=require('../src/core/news-evidence-journal');
const Deep=require('../src/core/deep-research-evidence');
const {projectEventReview}=require('../src/core/event-path-review');
const {newsMarkers}=require('../src/core/research-interaction-workbench');
const symbol='600001';
const original=Date.parse('2026-01-05T15:00:00+08:00');
const corrected=Date.parse('2026-01-06T01:00:00Z');
const received=corrected+5000,recorded=received+2000,asOf=recorded+10000;
function isolated(t,publishedAt=original){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'news-editions-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const raw={schemaVersion:1,source:'publisher-a',kind:'original',supersedes:null,eventId:'notice-a',
  sourceRevisionId:'revision-a',url:'https://example.test/disclosure',title:'政策文件',bodyScope:'declared-body',
  body:'发文机关甲：仅用于隔离验证。',securities:[symbol],publishedAt,revisedAt:null,
  firstObservedEditionRevisedAt:corrected,receivedAt:received};
 const eventHash=Journal.appendBatch(root,[raw],{now:recorded}).results[0].eventHash;
 const row=Journal.readJournal(root,{now:asOf})[0];
 const view=()=>Journal.queryAt(root,{symbol,asOf,now:asOf}).rows;
 return {root,raw,row,eventHash,view};
}

test('EV15 corrected first capture binds the edition date, receipt and archive clocks independently',t=>{
 const {row}=isolated(t);
 const [event]=Deep.extractNewsJournalEvents([row],{asOf});
 assert.equal(event.publishedAt,corrected);
 assert.equal(event.originalPublishedAt,original);
 assert.equal(event.firstKnownAt,received);assert.equal(event.recordedAt,recorded);
 assert.equal(Deep.extractNewsJournalEvents([row],{asOf:recorded-1}).length,0);
 const latest=Deep.buildDeepResearchEvidence({newsJournalRows:[row]},{asOf}).modules[67];
 assert.equal(latest.events[0].publishedAt,corrected);
 assert.equal(latest.events[0].originalPublishedAt,original);
 assert.equal(latest.eventReview.rows[0].originalPublishedAt,original);
 assert.equal(latest.eventReview.rows[0].publishedAt,corrected);
 assert.equal(latest.eventReview.rows[0].receivedAt,received);
});

test('EV15 unknown original publication cannot be supplied by a later known edition',t=>{
 const {row,view}=isolated(t,null);
 const [event]=Deep.extractNewsJournalEvents([row],{asOf});
 assert.equal(event.publishedAt,corrected);assert.equal(event.originalPublishedAt,null);
 const [projected]=projectEventReview({events:[event],journalRows:[row],asOf}).rows;
 assert.equal(projected.originalPublishedAt,null);assert.equal(projected.publishedAt,corrected);
 const [m]=newsMarkers(view(),symbol,asOf);
 assert.equal(m.detail.originalPublishedAt,null);assert.equal(m.detail.revisedAt,corrected);
 assert.equal(m.at,corrected);assert.equal(m.knownAt,recorded);
 assert.equal(m.detail.eligibleForResearchSupport,false);
});

test('EV15 body binding requires the exact edition and an unchanged original date',t=>{
 const {row}=isolated(t);
 const [event]=Deep.extractNewsJournalEvents([row],{asOf});
 const assess=patch=>projectEventReview({events:[{...event,publisherEvidence:{role:'issuing-entity',publisher:'发文机关甲',
   clause:'发文机关甲：仅用于隔离验证'},...patch}],journalRows:[row],asOf}).rows[0].authority.status;
 assert.equal(assess({publishedAt:corrected}),'declared-issuer-document');
 assert.equal(assess({publishedAt:original}),'authority-unknown');
 assert.equal(assess({originalPublishedAt:corrected}),'authority-unknown');
});

test('EV15 stock replay shows the source edition only after the local archive receipt',t=>{
 const {view}=isolated(t),input=view();
 const [m]=newsMarkers(input,symbol,asOf);
 assert.equal(m.at,corrected);assert.equal(m.knownAt,recorded);
 assert.equal(m.detail.originalPublishedAt,original);assert.equal(m.detail.revisedAt,corrected);
 assert.equal(m.detail.receivedAt,received);assert.equal(m.detail.timeBasis,'source-declared');
 assert.match(m.detail.status,/修订/);
 assert.equal(newsMarkers(input,symbol,recorded-1).length,0);
 assert.equal(m.canNotify,false);assert.equal(m.canTrade,false);
});

test('EV15 malformed edition clocks cannot fall back to the original date or support a policy',t=>{
 const {row,view}=isolated(t);
 for(const patch of [{firstObservedEditionRevisedAt:null},{firstObservedEditionRevisedAt:original-1},
  {firstObservedEditionRevisedAt:received+1},{firstObservedEditionRevisedAt:'unknown'},{revisedAt:corrected}]){
  const input={...row,evidence:{...row.evidence,...patch}};
  const events=Deep.extractNewsJournalEvents([input],{asOf});
  assert.equal(Deep.buildEventImpactStudy({events},{asOf}).events.length,0);
  assert.equal(newsMarkers([{...view()[0],...input}],symbol,asOf).length,0);
 }
});

test('EV15 an undated later correction never borrows the first observed edition or original date',t=>{
 const {root,raw,eventHash,view}=isolated(t);
 const {firstObservedEditionRevisedAt,...rest}=raw;
 Journal.appendBatch(root,[{...rest,kind:'revised',sourceRevisionId:'revision-b',supersedes:eventHash,
  receivedAt:asOf,revisedAt:null}],{now:asOf});
 const news=Journal.readJournal(root,{now:asOf}),events=Deep.extractNewsJournalEvents(news,{asOf});
 assert.equal(events[1].publishedAt,null);
 assert.equal(Deep.buildEventImpactStudy({events},{asOf}).events.length,0);
 const marker=newsMarkers(view(),symbol,asOf).find(m=>m.detail.current);
 assert.equal(marker.detail.timeBasis,'archive-receipt');assert.equal(marker.at,asOf);
 assert.equal(marker.detail.eligibleForResearchSupport,false);
});
