import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { newsRiskReceipt } from '../public/nova/news-risk-receipt.mjs';
const {code,coverage,matches}=JSON.parse(readFileSync(new URL('../../docs/validation/fayo-1149-news-receipts.json',import.meta.url)));
const now=coverage.checkedAt;
const raw={ok:true,schemaVersion:1,code,status:'blocked',canRecommend:false,reason:'CURRENT_NEGATIVE_NEWS',matches,
  checkedAt:now,snapshotCheckedAt:now,coverageStatus:'available',coverageRequired:true,coverage,
  sectorAssociation:{status:'unknown',values:[],basis:[]},scope:coverage.decisionScope,verified:false,
  issuerDisclosureReview:{status:'not-observed',documentCount:0,documents:[],limited:false,complete:false,
    riskConfirmed:false,canTrade:false,canNotify:false,scope:'direct-security-current-original-disclosure-three-calendar-days'}};
test('direct negative news remains a veto without sector or PDF coverage',()=>{
  assert.equal(newsRiskReceipt(raw,code,now).newsVeto,true);
  assert.equal(newsRiskReceipt(raw,'000586',now),null);
  assert.equal(newsRiskReceipt(raw,code,coverage.validUntil+1),null);
  for (const delta of [{ok:false},{error:true},{canRecommend:true},{verified:true},{status:'available'},
      {matches:[matches[0],matches[0]]},{matches:[{...matches[0],knownAt:now+1}]},
      {coverage:{...coverage,columnsComplete:false}}])
    assert.equal(newsRiskReceipt({...raw,...delta},code,now),null);
});

import { historicalStudy } from '../public/nova/news-risk-receipt.mjs';
test('dated research cannot pass a pre-cutoff bar, mismatched identity or trading payload',()=>{
 const day='2020-05-08',receivedAt=Date.parse(day+'T15:10:00+08:00'),source='tx';
 const data={code,ok:true,currentQuote:null,mode:'historical-bars',quoteStatus:'unavailable',quoteAt:null,
  priceSource:'daily-bar',priceBasis:'qfq',historyPriceBasis:'qfq',priceAsOf:day,asOf:day,price:10,
  historyThrough:day,historyReceivedAt:receivedAt,historySource:source,dailyFinality:'after-close-time-gate-not-certified',
  canTrade:false,canNotify:false,verifiedLive:false,fourteenReview:{status:'unavailable',reason:'缺报价',
   retrospective:true,canTrain:false,canNotify:false,canTrade:false},
  stockResearch:{code,day,snapshotId:null,canTrain:false,researchOnly:true,canTrade:false,canNotify:false,
   generatedAt:receivedAt,position:{day,source,receivedAt,close:10},lines:[{kind:'计算',text:'历史'}]}};
 assert.deepEqual(historicalStudy(data,code),{code,day,lines:['计算 · 历史'],provisional:true});
 for(const patch of [{code:'invalid'},{canTrade:true},{simulated:true},{price:11},{dailyFinality:'prior-market-date'}])
  assert.equal(historicalStudy({...data,...patch},code),null);
 data.historyReceivedAt=data.stockResearch.position.receivedAt=receivedAt-1;
 assert.equal(historicalStudy(data,code),null);
});

import { issuerFinancialLines } from '../public/nova/news-risk-receipt.mjs';
test('issuer financial display rejects wrong code, date, amount reconciliation and missing origin',()=>{
 const queriedAt=Date.parse('2026-11-01T00:00:00Z');
 const financial={code,source:'eastmoney-financials',verifiedExternal:false,receivedAt:queriedAt,
  reportDate:'2026-09-30',publicationDate:'2026-10-24',updatedDate:'2026-10-25',sha256:'a'.repeat(64),
  values:{grossMarginPct:0,grossMarginPctPriorYear:4,operatingCashPerShare:-1}};
 const read=patch=>issuerFinancialLines({code,queriedAt,generatedAt:queriedAt,financial:{...financial,...patch}});
 assert.match(read({})[1],/毛利率 0.00%.*每股经营现金流 -1.0000/);
 assert.match(read({})[2],/-4.00 个百分点/);
 for(const patch of [{code:'bad'},{source:'foreign'},{receivedAt:queriedAt-1},{receivedAt:queriedAt+1},
  {updatedDate:'2026-11-31'},{publicationDate:'2026-09-01'},{sha256:null},{simulated:true},
  {values:{parentNetProfitCny:100,adjustedParentNetProfitCny:90,excludedProfitCny:9}}])
  assert.deepEqual(read(patch),[]);
});
