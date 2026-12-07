'use strict';
// Synthetic executions use the original journal writer. No daily selection is
// frozen, and no account, remote source, clock or notification is modified.
const M=require('../../src/core/manual-decision-loop');
const P=require('../../src/core/participation-plan');
const {fixture}=require('./participation-plan-fixture');
const at=value=>Date.parse(value+'+08:00');
function seedManualDay(root,{buyDay='2026-11-02',sellDay='2026-11-03',code='600099',suffix='base'}={}){
 const base=fixture(),frozenAt=at(buyDay+'T10:00:00'),shift=frozenAt-base.now;
 const input={...base,now:frozenAt,signal:{...base.signal,code,name:'隔离人工记录',signalId:'daily-manual-'+suffix,
  dataAt:base.signal.dataAt+shift,expiresAt:base.signal.expiresAt+shift,
  evidence:base.signal.evidence.map(e=>({...e,dataAt:e.dataAt+shift,availableAt:e.availableAt+shift}))},
  quote:{...base.quote,code,quoteAt:base.quote.quoteAt+shift,receivedAt:base.quote.receivedAt+shift},
  market:{...base.market,dataAt:base.market.dataAt+shift,availableAt:base.market.availableAt+shift},
  confirmations:{...base.confirmations,signalId:'daily-manual-'+suffix,
   dataAt:base.confirmations.dataAt+shift,availableAt:base.confirmations.availableAt+shift}};
 let sequence=0;
 const run=(action,body,now)=>M.execute(root,{action,requestId:'daily_manual_'+suffix+'_'+(++sequence),
  expectedRevision:M.view(root,{asOf:now}).revision,...body},{now});
 const planId=run('freeze-participation',{participationPlan:P.createParticipationPlan(input)},frozenAt).recordId;
 const buy={reference:'daily-buy-'+suffix,side:'buy',quantity:100,price:'10.00',fee:'5.00',executedAt:buyDay+'T10:01:00+08:00'};
 const sell={reference:'daily-sell-'+suffix,side:'sell',quantity:40,price:'11.00',fee:'3.00',executedAt:sellDay+'T10:01:00+08:00'};
 const bought=run('fill',{planId,fill:buy},at(buyDay+'T10:02:00'));
 const sold=run('fill',{planId,fill:sell},at(sellDay+'T10:02:00'));
 return {root,planId,buy,sell,bought,sold,run,buyDay,sellDay};
}
module.exports={at,seedManualDay};
