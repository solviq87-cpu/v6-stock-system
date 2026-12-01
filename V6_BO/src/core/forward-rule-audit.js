'use strict';
/** Descriptive audit of already-frozen future observations; never promotes rules. */
const {HORIZONS,FORWARD_PROTOCOL_HASH}=require('./forward-signal-observer');
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const statuses=new Set(['observed','pending','calendar-incomplete','missing-or-suspended','corporate-action-unresolved']);
function buildAudit(report,{minimumObserved=30,minimumCoverage=.8}={},legacy=false){
 if(!report||report.schemaVersion!==1||report.mode!=='forward-signal-price-observation'||
  report.canTrade!==false||report.verifiedLive!==false||report.prospectiveCertified!==false||
  report.executionSimulated!==false||!Array.isArray(report.records)||report.records.length>500||
  !Number.isSafeInteger(minimumObserved)||minimumObserved<5||minimumObserved>1000||
  !finite(minimumCoverage)||minimumCoverage<=0||minimumCoverage>1)
  throw Error('前瞻观察报告或样本审核门槛无效');
 const groups=new Map(),ids=new Set();
 for(const r of report.records){
  if(!r||typeof r.signalId!=='string'||!r.signalId||ids.has(r.signalId)||
    typeof r.symbol!=='string'||!/^\d{6}$/.test(r.symbol)||
    typeof r.system!=='string'||!r.system||typeof r.cohort!=='string'||!r.cohort||
    !Array.isArray(r.windows)||r.windows.length!==HORIZONS.length)
    throw Error('冻结信号缺失或重复，拒绝错误汇总');
  ids.add(r.signalId);
  const key=JSON.stringify([r.system,r.cohort]);
  if(!groups.has(key))groups.set(key,{system:r.system,cohort:r.cohort,signals:0,symbols:new Set(),windows:HORIZONS.map(tradingDays=>({tradingDays,registered:0,registeredObserved:[],registeredPending:0,registeredMissing:0,observed:[],observedSymbols:new Set(),pending:0,missing:0,corporateAction:0}))});
  const g=groups.get(key);g.signals++;g.symbols.add(r.symbol);
  const registration=r.forwardRegistration;
  if(registration!==undefined&&(!registration||registration.protocolHash!==FORWARD_PROTOCOL_HASH||
     !finite(registration.frozenAt)||!finite(r.signalAt)||registration.frozenAt<r.signalAt))
   throw Error('前向观察协议或冻结时钟无效');
  const nextOpen=Date.parse(r.windows[0]?.targetDate+'T09:30:00+08:00');
  const preregistered=registration&&registration.frozenAt<=report.observedAt&&registration.frozenAt<nextOpen;
  if(registration)g.hasRegistration=true;
  for(let i=0;i<HORIZONS.length;i++){
   const w=r.windows[i],dest=g.windows[i];
   if(!w||w.tradingDays!==HORIZONS[i]||!statuses.has(w.status))throw Error('观察窗口协议不完整');
   if(!legacy&&w.status!=='observed'&&w.priceReturnPct!==null)
    throw Error('未观察窗口不得附带收益，价格变化必须为null（不能填零）');
   if(preregistered){
    dest.registered++;
    if(w.status==='observed')dest.registeredObserved.push(w.priceReturnPct);
    else if(w.status==='pending'||w.status==='calendar-incomplete')dest.registeredPending++;
    else dest.registeredMissing++;
   }
   if(w.status==='observed'){
    if(!finite(w.priceReturnPct)||w.priceReturnPct<=-100)throw Error('已观察收益无效');
    dest.observed.push(w.priceReturnPct);
    dest.observedSymbols.add(r.symbol);
   }else if(w.status==='missing-or-suspended')dest.missing++;
   else if(w.status==='corporate-action-unresolved')dest.corporateAction++;
   else dest.pending++;
  }
 }
 return {schemaVersion:legacy?1:2,mode:'descriptive-forward-rule-audit',asOf:report.asOf||null,
  sourceMode:report.mode,canTrade:false,verifiedLive:false,causalEffectProven:false,
  weightsUpdated:false,minimumObserved,minimumCoverage,
  groups:[...groups.values()].map(g=>({system:g.system,cohort:g.cohort,signalCount:g.signals,
   distinctSymbols:g.symbols.size,windows:g.windows.map(w=>{
    const n=w.observed.length,matured=n+w.missing+w.corporateAction;
    const coverage=matured?n/matured:null;
    const sorted=[...w.observed].sort((a,b)=>a-b);
    const lo=sorted[Math.floor((n-1)/2)],hi=sorted[Math.floor(n/2)];
    const median=n?(finite(lo+hi)?(lo+hi)/2:lo/2+hi/2):null;
    const total=w.observed.reduce((x,y)=>x+y,0);
    const mean=n?(finite(total)?total/n:w.observed.reduce((x,y)=>x+y/n,0)):null;
    if(n&&(!finite(mean)||!finite(median)))throw Error('已观察收益汇总超出有限数值范围');
    // Only symbols with actual observations in this horizon supply breadth.
    // Legacy cohort-wide breadth exists solely to verify immutable v1 archives.
    const ready=n>=minimumObserved&&coverage>=minimumCoverage&&
     (legacy?g.symbols.size:w.observedSymbols.size)>=10;
    const registeredCount=w.registeredObserved.length;
    const preregistration=g.hasRegistration&&!legacy?{preregistered:{
     protocolHash:FORWARD_PROTOCOL_HASH,eligibleCount:w.registered,lateOrUnverifiableCount:g.signals-w.registered,
     observedCount:registeredCount,awaitingCount:w.registeredPending,unavailableAtMaturityCount:w.registeredMissing,
     averagePriceReturnPct:registeredCount?+w.registeredObserved.reduce((sum,val)=>sum+val/registeredCount,0).toFixed(4):null,
     ruleEffectiveness:'not-proven'}}:{};
    return {...preregistration,tradingDays:w.tradingDays,observedCount:n,awaitingCount:w.pending,
     ...(!legacy?{distinctObservedSymbols:w.observedSymbols.size}:{}),
     missingOrSuspendedCount:w.missing,corporateActionUnresolvedCount:w.corporateAction,
     maturedCount:matured,observedCoveragePct:coverage===null?null:+(coverage*100).toFixed(2),
     positiveFractionPct:n?+(w.observed.filter(v=>v>0).length/n*100).toFixed(2):null,
     averagePriceReturnPct:n?+mean.toFixed(4):null,
     medianPriceReturnPct:median===null?null:+median.toFixed(4),
     status:ready?'descriptive-only':'insufficient-matured-sample',
     ruleEffectiveness:'not-proven'};
   })})),
  limitations:['仅原始价变化，不代表含交易成本和可成交性后的策略收益',
   '同一股票和相关信号非独立样本；未与市场基准及随机对照比较',
   '缺少样本外、前视偏差及多重检验控制，不能认定任何战法有效',
   '停牌缺价与公司行为不可当作0收益或失败；不会更新权重和模拟盘']};
}
function auditForwardRules(report,options){return buildAudit(report,options);}
function validateStoredForwardAudit(report,saved){
 if(!saved||![1,2].includes(saved.schemaVersion))throw Error('规则审核版本无效');
 // Always apply the current input contract, even while validating old math.
 const current=auditForwardRules(report);
 const expected=saved.schemaVersion===1?buildAudit(report,undefined,true):current;
 if(JSON.stringify(saved)!==JSON.stringify(expected))
  throw Error('规则审核指标与冻结价格报告不一致');
 return current;
}
module.exports={auditForwardRules,validateStoredForwardAudit};
