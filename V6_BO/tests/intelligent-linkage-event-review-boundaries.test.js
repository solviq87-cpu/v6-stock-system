'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {investigateCurrentNews}=require('../src/core/index-news-association');
const {policyStudy}=require('../src/core/fayo-policy-macro-study');
const {createCloseReviewReader,summarizePromotion}=require('../src/core/close-review-evidence');
const T=Date.parse('2026-11-05T10:00:00+08:00'),event={baseAt:T,quoteAt:T+60000,detectedAt:T+65000},code='600000';
function news(patches){
 const entries=patches.map((p,i)=>({evidence:{source:'eastmoney-fast-news',eventId:'event-'+i,sourceRevisionId:'v1',kind:'original',publishedAt:T+1000,receivedAt:T+62000,revisedAt:null,securities:[code],title:'产业政策 '+i,body:'相同原文',bodyScope:'declared-body',...p},eventHash:String(i+1).padStart(64,'0'),recordedAt:T+63000,sequence:i+1}));
 const rows=entries.map(e=>({id:e.evidence.eventId,type:'neutral',source:e.evidence.source,codes:[code],publishedAt:e.evidence.publishedAt,receivedAt:T+64000,newsEvidence:{eventHash:e.eventHash,sourceRevisionId:'v1',sequence:e.sequence,recordedAt:e.recordedAt}}));
 return investigateCurrentNews(event,{neutralAll:rows},{resolveCurrent:row=>({entry:entries.find(e=>e.evidence.eventId===row.id),explicitSectors:[]})});
}
test('first observed correction cannot explain earlier index window',()=>{
 assert.equal(news([{firstObservedEditionRevisedAt:T+61000}]).evidenceHashes.length,0);
 assert.equal(news([{firstObservedEditionRevisedAt:T+50000}]).evidenceHashes.length,1);
});
test('identical body with different headlines preserves counter evidence',()=>{
 const c=news([{title:'产业政策'},{title:'公司澄清 不涉及产业政策'}]).hypothesisContext;
 assert.equal(c.distinctTextGroups,2);assert.equal(c.distinctBodyGroups,1);assert.equal(c.crossHeadlineBodyGroups,1);
 assert.equal(c.counterTextGroupCount,1);assert.equal(c.independentSourcesVerified,false);
});
function stage(){const h='a'.repeat(64);return {record:{id:'stage-1',revision:1,source:'publisher',kind:'stage',newsRef:h,policyId:'policy-a',stage:'announced',effectiveDate:null,archiveHash:'b'.repeat(64),recordedAt:T,inputOrigin:'explicit-private-import'},news:{eventHash:h,sequence:1,recordedAt:T-100,evidence:{source:'publisher',eventId:'event-1',kind:'original',url:'https://example.org/disclosure',title:'政策',body:'原文',bodyScope:'declared-body',publishedAt:T-1000,receivedAt:T-500,securities:[code],sourceRevisionId:'r1'}}};}
test('policy excludes wrong security and future returns, invalid edition clock',()=>{
 const s=stage(),end=T+10000,row={symbol:code,horizonSessions:1,startAt:T+1000,endAt:T+2000,stockReturnPct:2,excessReturnPct:1,evidence:[{evidenceId:s.news.eventHash}]};
 const z=policyStudy([s.record],[s.news],{rows:[row,{...row,symbol:'000001'},{...row,endAt:end+1}]},{asOf:end});
 assert.equal(z.strategyPriceStudies.length,1);assert.equal(z.strategyPriceStudies[0].netExecutableReturnPct,null);
 s.news.evidence.firstObservedEditionRevisedAt=T+1;
 assert.equal(policyStudy([s.record],[s.news],null,{asOf:end}).stages[0].status,'unbound');
});
const DAY='2026-11-20',PREV='2026-11-19',A=Date.parse(DAY+'T19:00:00+08:00');
const pool=(day,items)=>({tradeDate:day,complete:true,totalCount:items.length,records:items.map(([symbol,consecutiveLimits])=>({symbol,consecutiveLimits}))});
test('duplicates and wrong security do not affect pool promotion',()=>{
 assert.equal(summarizePromotion(pool(DAY,[['600001',2],['600001',3]]),pool(PREV,[['600001',1]])),null);
 const p=pool(DAY,[['600001',2]]);p.records[0].code='000001';assert.equal(summarizePromotion(p,pool(PREV,[['600001',1]])),null);
 assert.equal(summarizePromotion(pool(DAY,[['600001',2]]),pool(PREV,[['600001',1]])).stages[0].promoted,1);
});
test('fresh pool plus retained opposite pool cannot fabricate seal rate',async()=>{
 let now=A,mode=0;const market={fetchZtReason:async()=>new Map(),fetchDTCount:async()=>({qdate:DAY.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null};
 const read=createCloseReviewReader({market,clock:()=>now,fetchReason:async()=>null,fetchPool:async(day,kind)=>{if(mode===1&&kind==='broken')throw Error('offline');return kind==='sealed'?pool(day,[[mode===0?'600001':'600003',1]]):pool(day,[['600002',null]])}});
 assert.equal((await read(DAY,null,{seatsReady:false})).sealRate,.5);
 now+=300001;mode=1;const b=await read(DAY,null,{seatsReady:false});assert.equal(b.sealRate,null);assert.equal(b.poolPair.compatible,false);
});
