'use strict';
// Local controlled quotes only. Heights come from the original authority.
const assert=require('node:assert/strict');
const {fixture,openHost,now,day,at,finishedAt,priorDay}=require('./fayo-1151-shortline-fixture');
const {assessRecommendationBoardRisk}=require('../../src/core/recommendation-board-risk');

function submitted(heights=[3,3,3]){
 const f=fixture(heights.length);
 for(const [i,row] of f.pool.entries()){
  const q=f.stocks[i];
  Object.assign(q,{quoteAt:now-5000,receivedAt:now-4500,limitUpCount:heights[i]});
  delete row.boards;
  Object.assign(row,{quoteAt:q.quoteAt,receivedAt:q.receivedAt,boardRiskEvidence:assessRecommendationBoardRisk(q,{now:finishedAt})});
  assert.equal(row.boardRiskEvidence.evidence[0]?.basis,'same-original-quote-limitUpCount');
 }
 return f;
}
module.exports={submitted,openHost,now,day,at,finishedAt,priorDay};
