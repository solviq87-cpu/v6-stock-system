'use strict';
const {createPaperExecutionReportStore}=require('./paper-execution-report-store');
const manual=require('./manual-decision-loop');
function readExecutionSources({executionRoot,manualRoot,day,now}){
 let paper=null,confirmed=null;
 try{if(executionRoot)paper=createPaperExecutionReportStore({root:executionRoot}).read({day,asOf:now});}catch{}
 try{if(manualRoot)confirmed=manual.view(manualRoot,{asOf:now});}catch{}
 return {paper,confirmed};
}
function executionEvidence(pick,day,{paper,confirmed},now){
 const unknown={paper:null,confirmed:[],brokerVerified:false};
 if(!pick.decisionId)return unknown;
 const linked=(paper?.checklist?.items||[]).filter(r=>r.code===pick.code&&r.intendedDate===day&&r.decisionId===pick.decisionId);
 const matches=linked.filter(r=>r.entry?.source==='original-paper-ledger'&&r.entry.executionAt>=pick.at&&r.entry.executionAt<=now&&r.entry.tradeDate===day);
 const fills=(confirmed?.plans||[]).filter(p=>p.symbol===pick.code&&p.participationPlan?.signalId===pick.decisionId)
  .flatMap(p=>(p.fills||[]).filter(f=>f.executedAt>=pick.at&&f.executedAt<=now).map(f=>({
   side:f.side,quantity:f.quantity,price:f.priceUnits/10000,fee:f.feeCents/100,at:f.executedAt,sourceId:f.id})));
 return {plan:linked.length===1?{state:linked[0].state,reason:linked[0].reason,reportHash:paper.reportHash}:null,paper:matches.length===1?{price:matches[0].entry.price,quantity:matches[0].entry.quantity,at:matches[0].entry.executionAt,
  reportHash:paper.reportHash,source:'original-paper-ledger'}:null,confirmed:fills,brokerVerified:false};
}
module.exports={readExecutionSources,executionEvidence};
