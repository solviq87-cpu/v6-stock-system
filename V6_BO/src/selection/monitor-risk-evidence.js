'use strict';
// Read the original evidence contracts. No fallback to scores, free text,
// entry prices, percentage stops, inferred clocks or adjusted history.
const {settledSeries}=require('./daily-models');
const {washVsDistribute}=require('./wash-factors');
const {sectorHeat,sectorOfStock,previousDay}=require('./auction-common');
const {createSettledDailyResearchFilter}=require('../core/kline-source-continuity');
const {evaluateVolumeProcess}=require('../strategy/volume-process-research');
const {verifyPlanIntegrity,evaluateParticipationPlan}=require('../core/participation-plan');
const {marketEvidenceAdverse}=require('../core/market-evidence-quality');
const {historicalInput}=require('../server/personal-risk');
const {tradeDay,nextDay}=require('../core/settled-calendar');
const {aShareCalendarDate}=require('../core/a-share-calendar');
const {assessRecommendationBoardRisk}=require('../core/recommendation-board-risk');
const {riskOverridesOpportunity}=require('../core/overnight-gap-risk-evaluation');
const {validCondition}=require('../core/fast-stock-watch');
const {watchConditionAlert}=require('../core/watch-condition-alert');
const {sectorFlowReading}=require('../core/candidate-fund-evidence');
const clock=t=>Number.isSafeInteger(t)&&t>0&&t<8e15;
const invalid=r=>historicalInput(r)||marketEvidenceAdverse(r)||r.corporateAction;

function dailyEvidence({row,kline:k,day,now,stock,missing,add,levels}){
 const {code,name}=row;
 const boards=assessRecommendationBoardRisk(stock||{code,name},{
  history:k?.name===name&&!invalid(k)?k:null,now,
  isTradeDay:d=>tradeDay(aShareCalendarDate(+d)),previousTradeDay:d=>previousDay(aShareCalendarDate(+d))
 });
 if(boards.blocked)add('consecutive-boards','已知连续涨停至少 '+boards.maximumKnownConsecutive+' 板，原推荐审核拦截',
   true,boards.evidence.find(e=>e.consecutiveLimitUps===boards.maximumKnownConsecutive)?.knownAt,false);
 if(boards.status==='unknown')missing.push('连续涨停核验');
 if(!Array.isArray(k?.rows)||k.name!==name||k.priceBasis!=='unadjusted'||invalid(k)||
    !clock(k.sourceAt)||k.sourceAt<Date.parse(day+'T15:00:00+08:00')||
    !settledSeries(k,code,day,now,createSettledDailyResearchFilter(now))||
    k.rows.some((r,i)=>invalid(r)||!tradeDay(r.date)||i&&nextDay(k.rows[i-1].date)!==r.date)){
  missing.push('当日结算量价与趋势');
  return;
 }
 const w=washVsDistribute(k.rows,null,day);
 if(w.verdict==='unknown'||w.maUp==null||w.volRatio==null)missing.push('日线趋势与量能');
 if(w.ma20>0)levels.push({label:'收盘 MA20 参考',price:w.ma20,at:k.sourceAt,basis:'washVsDistribute'});
 for(const r of w.reasons.filter(x=>x.side==='distribute')){
  // This is the original explanatory text. The original factor decides
  // direction. Its healthy factors must not cancel an individual warning.
  const id=r.text.split(/[：，]/)[0];
  add('distribution:'+id,r.text,false,k.sourceAt,false);
 }
 const v=evaluateVolumeProcess({...k,source:k.source??k.src,observedAt:k.receivedAt,asOf:now});
 if(!v.processes?.some(p=>p.id==='false_breakout'&&p.status!=='unknown'))missing.push('突破结构');
 for(const p of v.processes||[])if(p.side==='risk'&&p.status==='matched'){
  add(p.id,p.description,false,k.sourceAt,false);
  if(p.reference?.level>0)levels.push({label:'原突破结构参考',price:p.reference.level,
   at:p.reference.knownAt,basis:p.id,date:p.reference.date});
 }
}

// Use only the engine's original, already validated limit-pool grouping.
// A missing group or stale fund ranking cannot turn yesterday's heat into
// a retreat. The transition belongs to this security and this exact sector.
function currentSector(name,state,day,now){
 const rows=name&&name!=='未知'&&Array.isArray(state.sectors)&&state.sectors.filter(s=>s.name===name);
 const receipt=rows?.length===1&&sectorFlowReading(rows[0],now);
 const heat=receipt&&state.sectors.filter(r=>r.code===receipt.code).length===1&&sectorHeat(name,state,now);
 if(!heat||!heat.rank||!clock(receipt.quoteAt)||receipt.quoteAt>now||
    aShareCalendarDate(receipt.quoteAt)!==day||invalid(rows[0]))return null;
 return {name,code:receipt.code,at:receipt.quoteAt,hot:heat.hot,cold:heat.cold,rank:heat.rank,
  researchOnly:!!rows[0].researchOnly};
}
function sectorEvidence({state,row,day,now,previous,missing,add,cache}){
 const name=state.ztGroupingSource&&state.ztBySector&&sectorOfStock(row,state,now);
 const sectors=cache?.sectors;
 const heat=sectors?.has(name)?sectors.get(name):currentSector(name,state,day,now);
 sectors?.set(name,heat);
 if(!heat){
  missing.push('板块热度变化');
  return null;
 }
 const before=previous?.sector;
 const comparable=before?.name===name&&before.code===heat.code&&clock(before.at)&&before.at<=heat.at;
 const retreat=!!(comparable&&heat.cold&&(before.hot&&before.at<heat.at||before.retreat));
 if(retreat)add('sector-retreat:'+heat.code,name+'由热门转冷，板块退潮风险，资金排名第 '+heat.rank,false,
   heat.at,!heat.researchOnly);
 return {name,code:heat.code,at:heat.at,hot:heat.hot,retreat,rank:heat.rank};
}

