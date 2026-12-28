'use strict';
// Controlled refusals on an isolated copy. No altered market data is archived.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'), os=require('node:os'), path=require('node:path');
const L=require('../../../V6_BO/src/core/wb129-learning-ledger.cjs');
const src=path.resolve(__dirname,'../../../docs/validation');
const file='fayo-wb122-real-market-input-20261225.json';
function run(t,n){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-purification-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const dir=path.join(root,'docs/validation');
  fs.mkdirSync(dir,{recursive:true});
  for(const name of ['fayo-wb124-phoenix-backend-interface-20261225.json',
    'fayo-wb128-real-verification-20261226.json','fayo-c22-six-strategy-backtest-20261220.json'])
    fs.copyFileSync(path.join(src,name),path.join(dir,name));
  const input=JSON.parse(fs.readFileSync(path.join(src,file)));
  for(const s of input.stocks.slice(0,n)) s.bars.find(b=>b.date===input.tradeDates.at(-1)).suspended=true;
  fs.writeFileSync(path.join(dir,file),JSON.stringify(input));
  return L.buildLearningDailyLedger(root);
}
for (const [n,expected] of [[0,0],[13,3],[22,6]]) test('C23 FN099 health warnings cannot create proposals, suspended rows = '+n,t=>{
  const ledger=run(t,n), rows=ledger.dailyReports, last=rows.at(-1), p=last.purification;
  const queried=L.queryLearningDailyHistory(ledger,{day:last.day}).rows[0];
  console.log({day:last.day,simulatedSuspensions:n,warnings:p.watchReasons,marked:p.shadowCandidatesMarked,
    generated:last.shadowTrial.proposals,usedTrials:last.trialBudget.usedTrials});
  assert.equal(rows.length,109);
  assert.equal(rows.at(-2).purification.watchReasons.length,0);
  assert.equal(p.watchReasons.length,expected);
  assert.equal(p.shadowCandidatesMarked,last.shadowTrial.proposals);
  assert.equal(p.inputWarningCount,expected);
  assert.equal(p.affectedInputs.length,n?3:0);
  assert.deepEqual(queried.purification,p);
  assert.equal(last.trialBudget.usedTrials,0);
  assert.equal(last.shadowTrial.proposals,0);
  assert.equal(p.formalWeightsChanged,false);
  assert.equal(p.retiredFormalFactors,0);
});
