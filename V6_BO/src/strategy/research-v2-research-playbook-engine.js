'use strict';
const catalog=require('../../strategies/research-playbooks.json');
const {evaluatePlaybooks: evaluateSignals}=require('./research-playbook-engine');

const highRisk=new Set(['first_board_quality','first_to_second','second_to_third',
 'reseal_strength','leader_sector','momentum_acceleration']);

// The ten signal definitions and missing-input rules belong to the original
// evaluator. This entry adds the research risk projection, including its veto.
function evaluatePlaybooks(stock={}, {indicatorContext}={}){
 const result=evaluateSignals(stock,{indicatorContext});
 const last=Array.isArray(stock.bars)?stock.bars.at(-1):null;
 const blocked=Boolean(stock.isST||stock.suspended||stock.tradable===false||Number(stock.riskScore)>=85||last?.suspended||Number(last?.volume)===0);
 const playbooks=result.playbooks.map(({id,label,status,reason,missing,autoTrade})=>({
  id,label,risk:catalog.playbooks.find(p=>p.id===id).risk,riskBlocked:blocked,
  riskLevel:highRisk.has(id)?'high':'moderate',
  status:blocked?'risk_blocked':status,reason,missing,autoTrade
 }));
 return {...result,playbooks,matched:blocked?0:result.matched};
}
module.exports={evaluatePlaybooks};
