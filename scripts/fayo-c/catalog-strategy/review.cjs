'use strict';
// Read-only audit of results already disclosed in fayo-c/strategy.
// No candidate generator, re-selection, new holdout, forecast or order.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {gunzipSync} = require('node:zlib');
const root = process.cwd();
const read = file => fs.readFileSync(path.join(root,file));
const sha = data => createHash('sha256').update(data).digest('hex');
const core = name => require(path.join(root,'V6_BO/src/core',name));
const {buildStrategyRegistry,existingResearchRulePaths} = core('strategy-registry-coverage');
const {distillationLoop} = core('total-taskbook-closure-runtime.cjs');
const {tradingFees} = core('trading-fees');
const input = 'docs/validation/fayo-c/strategy/';
const configHashes = {
  'research36.json':'e7d837f69d9e8a8c2a230cd78ce90fc42796c4567ec5d16925d49ac52963d8b2',
  'research-playbooks.json':'7e86fdcd7dd0c4aadb8bcb0b2ccbebb225d721b370759ddc423ea201d9a1b751'
};
const summarySha = '0adfeadd4ccb0ab5d34f6fa531df96d6a7cb3ed6a7dec1c7ace8d6ca8688115f';
function inputs() {
  const summaryBytes = read(input+'summary.json');
  assert.equal(sha(summaryBytes),summarySha);
  const summary = JSON.parse(summaryBytes);
  for (const [name,digest] of Object.entries(configHashes))
    assert.equal(sha(read('V6_BO/strategies/'+name)),digest);
  const detail = gunzipSync(read(input+'daily.json.gz'));
  assert.equal(sha(detail),summary.dailySha);
  const original = read('docs/validation/fayo-wb122-real-market-input-20261225.json');
  assert.equal(sha(original),summary.archiveSha);
  const qs44 = read('docs/research/QS44.md').toString();
  return {summary, days:JSON.parse(detail), market:JSON.parse(original), qs44};
}
function catalog(summary,qs44) {
  const {entries} = buildStrategyRegistry();
  assert.equal(sha(JSON.stringify(entries)),summary.registrySha);
  const {adaptiveRules,publicRules} = existingResearchRulePaths();
  const order = [...entries,...adaptiveRules,...publicRules].map(r=>r.alias || r.declaredKey || r.sourceId);
  assert.deepEqual(summary.matrix.map(r=>r.key),order);
  const {families} = distillationLoop(root,{});
  const refs = families.flatMap(({research:r})=>{
    assert.equal(r.status,'related-sources-only');
    assert.equal(r.registryCompleteness,'pending-owner-ruling');
    for (const chapter of r.qs44) assert.ok(qs44.includes('\n|'+chapter+'|'));
    return r.references;
  });
  assert.deepEqual(refs.map(x=>x.key).sort(),[...order].sort());
  assert.equal(new Set(order).size,order.length);
  return {families,columns:order.map(k=>refs.find(r=>r.key===k))};
}
function reconcile(summary,days,market,columns) {
  const {tradeDates,splitDay,stocks} = market;
  assert.deepEqual(days.map(x=>x.date),tradeDates.slice(splitDay));
  const out = [];
  days.forEach(({rows,date},day)=>{
    const i = day+splitDay;
    assert.deepEqual(rows.map(r=>r.symbol),stocks.map(s=>s.symbol));
    rows.forEach((r,j)=>{
      assert.match(r.status,/^[+?-]+$/);
      assert.equal(r.status.length,columns.length);
      const bars = stocks[j].bars;
      assert.equal(sha(JSON.stringify(bars.slice(i-summary.lookback+1,i+1))),r.digest);
      const hits = columns.filter((_,k)=>r.status[k]==='+');
      const sourceFamilies = [...new Set(hits.map(h=>h.originalFamily).filter(Boolean))];
      if (r.excluded) {
        assert.equal(r.status,'?'.repeat(columns.length));
        assert.ok(!r.netBp && !r.families);
      } else assert.deepEqual(r.families,sourceFamilies);
      if (r.netBp) {
        assert.ok(!r.reason && !r.excluded);
        assert.equal(r.entry,tradeDates[i+1]);
        assert.equal(r.exit,tradeDates[i+summary.hold]);
        for (const [side,price,tradeDate] of [['buy',bars[i+1].open,r.entry],['sell',bars[i+summary.hold].close,r.exit]]) {
          const receipt = tradingFees({side,price,quantity:r.quantity,tradeDate,policy:summary.fees});
          assert.equal(receipt.gross,r[side]);
          assert.equal(receipt.total,r[side+'Cost']);
        }
        const pnl = r.sell-r.buy-r.buyCost-r.sellCost;
        const net = summary.slips.map(bp=>Number(((pnl*10000-(r.buy+r.sell)*bp)/summary.budget).toFixed(8)));
        assert.deepEqual(r.netBp,net);
      } else assert.ok(r.excluded || r.reason);
      out.push({...r,date,hits});
    });
  });
  assert.equal(out.length,summary.opportunities);
  assert.equal(out.filter(r=>r.netBp).length,summary.priced);
  return out;
}
function describe(rows,summary,k) {
  const m = summary.matrix[k], pass = rows.filter(r=>r.status[k]==='+');
  const priced = pass.filter(r=>r.netBp);
  const rejected = rows.filter(r=>r.status[k]==='-').length;
  const unknown = rows.length-pass.length-rejected;
  if (m.status !== 'formula-only') {
    assert.equal(unknown,rows.length);
    return {key:m.key,status:m.status,unknown};
  }
  const loss = summary.slips.map((_,i)=>priced.filter(r=>r.netBp[i]<0).length);
  const flips = summary.slips.map((_,i)=>priced.filter(r=>r.netBp[0]>0 && r.netBp[i]<0).length);
  const unpriced = {};
  for (const r of pass.filter(r=>!r.netBp)) unpriced[r.reason] = (unpriced[r.reason] || 0)+1;
  assert.deepEqual([pass.length,rejected,unknown,priced.length,loss[0],unpriced],
    [m.pass,m.fail,m.unknown,m.priced,m.loss,m.unpriced]);
  const example = priced.find(r=>r.netBp[0]<0);
  const counterexample = example ? {date:example.date,symbol:example.symbol,entry:example.entry,exit:example.exit,
    netBp:example.netBp,inputDigest:example.digest} : null;
  return {key:m.key,status:m.status,pass:pass.length,rejected,unknown,priced:priced.length,unpriced,loss,flips,counterexample};
}
function review({summary,days,market,qs44}=inputs()) {
  const {families,columns} = catalog(summary,qs44);
  const rows = reconcile(summary,days,market,columns);
  const byKey = new Map(columns.map(({key},k)=>[key,describe(rows,summary,k)]));
  // Count original research36 family identities, never the menu categories.
  const hit = rows.filter(r=>r.families?.length);
  const totals = hit.map(r=>r.hits.filter(x=>x.originalFamily).length);
  const overlap = {cells:hit.length, ruleHits:totals.reduce((a,b)=>a+b,0),
    familyCellPairs:hit.reduce((a,r)=>a+r.families.length,0),
    repeatedWithinFamily:hit.filter((r,i)=>totals[i]>r.families.length).length,
    multipleOriginalFamilies:hit.filter(r=>r.families.length>1).length};
  return {summarySha, dailySha:summary.dailySha, configHashes, registrySha:summary.registrySha,
    archiveSha:summary.archiveSha, from:summary.from,to:summary.to,budget:summary.budget,
    fees:summary.fees, slips:summary.slips, priced:summary.priced, originalResearch36Overlap:overlap,
    retrospectiveOnly:true,pitVerified:false,canTrade:false,canTrain:false,autoPromotion:false,ranking:null,
    families:families.map(({id,research})=>({id,...research,
      references:research.references.map(r=>({...r,...byKey.get(r.key)}))}))};
}
module.exports = {inputs,catalog,reconcile,describe,review,core};
if (require.main===module) process.stdout.write(JSON.stringify(review(),null,2)+'\n');
