'use strict';
function validateExecutionRisk({maxParticipationPct=null,minPriorTurnover=null}={}){
  if(maxParticipationPct!==null&&(!Number.isFinite(maxParticipationPct)||maxParticipationPct<=0||maxParticipationPct>100))throw Error('成交参与率无效');
  if(minPriorTurnover!==null&&(!Number.isFinite(minPriorTurnover)||minPriorTurnover<0))throw Error('最小成交额无效');
}
function executionCapacity(stock,prior,requested,lotSize,config={}){
  validateExecutionRisk(config);
  if(!Number.isSafeInteger(requested)||requested<0||!Number.isSafeInteger(lotSize)||lotSize<1)return {shares:0,reason:'委托股数或手数单位无效'};
  // Explicit per-bar unknown metadata must not be revived by a stock default.
  // Preserve the legacy amount contract only when no amount metadata exists.
  const field=key=>prior?.[key]!==undefined?prior[key]:stock?.[key];
  if(config.minPriorTurnover!=null){
    const unit=field('amountUnit'),basis=field('amountBasis');
    if(!Number.isFinite(prior?.amount)||prior.amount<config.minPriorTurnover||
      unit!==undefined&&unit!=='CNY'||basis!==undefined&&basis!=='actual-unadjusted-turnover')return {shares:0,reason:'前日成交额不足或未知'};
  }
  if(config.maxParticipationPct==null)return {shares:requested,reason:null};
  if(field('volumeUnit')!=='shares'||!Number.isSafeInteger(prior?.volume)||prior.volume<0)return {shares:0,reason:'前日成交量或股数单位未知'};
  const cap=Math.floor(prior.volume*config.maxParticipationPct/100/lotSize)*lotSize;
  return {shares:Math.min(requested,cap),reason:cap<requested?'前日流动性参与率限制':null};
}
// One historical run has one dated fee table and one versioned risk policy.
// Displayed research parameters can tighten capacity; they cannot silently
// replace evidence recorded with the history. Keep percentages in their
// native units (stopLossPct in the paper engines is a fraction).
const replayLimits=['maxParticipationPct','minPriorTurnover','maxDrawdownPausePct','maxDailyLossPausePct','maxPositionPct'];
const replayDefaults=['initialCash','feeBps','slippageBps','sellTaxBps'];
const frozenReplayInputs=['riskPolicy','stopLossPct',...replayLimits,...replayDefaults];
function bindReplayControls(history,settings={}){
 if(!settings||typeof settings!=='object'||Array.isArray(settings))throw Error('历史模拟参数无效');
 const cfg={...settings};
 for(const key of replayDefaults)if(history[key]!=null&&cfg[key]===undefined)cfg[key]=history[key];
 for(const key of ['riskPolicy','feeSchedules']){
  if(history[key]==null)continue;
  if(Object.hasOwn(cfg,key)&&!require('node:util').isDeepStrictEqual(cfg[key],history[key]))
   throw Error('历史风控或费率版本与模拟参数不一致');
  cfg[key]=history[key];
 }
 for(const key of replayLimits){
  const limit=history[key];
  if(limit==null)continue;
  const minimum=key==='minPriorTurnover';
  if(!Number.isFinite(limit)||(minimum?limit<0:limit<=0||limit>100))throw Error('历史风控参数无效');
  if(Object.hasOwn(cfg,key)&&(!Number.isFinite(cfg[key])||(minimum?cfg[key]<limit:cfg[key]>limit)))
   throw Error('模拟参数不得放宽历史约束 '+key);
  cfg[key]??=limit;
 }
 if(cfg.maxPositionPct!=null&&(!Number.isFinite(cfg.maxPositionPct)||cfg.maxPositionPct<=0||cfg.maxPositionPct>100))
  throw Error('历史单股仓位参数无效');
 if(history.stopLossPct!=null){
  if(!Number.isFinite(history.stopLossPct)||history.stopLossPct<=0||history.stopLossPct>100)throw Error('历史止损参数无效');
  if(cfg.stopLossPct!==undefined&&(!Number.isFinite(cfg.stopLossPct)||cfg.stopLossPct<=0||cfg.stopLossPct>history.stopLossPct/100))
   throw Error('模拟参数不得放宽历史止损');
  cfg.stopLossPct??=Math.min(.08,history.stopLossPct/100);
 }
 require('./portfolio-risk-gate').validateRiskLimits(cfg);
 require('./common-entry-risk').validateEntryPolicy(cfg.riskPolicy);
 require('./trading-fees').validateFeeSchedules(cfg.feeSchedules);
 validateExecutionRisk(cfg);
 return cfg;
}
module.exports={validateExecutionRisk,executionCapacity,bindReplayControls,frozenReplayInputs};
