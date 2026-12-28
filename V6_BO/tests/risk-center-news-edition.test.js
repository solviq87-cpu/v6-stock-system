'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {readResearchRiskCenter:read}=require('../src/core/research-risk-center');
const journal=require('../src/core/news-evidence-journal');
const now=Date.parse('2026-11-23T10:30:00+08:00');
function article(t,original=now-60000){
 const newsRoot=fs.mkdtempSync(path.join(os.tmpdir(),'risk-news-edition-'));
 t.after(()=>fs.rmSync(newsRoot,{recursive:true,force:true}));
 const input={schemaVersion:1,source:'disclosed-feed',eventId:'event-a',sourceRevisionId:'corrected-edition',
  kind:'original',supersedes:null,url:'https://example.test/disclosure',title:'隔离公告样本',body:'原文修订样本',
  bodyScope:'declared-body',securities:['600001'],publishedAt:original,revisedAt:null,
  firstObservedEditionRevisedAt:now-30000,receivedAt:now-15000};
 journal.appendBatch(newsRoot,[input],{now:now-5000});
 return {newsRoot,input};
}
test('EV15 C19 risk-center counts a first-capture correction once in ordinary and holding projections',t=>{
 for(const original of [now-60000,null]){
  const {newsRoot,input}=article(t,original);
  const result=read({newsRoot,now,holdingSymbols:['600001']});
  assert.equal(result.news.visibleRevisedEvents,1);
  assert.ok(result.supports.some(x=>x.code==='REVISED_NEWS_IN_VISIBLE_WINDOW'));
  for(const row of [result.news.rows[0],result.news.holdingWindow.rows[0]]){
   assert.equal(row.kind,'original');assert.equal(row.publishedAt,original);
   assert.equal(row.firstObservedEditionRevisedAt,input.firstObservedEditionRevisedAt);
   assert.equal(row.editionAt,input.firstObservedEditionRevisedAt);
   assert.equal(row.receivedAt,input.receivedAt);assert.equal(row.recordedAt,now-5000);
   assert.equal(row.eligibleForResearchSupport,original!==null);
  }
  assert.equal(result.riskScore,null);assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 }
});
test('C19 inconsistent or late news timing cannot remain usable in the risk projection',t=>{
 const {newsRoot}=article(t);
 for(const change of [r=>r.recordedAt=now+1,r=>r.evidence.receivedAt=now,
   r=>r.evidence.firstObservedEditionRevisedAt=now-100000,r=>r.evidence.firstObservedEditionRevisedAt=null]){
  const response=journal.query(newsRoot,{now});change(response.rows[0]);
  const risk=read({now,readNews:()=>response});
  assert.equal(risk.news.rows[0].eligibleForResearchSupport,false);
  assert.equal(risk.news.rows[0].supportStatus,'unknown');
  assert.equal(risk.news.summary.eligibleForResearchSupport,0);
  assert.ok(risk.missing.some(x=>x.code==='UNKNOWN_NEWS_EVIDENCE'));
 }
});

test('C19 a legacy source link remains available for inspection without conferring current support',t=>{
 const {newsRoot}=article(t);
 const response=journal.query(newsRoot,{now});
 delete response.rows[0].recordedAt;
 const result=read({now,readNews:()=>response});
 assert.equal(result.news.rows[0].url,'https://example.test/disclosure');
 assert.equal(result.news.rows[0].eligibleForResearchSupport,false);
 assert.equal(result.news.rows[0].supportStatus,'unknown');
 assert.equal(result.news.rows[0].recordedAt,null);
 assert.equal(result.news.summary.eligibleForResearchSupport,0);
 assert.equal(response.summary.eligibleForResearchSupport,1);
});
