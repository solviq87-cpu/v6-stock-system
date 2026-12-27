'use strict';
// Run in an isolated disposable V6_BO after applying limit-reference-1973.patch to a clean copy.
// The private extract is produced with quote-audit.py, which verifies the workbooks.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const SHA=x=>crypto.createHash('sha256').update(x).digest('hex');
const read=f=>fs.readFileSync(f);
const {businessLoop}=req('./src/core/total-taskbook-closure-runtime.cjs');
const input=JSON.parse(read(process.argv[2])),proof=JSON.parse(read(process.argv[3]));
const root=path.resolve(process.argv[4]);
assert.equal(proof.sha,'3e29ad446a3b3f053d8090ed46a85015617723fe');
assert.equal(SHA(read(path.join(root,proof.source))),proof.sourceSHA256);
assert.equal(process.env.AUDIT_SHA,'19739e0ab5c7fef6c40ec41002877c2fe1c30e89');
assert.deepEqual(input.sources,proof.workbooks);
const rows=[];
for(const [code,days] of Object.entries(input.rows))for(const [day,row] of Object.entries(days)){
 const hits=input.sources.filter(s=>{const q=new URL(s.url).searchParams;return q.get('txtBeginDate')<=day&&q.get('txtEndDate')>=day});
 assert.equal(hits.length,1);
 rows.push({code,day,...row,workbookSHA256:hits[0].sha256,receivedAt:hits[0].knownAt});
}
assert.equal(rows.length,654);
const first=rows[0],errors={
 symbol:{code:'600519'},st:{riskName:true},unknownRisk:{riskName:null},date:{day:'1900-01-01'},
 open:{open:first.open+1},zero:{pre:0},subfen:{pre:first.pre+0.1},wrongReference:{pre:first.pre+100},
 time:{receivedAt:first.day+'T14:50:00+08:00'},future:{receivedAt:'2100-01-01T00:00:00Z'},hash:{workbookSHA256:null},
 duplicate:null
};
for(const error of Object.values(errors)){
 const postCloseSZSE=error?[{...first,...error}]:[first,first];
 assert.throws(()=>businessLoop(root,{postCloseSZSE}),/事后深交所前收/);
}
const proxy=businessLoop(root),checked=businessLoop(root,{postCloseSZSE:rows});
const summary={sha:process.env.AUDIT_SHA,node:process.version,patches:['business/settlement/limit-reference-1973.patch'],
 moduleSHA256:SHA(read('src/core/total-taskbook-closure-runtime.cjs')),verifiedInputReceipts:input.sources.length,overlaidRows:rows.length,negativeRejected:Object.keys(errors),
 scope:'Retrospective diagnostics only. Day-level SZSE references matched to private quote-audit.py extract. No archived pre-open release time. Other venues remain proxy. Security eligibility, corporate payouts, order-book fill and authorized costs are not supplied.',
 arms:{}};
for(const combined of [false,true]) for(const arm of ['candidate','baseline']){
 const a=(combined?checked.fixedHorizon:checked)[arm],b=(combined?proxy.fixedHorizon:proxy)[arm];
 const clean=({limitEvidence,...rest})=>rest;
 assert.deepEqual(clean(a),clean(b));
 assert.equal(b.limitEvidence.szseChecks,0);
 assert.equal(a.limitEvidence.szseChecks+a.limitEvidence.previousCloseProxyChecks,b.limitEvidence.previousCloseProxyChecks);
 for(const correction of proof.counterexamples.filter(c=>c.arm===arm)){
  const hit=a.limitEvidence.corrected.find(r=>r.code===correction.code&&r.day===correction.day);assert.ok(hit);
  assert.equal(hit.pre,correction.exchangeReferenceFen);
  assert.deepEqual({upper:hit.upper,lower:hit.lower},correction.exchangeBoundsFen);
 }
 const early=a.closedTradeDetails.filter(r=>r.holdDays<3).length;
 assert.equal(early,combined?0:proof.arms[arm].shorterThanThreeSessions);
 assert.equal(a.closedTrades,proof.arms[arm].roundTrips-(combined?proof.arms[arm].shorterThanThreeSessions:0));
 summary.arms[(combined?'fixed.':'legacy.')+arm]={proxyVsReferenceSameExceptDiagnostics:true,buyFills:a.buyFills,closedTrades:a.closedTrades,openPositions:a.openPositionsAtEnd,
   early,realizedPnl:a.realizedPnl,feeTotal:a.feeTotal,finalEquity:a.finalEquity,proxy:b.limitEvidence,withReferences:a.limitEvidence};
}
console.log(JSON.stringify(summary,null,2));
