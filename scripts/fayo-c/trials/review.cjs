'use strict';
const C = require('../../../V6_BO/src/core/total-taskbook-closure-runtime.cjs');
const path = require('node:path');
function review(){
  const d = C.buildClosure(path.resolve(__dirname,'../../..'), {today:'2026-12-26'});
  const a = d.verification.dailyLearning, w = d.learning.shadowWeight;
  return { mode: 'historical-replay-only', lastDay: a.lastDay, days: a.days,
    historicalReportDays: a.shadowTrialDays, historicalInspections: a.trialLedger.inspectedTrials,
    historicalBudget:a.budget, persisted: w, check:d.acceptance.verification.checkpoints24.find(c=>c.id==='S6-K2') };
}
if (require.main===module) console.log(JSON.stringify(review(),null,2));
module.exports=review;
