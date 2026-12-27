'use strict';
// Call the original research evidence builder once. Do not start the server.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const ref=JSON.parse(fs.readFileSync(path.join(__dirname,'stress.json'))),root=path.resolve(process.argv[2]);
assert.equal(process.env.AUDIT_SHA,ref.sha);
const H=x=>crypto.createHash('sha256').update(x).digest('hex');
for(const [file,sha]of Object.entries(ref.sources))assert.equal(H(fs.readFileSync(path.join(root,file))),sha);
const W=require(path.join(root,'V6_BO/src/core/wb129-research-evidence.cjs'));
const result=W.buildResearchEvidence(root);
const files=Object.fromEntries(Object.values(W.FILES).map(file=>[file,H(fs.readFileSync(path.join(root,file)))]));
const compare=(c,arm)=>{
 const src=ref.arms[arm];
 assert.equal(c.fills,src.fills);assert.equal(c.realizedPnl,src.runs[0].netPnl);assert.equal(c.baseFee,src.runs[0].feeSum);
 assert.equal(c.stressed.length,src.runs.length);
 const windows=[];
 for(const [i,one]of c.stressed.entries()){
  const {curve,...props}=one,original=src.runs[i];
  for(const [k,v]of Object.entries(props))assert.equal(original[k],v);
  assert.equal(curve.length,src.days);assert.equal(H(JSON.stringify(curve.map(q=>Math.round(q.equity*100)))),original.dailyAudit);
  windows.push({...props,days:curve.length,wholeCurveMatches:true});
 }
 return {arm,paidFeeBps:c.feeBps,sellerTaxBps:c.sellTaxBps,fills:c.fills,stressed:windows};
};
const legacy=compare(result.cost,'legacy.candidate'),full=compare(result.business.fixedHorizon.cost,'fixed.candidate');
const risk=result.admission.riskFirst;
assert.equal(risk.originalMaxDrawdownPct,legacy.stressed[0].maxDrawdownPct);
assert.deepEqual(risk.stressedMaxDrawdownPct,legacy.stressed.map(r=>r.maxDrawdownPct));
assert.notDeepEqual(risk.stressedMaxDrawdownPct,full.stressed.map(r=>r.maxDrawdownPct));
assert.equal(result.business.fixedHorizon.performanceCertified,false);
assert.equal(result.admission.canTrade,false);assert.equal(result.admission.canApprove,false);assert.equal(result.admission.formallyPromoted,0);
assert.ok(result.business.archiveWarning.includes('fixedHorizon'));
console.log(JSON.stringify({sha:ref.sha,node:process.version,archives:files,mode:result.mode,
 scope:'Unmodified historical research builder. Fixed sessions and legacy are distinct. The top-level cost and the admission drawdown still refer to the legacy series. No strategy promotion or new backtest claim.',
 cost:legacy,businessFixedCost:full,originalRiskMaxDD:risk.originalMaxDrawdownPct,originalRiskStressDD:risk.stressedMaxDrawdownPct,
 riskRefersTo:'legacy.candidate',fixedPerformanceCertified:result.business.fixedHorizon.performanceCertified,
 canTrade:result.admission.canTrade,canApprove:result.admission.canApprove,formallyPromoted:result.admission.formallyPromoted},null,2));
