'use strict';
const {createPaperExecutionReportStore}=require('./paper-execution-report-store');
const manual=require('./manual-decision-loop');
const {projectObservationExecution}=require('./observation-execution-projection');
const {readPaperPlanSettlement}=require('../research/shortline-paper-import');
function readExecutionSources({executionRoot,manualRoot,day,now}){
 let paper=null,confirmed=null;
 try{if(executionRoot)paper=createPaperExecutionReportStore({root:executionRoot}).read({day,asOf:now});}catch{}
 try{if(manualRoot)confirmed=manual.view(manualRoot,{asOf:now});}catch{}
 return {paper,confirmed};
}
function settledReturn(pick,plans,confirmed,now){
 const unknown={basis:'manual-reconciled-round-trip',status:'unknown',netReturnPct:null,netPnlCny:null,costBasisCny:null,feesCny:null,brokerVerified:false};
 if(!confirmed)return {...unknown,reason:'manual-source-unavailable'};
 if(plans.length!==1)return {...unknown,reason:plans.length?'ambiguous-plans':'no-matching-plan'};
 const plan=plans[0];
 if(!Number.isSafeInteger(plan.frozenAt)||!Array.isArray(plan.fills)||plan.frozenAt<pick.at||plan.frozenAt>now||plan.fills.some(f=>!Number.isSafeInteger(f?.executedAt)||f.executedAt<plan.frozenAt||f.executedAt>now))return {...unknown,reason:'outside-frozen-selection'};
 if(plan.notExecuted){
  const receipt=plan.notExecuted;
  if(plan.fills.length||!hash(plan.id)||!time(receipt.recordedAt)||receipt.recordedAt<plan.frozenAt||receipt.recordedAt>now||
   typeof receipt.reason!=='string'||!receipt.reason.trim())return {...unknown,reason:'nonexecution-source-invalid'};
  return {...unknown,status:'not-executed',reason:'manual-nonexecution-receipt',planRecordId:plan.id,decisionId:pick.decisionId,
   symbol:pick.code,recordedAt:receipt.recordedAt,nonexecutionReason:receipt.reason};
 }
 const {row,gap}=require('../research/shortline-manual-import').reconciledManualSettlement(plan,now,confirmed.positions);
 if(!row||!row.snapshotVerified||typeof row.costBasis!=='number'||!Number.isFinite(row.costBasis)||row.costBasis<=0||
  typeof row.pnlAmount!=='number'||!Number.isFinite(row.pnlAmount)||!Number.isFinite(100*row.pnlAmount/row.costBasis)||
  typeof row.cost!=='number'||!Number.isFinite(row.cost)||row.cost<0)return {...unknown,reason:gap||'no-pre-entry-plan'};
 return {basis:unknown.basis,status:'reconciled-manual-outcome',netReturnPct:100*row.pnlAmount/row.costBasis,
  netPnlCny:row.pnlAmount,costBasisCny:row.costBasis,feesCny:row.cost,sourceFingerprint:row.sourceFingerprint,
  executionCertified:false,planDeviations:plan.totals.deviations,
  reconciliationId:plan.reconciliation.id,planRecordId:plan.id,brokerVerified:false};
}
const time=v=>Number.isSafeInteger(v)&&v>0&&v<8e15;
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const tradeDay=at=>new Date(at+28800000).toISOString().slice(0,10);
function executionEvidence(pick,day,{paper,confirmed},now){
 const unknown={paper:null,confirmed:[],brokerVerified:false};
 if(!hash(pick?.decisionId)||typeof pick.code!=='string'||!/^\d{6}$/.test(pick.code)||!time(pick.at)||!time(now)||pick.at>now||tradeDay(pick.at)!==day)return unknown;
 const linked=hash(paper?.reportHash)?(paper?.checklist?.items||[]).filter(r=>r.code===pick.code&&r.intendedDate===day&&r.decisionId===pick.decisionId):[];
 const plans=(confirmed?.plans||[]).filter(p=>p.symbol===pick.code&&p.participationPlan?.signalId===pick.decisionId);
 const settled=settledReturn(pick,plans,confirmed,now);
 const projected=projectObservationExecution({pick,day,asOf:now,linked:linked.length===1?linked[0]:null,reportHash:paper?.reportHash,manualPlans:plans,settledReturn:settled});
 // Both compatibility fill views consume the same identity-checked projection.
 // An absent event or plan ID must not create a second paper fill authority.
 const paperFill=projected.paperFill;
 const paperSettlement=readPaperPlanSettlement(paper,{pick,day,now,linked:linked.length===1?linked[0]:null,fill:paperFill});
 if(paperSettlement){projected.paperSettlement=paperSettlement;projected.paperLedgerNetReturnPct=paperSettlement.netReturnPct;
  projected.missing=projected.missing.filter(reason=>reason!=='paper-round-trip-settlement');}
 const fills=(projected.manualFills||[]).map(f=>({side:f.side,quantity:f.quantity,price:f.price,fee:f.feeCny,at:f.executedAt,sourceId:f.id}));
 return {settledReturn:settled,
  observationExecution:projected,
  paperReturn:paperSettlement?{basis:'original-paper-ledger',status:'reconciled-paper-outcome',netReturnPct:paperSettlement.netReturnPct,
   netPnlCny:paperSettlement.netPnlCny,costBasisCny:paperSettlement.costBasisCny,feesCny:paperSettlement.feesCny,reportHash:paperSettlement.reportHash,brokerVerified:false}:
   {basis:'original-paper-ledger',status:paperFill?'entry-only':'unknown',netReturnPct:null},
  plan:linked.length===1?{state:linked[0].state,reason:linked[0].reason,reportHash:paper.reportHash}:null,paper:paperFill?{price:paperFill.price,quantity:paperFill.quantity,at:paperFill.executionAt,
  reportHash:paperFill.reportHash,source:'original-paper-ledger'}:null,confirmed:fills,brokerVerified:false};
}
module.exports={readExecutionSources,executionEvidence};
