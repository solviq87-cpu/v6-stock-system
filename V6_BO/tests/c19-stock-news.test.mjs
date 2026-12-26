import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import journal from '../src/core/news-evidence-journal.js';
import {digest,extendNews,sameArchiveDay,stockArchive} from '../public/nova/c19-digest.mjs';

// Isolated journal records only. Use a fixed China calendar boundary regardless of host timezone.
const at=Date.parse('2025-12-31T15:59:59.000Z');
const stock={code:'003025',raw:{exchange:'SZ',code:'003025'}};
function fixture(t){
 const dir=mkdtempSync(join(tmpdir(),'c19-stock-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const root=join(dir,'archive');
 const append=(eventId,securities,now=at,change={})=>journal.appendBatch(root,[{
  schemaVersion:1,source:'fixture-source',eventId,sourceRevisionId:'v1',kind:'original',
  supersedes:null,url:'https://example.test/untrusted',title:'003025 · 隔离验证',body:'隔离验证摘要',
  bodyScope:'provider-summary',securities,publishedAt:null,receivedAt:now,revisedAt:null,...change
 }],{now}).results[0];
 const read=(asOf=at,offset=0,limit=50)=>journal.queryAt(root,{asOf,offset,limit,now:at+1000});
 return {append,read};
}
test('C19 current-stock association uses the recorded code, never title text, suffix or index identity',t=>{
 const {append,read}=fixture(t);
 append('selected',['003025'],at,{title:'隔离验证 · 减持'});
 append('other',['000001']);append('unlinked',[]);
 const page=digest(read());
 const lookup=(st,code=st.code)=>stockArchive(page,st,code,at);
 const archive=lookup(stock);
 assert.deepEqual(archive.rows.map(x=>x.id),['selected']);
 assert.equal(archive.important,1);
 assert.equal(archive.rows[0].url,null);
 assert.equal(archive.rows[0].publishedAt,null);
 assert.equal(lookup(stock,'000001'),null);
 assert.equal(lookup({code:'000001',raw:{type:'index'}}),null);
 assert.equal(lookup({code:'000001',raw:{exchange:'SH'}}),null);
 assert.equal(lookup({code:'000001',raw:{exchange:'SZ'}}).rows[0].id,'other');
 for(const change of [{binding:{day:'2025-12-31'}},{historicalOnly:true},{isETF:true},
  {raw:{symbol:'sh003025'}},{raw:{code:'000001'}},{code:3025},{code:'3025'},{code:'sz003025'},
  {currentQuote:{code:'600000'}}]){
  assert.equal(lookup({...stock,...change}),null);
 }
 assert.deepEqual(lookup({code:'600000'}).rows,[]);
});
test('C19 same Beijing day applies to the archive cut, never backdating newly received evidence',t=>{
 const {append,read}=fixture(t);
 append('overnight',['003025']);
 const page=digest(read());
 assert.equal(stockArchive(page,stock,stock.code,at-1),null);
 assert.equal(sameArchiveDay(page,at+999),true);
 assert.equal(sameArchiveDay(page,at+1000),false);
 assert.equal(stockArchive(page,stock,stock.code,at+1000),null);
 assert.equal(digest(read(),at-1),null);
 assert.equal(digest(read(at-1)).items.length,0);
 const fresh=digest(read(at+1000));
 const archive=stockArchive(fresh,stock,stock.code,at+1000);
 assert.equal(archive.rows[0].date,'2025-12-31');
 assert.match(archive.cut,/2026-01-01 00:00:00/);
});
test('C19 follows the frozen page chain and the effective revision, without resurrecting removed securities',t=>{
 const {append,read}=fixture(t);
 const original=append('event',['003025']);
 append('other',['000001']);
 const prior=digest(read(at,0,1));
 assert.deepEqual(stockArchive(prior,stock,stock.code,at).rows,[]);
 assert.equal(prior.loaded,1);
 assert.equal(prior.total,2);
 append('event',[],at+1,{kind:'revised',sourceRevisionId:'v2',supersedes:original.eventHash,revisedAt:at+1});
 assert.equal(extendNews(prior,read(at+1,1,1)),false);
 assert.equal(extendNews(prior,read(at,1,1)),true);
 assert.equal(stockArchive(prior,stock,stock.code,at).rows.length,1);
 assert.deepEqual(stockArchive(digest(read(at+1)),stock,stock.code,at+1).rows,[]);
});
test('C19 rejects malformed securities, permission drift and invalid publication clocks',t=>{
 const {append,read}=fixture(t);
 append('event',['003025']);
 for(const invalid of [['003025','003025'],['003025',3025],null,'003025']){
  const page=read();page.rows[0].evidence.securities=invalid;
  assert.equal(digest(page),null);
 }
 for(const flag of ['canNotify','canTrade','canTrain']){
  const page=read();page.rows[0][flag]=true;
  assert.equal(digest(page),null);
  assert.equal(digest({...read(),[flag]:true}),null);
 }
 const late=read();late.rows[0].evidence.publishedAt=at+1;
 assert.equal(digest(late),null);
 assert.equal(digest({ok:false,result:read()}),null);
});
test('A reused list row cannot override an index or historical analysis receipt',t=>{
 const {append,read}=fixture(t);
 append('record',['000001']);
 const page=digest(read()),s={code:'000001',raw:{exchange:'SZ'}};
 for(const mismatch of [{exchange:'SH'},{type:'index'},{historyStatus:'unverified'},{historicalOnly:true},{code:'003025'}])
  assert.equal(stockArchive(page,s,s.code,at,[mismatch]),null);
 assert.equal(stockArchive(page,s,s.code,at,[{code:'000001',exchange:'SZ'}]).rows.length,1);
});
test('Show the most recent eligible bounded provider attempt, never a later successful request',async t=>{
 const {read}=fixture(t);
 const {default:coverage}=await import('../src/core/news-retrieval-coverage.js');
 const tracker=coverage.createTracker({now:()=>at+1000});
 const request={column:101,pageSize:100,context:{operationMode:'refresh-latest',pageOrdinal:0}};
 assert.equal(tracker.record({...request,requestedAt:at-2,finishedAt:at-1,error:{code:'MARKET_RESTRICTED',status:429}}),true);
 assert.equal(tracker.record({...request,requestedAt:at,finishedAt:at+1,result:{data:{fastNewsList:[]}}}),true);
 const reply=read(),retrievalCoverage=tracker.project({asOf:at,now:at+1000});
 assert.match(digest({...reply,retrievalCoverage}).retrieval,/来源限制访问/);
 assert.match(digest(reply).retrieval,/未取得/);
 retrievalCoverage.asOf++;
 assert.match(digest({...reply,retrievalCoverage}).retrieval,/未取得/);
});