function gapEvidence({row,day,now,missing,add}){
 const g=row.overnightRisk;
 if(!g||g.code!==row.code||g.status!=='evaluated'||g.tradeDate!==day||
    !clock(g.asOf)||!clock(g.knownAt)||g.knownAt>g.asOf||g.asOf>now||invalid(g)||
    aShareCalendarDate(g.asOf)!==day||!['high','elevated','low'].includes(g.level)){
  missing.push('隔夜低开风险');
  return;
 }
 if(g.level==='low')return;
 const high=riskOverridesOpportunity(g);
 add('overnight-'+g.level,'隔夜低开风险'+(high?'高，机会评分不可抵消':'偏高'),high,g.knownAt,false);
}

function newsEvidence({row,news,now,missing,add}){
 if(news?.schemaVersion!==1||news.code!==row.code||news.checkedAt!==now||invalid(news)){
  missing.push('资讯与重大公告');
  return;
 }
 let matched=false;
 if(news.status==='blocked'&&Array.isArray(news.matches))for(const m of news.matches){
  if(!m||m.code!=null&&m.code!==row.code||m.symbol!=null&&m.symbol!==row.code||
     m.source!=='eastmoney-fast-news'||!/^[a-f0-9]{64}$/.test(m.eventHash)||
     ![m.publishedAt,m.receivedAt,m.knownAt].every(clock)||m.publishedAt>m.receivedAt||
     m.receivedAt>m.knownAt||m.knownAt>now||invalid(m)||
     !['direct-security','explicit-sector'].includes(m.association))continue;
  matched=true;
  add('news:'+m.eventHash,(m.association==='direct-security'?'个股':'关联板块')+'负面资讯命中，原资讯审核拦截',true,m.knownAt);
 }
 if(!matched&&(news.status!=='available'||news.canRecommend!==true))missing.push('负面资讯核验');
 const review=news.issuerDisclosureReview;
 // Original PDF extractor emits literal clues only. These do not establish
 // a material adverse event, a direction, or permission to notify.
 if(review?.status==='context-review-required'&&review.documents?.some(d=>clock(d.knownAt)&&
    (d.code==null||d.code===row.code)&&
    d.knownAt<=now&&/^[a-f0-9]{64}$/.test(d.eventHash)&&d.events?.length))
   missing.push('公告命中需核实的文字线索');
 if(review?.complete!==true||review.limited)missing.push('重大公告覆盖');
}

function priceEvidence({row,stock,now,watch,levels,missing,add,invalidation}){
 if(watch?.condition!=null){
  const c=watch.condition;
  if(watch.code!==row.code||watch.name&&watch.name!==row.name||!validCondition(c)||now>=c.expiresAt){
   missing.push('重点跟踪条件');
  }else if(c.direction==='below'){
   levels.push({label:'本人跟踪下限',price:c.price,expiresAt:c.expiresAt,basis:'watch'});
   const alert=stock&&watchConditionAlert(watch,stock,{now});
   if(alert){
    const condition=alert.watchCondition;
    add('watch:'+condition.key+':'+condition.state,alert.type+' · '+alert.logic,false,stock.quoteAt);
   }
  }
 }
 const p=row.participationPlan;
 if(!p)return;
 // The next-plan publisher and the original nested plan have distinct
 // identifiers. Only that producer may establish a bounded association.
 const planned=['plan','plan-relay'].includes(row.poolId)&&p.strategyId==='nextplan'&&
   clock(row.selectedAt)&&p.createdAt<=row.selectedAt&&aShareCalendarDate(p.dataAt)===row.day;
 if(!verifyPlanIntegrity(p)||p.code!==row.code||p.signal?.code!==row.code||
    p.signal?.name&&p.signal.name!==row.name||p.signalId!==p.signal?.signalId||
    !planned&&p.signalId!==row.signalId||!clock(p.dataAt)||p.dataAt>p.createdAt||
    !clock(p.createdAt)||p.createdAt>now||!clock(p.expiresAt)||now>=p.expiresAt||
    !['raw','unadjusted'].includes(p.calculationEvidence?.priceBasis)||!p.entry||!p.risk){
  missing.push('冻结计划身份、价位或期限');
  return;
 }
 for(const [label,price] of [['原计划失效线',p.risk.initialStop],['原预警线',p.risk.warningLine],['不追高上限',p.entry.noChase]])
  if(Number.isFinite(price)&&price>0)levels.push({label,price,at:p.dataAt,basis:p.termsHash,expiresAt:p.expiresAt});
 invalidation.push(...[p.risk.invalidation].flat(), '触及原计划失效线 '+p.risk.initialStop+' 元');
 if(!stock||stock.quoteAt<p.createdAt)return;
 const current=evaluateParticipationPlan(p,{quote:stock,now});
 if(current.monitoringDegraded)missing.push('计划当前报价');
 else if(['invalid','over-limit'].includes(current.state))
  add('plan:'+p.termsHash+':'+current.state,p.state==='invalid'?'原计划已失效':current.stateReason,true,
   stock.quoteAt,p.state!=='invalid');
}
module.exports={dailyEvidence,sectorEvidence,gapEvidence,newsEvidence,priceEvidence};
