'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createHash}=require('node:crypto');
const {projectValidatedRows,projectEventDelta}=require('../src/core/fayo-e3-event-clues');
const sha=x=>createHash('sha256').update(x).digest('hex');
const asOf=Date.parse('2026-11-30T18:00:00+08:00');
let serial=0;
function row(body,extra={},recordedAt=asOf-100){
 const e={source:'publisher-a',eventId:'event-1',sourceRevisionId:'v1',kind:'original',bodyScope:'declared-body',url:'https://example.org/a',title:'公告',securities:['000001'],publishedAt:asOf-5000,receivedAt:asOf-1000,body,bodyHash:sha(body),...extra};
 return {eventHash:sha(String(++serial)),recordedAt,evidence:e};
}
const project=(rows,opts={})=>projectValidatedRows(rows,{asOf,symbol:'000001',...opts});
test('extract full clauses and preserve uncertainty, not headline direction',()=>{
 const body='公司尚未签署重大合同。拟实施现金分红；媒体报道称存在股权冻结。';
 const r=project([row(body)]),c=r.documents[0].clues;
 assert.deepEqual(c.map(x=>x.stage),['denial-or-negation-clue','proposal-or-forecast-clue','reported-clue']);
 for(const x of c){assert.equal(body.slice(x.location.start,x.location.end),x.location.excerpt);assert.equal(x.claimVerified,false);assert.equal(x.canNotify,false);}
 assert.equal(r.independentSources,null);
});
test('all major finance and risk categories produce only text clues',()=>{
 const b='业绩预告；业绩快报；会计差错；资产总计；股东人数；现金分红；股份回购；增持；质押；解禁；股权冻结；机构调研；传闻；本办法；国内生产总值；产业链；订单；监管问询；立案调查；行政处罚；重大诉讼；债务违约；终止上市；保留意见；停产。';
 assert.equal(new Set(project([row(b)]).documents[0].clues.flatMap(c=>c.categories)).size,25);
});
test('same exact body across different publishers and URLs is a single document',()=>{
 const b='公司披露订单。',r=project([row(b),row(b,{source:'publisher-b',eventId:'b',url:'https://example.net/b'})]);
 assert.equal(r.documents.length,1);assert.equal(r.documents[0].sourceAliases.length,2);assert.equal(r.documents[0].duplicateDocuments,1);
});
test('conflicting content at same URL blocks all exact aliases',()=>{
 const r=project([row('披露订单。'),row('取消订单。',{source:'publisher-b'}),row('披露订单。',{source:'publisher-c',url:'https://example.net/c'})]);
 assert.equal(r.documents.length,0);assert.equal(r.gaps.conflictingDocument,1);
});
test('retraction visible only after its own cutoff; copies cannot resurrect',()=>{
 const original=row('披露订单。'),alias=row('披露订单。',{source:'publisher-b',url:'https://example.net/b'}),retracted=row('',{kind:'retracted',sourceRevisionId:'v2',receivedAt:asOf},asOf);
 assert.equal(project([original,alias,retracted],{asOf:asOf-1}).documents.length,1);
 assert.equal(project([original,alias,retracted]).documents.length,0);
});
test('corrected body removes old aliases, but retains current corrected edition',()=>{
 const r=project([row('披露订单。'),row('披露订单。',{source:'publisher-b',url:'https://example.net/b'}),row('取消订单。',{kind:'revised',sourceRevisionId:'v2',revisedAt:asOf-1000})]);
 assert.equal(r.documents.length,1);assert.equal(r.documents[0].clues[0].stage,'denial-or-negation-clue');
});
test('association removed by latest revision blocks earlier copies',()=>{
 assert.equal(project([row('披露订单。'),row('披露订单。',{kind:'revised',securities:['000002'],sourceRevisionId:'v2',revisedAt:asOf-1000})]).documents.length,0);
});
test('summary, missing timestamp, tampered body and test source are ineligible',()=>{
 for(const extra of [{bodyScope:'provider-summary'},{publishedAt:null},{bodyHash:'a'.repeat(64)},{source:'test-source'}])assert.equal(project([row('披露订单。',extra)]).documents.length,0);
});
test('local counter search retains negation but never claims exhaustive search',()=>{
 const r=project([row('尚未发生债务违约。公司拟回购股份。')],{query:'债务违约'});
 assert.equal(r.documents[0].clues.length,1);assert.equal(r.counterSearchStatus,'local-archive-only');assert.equal(r.absenceClaim,null);
 assert.equal(project([],{query:'违约'}).coverage.complete,false);
});
test('future edition cannot change earlier results or gaps',()=>{
 const a=row('披露订单。'),b=row('取消订单。',{kind:'revised',sourceRevisionId:'v2',receivedAt:asOf+1,revisedAt:asOf+1},asOf+1);
 assert.deepEqual(project([a,b]),project([a]));
});
test('long sentence remains omitted rather than truncating context',()=>{
 const r=project([row('订单'+'字'.repeat(1100)+'尚未确认。')]);assert.equal(r.documents[0].clues.length,0);assert.equal(r.documents[0].omittedClues,1);
});
test('output limit and invalid scope explicit',()=>{
 const r=project([row('订单甲。'),row('订单乙。',{source:'publisher-b',url:'https://example.net/b'})],{limit:1});assert.equal(r.coverage.qualifiedDocuments,2);assert.equal(r.coverage.truncated,true);assert.throws(()=>project([],{symbol:'平安'}));
});

const delta=rows=>projectEventDelta(rows,{symbol:'000001',previousAsOf:asOf-1,asOf});
test('incremental revision identifies replacement and leaves history immutable',()=>{const a=row('披露订单。'),b=row('取消订单。',{kind:'revised',sourceRevisionId:'v2',receivedAt:asOf,revisedAt:asOf},asOf),r=delta([a,b]);assert.equal(r.changes[0].kind,'edition-replaced-review');assert.equal(r.changes[0].before.eventHash,a.eventHash);assert.equal(r.changes[0].after.eventHash,b.eventHash);assert.equal(r.reanalysisRequired,true);assert.equal(r.notificationSent,false);assert.equal(r.originalConclusionPreserved,true);});
test('retraction requires review but is not a factual reversal',()=>{const a=row('披露订单。'),b=row('',{kind:'retracted',sourceRevisionId:'v2',receivedAt:asOf},asOf);const r=delta([a,b]);assert.equal(r.changes[0].kind,'previous-support-no-longer-qualified');assert.equal(r.changes[0].after,null);assert.equal(r.claimVerified,false);});
test('exact reprint alone does not create an incremental event',()=>{const a=row('披露订单。'),b=row('披露订单。',{source:'publisher-b',url:'https://example.net/b',receivedAt:asOf},asOf);assert.equal(delta([a,b]).reanalysisRequired,false);});
test('incremental comparison never reports absence from a truncated window',()=>{const rows=Array.from({length:201},(_,i)=>row('披露订单'+i+'。',{eventId:'id-'+i,url:'https://example.org/'+i}));const r=delta(rows);assert.equal(r.status,'projection-incomplete');assert.equal(r.reanalysisRequired,null);assert.equal(r.changes.length,0);});
