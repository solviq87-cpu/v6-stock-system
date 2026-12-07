'use strict';
// Dated read-side facts from the ORIGINAL manual journal. This module owns no
// account, source file, timer, trade permission, or selected-sample denominator.
const {isAShareCalendarDate,aShareCalendarDate}=require('./a-share-calendar');
const {digest}=require('./research-workspace-store');
const {readPeriod}=require('./manual-decision-loop');
const {createPaperExecutionReportStore}=require('./paper-execution-report-store');
const {readPaperDayActivity}=require('./paper-day-activity');
const mode='original-daily-account-review-v1';
const flags={researchOnly:true,canTrade:false,canNotify:false,accountWrites:false,brokerVerified:false};
function bounds(day,now){
  if(!isAShareCalendarDate(day)||!Number.isSafeInteger(now)||now<=0||day>aShareCalendarDate(now))throw Error('每日账务复盘日期无效');
  const from=Date.parse(day+'T00:00:00+08:00'),end=from+86400000-1;
  return {from,through:Math.min(end,now),dayComplete:now>=end};
}
const missingReasons={unconfigured:'未配置原人工成交日志',
  'not-present':'所配置的原人工成交日志尚不存在',unavailable:'原人工成交日志的读取、完整性或账务投影未通过核验',
  'future-date':'所选日期晚于档案知晓截止，尚无当日账务可供复盘'};
const unknown=status=>({source:'original-user-confirmed-manual-journal',status,reason:missingReasons[status],sourceReceipt:null,
  positions:[],operations:[],recordChanges:[],plans:[],counts:null,...flags});
