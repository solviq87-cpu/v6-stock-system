'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict');
const {watchQuoteBatch}=require('../src/core/quote-batch-watch');

test('input watch covers original ordering, identity and nested provider receipts',()=>{
 for(const mutate of [r=>r.reverse(),r=>r.pop(),r=>{r[0]={...r[0]};},r=>{r[0].price++;},
  r=>{r[1].feed.withdrawn=true;},r=>{r[0].quality.canNotify=false;},r=>{r[1].feed.expiresAt--;},
  r=>{r[1].fieldEvidence.speed.quoteAt++;},r=>{delete r[0].extra;r[0].expired=undefined;}]){
  const rows=[{code:'000001',price:10,extra:undefined,quality:{canNotify:true}},
    {code:'000002',price:11,feed:{expiresAt:8000},fieldEvidence:{speed:{quoteAt:7000}}}];
  const current=watchQuoteBatch(rows);
  assert.ok(current());assert.ok(current());
  mutate(rows);
  assert.equal(current(),false);
 }
 assert.equal(watchQuoteBatch(null)(),false);
});
