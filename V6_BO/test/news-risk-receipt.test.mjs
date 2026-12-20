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