function manualDailyReview({manualRoot,day,now=Date.now()}={}){
  const period=bounds(day,now);
  if(!manualRoot)return unknown('unconfigured');
  try{
    const {receipt,opening,closing}=readPeriod(manualRoot,{...period,asOf:now});
    if(receipt.availability==='not-present')return unknown('not-present');
    const events=receipt.rows,plansById=new Map(closing.plans.map(p=>[p.id,p]));
    const sourceReceipt={headHash:events.at(-1)?.hash||null,revision:events.length,lastRecordedAt:events.at(-1)?.recordedAt||null,
      knowledgeAsOf:now,activityFrom:period.from,activityThrough:period.through,
      integrity:'verified-original-journal'};
    const openingById=new Map(opening.positions.map(p=>[p.positionId,p]));
    const inPeriod=at=>Number.isSafeInteger(at)&&at>=period.from&&at<=period.through;
    const positions=[],operations=[];
    for(const p of closing.positions){
      const before=openingById.get(p.positionId),fills=p.fillRefs.filter(f=>inPeriod(f.executedAt)),adjustments=p.adjustments.filter(a=>inPeriod(a.effectiveAt));
      if(!(before?.quantity>0||p.quantity>0||fills.length||adjustments.length))continue;
      const realizedPnlCents=p.realizedPnlCents-(before?.realizedPnlCents||0);
      const row={positionId:p.positionId,code:p.code,name:p.name,period:p.period,openedAt:p.openedAt,closedAt:p.closedAt,
        openingQuantity:before?.quantity||0,closingQuantity:p.quantity,openingCostCents:before?.costCents||0,closingCostCents:p.costCents,
        realizedPnlCents,feesCents:fills.reduce((n,f)=>n+f.feeCents,0),corporateCashCents:p.corporateCashCents-(before?.corporateCashCents||0),
        planRefs:p.planRefs,fillIds:fills.map(f=>f.id),adjustmentIds:adjustments.map(a=>a.id),deviations:p.deviations,
        status:p.quantity>0?fills.some(f=>f.side==='sell')?'partially-settled':'holding':'closed',
        marketValueCents:null,unrealizedPnlCents:null,valuationStatus:'missing-dated-market-evidence',
        evidenceRevision:p.evidenceRevision,...flags};
      positions.push(row);
      for(const f of fills)operations.push({kind:'fill',eventId:f.id,positionId:p.positionId,code:p.code,planRecordId:f.planRecordId,
        planId:f.planId,planVersion:f.planVersion,side:f.side,quantity:f.quantity,priceUnits:f.priceUnits,amountCents:f.amountCents,
        feeCents:f.feeCents,executedAt:f.executedAt,recordedAt:f.recordedAt,correctionId:f.correctionId,
        realizedPnlCents:f.side==='sell'?f.allocations.reduce((n,a)=>n+a.grossCents-a.feeCents-a.costCents,0):null,
        allocations:f.allocations,lateRecorded:f.recordedAt>period.through,...flags});
      for(const a of adjustments)operations.push({kind:'corporate-action',eventId:a.id,positionId:p.positionId,code:p.code,
        executedAt:a.effectiveAt,recordedAt:a.recordedAt,cashCents:a.cashCents,quantityFactor:a.quantityFactor,
        priceFactor:a.priceFactor,lateRecorded:a.recordedAt>period.through,...flags});
    }
    operations.sort((a,b)=>a.executedAt-b.executedAt||a.eventId.localeCompare(b.eventId));
    // Record changes remain distinct from actual executions. A void or a plan
    // change is never counted as a second fill, sale, or selected security.
    const recordChanges=events.filter(e=>inPeriod(e.recordedAt)).map(e=>{
      const p=plansById.get(e.data.planId)||plansById.get(e.hash);
      return {eventId:e.hash,type:e.data.type,recordedAt:e.recordedAt,planRecordId:p?.id||e.data.planId||null,
        code:p?.symbol||null,fillId:e.data.fillId||null,reason:e.data.reason||null,
        note:e.data.type==='review'?e.data.note||null:null,...flags};
    });
    const activePlanIds=new Set([...positions.flatMap(p=>p.planRefs.map(r=>r.recordId)),...recordChanges.map(r=>r.planRecordId)]);
    const plans=closing.plans.filter(p=>activePlanIds.has(p.id)).map(p=>({planRecordId:p.id,code:p.symbol,name:p.name,
      frozenAt:p.frozenAt,status:p.status,notExecuted:p.notExecuted,reconciliationCurrent:p.reconciliationCurrent,
      matched:p.reconciliationCurrent&&p.reconciliation?.matched===true,netPnlCents:p.totals.netPnlCents,...flags}));
    const counts={openingHoldings:positions.filter(p=>p.openingQuantity>0).length,closingHoldings:positions.filter(p=>p.closingQuantity>0).length,
      holdingPeriods:positions.length,fills:operations.filter(o=>o.kind==='fill').length,buyFills:operations.filter(o=>o.side==='buy').length,
      sellFills:operations.filter(o=>o.side==='sell').length,adjustments:operations.filter(o=>o.kind==='corporate-action').length,
      recordChanges:recordChanges.length,notExecuted:plans.filter(p=>p.status==='not-executed').length,
      feesCents:positions.reduce((n,p)=>n+p.feesCents,0),realizedPnlCents:positions.reduce((n,p)=>n+p.realizedPnlCents,0)};
    if(!Object.values(counts).every(Number.isSafeInteger))throw Error('人工复盘累计金额无效');
    return {source:'original-user-confirmed-manual-journal',status:events.length?'available':'verified-empty',sourceReceipt,
      positions,operations,recordChanges,plans,counts,...flags};
  }catch{return unknown('unavailable');}
}
function dailyAccountReview(options={}){
  const now=options.now??Date.now(),futureDate=isAShareCalendarDate(options.day)&&Number.isSafeInteger(now)&&now>0&&options.day>aShareCalendarDate(now);
  // The original selection reader permits a valid future day. Keep that
  // contract without reading an account beyond the knowledge cutoff.
  const period=futureDate?{from:Date.parse(options.day+'T00:00:00+08:00'),through:null,dayComplete:false}:bounds(options.day,now);
  const manual=futureDate?unknown('future-date'):manualDailyReview({...options,now});
  // The original paper report certifies selected entry evidence, not all
  // holdings or a complete dated settlement. Never promote an injected
  // aggregate or today's paper balance into a historical account review.
  let paper={source:'original-paper-ledger',status:futureDate?'future-date':'time-unverifiable',accounts:[],positions:[],operations:[],counts:null,
    reason:futureDate?missingReasons['future-date']:'缺少可证明所选日期与知晓时点的原模拟账务读回',...flags};
  if(!futureDate&&options.executionRoot)try{
    const report=createPaperExecutionReportStore({root:options.executionRoot}).read({day:options.day,asOf:now});
    const activity=readPaperDayActivity(report,{day:options.day,now});
    if(activity)paper={...paper,status:'dated-ledger-activity',reason:activity.reason,activity};
  }catch{/* Missing/corrupt archives remain unknown; never today's balance. */}
  const value={mode,day:options.day,knowledgeAsOf:now,period,manual,paper,selectedDenominatorChanged:false,...flags};
  return {...value,fingerprint:digest(value)};
}
module.exports={mode,bounds,manualDailyReview,dailyAccountReview};
