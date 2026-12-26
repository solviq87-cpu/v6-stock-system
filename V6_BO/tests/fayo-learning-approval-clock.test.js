'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const os = require('node:os');
const { buildLearningDailyLedger,queryLearningDailyHistory } = require('../src/core/wb129-learning-ledger.cjs');
const { preregisterSeedCandidate,SEED_POLICY } = require('../src/core/factor-candidate-prereg.js');

test('预注册按原登记和封存时钟进入日报，孤立审阅片段不能作为晋级回执', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'fayo-learning-clock-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const dir = path.join(root,'docs/validation');
  fs.mkdirSync(dir,{recursive:true});
  for (const name of ['fayo-wb122-real-market-input-20261225.json','fayo-wb124-phoenix-backend-interface-20261225.json',
    'fayo-wb128-real-verification-20261226.json','fayo-c22-six-strategy-backtest-20261220.json']) {
    fs.copyFileSync(path.resolve(__dirname,'../../docs/validation',name),path.join(dir,name));
  }
  const recordedAt = Date.parse('2026-12-24T16:00:01+08:00');
  t.mock.method(Date,'now',()=>recordedAt);
  const seed = preregisterSeedCandidate({ registeredAt:recordedAt-2000, seedConfig:{
    schemaVersion:1,mode:'v6-fixed-shadow-seed-config-v1', researchOnly:true,canTrade:false,
    seedPolicy:SEED_POLICY,factorIds:['sector_heat','leader_strength'] } });
  t.mock.restoreAll();
  fs.writeFileSync(path.join(dir,'prereg-'+seed.fingerprint.slice(0,12)+'.json'),JSON.stringify(seed));
  fs.writeFileSync(path.join(dir,'aaa-prereg-malformed.json'),JSON.stringify({ ...seed, registeredAt:1 }));
  fs.writeFileSync(path.join(dir,'shadow-unlinked.json'),JSON.stringify({factorPromotionReview:{
    candidateFingerprint:seed.fingerprint,packFingerprint:seed.packFingerprint,approvedUses:[],
    requiresOriginalHumanApproval:true,canTrade:false,canNotify:false,productionWeightsChanged:false,
    independentEconomicValueVerified:false,note:'不复制权重到正式四体系' }}));
  const book = buildLearningDailyLedger(root);
  const day = day => queryLearningDailyHistory(book,{day}).rows[0].approval;
  assert.equal(day('2026-07-20').preregistrationStatus,'unavailable');
  assert.equal(day('2026-12-24').preregistrationStatus,'unavailable');
  const last = day('2026-12-25');
  assert.equal(last.preregistrationStatus,'persisted');
  assert.equal(last.preregistrationRecordedAt,recordedAt);
  assert.equal(last.preregistrationRefusal,null);
  assert.equal(last.requiresOriginalHumanApproval,true);
  assert.equal(last.approvedPromotions,0);
  assert.match(last.rejectionReason,/requiresOriginalHumanApproval/);
  assert.equal(book.summary.persistentArchives.promotionReviews.length,0);
  assert.ok(book.unavailable.every(x=>typeof x.reason==='string' && x.reason.length));
});
