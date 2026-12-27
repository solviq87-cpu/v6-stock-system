'use strict';
// No model training or ticket registration outside the isolated, in-memory research evaluations.
const fs=require('node:fs'),a=require('node:assert/strict'),p=require('node:path'),c=require('node:crypto')
const R=p.resolve(process.argv[2]),T=p.resolve(process.argv[3]),O=__dirname
const load=(...v)=>JSON.parse(fs.readFileSync(p.join(...v))),h=f=>c.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const source=load(O,'amount.json'),held=p.join(process.env.FAYO_PRIVATE,'amount14.json');a.equal(h(held),source.private)
const price=JSON.parse(fs.readFileSync(held)),[whole,part='']=price.source10k.split('.');a.equal(source.scale,10000);a(part.length<=4);a.equal(BigInt(whole+part.padEnd(4,'0')),BigInt(price.amountCNY))
const req=root=>require('node:module').createRequire(p.join(root,'V6_BO/server.js'))
const file='src/core/wb129-research-evidence.cjs',E=req(R)('./'+file),G=req(T)('./'+file),C=req(R)('./src/core/total-taskbook-closure-runtime.cjs')
const A=E.loadEvidenceArchives(R),D=E.factorFormulaRegistry(A),frame=E.buildFrozenPanels(A,D),all=D.definitions.map(x=>x.id),testId='amihud_illiq20_rmb'
const daily=E.dailyCrossSectionRankIC(frame,all),fit=E.fitTrainingOnly(daily,all,1,frame.split,A.files.wb122.sha256)
const ids=fit.retainedFactorIds,b=C.businessLoop(R),cost=E.costStressAndDrawdown(b)
a.equal(source.archive,A.files.wb122.sha256);a.deepEqual(D,G.factorFormulaRegistry(A));a(!ids.includes(testId));a.equal(daily.byFactor[testId][1].evaluatedDays,0)
const report={pin:'14f8c342c683ac91c04c73a39988521ff708d72e',source:h(p.join(O,'amount.json')),input:source.archive,patch:h(p.join(O,'amount.patch')),before:h(p.join(R,'V6_BO',file)),after:h(p.join(T,'V6_BO',file)),membership:ids,panels:frame.panels.length,training:frame.split,originalBars:A.wb122.stocks.reduce((n,s)=>n+s.bars.length,0),originalFinite:frame.panels.flatMap(x=>x.rows).filter(x=>Number.isFinite(x.values?.[testId])).length,checks:[]}
const stock=A.wb122.stocks.find(s=>s.symbol===source.symbol),end=stock.bars.at(-1)
a.equal(end.date,source.day);a(Date.parse(source.source.knownAt)>Date.parse(end.observedAt))
function check(name,input,expected=false){
 const base={...A,wb122:input}
 function result(M){
  const defs=M.factorFormulaRegistry(base)
  const gate=M.admissionGate(base,defs,frame,ids,cost,b)
  a.equal(gate.canTrade,false);a.equal(gate.canApprove,false);a.equal(gate.formallyPromoted,0);a.deepEqual(gate.admittedFactorIds,ids)
  return {amount:defs.realAmountUnitAvailable,missing:defs.missingRealAmountFactors.includes(testId),rejection:gate.rejectedFactors.find(r=>r.id===testId)?.reason??null}
 }
 const before=result(E),after=result(G)
 a.equal(after.amount,expected,name)
 a.equal(after.missing,!expected,name)
 a.equal(after.rejection,expected?'NO_FINITE_FORMULA_OUTPUT':'ACTUAL_CNY_AMOUNT_REQUIRED',name)
 report.checks.push({name,before,after})
}
check('original',A.wb122)
const zero=A.wb122.stocks[0],bar=zero.bars[0]
for(const [n,delta]of Object.entries({firstNull:{amount:null},firstZero:{amount:0},blankRmb:{turnoverRmb:''},invalidTag:{amount:'missing'}})){
 const copy={...A.wb122,stocks:[{...zero,bars:[{...bar,...delta},...zero.bars.slice(1)]},...A.wb122.stocks.slice(1)]}
 check(n,copy)
 if(n==='firstNull'){
  const recomputed=E.buildFrozenPanels({...A,wb122:copy},E.factorFormulaRegistry({...A,wb122:copy}))
  a.deepEqual(recomputed.panels,frame.panels);report.firstNullIdenticalPanels=true
 }
}
const known=end.observedAt
const example={amount:price.amountCNY,amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',amountMethod:'reported',amountKnownAt:known}
const subset=(data,fields={},context={})=>({...A.wb122,...context,stocks:[{...stock,...fields,bars:[{...end,...data}]}]})
check('actualDelayedAmountKnownAt',subset({...example,amountKnownAt:source.source.knownAt}))
check('actualDelayedFullReceipt',subset({...example,knownAt:source.source.knownAt,observedAt:source.source.knownAt,amountKnownAt:source.source.knownAt}))
check('sourceTenThousandNoUnit',subset({amount:Number(price.source10k)}))
check('sourceTenThousandWrongUnit',subset({...example,amount:Number(price.source10k),amountUnit:'万元'}))
check('vendorEstimated',subset({...example,amountMethod:'estimated'}))
check('stockUnitConflict',subset(example,{amountUnit:'shares'}))
check('batchBasisConflict',subset(example,{},{amountBasis:'estimated'}))
check('unknownClock',subset({...example,amountKnownAt:null}))
check('invalidDate',subset({...example,amountKnownAt:'2026-11-31T15:00:00+08:00'}))
check('wrongOwner',subset({...example,symbol:'600000'}))
check('sameClockControl',subset(example),true)
check('declaredByBatchControl',subset({amount:price.amountCNY,amountKnownAt:known},{},{amountUnit:example.amountUnit,amountBasis:example.amountBasis}),true)
check('sameClockNotFirstStockControl',{...A.wb122,stocks:A.wb122.stocks.map(s=>s.symbol===source.symbol?{...s,bars:[...s.bars.slice(0,-1),{...end,...example}]}:s)},true)
report.scope='Unchanged real archive and one-field first-row controls. SZSE figure from the original workbook was received after the bar. Same-clock, unit, issuer and malformed changes are controlled experiments. One-row registry probes use the original full training frame for comparison because this independent formula always returns null for this factor. A field claim does not admit a factor and no formal status changed.'
fs.writeFileSync(p.join(O,'gate.json'),JSON.stringify(report,null,2)+'\n')
console.log(report.originalBars,report.panels,report.checks.length,report.checks.filter(x=>x.before.amount&&!x.after.amount).length,report.checks.filter(x=>!x.before.amount&&x.after.amount).length)
