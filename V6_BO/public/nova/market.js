import {strategyHistory} from './strategy-match-history.mjs';
import {isSensitiveKey,scrubSensitiveString} from './phoenix-sensitive.mjs';
import {shortlineScope,shortlineExpiry,presealExpiry,baseWindowClose,boardPoolHeld,boardLinkMatches,boardCoverageLines,dailyEmptyReceipt,dailyPublicationWindow,originalMomentumSpeed,poolArchiveDate,closedPoolArchiveState,verifiedEmptyPool,poolReportedCount,poolReceiptLines,emptyPoolOutcome} from './pool-receipt.mjs';
export {shortlineScope,baseWindowClose,alignedQuantScope,closedPoolArchiveState,verifiedEmptyPool,poolReportedCount,poolReceiptLines,emptyPoolOutcome};
import {batchPanel} from './market-batch-timing.mjs';
export {batchPanel};
import {turnoverDetails} from './exchange-turnover.mjs';
import {checkedClosingPair,checkedSupplement,rankedReview} from './review-pool-contract.mjs';
import {indexReceiptRows} from './reference-index-read.mjs';
import {issuerNote,stockResearchLines,newsRiskFacts} from './news-risk-receipt.mjs';
import {stockChartPeriods,validDailyChartPage,isMinuteChart,historicalStockPeriod,minuteSessionDay,minuteReadout,minuteRefreshAt,previousMinuteIsNewer,dailyCandleReceipt,dailyAmount,dailyPageReceipt,dailyPageLabel} from './stock-chart-periods.mjs';
import {computeOscillators} from './muse-oscillators.mjs';
import {stockCloseBinding,closeStockUrl,checkCloseStock,checkStockMarks} from './stock-close-binding.mjs';
import {createPoolEvidence,originalRules,ruleCard,stateMovement} from './pool-evidence.mjs';
import {mountFourteen} from './close-fourteen.mjs';
import {verifiedArchiveBreadth,retainedReviewUrl,checkedPage,closeUrl,digestUrl,digestFacts,bindScan,quantResearchClock,matchScopeText,alignedQuantScope,liveMatchPageIssue,checkRuleWindow,matchedCloseMarket,sectorFacts,scanFacts,scanOmissionFacts} from './close-scan-panel.mjs';
import {writeWatch,validWatchList} from './account-write.mjs';
import {SCAN_STAGE_LABELS as stages} from './producer-review-contract.mjs';
import {historicalCandleChart as chart} from './historical-candle-chart.mjs';
import {mainlineReadout} from './mainline-readout.mjs';
import {opportunityRadarPanel} from './opportunity-radar.js';
import {createResearchReplay} from './evidence-workbench.mjs';
import {indexContinuityRows,indexHistoryDisclosure,indexHypothesisDisclosure} from './index-continuity-view.mjs';
import {indexWindowRows} from './phoenix-business-readouts.mjs';
import {minutePoint,archivePoints,priceLine,stockDetailTabScrollDelta,projectStockRadarTimeline,stockRadarTimelineView} from './stock-timeline.js';
import {conclusionBar,linkedDecisionPanel} from './decision-view.mjs';
import {stockDailyFacts} from './stock-daily-facts.mjs';
import {createRiskSummary} from './risk-workbench-view.mjs';
import {decisionSectorReader,sectorDay,projectSectorFlows} from './decision-sector-context.mjs';
import {readDecisionBoard,stockConclusion} from './decision-model.mjs';
import {decisionSelectionSummary,decisionReadingGuide} from './decision-brief.mjs';
import {createDrawerRadar} from './intelligence-view.mjs';
export {partitionResearchPicks};
import {focusedSelection,selectionUnconfirmed,invalidPoolObservation,eligiblePick,pickReasons,topSystemPicks,systemPickDay,partitionResearchPicks,opportunityPoolGroups,filterOpportunityPoolGroups} from './system-picks.mjs';
import {sectorRoles,roleBadge,observedBadge} from './stock-roles.js';
import {renderSourceReviewPool} from './review-pool.js';
import {renderParticipationLifecycle} from './participation-lifecycle.js';
import { stockTactics } from './tactics-view.js';
import {archivedDividendPanel} from './dividend-evidence-view.mjs';
import {cardMeasure,dashboardBreadthRatio,breadthPercentLabel,aggregateCandles,projectForwardTracking,projectDecisionBrief,stockReasons,requirePoolReady,sectorLeadershipEvidence,dailyReviewEvidence,newsRows,reviewSupplier,recoveredMetric,marketPhaseName,observedCoverage,coverageValues,coverageCount,turnoverLabel,closeDistribution,limitReasonEvidence,projectCardPrices,cardQuoteExpiry,currentDistribution,currentBreadthSample,baseBreadthSample,intradayMarketTime} from './market-evidence.js';
export {projectDecisionBrief};
import {h,updateReadout,createExpiryRepaint,button,empty,section,field,format,money,percent,direction,dateTime,dayLabel,note,icon,safeLink,table,plainResearchMeaning,professionalDetails} from './ui.js';

export const POOLS=[
 ['ranked','系统精选','按当日证据精选最多 3 只，查看入选理由和观察条件','state:pool'],
 ['quant','量化候选','四策略与实际命中条件','/api/quant-picks'],
 ['auction','竞价共振','开盘前共振线索','/api/auction-resonance'],
 ['intraday','盘中强势','量价异动观察','/api/intraday-strong'],
 ['relay-first','一进二','首板次日的实际候选','state:yierList','edit'],
 ['relay-second','二进三','二板晋级三板的实际候选','state:lianbanList','edit'],
 ['relay-next','连板接力','连板梯队与板块依据','state:lianbanList','edit'],
 ['movement','异动轨迹','涨幅异动与状态变化','state:abMove'],
 ['conditions','十四条件','逐条命中、未命中与缺数状态','state:myrules'],
 ['focused','重点跟踪','服务端已有重点关注','state:focused'],
 ['matches','全部命中','完整扫描与分页快照','/api/v6/matches'],
 ['trend','趋势轨道','趋势票池','state:trendPool'],
 ['ztpre','形态前沿','涨停前形态','state:ztPre'],
 ['scan','全市场扫描','趋势扫描实际结果','state:trendScan'],
 ['steady','稳态上行','连续温和上涨','state:steadyUp'],
 ['smallyang','小阳线','连续小阳线观察','state:smallyang'],
 ['pre','蓄势池','启动前埋伏','state:pre'],
 ['buzhang','补涨链','补涨龙头观察','state:buzhang'],
 ['limits','涨停图谱','实际涨停池','state:ztPool'],
 ['wash','洗盘趋势','洗盘趋势观察','/api/wash-trend','edit'],
 ['preseal','封板前哨','封板前预警','/api/preseal','edit'],
 ['shortline','短线速览','短线速览','/api/shortline','edit']
];
export function quarantineDisplayQuote(stock,review){
 const at=review?.quoteAt;
 if(!stock||stock.binding||review?.status!=='conflict'||review.code!==stock.code||
    !Number.isSafeInteger(at)||at<=0||at>Date.now()||stock.quoteAt>at)return false;
 Object.assign(stock,{price:null,pct:null,quoteAt:at,quoteSource:null,quoteConflict:true,
  quoteReview:review,canTrade:false,canNotify:false});
 return true;
}

export function conflictLines(stamp,review){
  const labels={price:'价格（元）',preClose:'前收（元）',volumeShares:'成交量（股）',amountYuan:'成交额（元）',pct:'涨跌幅（%）',
   high:'最高价',low:'最低价',open:'开盘价',volumeRatio:'量比',speed:'涨速',fiveMinuteChangePct:'五分钟涨跌幅',
   turnover:'换手率',floatCap:'流通市值',mktcap:'总市值',priceBasis:'复权口径'};
  const fields=Object.keys(labels).filter(k=>Array.isArray(review?.conflictFields)&&review.conflictFields.includes(k));
  const records=(Array.isArray(review?.observations)?review.observations:[]).slice(0,2).filter(r=>
    r?.quoteAt===stamp&&Number.isSafeInteger(r.receivedAt)&&r.receivedAt>=stamp&&r.receivedAt<=Date.now()&&typeof r.quoteSource==='string');
  return records.map(r=>[r.quoteSource,'接收 '+dateTime(r.receivedAt),
    ...fields.map(k=>labels[k]+' '+(r[k]??'未知'))].join(' · '));
}

function openingLabel(e){
 return '开盘观察 '+format(e.price)+' 元 · '+e.source+' · 原报价 '+dateTime(e.quoteAt)+
  ' · 接收 '+dateTime(e.receivedAt)+' · 非即时确认';
}
// A restored save can cross 09:30. Never use its timestamp as the observation.
export function auctionReceipt(data,archive,includeRows=false){
 const a=data.auctionEvidence,day=archive.day;
 if(data.freezeUnavailable||!a)return [];
 const start=Date.parse(day+'T00:00:00+08:00');
 if(!day||a.stale||a.eligibleForAuctionEvidence!==true||archive.state==='date-conflict'||poolArchiveDate(a.auctionDay)!==day||
    poolArchiveDate(a.stockSnapshotDay)!==day||!Number.isSafeInteger(a.capturedAt)||
    !Number.isSafeInteger(a.publishedAt)||a.capturedAt<start||a.capturedAt>a.publishedAt||
    a.publishedAt>=start+86400000||a.publishedAt>Date.now())return ['竞价观察时间待核验'];
 const lines=['竞价观察 '+dateTime(a.capturedAt)+' · '+(a.restoredTiming?'原档保存 ':'结果发布 ')+dateTime(a.publishedAt)];
 if(!includeRows||!Array.isArray(data.items))return lines;
 const codes=new Set(),duplicates=new Set();
 for(const row of data.items){
  if(codes.has(row?.code))duplicates.add(row?.code);
  codes.add(row?.code);
 }
 const match=start+565*60000;
 for(const row of data.items){
  const e=row?.openingEvidence,code=row?.code;
  if(typeof code!=='string'||!/^\d{6}$/.test(code))continue;
  const valid=a.phase===3&&!duplicates.has(code)&&!row.sourceConflict&&!row.quoteSourceConflict&&!row.conflict&&!row.withdrawn&&
   e?.code===code&&['eastmoney','tencent'].includes(e.source)&&Number.isFinite(e.price)&&e.price>0&&
   Number.isFinite(e.amount)&&e.amount>0&&Number.isSafeInteger(e.quoteAt)&&Number.isSafeInteger(e.receivedAt)&&
   e.quoteAt>=match&&e.receivedAt<match+300000&&e.quoteAt<=e.receivedAt&&e.receivedAt<=a.capturedAt;
  lines.push(code+' · '+(valid?openingLabel(e):'开盘依据待核验'));
 }
 return lines;
}
export function retainedShortline(data,archive,now=Date.now()){
 const e=data?.evidence,day=archive?.day;
 if(!['same-session','historical'].includes(archive?.state)||!day||poolArchiveDate(data?.snapshotDay)!==day||
    data.marketFrozen!==true||data.snapshotRetained!==true||data.freezeUnavailable!==false||
    data.canTrade!==false||data.canNotify!==false||data.liveCertified!==false||
    !data.screening||!data.timing?.note||!data.cycle?.stage||!e||e.day!==day||
    !poolArchiveDate(e.priorDay)||poolArchiveDate(e.priorDay)>=day||
    ![e.priorKnownAt,e.receivedAt,data.generatedAt,data.snapshotCapturedAt].every(at=>Number.isSafeInteger(at)&&at>0&&at<=now)||
    e.priorKnownAt>data.generatedAt||e.receivedAt>data.generatedAt||data.generatedAt>data.snapshotCapturedAt||
    ![e.receivedAt,data.generatedAt,data.snapshotCapturedAt].every(at=>new Date(at+28800000).toISOString().slice(0,10)===day))return false;
 return !!e.source&&!!e.scope&&Number.isSafeInteger(e.priorCount)&&e.priorCount>0&&
    Number.isSafeInteger(e.currentCount)&&e.currentCount>0&&Array.isArray(e.continued)&&
    e.continued.length<=Math.min(e.priorCount,e.currentCount)&&new Set(e.continued).size===e.continued.length&&
    e.continued.every(code=>typeof code==='string'&&/^\d{6}$/.test(code))&&
    data.strongPositiveRate===e.continued.length/e.priorCount;
}
export function rowsFrom(value,depth=0) {
 if(depth>4||!value)return [];
 if(Array.isArray(value))return value.flatMap(row=>row&&typeof row==='object'&&/^\d{6}$/.test(String(row.code||row.symbol||''))?[{...row,code:String(row.code||row.symbol)}]:rowsFrom(row,depth+1));
 if(typeof value!=='object')return [];
 for(const key of ['items','rows','stocks','pool','hits','list','top','picks','candidates','strong'])if(Array.isArray(value[key]))return rowsFrom(value[key],depth+1);
 return [];
}
const unique=rows=>[...new Map(rows.filter(r=>r?.code).map(row=>[row.code,row])).values()];
const quoteAt=row=>row?.vendorQuoteAt??row?.quoteAt??row?.quoteTimestamp;
const quoteSource=row=>row?.quoteSource||row?.source||row?.quoteProvider||'来源待核验';
export function quoteLabel(row) {const at=quoteAt(row);return Number.isFinite(at)&&at>0?dateTime(at)+' · '+quoteSource(row)+(at>Date.now()?' · 时点异常':Date.now()-at>15000?' · 历史报价':' · 原始报价'):'报价时点待核验 · '+quoteSource(row);}
function quoteExpiries(rows,state,now=Date.now()){
 const peers=rows.map(row=>independentCardQuote(state,row,now));
 const realtime=[...rows.map(quoteAt),...peers.map(q=>q?.quoteAt)]
  .filter(at=>Number.isSafeInteger(at)&&at>0&&at<=now).map(at=>at+15001);
 // A provider can require an earlier repaint than the raw 15 s age.
 for(const q of peers)if(q?.validUntil!==undefined||q?.expiresAt!==undefined){
  const due=cardQuoteExpiry(q);
  if(due>now&&q.quoteAt<=now)realtime.push(due);
 }
 return [...realtime,...rows.map(row=>independentCardBaseQuote(state,row,now)?.expiresAt).filter(Number.isSafeInteger)];
}
const symbolName=row=>row?.name||row?.code||'未选择';
const reasons=stockReasons;
// Candidate-research identity is presentation only: a missing backend field
// stays 未判定, and no value here promotes anything into a formal strategy.
export const NINE_AXIS_RESEARCH_NOTE='九项评分（九维雷达）为候选研究评分，未验证、不晋级正式策略；缺失维度未判定、不补零。';
const identityBool=(value,yes,no)=>value===true?yes:value===false?no:'未判定';
const identityText=value=>typeof value==='string'&&value.trim()?value.trim():'未判定';
export function candidateResearchIdentity(source){
 const factor=source&&typeof source==='object'&&source.candidateFactor&&typeof source.candidateFactor==='object'&&!Array.isArray(source.candidateFactor)?source.candidateFactor:null;
 const own=source&&typeof source==='object'?source:{};
 const hasOwn=['promotionEligible','shadowWorkerEligible','validated'].some(key=>Object.hasOwn(own,key));
 if(!factor&&!hasOwn)return {present:false,status:'undetermined',
  lines:['候选研究身份未判定 · 后端未返回 candidateFactor / promotionEligible / shadowWorkerEligible，不推断为正式策略']};
 const identity=factor||own;
 const promotion=Object.hasOwn(identity,'promotionEligible')?identity.promotionEligible:own.promotionEligible;
 const shadow=Object.hasOwn(identity,'shadowWorkerEligible')?identity.shadowWorkerEligible:own.shadowWorkerEligible;
 const validated=Object.hasOwn(identity,'validated')?identity.validated:own.validated;
 const statusLabel={'descriptive-unvalidated':'描述性未验证','descriptive-only':'仅描述','candidate':'候选研究'}[identity.status]||identityText(identity.status);
 const lines=[
  '候选研究身份 · '+(factor?'因子 '+identityText(factor.id)+' · 版本 '+identityText(factor.version):'因子未判定（后端未返回 candidateFactor，股票代码不作因子标识）')+' · 状态 '+statusLabel,
  '晋级正式策略：'+(promotion===false?'否（不晋级）':promotion===true?'原字段为是，须统一裁定，前端不晋级':'未判定')+
   ' · 影子工作者：'+identityBool(shadow,'原字段为可启用，须统一裁定','否（未启用）')+
   ' · 已验证：'+identityBool(validated,'原字段为是，须统一裁定','否')
 ];
 if(factor)lines.push('预注册：'+identityBool(identity.preregistered,'是','否')+
  ' · 留出集已查看：'+identityBool(identity.holdoutInspected,'是','否')+
  ' · 试错预算已消耗：'+identityBool(identity.trialBudgetConsumed,'是','否')+
  (identity.consumer?' · 消费方 '+identityText(identity.consumer):''));
 return {present:true,status:promotion===false?'candidate-research':'undetermined',lines};
}
const hasCandidateIdentity=row=>!!row&&typeof row==='object'&&(!!row.candidateFactor&&typeof row.candidateFactor==='object'||
 ['promotionEligible','shadowWorkerEligible'].some(key=>Object.hasOwn(row,key)));
const candidateIdentityNode=(source,always=false)=>{
 // Missing candidate identity is shown as 未判定 on every stock card (M1);
 // silence would read as formal-strategy membership. `always` kept for callers.
 void always; void hasCandidateIdentity;
 const identity=candidateResearchIdentity(source);
 return h('div',{class:'fy-candidate-research','data-candidate-research':identity.status},
  identity.lines.map(line=>h('small',{class:'fy-muted'},line)));
};

// Selection-card fields: only values already on the row are shown. Amount,
// turnover, volume ratio and caps appear only when present; selection time,
// strategy names and invalidation always carry an explicit 未判定 when absent.
const cardNum=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
export function stockStrategyNames(row){
 const names=[];
 const add=value=>{
  if(Array.isArray(value))return value.forEach(add);
  const text=typeof value==='string'?value.trim():
   value&&typeof value==='object'?String(value.label||value.name||value.text||value.id||'').trim():'';
  if(text&&!names.includes(text))names.push(text);
 };
 add(row?.signals);add(row?.paths);add(row?.hit);
 return names;
}
// A live pool valuation is an observation on this row, never a later stock overlay.
export function candidateCapCny(source,now=Date.now()){
 if(!source||source.mktcapUnit!=='CNY'||source.mktcapConflict===true||source.totalCap!=null||
    invalidPoolObservation(source)||!systemPickDay(source,null,now)||!Number.isSafeInteger(source.quoteAt)||
    !Number.isSafeInteger(source.receivedAt)||source.receivedAt<source.quoteAt||source.receivedAt>now||
    !Number.isFinite(source.mktcap)||source.mktcap<=0||source.floatCap>source.mktcap)return null;
 return source.mktcap;
}
// Compact readout from the selected row alone. Never infer scale from
// magnitude or format an estimated amount as a reported transaction value.
export function candidateMeasures(row){
 const r=row||{},valid=n=>Number.isFinite(n)&&n>=0;
 const units=new Map([['lots','手'],['手','手'],['shares','股'],['share','股'],['股','股'],
  ['万股','万股'],['万手','万手'],['亿股','亿股']]);
 const size=valid(cardMeasure(r,'volume'))&&units.has(r.volumeUnit)
  ?String(r.volume)+units.get(r.volumeUnit):'待核';
 const estimate=['close-times-volume-estimate','market-cap-times-turnover-estimate'].includes(r.amountMethod);
 const report=r.amountMethod==='reported';
 const mismatch=r.fieldIssues?.f6||r.amountConflict!==undefined&&r.amountConflict!==false||
  r.amountYuan!=null&&(!report||r.amountYuan!==r.amount)||
  r.amountStatus!=null&&!(estimate?['estimate','estimated'].includes(r.amountStatus):r.amountStatus==='reported')||
  report&&(r.amount===0&&r.volumeShares!==0||r.amount>0&&r.volumeShares===0);
 const amount=valid(r.amount)&&r.amountUnit==='CNY'&&!mismatch&&(estimate||report)
  ?(estimate?'估算 ':'')+money(r.amount)+'元':'待核';
 const turnover=valid(cardMeasure(r,'turnover'))?format(r.turnover)+'%':'待核';
 return '成交量 '+size+' · 成交额 '+amount+' · 换手 '+turnover;
}
export function stockCardFieldLines(row,now=Date.now()){
 const source=row&&typeof row==='object'?row:{};
 const lines=[];
 if(['candidatePool','preselect'].includes(source.shortlineSource)&&Number.isSafeInteger(source.originalRank)&&
    source.originalRank>0&&source.canTrade===false&&source.canNotify===false&&
    [source.quoteAt,source.receivedAt,source.evidenceAt].every(t=>Number.isSafeInteger(t)&&t>0&&t<=now)&&
    source.quoteAt<=source.receivedAt&&source.receivedAt<=source.evidenceAt){
  lines.push((source.shortlineSource==='candidatePool'?'精选原池':'预选原池')+'第 '+source.originalRank+' 条 · '+
    (source.boards==null?'连板高度待核':'原记录 '+source.boards+' 连板')+' · 仅供研究');
  lines.push('原报价 '+dateTime(source.quoteAt)+' · 实收 '+dateTime(source.receivedAt)+' · 入选 '+dateTime(source.evidenceAt));
 }
 if(source.boardLink){
  const link=source.boardLink,valid=boardLinkMatches(source,now);
  lines.push(valid&&link.status==='observed'?'东财成分 '+link.boardCode+' · 行情 '+dateTime(link.memberAt)+
   ' · 名单接收 '+dateTime(link.receivedAt)+(link.leaderCode?' · 龙头 '+link.leaderCode+' · 涨停池接收 '+dateTime(link.limitAt):'')+
   ' · 仅供当日研究':'板块成分或龙头关系待核实');
  const r=source.boardRiskEvidence;
  lines.push(!r||r.code!==source.code||!Number.isSafeInteger(r.reviewedAt)||r.reviewedAt>now?'本股连板风险待核实':
   r.blocked===true?'本股连板风险已触发排除':r.status==='observed-below-exclusion'&&r.blocked===false?
    '本股已知连板高度低于排除线':'本股连板风险待核实');
 }
 const flow=[['成交额',cardMeasure(source,'amount'),v=>money(v)+' 元'],
  ['换手率',cardMeasure(source,'turnover'),v=>format(v,2)+'%'],
  ...(source.volRatioBasis==='reported-amount'
   ?[['量比',cardNum(source.volumeRatio),v=>format(v,2)],['成交额 / 前5日均额',cardNum(source.volRatio),v=>format(v,2)+' 倍']]
   :[['量比',cardNum(source.volumeRatio??source.volRatio),v=>format(v,2)]])]
  .filter(([,v])=>v!==null&&v>=0).map(([label,v,f])=>label+' '+f(v));
 if(flow.length)lines.push(flow.join(' · '));
 if(source.volRatioBasis==='reported-amount'){
  const v=source.contraction;
  const valid=v?.status==='observed'&&v.code===source.code&&v.researchOnly===true&&
   Number.isSafeInteger(v.receivedAt)&&v.receivedAt>0&&v.receivedAt<=now&&
   [v.start,v.recentStart,v.end].every(d=>poolArchiveDate(d)===d)&&v.start<v.recentStart&&v.recentStart<v.end&&
   v.end<=new Date(v.receivedAt+28800000).toISOString().slice(0,10)&&
   Number.isSafeInteger(source.quoteAt)&&source.quoteAt>0&&source.quoteAt<=now&&
   v.end<new Date(source.quoteAt+28800000).toISOString().slice(0,10)&&
   Number.isSafeInteger(v.recent5Shares)&&v.recent5Shares>0&&Number.isSafeInteger(v.recent5Shares*3)&&
   Number.isSafeInteger(v.prior15Shares)&&v.prior15Shares>0&&v.contracted===(v.recent5Shares*3<v.prior15Shares);
  lines.push(valid?'截至 '+v.end+' · 近5日共 '+v.recent5Shares+' 股，前15日共 '+v.prior15Shares+
    ' 股 · 近5日均量'+(v.contracted?'缩小':'未缩小')+'，仅作观察':
   '历史缩量未判定 · 缺少同股、连续且已收盘的成交量依据');
 }
 const caps=[['总市值',source.totalCap==null?candidateCapCny(source,now):cardNum(source.totalCap)],['流通市值',cardMeasure(source,'floatCap')]]
  .filter(([,v])=>v!==null&&v>0).map(([label,v])=>label+' '+money(v)+' 元');
 if(caps.length)lines.push(caps.join(' · '));
 const selectedAt=[source.selectedAt,source.firstSeenAt,source.at]
  .find(v=>Number.isSafeInteger(v)&&v>0);
 lines.push('入选时间 '+(selectedAt?dateTime(selectedAt)+(selectedAt>now?' · 时点异常，待核验':''):
  '未判定 · 原记录未返回 selectedAt / firstSeenAt / at'));
 const strategies=stockStrategyNames(source);
 lines.push('策略 '+(strategies.length?strategies.slice(0,6).join(' / ')+
  (strategies.length>6?' 等 '+strategies.length+' 项':''):
  '未判定 · 原记录未返回 signals / paths / hit'));
 const stop=[source.stop,source.invalidPrice,source.stopPrice]
  .map(cardNum).find(v=>v!==null&&v>0);
 const invalidText=[source.invalid,source.invalidWhen]
  .flatMap(v=>Array.isArray(v)?v:[v])
  .filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim());
 lines.push(stop!==undefined?'失效位 '+format(stop)+' 元'+
   (invalidText.length?' · 失效条件 '+invalidText.join('；'):''):
  invalidText.length?'失效位未判定 · 失效条件 '+invalidText.join('；'):
  '失效位未判定 · 原记录未返回 stop / invalidPrice 或失效条件，不代表无风险');
 return lines;
}
// C02 coverage: counts are shown with their denominator and gaps. A missing
// receipt is 未判定, never 正常/ok, and a zero counter is not source health.
const coverageInt=value=>Number.isSafeInteger(value)&&value>=0?value:null;
export function pushThrottleLine(pushGov){
 if(!pushGov||typeof pushGov!=='object'||Array.isArray(pushGov))
  return '推送节流暂未取得 · 后端未返回 pushGov，不标正常，也不代表已送达';
 const used=coverageInt(pushGov.used??pushGov.sentToday??pushGov.today);
 const quota=coverageInt(pushGov.quota??pushGov.cap??pushGov.limit);
 const unlimited=pushGov.unlimited===true;
 const left=coverageInt(pushGov.left);
 const throttled=coverageInt(pushGov.throttled??pushGov.dropped);
 const lowProb=coverageInt(pushGov.lowProb);
 const maxPerCode=coverageInt(pushGov.maxPerCode),cooldown=coverageInt(pushGov.cooldownMin);
 const reached=!unlimited&&quota!==null&&quota>0&&used!==null&&used>=quota;
 const status=reached?'已达今日上限':used===null||quota===null&&!unlimited?'暂未取得':'未达上限（仅节流计数，不代表送达）';
 const part=(label,value,suffix='')=>label+' '+(value===null?'暂未取得':value+suffix);
 return '推送节流 · '+status+' · '+part('今日已发',used)+' · 上限 '+(unlimited?'不限（原字段）':quota===null?'暂未取得':quota)+
  ' · '+part('剩余',left)+' · '+part('重复/冷却拦下',throttled)+' 条 · '+part('低概率拦下',lowProb)+' 条 · '+
  part('单票上限',maxPerCode)+' · '+part('冷却',cooldown,' 分钟')+' · 归属日 '+(typeof pushGov.day==='string'&&pushGov.day.trim()?pushGov.day.trim():'暂未取得');
}
export function sectorCoverageLine(flow,state={}){
 const rows=Array.isArray(flow?.rows)?flow.rows.length:null,total=coverageInt(flow?.total);
 const rejected=Array.isArray(flow?.rejected)?flow.rejected.length:null;
 const age=typeof state?.sectorsAgeSec==='number'&&Number.isFinite(state.sectorsAgeSec)&&state.sectorsAgeSec>=0?state.sectorsAgeSec:null;
 const coverage=rows!==null&&total!==null&&total>0&&rows<=total?format(rows/total*100,1)+'%（已核 '+rows+' / 原始 '+total+' 条）':'暂未取得（无原始分母，不标 0% 或 100%）';
 const partial=rows!==null&&total!==null&&total>0&&rows<total?' · 部分覆盖，不代表全板块':'';
 return '板块资金覆盖率 '+coverage+' · 未通过原来源/口径检查 '+(rejected===null?'暂未取得':rejected+' 条')+
  ' · 板块日 '+(typeof (flow?.day||state?.sectorsDay)==='string'&&(flow?.day||state?.sectorsDay).trim()?(flow?.day||state?.sectorsDay).trim():'暂未取得')+' · 数据年龄 '+(age===null?'暂未取得':format(age,0)+' 秒（原字段）')+partial;
}
export function dataQualityCoverageLines(state={}){
 const day=sectorDay(state.sectorsDay||state.snapshotFieldDays?.sectors);
 const flow=projectSectorFlows(state||{},{day});
 return [pushThrottleLine(state.pushGov),sectorCoverageLine(flow,state)];
}
export function providerLimitLine(row){
 const name=reviewSupplier(row?.provider)||'来源未判定';
 if(!row||typeof row!=='object'||row.stateUnavailable)return name+' · 限流状态未判定（状态不可读），不标正常';
 const c403=coverageInt(row.responses403),c429=coverageInt(row.responses429);
 const cooldown=typeof row.cooldownLeftMs==='number'&&Number.isFinite(row.cooldownLeftMs)&&row.cooldownLeftMs>0?row.cooldownLeftMs:null;
 const shared=typeof row.sharedStartWaitMs==='number'&&Number.isFinite(row.sharedStartWaitMs)&&row.sharedStartWaitMs>0?row.sharedStartWaitMs:null;
 const counts='HTTP 403 '+(c403===null?'未判定':c403+' 次')+' · HTTP 429 '+(c429===null?'未判定':c429+' 次');
 const state=cooldown?'退避中，剩余 '+seconds(cooldown):c403===null||c429===null?'计数未判定':
  c403===0&&c429===0?'本进程计数为 0（不代表源端正常）':'已有受限响应计数';
 return name+' · '+counts+' · '+state+(shared?' · 共享限频等待 '+seconds(shared):'');
}
// C03 per-stock evidence: thresholds/factors/counter-evidence keep their
// original values; anything absent is 未判定 instead of a fabricated pass.
export function stockConditionEvidence(row){
 const source=row&&typeof row==='object'?row:{};
 const raw=Array.isArray(source.conditionEvidence)?source.conditionEvidence:
  Array.isArray(source.conditions)?source.conditions:[];
 const ops={'>':(a,b)=>a>b,'>=':(a,b)=>a>=b,'<':(a,b)=>a<b,'<=':(a,b)=>a<=b,'===':(a,b)=>a===b,'!==':(a,b)=>a!==b,'=':(a,b)=>a===b,'!=':(a,b)=>a!==b};
 const conditions=raw.filter(item=>item&&typeof item==='object'&&!Array.isArray(item)).map(item=>{
  const value=typeof item.value==='number'&&Number.isFinite(item.value)?item.value:null;
  const threshold=typeof item.threshold==='number'&&Number.isFinite(item.threshold)?item.threshold:null;
  const operator=typeof item.operator==='string'&&Object.hasOwn(ops,item.operator)?item.operator:null;
  const computed=value!==null&&threshold!==null&&operator?ops[operator](value,threshold):null;
  const declared=typeof item.satisfied==='boolean'?item.satisfied:null;
  const satisfied=computed!==null&&declared!==null&&computed!==declared?null:computed??declared;
  return {id:identityText(item.id),label:identityText(item.label||item.id),value,threshold,operator,
   satisfied:satisfied===true?'满足':satisfied===false?'未满足':'未判定',
   reason:computed!==null&&declared!==null&&computed!==declared?'原判定与数值复算冲突':
    threshold===null?'未记录阈值':value===null?'因子值缺失':operator===null?'比较规则缺失':null,
   source:identityText(item.source),updatedAt:Number.isSafeInteger(item.updatedAt)&&item.updatedAt>0?item.updatedAt:null};
 });
 const dims=source.dims&&typeof source.dims==='object'&&!Array.isArray(source.dims)?source.dims:{};
 const factors=Object.entries(dims).map(([label,value])=>({label,
  value:typeof value==='number'&&Number.isFinite(value)?value:null}));
 for(const [label,value] of [['评分',source.score],['原模型估计',source.prob],['排序值',source.fused]])
  if(value!==undefined)factors.push({label,value:typeof value==='number'&&Number.isFinite(value)?value:null});
 const texts=value=>(Array.isArray(value)?value:[value]).filter(item=>typeof item==='string'&&item.trim()).map(item=>item.trim());
 const counter=[...texts(source.risks),...texts(source.selectionRisk),...texts(source.risk),
  ...texts(source.invalid),...texts(source.invalidWhen),...texts(source.negativeEvidence),
  ...(Array.isArray(source.counterEvidence?.directions)?source.counterEvidence.directions.flatMap(direction=>
   texts(direction?.observations?.map(item=>item?.field||item?.conditionId))):[])];
 const coverage=source.conditionCoverage&&typeof source.conditionCoverage==='object'?source.conditionCoverage:null;
 const covered=Array.isArray(coverage?.covered)?coverage.covered.length:null;
 const missing=Array.isArray(coverage?.missing)?coverage.missing:[];
 const coverageLine=coverage?'条件覆盖 · 状态 '+(coverage.status==='partial'?'部分覆盖（完整性未判定）':identityText(coverage.status))+
  ' · 已覆盖 '+(covered===null?'未判定':covered+' 条')+' · 缺项 '+missing.length+' 项'+
  (missing.length?'（'+missing.slice(0,8).map(item=>identityText(item?.id||item)).join('、')+'）':''):
  '条件覆盖未判定 · 原记录未返回 conditionCoverage，非空条件不代表完整策略';
 return {conditions,factors,counter:[...new Set(counter)],coverageLine,
  candidate:candidateResearchIdentity(source)};
}
function stockConditionEvidenceNode(row){
 const evidence=stockConditionEvidence(row);
 const valueText=value=>value===null?'未判定':value.toLocaleString('zh-CN',{maximumFractionDigits:4});
 return section('逐票阈值 · 因子 · 反证','原记录数值与阈值分列；缺失标未判定，不补零、不推断通过',
  h('p',{class:'fy-muted'},evidence.coverageLine),
  candidateIdentityNode(row),
  evidence.conditions.length?h('ul',{class:'fy-evidence-list','data-stock-conditions':row?.code||''},
   evidence.conditions.map(item=>h('li',{},item.label+' · 因子值 '+valueText(item.value)+' '+(item.operator||'比较规则未判定')+
    ' 阈值 '+valueText(item.threshold)+' · '+item.satisfied+(item.reason?'（'+item.reason+'）':'')+
    ' · 来源 '+item.source+' · '+(item.updatedAt?dateTime(item.updatedAt):'时点未判定')))):
   note('逐票阈值未判定 · 原记录未返回 conditionEvidence / conditions'),
  evidence.factors.length?h('p',{},'因子/评分 · '+evidence.factors.map(item=>item.label+' '+valueText(item.value)).join(' / ')):
   note('因子值未判定 · 原记录未返回 dims / score / prob / fused'),
  evidence.counter.length?h('div',{},h('strong',{},'反证与失效'),h('ul',{class:'fy-evidence-list'},
   evidence.counter.map(item=>h('li',{},item)))):
   note('反证未判定 · 原记录未返回风险/失效/反向证据，不代表无风险'));
}
const sectorLeadershipLabel=(status,proof={})=>status==='tied'&&proof.openingAuction?'同属开盘集合竞价':status==='pending'&&
 ({checking:'同日资料核验中',failed:'最近核验未完成','source-incomplete':'已核对 · 资料不足','not-applicable':'该样本不适用','historical-unavailable':'该日不在当前批次'})[proof.verificationStatus]||({
 'early-spread':'较强线索 · 先封后扩散','early-limited':'同业封板扩散有限',following:'已有同业先封',tied:'同刻封板',pending:'待核验'
})[status];
const stockCardObservations=new WeakMap(),currentQuoteIndexes=new WeakMap();
function independentQuote(state,code){
 const rows=state?.dashboard?.rows;if(!Array.isArray(rows))return null;
 let index=currentQuoteIndexes.get(rows);
 if(!index||index.length!==rows.length){
  // Cache positions, not mutable observations. Read the current row and quote.
  index={length:rows.length,rows:new Map(rows.map((r,i)=>[r?.code,i]).filter(([key])=>typeof key==='string'))};
  currentQuoteIndexes.set(rows,index);
 }
 let position=index.rows.get(code);
 if(position===undefined||rows[position]?.code!==code){
  position=rows.findIndex(r=>r?.code===code);if(position<0)return null;index.rows.set(code,position);
 }
 const row=rows[position];
 return row?.code===code&&row.currentQuote?.code===code?row.currentQuote:null;
}
// Retain a veto only while this exact card receipt is open. Another
// publication or a different receipt has its own lifetime.
const withdrawnCardReceipts=new WeakMap();
function withdrawnCardQuote(state,batch,q){
 const id=q?.quoteRecordId,d=state?.dashboard;
 if(!batch||typeof id!=='string'||!/^[a-f0-9]{64}$/.test(id))return false;
 if(withdrawnCardReceipts.get(batch)===id)return true;
 if(state?.authenticated!==true||state.sessionRole!=='edit'||d?.observedAt!==batch.publishedAt||
    d?.snapshotVersion!==batch.snapshotVersion||!Array.isArray(d?.withdrawnQuoteRecordIds)||
    !d.withdrawnQuoteRecordIds.includes(id))return false;
 withdrawnCardReceipts.set(batch,id);
 return true;
}
export function independentCardQuote(state,row,now=Date.now()){
 const shared=independentQuote(state,row?.code),batch=row?.currentCardObservation;
 if(state?.marketClock?.trading===false||state?.trading===false||state?.closeSession||state?.isSnapshot||state?.dashboard?.isSnapshot)return null;
 if(!batch)return shared;
 const {publishedAt,quote,snapshotVersion}=batch,dashboard=state?.dashboard;
 if(!Number.isSafeInteger(publishedAt)||publishedAt<=0||publishedAt>now||!/^[a-f0-9]{64}$/.test(snapshotVersion||''))return shared;
 // A newer shared generation invalidates cached overlays, even when the
 // symbol has disappeared from its selected rows or now has no eligible quote.
 const sharedAt=dashboard?.observedAt??shared?.publishedAt;
 const usable=quote&&quote.code===row.code&&quote.publishedAt===publishedAt&&
    quote.canTrade===false&&quote.canNotify===false&&quote.verifiedLive===false&&!withdrawnCardQuote(state,batch,quote);
 if(sharedAt===publishedAt&&dashboard?.snapshotVersion){
  if(dashboard.snapshotVersion!==snapshotVersion)return null;
  const rows=Array.isArray(dashboard.rows)?dashboard.rows:[];
  const peer=rows.find(item=>item?.code===row.code);
  // Only an absent code can rely on its independent pool receipt alone.
  // A present code with a revoked or empty slot cannot revive an old card.
  if(peer&&(!shared||peer.quoteReview?.status==='conflict'||rows.findLast(item=>item?.code===row.code)!==peer))return null;
  if(shared?.focus===true&&shared.publishedAt>publishedAt){
   const prior=quote??batch.baseQuote;
   if(state.authenticated!==true||state.sessionRole!=='edit'||shared.quoteUse!=='display-only'||
      shared.canTrade!==false||shared.canNotify!==false||shared.verifiedLive!==false||
      !Number.isSafeInteger(shared.publishedAt)||shared.publishedAt>now||
      !Number.isSafeInteger(shared.quoteAt)||prior&&!(shared.quoteAt>prior.quoteAt))return null;
   return shared;
  }
 }
 // Compare the actual source clocks before choosing between publications.
 // A newer generation can revoke a price, never roll its timestamp back.
 if(usable&&shared&&Number.isSafeInteger(shared.quoteAt)&&Number.isSafeInteger(quote.quoteAt)&&
    shared.tradeDate===quote.tradeDate&&shared.priceBasis===quote.priceBasis){
  if(shared.quoteAt===quote.quoteAt&&(shared.price!==quote.price||
      shared.pct!=null&&quote.pct!=null&&shared.pct!==quote.pct))
   return {code:row.code,quoteSourceConflict:true,observations:[shared,quote]};
  if(sharedAt>publishedAt&&shared.quoteAt<quote.quoteAt)return null;
  if(sharedAt<publishedAt&&shared.quoteAt>quote.quoteAt)return shared;
 }
 if(sharedAt>publishedAt)return boundRepeatedQuote(shared,quote);
 if(!usable)return null;
 if(shared?.publishedAt===publishedAt&&!['price','pct','quoteAt','receivedAt','tradeDate','quoteSource','priceBasis','quoteRecordId'].every(key=>shared[key]===quote[key]))return null;
 return boundRepeatedQuote(quote,shared);
}
// Repeated copies of the same source tick can only shorten its lifetime.
function boundRepeatedQuote(q,peer){
 if(!q||!peer||q.quoteAt!==peer.quoteAt||q.quoteSource!==peer.quoteSource||
    q.tradeDate!==peer.tradeDate||q.priceBasis!==peer.priceBasis)return q;
 const limits=[q.validUntil,q.expiresAt,peer.validUntil,peer.expiresAt].filter(v=>v!==undefined);
 if(!limits.length)return q;
 if(limits.some(v=>!Number.isSafeInteger(v)||v<q.quoteAt))return null;
 const validUntil=Math.min(...limits);
 return q.validUntil===validUntil?q:{...q,validUntil};
}
export function independentCardBaseQuote(state,row,now=Date.now()){
 if(typeof row?.code!=='string'||!/^\d{6}$/.test(row.code)||state?.marketClock?.trading!==true||state.trading===false||
    state.closeSession||state.isSnapshot||state.dashboard?.isSnapshot||
    ['historicalStrategyArchive','historicalClose','marketFrozen','snapshotRetained','quoteSourceConflict','sourceConflict','conflict'].some(key=>row[key]===true)||
    row.pickSource==='收盘观察精选')return null;
 const day=state.marketClock.day,close=baseWindowClose(now);
 if(!close||day!==new Date(now+28800000).toISOString().slice(0,10)||
    [row.poolDay,row.sourceTradeDate,row.tradeDate].some(value=>value!=null&&value!==''&&reviewDate(value)!==day))return null;
 const dashboard=state.dashboard,rows=Array.isArray(dashboard?.rows)?dashboard.rows:[];
 const sharedRow=rows.find(item=>item?.code===row.code);
 if(sharedRow&&rows.findLast(item=>item?.code===row.code)!==sharedRow)return null;
 const overlay=row.currentCardObservation;
 const time=t=>Number.isSafeInteger(t)&&t>0&&t<=now;
 const baseExpiry=q=>q.validUntil===undefined&&q.expiresAt===undefined?q.quoteAt+600001:cardQuoteExpiry(q,true);
 const version=id=>typeof id==='string'&&/^[a-f0-9]{64}$/.test(id);
 const valid=(q,publishedAt,snapshotVersion)=>q?.code===row.code&&time(publishedAt)&&version(snapshotVersion)&&
  q.publishedAt===publishedAt&&q.tradeDate===day&&q.priceBasis==='unadjusted'&&version(q.quoteRecordId)&&
  Number.isFinite(q.price)&&q.price>0&&typeof q.quoteSource==='string'&&q.quoteSource.trim()&&
  q.quoteStatus==='base-observation'&&q.quoteUse==='display-only'&&q.canTrade===false&&q.canNotify===false&&q.verifiedLive===false&&
  time(q.quoteAt)&&time(q.receivedAt)&&q.quoteAt<=q.receivedAt&&q.receivedAt<=publishedAt&&
  baseExpiry(q)>now&&baseWindowClose(q.quoteAt)===close&&baseWindowClose(publishedAt)===close&&
  ['sourceConflict','quoteSourceConflict','conflict','withdrawn','retracted','revoked','invalidated','superseded','expired',
   'delayed','isDelayed','synthetic','simulated','fixture','mock','readOnlyBackup'].every(key=>q[key]===undefined||q[key]===false);
 const shared=valid(sharedRow?.baseQuote,dashboard?.observedAt,dashboard?.snapshotVersion)?sharedRow.baseQuote:null;
 const local=valid(overlay?.baseQuote,overlay?.publishedAt,overlay?.snapshotVersion)&&
  !withdrawnCardQuote(state,overlay,overlay.baseQuote)?overlay.baseQuote:null;
 const sameQuote=(a,b)=>['quoteRecordId','quoteAt','receivedAt','price','pct','quoteSource'].every(key=>a[key]===b[key]);
 const disagreement=(a,b)=>a.quoteAt===b.quoteAt&&
  (a.price!==b.price||a.pct!=null&&b.pct!=null&&a.pct!==b.pct);
 if(overlay&&time(dashboard?.observedAt)&&dashboard.observedAt===overlay.publishedAt&&
    (dashboard.snapshotVersion!==overlay.snapshotVersion||sharedRow&&(!shared||!local||!sameQuote(shared,local))))return null;
 const dashboardAt=dashboard?.observedAt;
 const useShared=!overlay||time(dashboardAt)&&
  (dashboardAt>overlay.publishedAt||dashboardAt===overlay.publishedAt&&!!sharedRow);
 const prior=useShared?local:shared,quote=boundRepeatedQuote(useShared?shared:local,prior),current=independentCardQuote(state,row,now);
 if(!quote||current?.quoteSourceConflict===true||prior&&(prior.quoteAt>quote.quoteAt||disagreement(prior,quote))||
    current&&(disagreement(current,quote)||current.publishedAt===quote.publishedAt&&!sameQuote(current,quote)))return null;
 const at=quoteAt(row);
 if(Number.isSafeInteger(at)&&(at>quote.quoteAt||at===quote.quoteAt&&
    !['qfq','hfq'].includes(row.priceBasis)&&(Number.isFinite(row.price)&&row.price!==quote.price||
     Number.isFinite(row.pct)&&Number.isFinite(quote.pct)&&row.pct!==quote.pct)))return null;
 return {quote,expiresAt:Math.min(baseExpiry(quote),close)};
}
// Bind the historical price privately to the drawer identity. Neither the
// selection fields nor the record price are inputs to the decision panel.
const focusComparisons=new WeakMap();
export function stockPriceReadout(row,ctx,showBase=true){
 const archived=row.historicalStrategyArchive===true;
 const observation=archived?null:independentCardQuote(ctx.state,row);
 const read=projectCardPrices(row,observation),r=read.record,q=read.current;
 const base=showBase&&!q?independentCardBaseQuote(ctx.state,row)?.quote:null;
 const proof=x=>[x.day||'交易日未知',x.quoteAt?dateTime(x.quoteAt):'源端报价时间未知',x.source||(x===r&&row.limitMapRecord?'东方财富涨停池':'来源未知'),
  x.receivedAt?'取得 '+dateTime(x.receivedAt):'采集时间未知',
  ({unadjusted:'未复权口径',qfq:'前复权口径',hfq:'后复权口径',unknown:'价格口径待核验'})[x.priceBasis]||null,x.status].filter(Boolean).join(' · ');
 const allowBatch=!archived&&!row.historicalClose&&!row.historicalOnly&&!row.closeSnapshotId&&
   !row.valuationQuote&&!row.decisionPlan&&!row.sourceConflict&&!row.quoteSourceConflict&&
   !row.withdrawn&&!row.retracted&&row.quoteReview?.status!=='conflict'&&
   (!row.tradeDate||reviewDate(row.tradeDate)===ctx.state?.marketClock?.day);
 return h('div',{class:'fy-stock-prices'},
  allowBatch&&h('small',{hidden:true,class:'fy-quote-time','data-batch-code':row.code,
    'data-record-at':q?.quoteAt??base?.quoteAt??r.quoteAt??0,'data-record-price':q?.price??base?.price??r.price??''}),
  !archived&&h('div',{class:'fy-stock-meta','data-price-role':'current'},h('small',{},'当前行情'),
   q?h('strong',{class:direction(q.pct)},format(q.price)):h('strong',{},'待核验'),
   q&&Number.isFinite(q.pct)?h('span',{class:direction(q.pct)},percent(q.pct)):null),
  !archived&&h('small',{class:'fy-quote-time'},q?proof(q)+(observation?.quoteRecordId?' · 报价编号 '+observation.quoteRecordId:''):read.reason),
  observation?.quoteSourceConflict===true&&Array.isArray(observation.observations)&&h('small',{class:'fy-quote-time','data-conflicting-quotes':''},
   '待核对 · '+observation.observations.map(x=>[x.quoteSource,format(x.price),dateTime(x.quoteAt),'接收 '+dateTime(x.receivedAt),x.quoteRecordId||'编号缺失'].join(' ')).join(' / ')),
  base&&h('div',{class:'fy-stock-meta','data-price-role':'base'},h('small',{},'10 分钟基础价 · 仅供观察'),
   h('strong',{},format(base.price)),Number.isFinite(base.pct)&&h('span',{},percent(base.pct))),
  base&&h('small',{class:'fy-quote-time'},proof({day:base.tradeDate,quoteAt:base.quoteAt,receivedAt:base.receivedAt,
   source:base.quoteSource,priceBasis:base.priceBasis})+' · 报价编号 '+base.quoteRecordId),
  h('div',{class:'fy-stock-meta','data-price-role':'record'},h('small',{},'原记录价（非当前行情）'),
   r.price!==null?h('strong',{},format(r.price)):h('small',{},'价格未知'),
   Number.isFinite(r.pct)?h('span',{},percent(r.pct)):null),
  h('small',{class:'fy-quote-time'},proof(r)));
}
function closeTrendEvidence(x){
 const metric=(v,unit)=>Number.isFinite(v)?v+unit:'待核实';
 return h('div',{class:'fy-pick-why','data-close-trend-code':x.code},
  h('p',{},'原榜第 '+x.closeTrendRank+' 位 · 趋势分 '+x.trendScore+' / 100'+(x.inTrend?' · '+x.channel+'通道':'')),
  h('p',{},'近 8 日小阳 '+x.yang8+' 根 · 最长连涨 '+x.runMax+' 天 · 日涨幅合计 '+x.sum8+'%'),
  h('p',{},'5 日均线 '+x.ma5+' 元 · 20 日均线 '+x.ma20+' 元 · 60 日均线 '+metric(x.ma60,' 元')),
  h('p',{},'流通市值 '+metric(x.capYi,' 亿元')+' · 20 日平均振幅 '+metric(x.amp20,'%')+
    ' · 距 '+Math.min(60,x.historyBars)+' 日高点回撤 '+x.dd60+'%'),
  h('p',{},'前日成交额 '+format(x.previousAmount/10000)+' 万元 · 当日 '+format(x.amount/10000)+' 万元 · 日线涨幅 '+x.barPct+'%'),
  h('small',{},(x.proxy?'量价条件通过':'量价条件未通过')+' · '+x.historySource+' 前复权日线 '+x.historyBars+' 根 · 取得 '+dateTime(x.historyReceivedAt)));
}

function trendEvidence(row){
 const e=row.researchEvidence,metric=(v,unit)=>Number.isFinite(v)?v+unit:'未判定';
 return h('div',{class:'fy-pick-why','data-trend-evidence':row.code},
  h('p',{},e.tradeDate+' · '+e.source+' 日线 · 取得 '+dateTime(e.receivedAt)),
  row.trendProof==='ztPre'?h('p',{},'次日封板估值 '+metric(row.ztP,'%')+' · 基准 '+metric(row.base,'%')+' · 溢价 '+metric(row.lift,' 个百分点')):
  row.trendProof==='steadyUp'?h('p',{},'连涨 '+metric(row.run,' 天')+' · 累计 '+metric(row.cum,'%')+' · 20 日均线 '+metric(row.ma20,' 元')+' · 5 日与 20 日均量比 '+metric(row.volTrend,' 倍')):
  h('p',{},'次日触板估值 '+metric(row.ztP,'%')+' · 基准 '+metric(row.baseZt,'%')+' · 溢价 '+metric(row.lift,' 个百分点')),
  row.trendProof==='ztPre'?h('p',{},'近 5 日涨幅 '+metric(row.sum5,'%')+' · 5 日与 20 日均量比 '+metric(row.volR,' 倍')):
  row.trendProof==='steadyUp'?h('p',{},'次日触板估值 '+metric(row.ztP,'%')):
  h('p',{},'次日涨幅至少 3% 估值 '+metric(row.upP,'%')),
  h('p',{},row.why||'形态样本依据待核验'),
  row.trendProof==='ztPre'?h('p',{},'20 日回撤 '+metric(row.dd20,'%')+' · 5 日平均振幅 '+metric(row.amp,'%')):
  h('p',{},'流通市值 '+metric(row.capYi,' 亿')+' · 20 日平均振幅 '+metric(row.amp20,'%')+
   (row.trendProof==='trendScan'?' · 60 日回撤 '+metric(row.dd60,'%'):'')));
}
export function presealFacts(data){
 let checked=true;
 try{presealExpiry(data,data.generatedAt);}catch{checked=false;}
 const c=checked?data.presealScope:null;
 const ready=checked&&Number.isSafeInteger(data.sealedN)&&data.sealedN>=0&&Number.isSafeInteger(data.preN)&&
   data.preN>=0&&data.preN<=data.sealedN&&(data.sealedN===0?data.preRate==null:
     data.preRate===+(data.preN/data.sealedN*100).toFixed(1));
 return {day:poolArchiveDate(data.day)||'日期待核',
  summary:ready?'在池 '+data.sealedN+' 只 · 封板前发现 '+data.preN+' 只 · 占比 '+(Number.isFinite(data.preRate)?data.preRate+'%':'暂无分母'):'当日涨停池待确认',
  source:'按全池去重统计，列表筛选不改变分母。'+
    (c?'原池 '+c.providerRows+' 只，快照补录 '+c.supplemented+' 只。留档 '+c.eventStocks+' 只，其中在池 '+c.poolEventStocks+' 只。':'')+
    (data.sources?.length?' 来源 '+data.sources.join('、'):'')+
    (data.asOf?' · 最近回执 '+dateTime(data.asOf):'')+(data.sourceRecheckPending?' · 保留记录，待复核':'')};
}
export function presealEventText(row){
 return (row.via||'途径待核')+' · '+(row.result||'结果待核')+
   (row.priorAt?' · '+row.priorVia+'留档 '+dateTime(row.priorAt):' · 未确认提前发现')+
   (row.firstSealAt?' · 首封记录 '+dateTime(row.firstSealAt):'');
}
export function momentumSpeedLine(row){
 const p=row?.speedObservation;
 if(!p)return null;
 if(!originalMomentumSpeed(row))return '原生涨速依据待核对';
 return '东财 f22 原生涨速 '+p.value+'%'+(p.supplemented?'（同刻补齐）':'')+
  ' · 原时点 '+dateTime(p.quoteAt)+' · 接收 '+dateTime(p.receivedAt)+' · 来源未标定统计窗口';
}
export function stockCard(row,ctx,showBase=false) {
 const originalAt=quoteAt(row),archived=row.historicalStrategyArchive===true;
 const day=reviewDate(row.poolDay||row.sourceTradeDate||row.tradeDate)||(Number.isSafeInteger(originalAt)&&originalAt>0&&originalAt<=Date.now()?new Date(originalAt+28800000).toISOString().slice(0,10):null);
 const linked=!archived&&day&&day===reviewDate(ctx.state?.review?.date)?ctx.state.review.items?.find(r=>r.code===row.code):null;
 const study=ctx.state?.dabanke,detail=!archived&&day&&study?.day===day&&study.knownAt<=Date.now()?study.facts?.[row.code]:null;
 // The source pool already renders its own dated, deduplicated evidence.
 const cause=row.sourceReviewOnly?null:limitReasonEvidence(row,row.reasonRaw||row.reason,day)||limitReasonEvidence(linked,linked?.reasonRaw,day)||
  (detail?.logic?{reason:detail.logic,reasonSource:'打板客同日梯队'}:null);
 const badge=observedBadge(row,detail),roleInfo=archived?null:sectorRoles(ctx.state,day).get(row.code);
 const matched=reasons(row),why=row.selectionWhy||matched.slice(0,Array.isArray(row.hitIds)?6:3).join('；'),
  risk=row.selectionRisk||(row.blocked===true?'已被风控拦截':row.riskLevel||null);
 const researchLabel=archived?'历史记录':row.formalSignal===true||row.signalClass==='formal'?'正式信号':row.pickSource==='收盘观察精选'||row.signalClass==='observation'?'观察候选':'研究形态（非正式决策）';
 const condEvidence=stockConditionEvidence(row);
 const card=h('button',{type:'button',class:'fy-stock-card','data-code':row.code,'data-signal-card':'research','aria-label':'研究 '+symbolName(row),onClick:e=>ctx.selectStock(row.code,stockCardObservations.get(card),e.currentTarget)},
  h('div',{class:'fy-stock-head'},h('div',{},h('strong',{},symbolName(row)),h('span',{class:'fy-muted'},row.code),roleBadge(roleInfo)),badge?h('span',{class:'fy-score-ring'},badge.value,h('small',{},badge.caption==='评分'?'评分（非上涨概率）':badge.caption)):null),
  row.speedObservation&&h('small',{class:'fy-muted','data-native-speed':row.code},momentumSpeedLine(row)),
  stockPriceReadout(row,ctx,showBase),h('small',{class:'fy-muted'},row.sector||row.industry||'板块未知'),
  h('small',{class:'fy-muted fy-signal-card-kind','data-pick-readout':row.pickSource||'research'},researchLabel+' · 非执行计划'),
  candidateIdentityNode(row),
  row.limitMapRecord&&h('small',{class:'fy-muted','data-limit-map-code':row.code},
   '东方财富封板记录 · '+row.poolDay+' · 首封 '+(/^([01]\d|2[0-3])[0-5]\d[0-5]\d$/.test(row.firstSeal)?
    row.firstSeal.replace(/^(..)(..)(..)$/,'$1:$2:$3'):'待核验')+' · 原始接收 '+dateTime(row.receivedAt)),
  row.historyScope==='forming-session'&&h('small',{class:'fy-muted','data-history-through':row.historyThrough},
   '未收盘日线 '+row.historyThrough+' · '+row.historySource+' · 取得 '+dateTime(row.historyReceivedAt)),
  row.historyScope==='previous-settled-session'&&h('small',{class:'fy-muted','data-history-through':row.historyThrough},
   '历史日线截至 '+row.historyThrough+' · '+row.historySource+' · 取得 '+dateTime(row.historyReceivedAt)+' · 当日换手率倍数待核'),
  row.presealEvent&&h('small',{'data-preseal-event':row.code},presealEventText(row)),
  row.trendProof&&trendEvidence(row),
  row.closeTrendRank&&closeTrendEvidence(row),
  row.quoteSourceConflict&&Array.isArray(row.poolEvidence)&&h('p',{class:'fy-watch-reason','data-conflicting-quotes':''},'同一时点来源价格冲突 · '+row.poolEvidence.filter(proof=>quoteAt(proof.row)===quoteAt(row)&&Number.isFinite(proof.row.price)).map(proof=>proof.pool+' '+format(proof.row.price)).join(' / ')),
  row.researchLevel&&h('p',{class:'fy-pick-why'},h('strong',{},row.researchLevel),' · '+row.researchBasis),
  row.poolLabels?.length&&h('div',{class:'fy-reason-tags'},row.poolLabels.map(label=>h('span',{class:'fy-tag'},label))),
  row.poolDay&&h('small',{class:'fy-muted'},'结果日期 '+dayLabel(row.poolDay)),
  cause&&h('p',{class:'fy-watch-reason'},'涨停原因 · '+cause.reason+' · '+reviewSupplier(cause.reasonSource)),
  row.sectorLeadership&&row.sectorLeadership!=='pending'&&h('small',{class:'fy-muted','data-sector-leadership':row.sectorLeadership},
   '带动性 · '+sectorLeadershipLabel(row.sectorLeadership)),
  h('div',{class:'fy-reason-tags'},matched.slice(0,3).map(reason=>h('span',{class:'fy-tag'},reason))),
  row.openingEvidence?.code===row.code&&row.openingEvidence&&h('small',{class:'fy-muted','data-opening-code':row.code},
    openingLabel(row.openingEvidence)),
  row.auctionPct!=null&&h('small',{class:'fy-muted'},'竞价涨幅 '+percent(row.auctionPct)),
  stockCardFieldLines(row).map(line=>h('small',{class:'fy-muted','data-stock-field-line':row.code},line)),
  row.closeObservation&&h('small',{class:'fy-quote-time'},['独立收盘观察',row.poolDay,
   row.closeObservation.quoteSource||row.closeObservation.detailSource||'来源待核对',
   quoteAt(row.closeObservation)?dateTime(quoteAt(row.closeObservation)):'源时点未知',
   '换手率 '+(Number.isFinite(row.closeObservation.turnover)?percent(row.closeObservation.turnover):'未知'),
   row.closeObservation.quoteRecordId?'报价编号 '+row.closeObservation.quoteRecordId:'编号未知'].join(' · ')),
  row.pickSource==='收盘观察精选'&&h('small',{class:'fy-quote-time'},[row.poolDay,reviewSupplier(row.detailSource||row.pickSource)].join(' · ')),
  h('p',{class:'fy-pick-why fy-signal-stock-basis'},h('strong',{},'研究依据 · '),why||'原记录未提供具体依据'),
  row.selectionWhy&&detail&&(detail.performance||detail.history||detail.patterns?.length||detail.risks?.length||detail.dragon)&&h('p',{class:'fy-muted'},[detail.performance,detail.history,...(detail.patterns||[]),...(detail.risks||[]),...(detail.dragon?['龙虎榜披露买入第 '+detail.dragon.rank+' 名']:[])].filter(Boolean).join(' · ')),
  h('p',{class:'fy-muted fy-signal-stock-risk'},h('strong',{},'风险与观察 · '),risk||'未返回逐股风险说明，不代表无风险'),
  h('p',{class:'fy-muted','data-stock-counter':row.code},h('strong',{},'反证与失效 · '),condEvidence.counter.length?condEvidence.counter.join('；'):'未判定 · 原记录未返回反证/失效条件，不代表无风险'),
  h('small',{class:'fy-muted'},condEvidence.coverageLine),
  h('span',{class:'fy-stock-open'},'打开研究面板 ',icon('arrow')));
 stockCardObservations.set(card,row);
 return card;
}
export function replaceKeepingStockFocus(host,...children) {
 const focused=document.activeElement;
 const code=focused?.classList?.contains('fy-stock-card')&&host.contains(focused)?focused.dataset.code:'';
 host.replaceChildren(...children);
 if(/^\d{6}$/.test(code))host.querySelector('button.fy-stock-card[data-code="'+code+'"]')?.focus({preventScroll:true});
}
// A background poll can finish between Escape and the next keyboard action.
// Keep the focused button connected while replacing the board, and update the
// observation its click handler opens even if only the underlying evidence changed.
function refreshPoolList(host,_background,children){
 updateReadout(host,...children);
}
const roleLabel=row=>({leader:'龙头',deputy:'龙二',mid:'中军',follow:'跟风'})[row?.role]||'';
const finite=value=>typeof value==='number'&&Number.isFinite(value);
export function detailedStockCard(row,ctx,showBase=false) {
 const strength=row.sectorStrength||{};
 const metrics=[['封单 / 成交额',finite(row.sealRatio)?format(row.sealRatio*100,0)+'%':'未知'],['开板次数',finite(row.breakCount)?format(row.breakCount,0):'未知'],['换手率',finite(row.turnover)?format(row.turnover,1)+'%':'未知'],['封单额',money(row.sealAmount)],['流通市值',money(row.floatCap)],['主力净额',row.mainInflow==null?'未知':money(row.mainInflow)],['封单 / 流通市值',finite(row.sealStrength)?format(row.sealStrength,2)+'%':'未知']];
 return h('article',{class:'fy-panel fy-section'},
  h('div',{class:'fy-inline'},button(symbolName(row)+' '+row.code,()=>ctx.selectStock(row.code,row),'quiet'),roleBadge(sectorRoles(ctx.state,reviewDate(row.poolDay||row.tradeDate)).get(row.code))||(roleLabel(row)?h('strong',{},roleLabel(row)):null),row.level&&h('span',{class:'fy-tag'},row.level+'进'+(row.targetLevel||row.level+1)),row.mainline&&h('span',{class:'fy-tag'},'主流板块'),h('span',{class:'fy-tag'},row.sector||'板块待核验')),
  h('p',{},finite(row.fused)?'排序值 '+format(row.fused,1)+' · 原模型估计 '+format(row.prob,1):finite(row.prob)?'原模型估计 '+format(row.prob,1):finite(row.score)?'评分 '+format(row.score,1):'评分待核验'),
  (finite(row.fused)||finite(row.prob))&&h('small',{class:'fy-muted'},'模型估计和排序值不等于经验证的胜率。'),
  candidateIdentityNode(row),stockConditionEvidenceNode(row),
  stockPriceReadout(row,ctx,showBase),h('div',{class:'fy-grid four'},metrics.map(([label,value])=>h('div',{class:'fy-item','data-field':label==='快照价'?'price':null},h('small',{},label),h('br'),h('strong',{},value)))),
  strength.theme&&h('p',{},'板块联动：'+strength.theme+' · '+format(strength.score,0)+' 分 · '+(strength.grade||'强弱待核验')+' · 同主线涨停 '+format(strength.sectorZT,0)+' 只 · 最高 '+format(strength.maxLb,0)+' 板'),
  h('h3',{},'入选依据'),h('p',{},reasons(row).join('；')||'接口未返回依据。'),
  row.mainlineBasis&&h('p',{class:'fy-muted'},'主线依据：'+row.mainlineBasis),
  h('p',{class:'fy-muted'},'结果日期 '+dayLabel(row.poolDay)+' · '+quoteLabel(row)),
  h('small',{class:'fy-muted'},'以上为原接口记录。旧字段可能使用默认值，0 不自动视为已确认的真实观测。'),
  h('details',{class:'fy-details'},h('summary',{},'完整条件与原始记录'),renderEvidence(row)));
}
export function sectorRoleCards(state,day,ctx) {
 const sourceDay=reviewDate(state.snapshotFieldDays?.ztBySector||state.ztDay);
 if(!day||sourceDay!==day)return note('板块角色数据日期 '+(sourceDay||'未知')+'，未与本次复盘一致，暂不混入。');
 const groups=Array.isArray(state.ztBySector)?state.ztBySector:[];
 return groups.length?h('div',{class:'fy-grid two'},groups.map(group=>h('article',{class:'fy-item'},h('h3',{},group.sector),h('p',{},'涨停 '+format(group.count,0)+' 只'),
  h('div',{class:'fy-reason-tags'},(group.stocks||[]).map(row=>{
   const badge=sectorRoles(state,day,group.sector).get(row.code)||(roleLabel(row)?{key:row.role,label:roleLabel(row),evidence:group.sector+' · 同日板块分类记录'}:null);
   const label=h('span',{},roleBadge(badge),' ',row.name||row.code,row.lb>0?' · '+row.lb+'板':'',row.strong?' · 题材强势':'');
   return row.code?button(label,()=>ctx.selectStock(row.code,{...row,poolDay:day,sector:group.sector}),'quiet'):label;
  }))))):empty('本期无板块分类记录');
}
function nextPlanWindow(plan) {
 const sourceDay=poolArchiveDate(plan?.date);
 if(!sourceDay)return {issue:'未取得可核验的计划生成日，不能判定为零命中。需补同日扫描及计划记录后核对。'};
 // Missing calendar coverage is represented by the server's 下一交易日 marker.
 // Never reinterpret a corrupt date as that marker or guess the next open day.
 const apply=poolArchiveDate(plan.applyDate),nested=plan.plan?.applyDate;
 const malformed=value=>value!=null&&value!==''&&value!=='下一交易日'&&!poolArchiveDate(value);
 if(sourceDay>new Date(Date.now()+28800000).toISOString().slice(0,10)||
    [plan,plan.plan].some(r=>r?.sourceDay!=null&&poolArchiveDate(r.sourceDay)!==sourceDay)||
    plan.plan?.date!=null&&poolArchiveDate(plan.plan.date)!==sourceDay||
    malformed(plan.applyDate)||malformed(nested)||
    nested!=null&&poolArchiveDate(nested)!==apply||
    apply&&(apply<=sourceDay||[0,6].includes(new Date(apply).getUTCDay())))
  return {issue:'计划日期冲突，暂停展示，待核对原计划。'};
 return {sourceDay,apply};
}
// Both the full state and the compact digest are display inputs. Never
// combine rows from different lists or recover an explicitly missing list.
function planIdentityMatches(row,window){
 const p=row?.participationPlan;
 const agrees=v=>v==null||v===row.code;
 const datesMatch=r=>(r?.applyDate==null||!!window.apply&&poolArchiveDate(r.applyDate)===window.apply)&&
  (r?.sourceDay==null||poolArchiveDate(r.sourceDay)===window.sourceDay);
 return typeof row?.code==='string'&&/^\d{6}$/.test(row.code)&&agrees(row.symbol)&&datesMatch(row)&&
  (p==null||typeof p==='object'&&!Array.isArray(p)&&p.code===row.code&&agrees(p.symbol)&&datesMatch(p)&&
    (p.signal==null||typeof p.signal==='object'&&!Array.isArray(p.signal)&&
     agrees(p.signal.code)&&agrees(p.signal.symbol)&&datesMatch(p.signal)));
}
function unavailablePlan(r){
 return r&&(r.invalid===true||r.withdrawn||r.revoked||r.conflict||
   ['unavailable','withdrawn','retracted','expired','invalid','conflict','stale'].includes(r.status));
}
export function checkPlanSummary(plan){
 const stamp=nextPlanWindow(plan);
 if(stamp.issue)return stamp;
 const full=Object.hasOwn(plan,'plan'),picked=full?plan.plan?.picked:plan.picked;
 if(!Array.isArray(picked)||full&&Object.hasOwn(plan,'picked')||
    plan.relay!=null&&!Array.isArray(plan.relay)||unavailablePlan(plan)||unavailablePlan(plan.plan))
  return {issue:'计划名单未核实，不能判定为零命中。'};
 const rows=[...picked,...(plan.relay||[])];
 if(!rows.every(row=>planIdentityMatches(row,stamp))||
    new Set(rows.map(r=>r.code)).size!==rows.length)
  return {issue:'证券编号缺失或冲突，请核对原计划。'};
 const count=full?plan.plan.count:plan.count;
 if(plan.cand!=null&&(!Number.isSafeInteger(plan.cand)||plan.cand<rows.length)||
    count!=null&&(!Number.isSafeInteger(count)||count<picked.length||count>0&&!picked.length||
      plan.cand!=null&&plan.cand<count))
  return {issue:'计划名单与候选数不符，暂不展示。'};
 if(!rows.length)return {issue:'本次记录未列入选股票，需核实扫描范围。'};
 return {...stamp,picked,rows};
}
// A historical name remains useful for investigation. Missing date, price
// terms, risk stop or a revoked participation assessment cannot imply entry.
export function planReference(row,apply){
 const p=row.participationPlan,range=row.entry;
 const expired=t=>!Number.isSafeInteger(t)||t<=Date.now();
 if(!apply||typeof row.name!=='string'||!row.name.trim()||[row,p,p?.signal].some(unavailablePlan)||
    row.referenceUnavailable||row.referenceExpiresAt!=null&&expired(row.referenceExpiresAt)||
    row.canParticipate===false||!p&&row.canParticipate!=null||
    !Array.isArray(range)||range.length!==2||!range.every(n=>Number.isFinite(n)&&n>0)||
    range[0]>range[1]||!Number.isFinite(row.stop)||row.stop<=0||row.stop>=range[0]||
    p!=null&&(p.schema!=='fayo-participation-plan/v1'||p.state!=='ready'||p.canParticipate!==true||
      p.monitoringDegraded||expired(p.expiresAt)||!Array.isArray(p.missing)||p.missing.length||
      p.entry?.low!==range[0]||p.entry?.high!==range[1]||p.risk?.initialStop!==row.stop))return null;
 return {entry:range,stop:row.stop,target:Number.isFinite(row.target)&&row.target>0&&
  (!p||p.targets?.[0]?.high===row.target)?row.target:null};
}
export function nextPlanCards(state,day,ctx) {
 const {sourceDay,apply,issue,picked,rows}=checkPlanSummary(state.nextplan);
 if(issue)return note(issue);
 if(!day||sourceDay!==day)return note('次日计划生成日 '+sourceDay+'，未与本次复盘一致，暂不混入。');
 const values=(arr,alt)=>Array.isArray(arr)&&arr.length?arr.join('；'):alt||'未返回';
 return h('div',{class:'fy-stack'},h('p',{},'生成日 '+sourceDay+' · 适用 '+(apply||'下一交易日（日期待核验）')),
  rows.map(row=>{
   const p=row.participationPlan,ref=planReference(row,apply);
   const stop=p?.state==='invalid'||p?.state==='over-limit'||p?.monitoringDegraded||
    Number.isSafeInteger(p?.expiresAt)&&p.expiresAt<=Date.now();
   const dims=['板块','资金','量比','技术','纪律'].map(k=>k+' '+(Number.isFinite(row?.dims?.[k])?row.dims[k]:'未判定'));
   return h('article',{class:'fy-item'},button(symbolName(row)+' '+row.code,()=>ctx.selectStock(row.code,row),'quiet'),
    h('p',{},(Array.isArray(picked)&&picked.includes(row)?'主计划':'涨停接力')+' · 评分 '+(Number.isFinite(row.score)?row.score:'未判定')+' · '+dims.join(' / ')),
    candidateIdentityNode(row),
    h('p',{},stop?'已失效或暂停，仅供历史核查':!ref?'依据待核，仅供查阅':'生成时状态 · '+(p?.stateLabel||row.grade||'未核验')),
    ref&&p?.stateReason&&h('p',{},'原判定：'+p.stateReason),
    h('p',{},'历史参考区间 '+(ref?ref.entry.map(x=>format(x)).join(' ～ ')+' · 失效参考 '+format(ref.stop)+' · 目标参考 '+format(ref.target):'未核实，不提供价位')),
    h('p',{},'依据：'+values(row.reasons,row.reason)),h('p',{},'风险：'+values(row.risks,row.risk||'未返回风险，不代表无风险')),
    h('p',{},'确认条件：'+values(row.confirm)),h('p',{},'失效条件：'+values(row.invalid)));
  }),
  note('展示现有模型计划，价位为生成时参考；需结合下一交易日新行情确认，未确认时不执行。'));
}
const indexProvider=source=>({'tencent-index':'腾讯指数','tencent-qt':'腾讯行情','sina-index':'新浪指数'})[source]||source;
export function recoveryDisclosure(state){
 const r=state?.marketRecovery;
 const phase=({scheduled:'等待调度',searching:'正在采集',partial:'已取得部分观测',ready:'本轮已完成'})[r?.phase];
 const info=[r?.referenceDay?'目标交易日 '+r.referenceDay:'',phase||'等待服务端采集回执',
   Number.isFinite(r?.lastAttemptAt)&&r.lastAttemptAt>0?'最近尝试 '+dateTime(r.lastAttemptAt):'',
   Number.isFinite(r?.lastSuccessAt)&&r.lastSuccessAt>0?'最近成功 '+dateTime(r.lastSuccessAt):'',
   Number.isFinite(r?.nextRetryAt)&&r.nextRetryAt>0?'下次重试 '+dateTime(r.nextRetryAt):''];
 const sources=(Array.isArray(r?.sources)?r.sources:[]).filter(x=>x?.name);
 return h('details',{class:'fy-details fy-recovery-status'},h('summary',{},'行情来源与补采状态'),
  indexHistoryDisclosure(state.indexWindowResearch?.history)?h('p',{},indexHistoryDisclosure(state.indexWindowResearch.history)):null,
  // indexWindowResearch 仅 edit+盘中下发；字段存在才显模式/可比日/条数，缺失不冒充无异动。
  indexWindowRows(state.indexWindowResearch).map(([label,value])=>h('p',{},label+'：'+value)),
  state.indexWindowResearch?.events?.filter(event=>event.validUntil>Date.now()).map(event=>h('p',{},
   event.code+' · '+event.windowMinutes+'分钟变动 '+format(event.returnPct)+'% · 超出此前 '+event.referenceDays+
   ' 个可比日同时段的绝对变动范围 · 原因待核 · '+indexProvider(event.source)+' '+dateTime(event.quoteAt)+
   (event.investigation?.currentLocalEvidence===true?' · 同窗当前证据 '+event.investigation.evidenceHashes.length+' 条'+
    ' · 明确关联个股 '+(event.investigation.relatedSecurities||[]).slice(0,5).join('、')+
    ' · 明确提及板块 '+((event.investigation.explicitSectors||[]).slice(0,5).join('、')||'未知')+' · 仅关联线索，原因待核':
    event.investigation?.status==='cached-window-checked'?' · 有界缓存中暂无可核关联':' · 消息证据不可用')+
   (event.investigation?.initialEvidenceCount>(event.investigation.evidenceHashes||[]).length?' · 原关联未全部通过当前复核':'')+
   (event.investigation?.truncated?' · 缓存检查有截断':'')+indexHypothesisDisclosure(event.investigation))),
  indexContinuityRows(state.indexWindowResearch?.continuity,Date.now()).map(e=>h('p',{},
   e.code+' · '+e.windowMinutes+'分钟 · '+e.label+' · 原异动方向 '+e.direction+' · 研究版本 '+e.revision+
   ' · 当前变动 '+format(e.returnPct)+'% · '+indexProvider(e.source)+' '+dateTime(e.quoteAt)+' · '+e.note)),
  state.indexChannels?.length?h('section',{'aria-label':'盘中渠道回执'},h('h3',{},'盘中渠道回执'),
   h('ul',{},state.indexChannels.map(x=>h('li',{},indexProvider(x.source)+' · '+(x.quoteAt?x.count+' 个指数 · 源端 '+dateTime(x.quoteAt):
    x.status==='reading'?'正在读取':x.status==='unavailable'?'本次请求未成功':'本次未返回当日有效报价')+(x.checkedAt?' · 检查 '+dateTime(x.checkedAt):'')))),
   state.marketDistribution?.quoteAt?h('p',{},state.marketDistribution.source+' · '+dateTime(state.marketDistribution.quoteAt)):
   state.breadthChannel?h('p',{},'打板客盘中分布 · '+(state.breadthChannel.reason||'本轮口径未通过核对')+' · '+dateTime(state.breadthChannel.checkedAt)):null,
   state.auctionObservations?.items?.length?h('p',{},'竞价回执 '+state.auctionObservations.day+' · '+state.auctionObservations.items.length+' 只 · '+[...new Set(state.auctionObservations.items.flatMap(r=>[r.sealSource,r.source]).filter(Boolean))].join(' / ')):null):null,
  h('p',{class:'fy-muted'},info.filter(Boolean).join(' · ')),
  sources.length?h('ul',{},sources.map(x=>h('li',{},x.name+' · '+(x.status==='available'?'已取得观测':'等待重试')))):null);
}
export function observedMarketValues(recovery,fields){
 return fields.flatMap(([key,label,unit])=>{
  const row=recoveredMetric(recovery,key);
  const scoped=['upLimit','downLimit','breakRate'].includes(key)?'专题池'+label:key==='amount'?turnoverLabel(row):label;
  const value=typeof row?.value==='number'?row.value.toLocaleString('zh-CN',{maximumFractionDigits:2}):row?.value;
  return row?[h('div',{class:'fy-kpi fy-observed-value'},h('span',{},scoped),h('strong',{},value+(unit||'')),
   h('small',{},(row.historical?'上次有效 · ':'')+row.date+' · '+row.source),
   h('small',{},'历史收盘参考（非盘中） · '+(row.scope||'统计范围未提供')+' · '+(Number.isSafeInteger(row.quoteAt)?'源端 '+dateTime(row.quoteAt):'原始统计时点未提供')+' · 取得 '+dateTime(row.knownAt)),plainResearchMeaning(label)?h('small',{class:'fy-muted'},plainResearchMeaning(label)):null)]:[];
 });
}
export function coveragePanel(recovery){
 const rows=observedCoverage(recovery);
 if(!rows.length)return null;
 return h('details',{class:'fy-details fy-coverage'},h('summary',{},'分市场和样本明细 · '+rows.length+' 组'),rows.map(r=>h('article',{},
  h('strong',{},r.scope+' · '+(r.complete?'已核对该范围':'已覆盖部分')),h('span',{},coverageValues(r)),
  h('small',{},coverageCount(r)+' · '+r.day+' · '+r.source),
  h('small',{},'取得 '+dateTime(r.knownAt)))));
}
const liveMarket=state=>state.marketClock?.trading===true||state.trading===true;
function sessionDistribution(state,day,live=true,now=Date.now()){
 const today=state.marketClock?.day||new Date(now+28800000).toISOString().slice(0,10);
 if(live&&(liveMarket(state)||!state.closeSession&&state.marketClock?.day))
  return currentDistribution(state.marketDistribution,today,now);
 const native=closeDistribution(state.marketRecovery,day,now);
 if(native||liveMarket(state))return native;
 return day===closeSessionDay(state)?verifiedArchiveBreadth(state,day,now):null;
}
export function distributionPanel(state,requestedDay){
 const day=requestedDay||closeSessionDay(state)||state.marketRecovery?.referenceDay;
 const r=sessionDistribution(state,day,requestedDay===undefined);
 if(!r){
  if(requestedDay!==undefined||!liveMarket(state))return null;
  const sample=baseBreadthSample(state)||currentBreadthSample(state);
  return h('section',{class:'fy-distribution','aria-label':'当前盘中统计待核验'},h('h3',{},'当前盘中统计不可用'),
   h('p',{},'尚未取得同交易日、有效时点和明确统计范围的全市场分布。历史收盘参考另列。'),
   sample?h('div',{},h('h4',{},sample.market||'盘中行情样本（非全市场）'),h('p',{},sample.day+' · 快照 '+dateTime(sample.at)+' · '+sample.source+' · 已采集 '+format(sample.count,0)+' 只 · 源端统计时点待核验'),
    h('div',{class:'fy-count-strip'},[['上涨',sample.adv],['下跌',sample.dec]].map(([label,n])=>h('div',{},h('span',{},label),h('strong',{},format(n,0)))))):null);
 }
 const intraday=r.kind==='market-distribution-intraday',local=r.kind==='local-close-breadth';
 const scan=matchedCloseMarket(state);
 const margin=state.external?.items?.margin;
 const datedMargin=margin?.date&&margin.date<=r.day&&['sse+szse','sse+eastmoney-szse'].includes(margin.source)&&margin.unit==='CNY'&&
  margin.canTrade===false&&margin.canNotify===false&&margin.verifiedLive===false&&!margin.stale&&
  Number.isSafeInteger(margin.receivedAt)&&margin.receivedAt<=Date.now()&&typeof margin.note==='string';

 return h('section',{class:'fy-distribution','aria-label':local?'历史收盘样本':intraday?'全市场盘中分布':'全市场收盘分布'},h('h3',{},r.scope+(intraday?' · 盘中':' · 收盘')),
  h('p',{class:'fy-muted'},r.day+' · 源端 '+dateTime(r.quoteAt)+' · '+r.source+' · 采集 '+dateTime(r.knownAt)+' · 取得有效行情 '+format(r.observed,0)+' / '+format(r.total,0)+' 只'+(intraday?' · 盘中统计（15分钟内）':' · 历史收盘参考')),
  h('div',{class:'fy-count-strip'},[['上涨',r.adv],['下跌',r.dec],['平盘',r.flat],['涨停',r.upLimit],['跌停',r.downLimit]].map(([label,n])=>
   h('div',{},h('span',{},label),h('strong',{},format(n,0))))),
  scan?h('p',{class:'fy-muted','data-close-market-batch':scan.snapshotId},
   '腾讯收盘有量样本 '+scan.market.observed+' / '+scan.market.total+' 只 · 批次 '+scan.snapshotId+' · ',h('a',{href:'#/opportunities/scan'},'查看同批扫描回执')):null,
  datedMargin?h('p',{class:'fy-muted','data-margin-day':r.day},margin.note+' · 日频披露，非实时行情'):null,
  r.buckets?h('details',{class:'fy-details'},h('summary',{},'查看 11 档涨跌分布'),h('div',{class:'fy-dbk-grid'},
   Object.entries({limit_up:'涨停',over_7:'涨幅超过7%',up_5_7:'涨5%至7%',up_3_5:'涨3%至5%',up_0_3:'涨0%至3%',flat:'平盘',down_0_3:'跌0%至3%',down_3_5:'跌3%至5%',down_5_7:'跌5%至7%',below_7:'跌幅超过7%',limit_down:'跌停'})
    .filter(([key])=>Number.isSafeInteger(r.buckets[key])).map(([key,label])=>h('div',{class:'fy-dbk-fact'},h('small',{},label),h('strong',{},r.buckets[key]+' 只'))))):null,
  h('details',{class:'fy-details'},h('summary',{},'统计来源与口径'),
   h('p',{},r.source+' · '+dateTime(r.quoteAt)+' · '+(r.total-r.observed)+' 只未计入涨跌分布。涨停计入上涨，跌停计入下跌。'),
   local?h('p',{},'本地历史日档 · 仅供复盘 · 涨跌停标记缺失。',Number.isFinite(r.amountYuan)?'样本成交额 '+format(r.amountYuan/1e8,2)+' 亿元':'样本成交额未齐'):
   safeLink('https://www.dabanke.com/index-'+r.day.replaceAll('-','')+'.html',intraday?'逐项核对盘中分布':'逐项核对收盘分布')));
}
// Read-only index labels are not execution-price admission decisions.
export function indexOverviewQuoteKind({useQuote,target,intradayQuote,actual,today,lastSession,originalAt,now,conflict}){
 const intraday=useQuote&&(!target||intradayQuote);
 const kind=intraday?(actual===today?'今日盘中报价':'历史盘中报价'):
  actual===today?'今日收盘':actual&&actual===lastSession?'上一交易日收盘':'最近有效收盘';
 if(useQuote&&conflict)return kind+' · 来源冲突，待核验';
 if(useQuote&&(!Number.isSafeInteger(originalAt)||originalAt<=0||originalAt>now))return kind+' · 原始报价时点待核验';
 if(intraday&&actual===today)return kind+(now-originalAt>15000?' · 已超过15秒（非实时）':' · 单源观测');
 return kind;
}
// The producer timestamps the market overview, not every ecology statistic.
export function marketOverviewExternalEvidence(raw,day,now=Date.now()){
 if(!raw||!day||raw.day!==day||!['盘中','收盘'].includes(raw.mode)||
    !Number.isSafeInteger(raw.knownAt)||raw.knownAt<=0||raw.knownAt>now||
    new Date(raw.knownAt+28800000).toISOString().slice(0,10)<day)return null;
 const market=raw.market,at=market?.quoteAt,cutoff=Date.parse(day+'T15:00:00+08:00');
 const validTime=Number.isSafeInteger(at)&&at>0&&at<=raw.knownAt&&
  new Date(at+28800000).toISOString().slice(0,10)===day&&
  (raw.mode==='盘中'?at<cutoff:at>=cutoff);
 const amount=validTime&&market.amountLabel==='沪深北成交额'&&Number.isFinite(market.amount)&&market.amount>=0&&
  typeof market.amountText==='string'&&market.amountText.trim()?{
   label:market.amountLabel,text:market.amountText,quoteAt:at,
   status:raw.mode==='收盘'?'收盘参考':now-at>15*60000?'盘中旧统计（超过15分钟）':'盘中统计（非逐笔实时）'
  }:null;
 const sealing=Array.isArray(raw.ecology)?raw.ecology.find(r=>r?.label==='当日封板'&&typeof r.display==='string'&&r.display.trim()):null;
 return {day,knownAt:raw.knownAt,mode:raw.mode,amount,sealing:sealing?.display||null};
}
export function marketOverviewParts(state,{homeDay}={}){
 const target=liveMarket(state)?null:closeSessionDay(state),recovery=state.marketRecovery,day=target||recovery?.referenceDay;
 const wide=sessionDistribution(state,day);
 const histories=(recovery?.indexSeries||[]).filter(v=>v.day===day&&v.knownAt<=Date.now());
 const summary=summarizeReview(state.review),mood=recoveredMetric(recovery,'emotion',day),trend=recoveredMetric(recovery,'trend',day);
 const indexAvailability=[],indexRows=[];
 const indices=[['1.000001','上证指数'],['0.399001','深证成指'],['0.399006','创业板指']].map(([code,name])=>{
  const series=histories.find(v=>v.code===code),bars=series?.bars||[],quote=state.dashboard?.indices?.find(v=>v.code===code);
  const at=quoteAt(quote),stamp=Number.isSafeInteger(at)&&at>0&&at<=Date.now()?new Date(at+28800000).toISOString().slice(0,10):null;
  const hasClosingBar=!!target&&bars.at(-1)?.[0]===target&&Number.isFinite(bars.at(-1)?.[1]);
  const useQuote=stamp&&(!hasClosingBar||at>=Date.parse(target+'T15:00:00+08:00'))&&Number.isFinite(quote.price)&&quote.price>0&&(quote.source||quote.quoteSource||quote.quoteProvider)&&(target?stamp===target:stamp===(state.marketClock?.day||new Date(Date.now()+28800000).toISOString().slice(0,10)));
  const price=useQuote?quote.price:bars.at(-1)?.[1],change=useQuote?quote.pct:series?.change;
  // No per-index sparkline card here: the trend chart lives once in the
  // market window (indexChartPanel) from these same bars.
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
  const actual=useQuote?stamp:series?.day;
  const lastSession=reviewDate(state.marketClock?.previousDay||state.marketClock?.lastTradingDay||state.marketRecovery?.referenceDay||state.closeSession?.day);
  const intradayQuote=useQuote&&at<Date.parse(stamp+'T15:00:00+08:00');
  const now=Date.now();
  const originalAt=useQuote&&Number.isSafeInteger(quote.receivedAt)&&quote.receivedAt>=at&&quote.receivedAt<=now&&
    (quote.vendorQuoteAt===at||quote.quoteAt===at&&['tencent-index','sina-index'].includes(quote.quoteSource))?at:null;
  const conflict=!!useQuote&&!!(quote?.sourceConflict||quote?.quoteSourceConflict||quote?.conflict);
  const displayPrice=conflict?null:price,displayChange=conflict?null:change;
  const quoteKind=indexOverviewQuoteKind({useQuote,target,intradayQuote,actual,today,lastSession,originalAt,now,conflict});
  const provider=useQuote?indexProvider(quoteSource(quote)):series?.source;
  const row={code,name,ready:Number.isFinite(displayPrice),price:displayPrice,change:displayChange,
   source:provider,rawSource:useQuote?quoteSource(quote):series?.source,day:actual,at:useQuote?at:null,
   originalAt,kind:quoteKind,conflict,bars,seriesDay:series?.day||null,seriesSource:series?.source||null};
  indexAvailability.push(row);indexRows.push(row);
  // One compact cell inside the single strip card: name, point and change on
  // one line; provenance is unified in the strip footer, not repeated here.
  return h('div',{class:'fy-overview-index fy-index-cell '+direction(displayChange),'data-index':code},
   h('span',{class:'fy-index-name'},name),
   h('strong',{class:'fy-index-value'},Number.isFinite(displayPrice)?format(displayPrice):conflict?'待核验':'暂无报价'),
   Number.isFinite(displayChange)?h('b',{class:'fy-index-pct '+direction(displayChange)+(displayChange>0?' up':displayChange<0?' down':'')},percent(displayChange)):null,
   h('small',{class:'fy-index-kind','data-index-quote-at':useQuote?String(at):null},
    conflict?'来源冲突，待核验':row.ready?quoteKind:'暂未收到当期报价'));
 });
 // Single compact strip for all three indices (home summary). Source, status
 // and update time are stated once when they agree, otherwise per index in
 // the folded provenance detail — never three separate big cards.
 const readyRows=indexRows.filter(r=>r.ready);
 const metaKeys=new Set(readyRows.map(r=>[r.kind,r.rawSource||'',r.at?dateTime(r.at):r.day||''].join('|')));
 const stripMeta=readyRows.length&&metaKeys.size===1&&readyRows.length===indexRows.length?
  [readyRows[0].kind,indexProvider(readyRows[0].rawSource),
   readyRows[0].rawSource&&indexProvider(readyRows[0].rawSource)!==readyRows[0].rawSource?'（'+readyRows[0].rawSource+'）':null,
   readyRows[0].at?dateTime(readyRows[0].at):readyRows[0].day,
   readyRows[0].kind.includes('单源观测')?null:'单源观测 · 尚未交叉核验'].filter(Boolean).join(' · '):
  '已收到 '+readyRows.length+' / '+indexRows.length+' 个指数 · 来源与时点逐项见详情'+
   (readyRows.length&&!indexRows.some(r=>r.conflict)?' · 单源观测 · 尚未交叉核验':'');
 const indexStrip=h('article',{class:'fy-index-summary','aria-label':'三大指数'},
  h('div',{class:'fy-index-strip-head'},h('h3',{},'三大指数'),h('small',{class:'fy-index-meta'},stripMeta)),
  h('div',{class:'fy-index-strip'},indices),
  h('details',{class:'fy-details fy-fold-detail fy-index-provenance'},h('summary',{},'来源、状态与更新时间'),
   indexRows.map(r=>h('p',{},r.name+' · '+(r.conflict?'来源冲突，待核验':r.ready?r.kind:'暂未收到当期报价')+
    ' · '+(r.rawSource?indexProvider(r.rawSource)+(indexProvider(r.rawSource)!==r.rawSource?'（'+r.rawSource+'）':''):'来源未知')+
    ' · '+(r.at?dateTime(r.at):r.day||'时点未知')+
    (r.bars.length>1?' · 日收盘序列近 '+r.bars.length+' 日截至 '+r.seriesDay+'（走势见行情窗口）':'')))));
 const native=state.dashboard?.mood,at=native?.scope?.snapAt;
 const nativeDay=Number.isSafeInteger(at)&&at>0&&at<=Date.now()?new Date(at+28800000).toISOString().slice(0,10):null;
 const currentDay=state.marketClock?.day||new Date(Date.now()+28800000).toISOString().slice(0,10);
 const external=marketOverviewExternalEvidence(state.dabanke,target||currentDay);
 const sealing=external?.sealing;
 const sample=currentBreadthSample(state);
 const fromLive=wide?.kind!=='market-distribution-intraday'&&sample?.decisionEligible===true;
 const breadth=fromLive?sample.ratio:wide?.observed>0?100*wide.adv/wide.observed:null;
 const env=!target||wide?.kind==='market-distribution-intraday'?null:trend&&trend.date===day?trend.value:histories.find(r=>r.code==='1.000985')?.trend;
 const breadthEnvironment=fromLive?(breadth>=70?'样本涨多':native.downN/native.scope.sample>=.7?'样本跌多':'样本涨跌分化'):wide&&wide.observed===wide.total&&(wide.dec/wide.observed>=.7?'普跌':wide.adv/wide.observed>=.7?'普涨':'涨跌分化');
 const retained=state.dashboard?.snapshotRetained===true||state.dashboard?.isSnapshot===true;
 const riskDay=reviewDate(state.dashboard?.snapshotDay);
 const riskValue=state.dashboard?.counts?.risk;
 const riskCount=Number.isSafeInteger(riskValue)&&riskValue>=0&&
  (!retained||riskDay&&riskDay===(target||currentDay))&&
  (riskValue>0||Array.isArray(state.dashboard?.rows)&&state.dashboard.rows.length>0)?riskValue:null;
 const shSeries=histories.find(r=>r.code==='1.000001');
 const closes=(shSeries?.bars||[]).map(b=>b[1]).filter(v=>Number.isFinite(v)&&v>0);
 let peak=0,drawdown=0;
 for(const close of closes){peak=Math.max(peak,close);drawdown=Math.max(drawdown,(1-close/peak)*100);}
 const breadthLabel=fromLive?'盘中行情样本上涨占比（非全市场）':breadth!==null?wide.scope+' 上涨占比':'';
 const glossary=(name,meaning)=>h('abbr',{class:'fy-term',title:meaning,tabindex:'0','aria-label':name+'，'+meaning,'data-help':meaning},'?');
 const emotion=target&&mood&&mood.date===target?mood:null;
 const needed=[['upLimit','涨停家数'],['downLimit','跌停家数'],['breakRate','炸板率'],['height','连板高度'],['leader','高标反馈'],['diffusion','题材扩散度']];
 const missing=needed.filter(([key])=>{const value=recoveredMetric(recovery,key,target||currentDay);return !value||value.date!==(target||currentDay);}).map(x=>x[1]);
 const emotionText=emotion?'当前处于'+emotion.value+'阶段，规则判定分 '+format(emotion.confidence,0)+' / 100（非胜率）。':
  '数据不足，暂不判断。'+(missing.length&&(recovery?.referenceDay||target)?'还需核对 '+missing.join('、')+' 的多日记录。':'现有多日记录尚未形成一致的周期证据。');
 const sentiment=h('article',{},h('h3',{},'市场情绪 ',glossary('情绪周期',plainResearchMeaning('情绪周期'))),
   h('p',{},emotionText),breadth!==null?h('div',{class:'fy-breadth-gauge',style:'--breadth:'+Math.round(breadth*1.8)+'deg'},h('strong',{},format(breadth,1)+'%')):null,
   h('small',{class:'fy-home-breadth-basis'},[breadthLabel,fromLive?sample.day+' · 快照 '+dateTime(sample.at):wide?dateTime(wide.quoteAt)+' · '+wide.source:emotion?.date].filter(Boolean).join(' · ')),
   sealing?h('small',{},'短线池封板（不含ST） '+sealing+' · '+external.day+' · '+external.mode+'记录 · 打板客 · 原始统计时点未提供 · 取得 '+dateTime(external.knownAt)):null);
 const judgment=(fromLive&&breadthEnvironment)||env||breadthEnvironment;
 const up=fromLive?native.upN:wide?.adv,down=fromLive?native.downN:wide?.dec;
 const breadthSentence=Number.isInteger(up)&&Number.isInteger(down)?'上涨 '+up+' 家 / 下跌 '+down+' 家，'+(up>down?'上涨家数占优，不代表账户盈利。':down>up?'下跌家数占优，需关注风险。':'涨跌家数持平。'):'市场分布回执缺少同口径涨跌家数，名册快照另列。';
 const environment=h('article',{},h('h3',{},'市场环境判断'),h('strong',{},judgment||'市场宽度观察'),h('p',{},breadthSentence),
   external?.amount?h('small',{},external.amount.label+' '+external.amount.text+' · '+external.day+' · '+external.amount.status+' · 打板客 · 源端 '+dateTime(external.amount.quoteAt)+' · 取得 '+dateTime(external.knownAt)):wide?.kind==='local-close-breadth'&&Number.isFinite(wide.amountYuan)?h('small',{},wide.day+' · '+wide.source+' · 样本成交额 '+format(wide.amountYuan/1e8,2)+' 亿元'):h('small',{class:'fy-muted'},'本期成交额待核验；历史收盘参考另列。'),
   h('small',{},fromLive?'同批行情 '+native.scope.sample+' 只':env?day+' 收盘 · 中证全指 5 / 10 / 20 日均线':wide?wide.day:''));
 const reviewDay=reviewDate(state.review?.date);
 const hasBreaks=!!reviewDay&&reviewDay<=(target||currentDay)&&summary.observed.opened>0;
 const movement=stateMovement(state);
 const moveCount=movement&&!movement.expired?movement.scan.total:null;
 const hasRisk=Number.isInteger(riskCount)||!!wide||Number.isSafeInteger(moveCount)||closes.length>1||hasBreaks;
 const risk=h('article',{class:'fy-overview-risk'},h('h3',{},'风险提示'),
   Number.isInteger(riskCount)?h('p',{},retained?riskDay+' 归档候选中高风险 ':'先核对高风险候选 ',h('b',{},riskCount+' 只')):null,
   Number.isSafeInteger(moveCount)?h('p',{},'已判定样本异动 ',h('b',{},moveCount+' 只')):null,
   Number.isSafeInteger(wide?.downLimit)?h('p',{},'统计范围跌停 ',h('b',{},wide.downLimit+' 家'),h('small',{},wide.scope+' · '+wide.day+' · '+(wide.kind==='market-distribution-intraday'?'盘中统计':'收盘参考')+' · '+dateTime(wide.quoteAt)+' · '+wide.source)):null,
   closes.length>1?h('p',{title:shSeries.day+' · '+shSeries.source},'上证近 '+closes.length+' 日最大回撤 ',h('b',{},format(drawdown,1)+'%')):null,
   hasBreaks?h('p',{},'复盘样本开板回封 ',h('b',{},reviewCount(summary,'opened',summary.opened.length,' 只').text),h('small',{class:'fy-muted'},reviewDay+' · '+(reviewDay===(target||currentDay)?'同日复盘记录':'历史复盘（非本期）')+' · 非全市场炸板率')):null,
   !hasRisk?h('small',{},'本期尚无可核实的市场风险记录。'):null);
 return {indices,indexStrip,indexRows,indexAvailability,sentiment,environment,risk,breadth,breadthLabel,
  breadthCount:fromLive?native.scope.sample:wide?.observed,breadthTotal:fromLive?null:wide?.total,hasSentiment:breadth!==null||!!sealing||!!emotion,
  hasEnvironment:!!judgment,hasRisk};
}

// Home command readout: breadth/limit counts come from one distribution
// record (same scope, same day); turnover is only placed beside them when it
// is same-day, and its own scope/source stays labelled. Missing stays 未判定.
function focusForState(state,now=Date.now()){
 const trading=state.marketClock?.trading??state.trading??state.dashboard?.trading;
 const target=closeSessionDay(state)||(trading===true?new Date(now+28800000).toISOString().slice(0,10):null);
 return focusedSelection(state,target,now);
}
// Preserve the time and scope of the statistic when collapsing provenance.
// This is a display deadline only. The original distribution validator remains
// authoritative on every repaint, including a return from the background.
function distributionBasis(state,wide,now){
 if(wide){
  const intraday=wide.kind==='market-distribution-intraday';
  const local=wide.kind==='local-close-breadth';
  const end=Date.parse(wide.day+(wide.quoteAt<Date.parse(wide.day+'T13:00:00+08:00')?'T11:30:00+08:00':'T15:00:00+08:00'));
  const deadline=intraday?Math.min(wide.quoteAt+15*60000,end)+1:null;
  const label=[wide.scope||(local?'历史样本':'范围待核验'),intraday?'盘中统计':'收盘参考',dateTime(wide.quoteAt),
   wide.observed<wide.total?'已统计 '+wide.observed+' / '+wide.total+' 家':null,
   local?'历史样本缺少涨跌停标记':null].filter(Boolean).join(' · ');
  return {label,deadline};
 }
 const raw=state.marketDistribution,at=raw?.quoteAt;
 if(liveMarket(state)&&(raw?.conflict===true||raw?.sourceConflict===true||raw?.quoteSourceConflict===true||
    raw?.quoteStatus==='conflict'||['conflict','conflicting'].includes(raw?.evidenceStatus)))
  return {label:'涨跌统计来源冲突，待核验。'};
 if(liveMarket(state)&&Number.isSafeInteger(at)&&at>0&&at<=now&&now-at>15*60000)
  return {label:'涨跌统计已过期（超过 15 分钟） · 原时点 '+dateTime(at)};
 return {label:'未取得同日、同口径的涨跌统计。'};
}
export function homeCommandReadout(state,{role,positions,now=Date.now()}={}){
 const source=state&&typeof state==='object'?state:{};
 const wide=sessionDistribution(source,
  closeSessionDay(source)||source.marketRecovery?.referenceDay,true,now);
 const base=!wide&&baseBreadthSample(source,now);
 const basis=distributionBasis(source,wide,now);
 if(base){
  basis.deadline=base.until+1;
  basis.label=base.market+' · '+base.count+' 家 · 最早 '+dateTime(base.at)+' · '+base.source+
    (source.marketDistribution?' · '+basis.label:'');
 }
 const scopeDetail=wide?[wide.scope,wide.day,wide.source,
  Number.isSafeInteger(wide.quoteAt)?'源端 '+dateTime(wide.quoteAt):'源端时点未提供',
  wide.kind==='market-distribution-intraday'?'盘中统计':'收盘参考'].join(' · '):
  base?basis.label:'未取得同口径同日分布记录，不拼接不同来源';
 const count=value=>Number.isSafeInteger(value)&&value>=0?format(value,0)+' 家':'未判定';
 let amountBasis='成交额缺少同日可核对的记录。',amountDeadline=null;
 let amount='未判定',amountDetail='同日成交额未取得，不用异日或异口径数值填充';
 if(wide){
  const external=marketOverviewExternalEvidence(source.dabanke,wide.day,now);
  const recovered=recoveredMetric(source.marketRecovery,'amount',wide.day);
  if(external?.amount){amount=external.amount.text;
   amountBasis=[external.amount.label,external.amount.status,dateTime(external.amount.quoteAt)].join(' · ');
   if(external.mode==='盘中')amountDeadline=external.amount.quoteAt+15*60000+1;
   amountDetail=external.amount.label+' · '+wide.day+' · '+external.amount.status+
    ' · 打板客 · 源端 '+dateTime(external.amount.quoteAt)+'（与涨跌分布不同源，口径分列）';}
  else if(Number.isFinite(wide.amountYuan)&&wide.amountYuan>=0){
   amount=format(wide.amountYuan/1e8,2)+' 亿元';
   amountBasis='成交额仅统计上述样本。';
   amountDetail='样本成交额 · '+scopeDetail;}
  else if(recovered&&recovered.date===wide.day&&Number.isFinite(recovered.value)){
   amount=format(recovered.value,2)+' 亿元';
   amountBasis='成交额 · '+(recovered.scope||'统计范围未提供')+' · '+recovered.date+' 参考';
   amountDetail=(recovered.scope||'统计范围未提供')+' · '+recovered.date+' · '+
    recovered.source+'（与涨跌分布不同源，口径分列）';}
 }
 const counts=wide||base;
 const cells=[['上涨',count(counts?.adv),scopeDetail],['下跌',count(counts?.dec),scopeDetail],
  ['平盘',count(counts?.flat),scopeDetail],['涨停',count(wide?.upLimit),scopeDetail],
  ['跌停',count(wide?.downLimit),scopeDetail],['成交额',amount,amountDetail]];
 const signals=source.dashboard?.counts?.signals;
 const retained=source.isSnapshot||source.dashboard?.isSnapshot||source.closeSession;
 const hasCount=Number.isSafeInteger(signals)&&signals>=0;
 const signalLabel=(retained?'快照命中':'盘中命中')+' '+(hasCount?format(signals,0)+' 只':'未判定');
 const headline=signalLabel+(hasCount?'（服务端策略信号计数）':' · 服务端未返回 dashboard.counts.signals，不以候选数代替');
 const headlineSummary=signalLabel+(hasCount?'':' · 缺少策略信号计数');
 const focus=focusForState(source,now);
 const focused={count:focus.count,
  names:focus.items.slice(0,6).map(row=>(row.name||row.code)+' '+row.code),
  detail:focus.count==null?'未判定 · '+(focus.note||'尚未核实重点跟踪名单'):
   focus.reported?'服务端 focused 计数已与名单核对':'按当前名单内 focused 标记计数'};
 const {sourceDay:planDay,apply,rows:planRows=[],issue}=checkPlanSummary(source.nextplan);
 const invalid=[...new Set(planRows.flatMap(row=>[row.invalid,row.invalidWhen]
  .flatMap(v=>Array.isArray(v)?v:[v])
  .filter(v=>typeof v==='string'&&v.trim()).map(v=>v.trim())))];
 const stops=planRows.map(row=>planReference(row,apply)?.stop).filter(Number.isFinite);
 const nextplan={summary:issue?'未判定 · '+issue:'生成日 '+planDay+' · 适用 '+
   (apply||'下一交易日（日期待核验）')+' · 计划 '+planRows.length+' 只：'+
   planRows.slice(0,6).map(row=>(row.name||row.code)+' '+row.code).join('、'),
  invalid:invalid.length?'失效条件：'+invalid.slice(0,3).join('；'):
   stops.length?'失效位（原计划参考）：'+stops.slice(0,6).map(v=>format(v)+' 元').join(' / '):
   '失效条件未判定 · 原计划未提供条件或价位，仍需注意风险'};
 const paperCount=Number.isSafeInteger(positions)&&positions>=0?positions:
  Array.isArray(source.paper?.pool?.positions)?source.paper.pool.positions.length:null;
 const holding={declared:'申报持仓：首页状态未返回，未判定 · 须在持仓页按申报口径核对，不与模拟盘相加',
  paper:role!=='edit'?'模拟盘：所有者权限待核验':
   paperCount===null?'模拟盘：未判定 · 未返回模拟持仓名单':
   '模拟盘：持仓 '+paperCount+' 只（模拟口径，非申报持仓、非真实账户）'};
 return {day:counts?.day||null,cells,headline,headlineSummary,focused,nextplan,holding,
  marketBasis:basis.label,amountBasis,deadlines:[basis.deadline,amountDeadline].filter(at=>at>now)};
}
export function marketOverviewCards(state){
 const {indexStrip,sentiment,environment,risk}=marketOverviewParts(state);
 return h('div',{class:'fy-overview-six','aria-label':'市场总览'},indexStrip,sentiment,environment,risk);
}
// Compact one-card index snapshot: cells share one source/status/time footer
// instead of repeating the same provenance under every index.
export function ticker(state,{verifiedOnly=false}={}) {
 const labels={'1.000001':'上证指数','0.399001':'深证成指','0.399006':'创业板指','1.000688':'科创 50'};
 const data=state?.dashboard?.indices||[];
 const rows=Object.entries(labels).filter(([code])=>{if(!verifiedOnly)return true;const r=data.find(x=>x.code===code);return Number.isFinite(r?.price)&&r.price>0&&Number.isFinite(quoteAt(r))&&quoteAt(r)>0&&quoteAt(r)<=Date.now()&&!!(r.quoteSource||r.source||r.quoteProvider);})
  .map(([code,name])=>({code,name,row:data.find(x=>x.code===code)||{}}));
 if(!rows.length)return h('section',{class:'fy-market-ticker fy-index-evidence','aria-label':'指数快照'});
 const cells=rows.map(({code,name,row})=>{const conflict=!!(row.sourceConflict||row.quoteSourceConflict||row.conflict);
  return h('div',{class:'fy-index-cell '+direction(conflict?null:row.pct),'data-index':code},h('span',{class:'fy-index-name'},name),
   h('strong',{class:'fy-index-value '+(conflict?'':direction(row.pct))},conflict?'待核验':format(row.price)),
   h('small',{class:'fy-index-pct '+(conflict?'':direction(row.pct)+(row.pct>0?' up':row.pct<0?' down':''))},conflict?'—':percent(row.pct)),
   h('small',{class:'fy-quote-time'},conflict?'来源冲突':Number.isFinite(quoteAt(row))&&quoteAt(row)>0?dateTime(quoteAt(row)).split(' ').at(-1):'报价时点待核验'+(quoteSource(row)?' · '+quoteSource(row):'')));});
 const sources=[...new Set(rows.map(({row})=>quoteSource(row)).filter(Boolean))];
 const times=rows.map(({row})=>quoteAt(row)).filter(at=>Number.isFinite(at)&&at>0);
 const anyConflict=rows.some(({row})=>row.sourceConflict||row.quoteSourceConflict||row.conflict);
 const footer=[sources.length?sources.map(s=>indexProvider(s)+(indexProvider(s)!==s?'（'+s+'）':'')).join('、'):'来源待核验',
  times.length?'最新源端 '+dateTime(Math.max(...times)):'源端时点待核验',
  anyConflict?'含来源冲突，待核验':'单源观测 · 尚未交叉核验'].join(' · ');
 return h('section',{class:'fy-market-ticker fy-index-evidence','aria-label':'指数快照'},
  h('div',{class:'fy-index-strip'},cells),h('small',{class:'fy-index-meta'},footer));
}
export const INDEX_SWITCH=[['1.000001','上证指数'],['0.399001','深证成指'],['0.399006','创业板指'],['1.000688','科创50']];
// Market-window index chart: switch index and 分时/日收盘 locally from the
// already-delivered state — switching never issues a request and never
// refetches the same data. Intraday points are only the original-timestamp
// quotes this page has actually observed (the state carries no index minute
// series, and /api/kline only accepts six-digit stock codes, so an index
// must never be read through it); gaps stay gaps.
export function indexChartPanel(ctx){
 let code=INDEX_SWITCH[0][0],mode='intraday';
 const observed=new Map(INDEX_SWITCH.map(([c])=>[c,new Map()]));
 const body=h('div',{class:'fy-index-chart-body'});
 const switches=new Map(INDEX_SWITCH.map(([c,name])=>[c,
  h('button',{type:'button',class:'fy-button quiet','data-index-switch':c,
   onClick:()=>{if(code!==c){code=c;paint();}}},name)]));
 const modes=new Map([['intraday','分时'],['daily','日K']].map(([key,label])=>[key,
  h('button',{type:'button',class:'fy-button quiet','data-index-mode':key,
   onClick:()=>{if(mode!==key){mode=key;paint();}}},label)]));
 const host=h('section',{class:'fy-index-chart','aria-label':'指数行情'},
  h('div',{class:'fy-inline fy-index-chart-controls',role:'group','aria-label':'切换指数'},[...switches.values()]),
  h('div',{class:'fy-inline fy-index-chart-controls',role:'group','aria-label':'切换周期'},[...modes.values()]),body);
 function paint(){
  if(ctx.signal?.aborted)return;
  for(const [c,control] of switches)control.setAttribute('aria-pressed',String(c===code));
  for(const [key,control] of modes)control.setAttribute('aria-pressed',String(key===mode));
  const state=ctx.state||{},name=INDEX_SWITCH.find(([c])=>c===code)[1];
  const quote=(state.dashboard?.indices||[]).find(r=>r.code===code);
  const conflict=!!(quote?.sourceConflict||quote?.quoteSourceConflict||quote?.conflict);
  const at=quoteAt(quote),validQuote=!conflict&&Number.isFinite(quote?.price)&&quote.price>0&&
   Number.isSafeInteger(at)&&at>0&&at<=Date.now()&&!!(quote.quoteSource||quote.source||quote.quoteProvider);
  if(validQuote){
   const points=observed.get(code);
   if(!points.has(at))points.set(at,{at,value:quote.price,source:quoteSource(quote)});
   while(points.size>480)points.delete(points.keys().next().value);
  }
  const head=h('p',{class:'fy-index-chart-head'},h('strong',{},name+' '),
   conflict?h('b',{},'待核验（来源冲突）'):validQuote?
    h('span',{},h('b',{class:direction(quote.pct)},format(quote.price)+' '+percent(quote.pct)),
     h('small',{class:'fy-muted'},' · '+quoteLabel(quote))):
    h('span',{class:'fy-muted'},'暂未收到可核验报价'));
  if(mode==='daily'){
   const series=(state.marketRecovery?.indexSeries||[]).find(r=>r.code===code&&r.knownAt<=Date.now());
   const bars=(series?.bars||[]).filter(b=>Array.isArray(b)&&/^\d{4}-\d{2}-\d{2}$/.test(b[0])&&Number.isFinite(b[1])&&b[1]>0);
   updateReadout(body,head,bars.length>1?
    priceLine(bars.map(b=>({at:Date.parse(b[0]+'T15:00:00+08:00'),value:b[1]})),
     name+'日收盘走势',{showRange:true,timeLabel:p=>new Date(p.at+28800000).toISOString().slice(0,10)}):
    h('p',{class:'fy-muted'},'暂无可核对的'+name+'日线序列（服务端指数序列未返回该指数）。'),
    bars.length>1?h('small',{class:'fy-muted'},'近 '+bars.length+' 日收盘线 · 原始序列仅收盘价，非 OHLC K线 · 截至 '+series.day+' · '+
     (series.source||'来源未知')+' · 取得 '+dateTime(series.knownAt)+' · 不含今日分时'):null);
   return;
  }
  const points=[...observed.get(code).values()].sort((a,b)=>a.at-b.at);
  const today=new Date(Date.now()+28800000).toISOString().slice(0,10);
  const todays=points.filter(p=>new Date(p.at+28800000).toISOString().slice(0,10)===today);
  updateReadout(body,head,todays.length>1?
   priceLine(todays,name+'分时观测',{timeLabel:p=>dateTime(p.at).split(' ').at(-1),maxGapMinutes:5}):
   h('p',{class:'fy-muted'},'服务端未提供指数分时序列；本页打开后按原始报价时点累积观测点（今日已观测 '+todays.length+' 个），缺口不补造。'),
   h('small',{class:'fy-muted'},'分时观测点与首页指数条同一报价来源 · 切换指数不重复请求'));
 }
 ctx.onState?.(paint);paint();
 return host;
}
function digestDiscipline(digest) {
 const item=digest?.idxDisc,day=typeof item?.day==='string'&&/^\d{4}-?\d{2}-?\d{2}$/.test(item.day)?reviewDate(item.day):null;
 const stamp=day?Date.parse(day+'T00:00:00Z'):NaN;
 const validDay=Number.isFinite(stamp)&&new Date(stamp).toISOString().slice(0,10)===day&&day<=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 const signals={entry:'收盘高于前日最高点',exit:'收盘低于前日最低点',flat:'收盘位于前日高低点之间'};
 const points=[['收盘',item?.close],['前日最高',item?.prevHigh],['前日最低',item?.prevLow]];
 const knownPoints=points.every(([,value])=>Number.isFinite(value)&&value>0)&&item.prevHigh>=item.prevLow;
 const sourceSignal=Object.hasOwn(signals,item?.signal)?item.signal:null;
 const consistent=knownPoints&&sourceSignal===(item.close>item.prevHigh?'entry':item.close<item.prevLow?'exit':'flat');
 const evidence=item?h('div',{},
   h('p',{},'原始交易日 '+(day||'缺失')+' · '+(validDay&&consistent?signals[sourceSignal]+'（'+sourceSignal+'）':'指数纪律待核验')),
   h('p',{},points.map(([label,value])=>label+' '+(Number.isFinite(value)?value.toLocaleString('zh-CN',{minimumFractionDigits:2,maximumFractionDigits:20})+(value<=0?'（无效点位）':''):'未提供')).join(' · ')),
   h('p',{},item.fresh===true?'原摘要标记为近期取得。':item.fresh===false?'原摘要记录已超过更新窗口。':'原摘要更新时间状态未知。')
 ):h('p',{},'原摘要未提供指数纪律记录。');
 const status=(value,on,off)=>value===true?on:value===false?off:'未知';
 const names=Array.isArray(digest?.mainline)?digest.mainline.map(row=>typeof row?.sector==='string'?row.sector.trim():'').filter(Boolean):null;
 return h('div',{},h('h3',{},'指数纪律'),evidence,h('p',{class:'fy-muted'},'历史日 K 线参考；当前交易权限以账户风控为准。'),
   h('p',{},'盘面摘要就绪状态：'+status(digest?.ready,'已就绪','未就绪')+' · 定时摘要静默：'+status(digest?.digestSilent,'已开启','已关闭')),
   h('p',{},'摘要主线：'+(names?.length?names.join('、'):Array.isArray(digest?.mainline)&&!digest.mainline.length?'本次记录 0 个板块':'未提供有效板块')));
}
export function marketDigestDetails(ctx) {
 const output=h('div',{role:'status','aria-live':'polite'});
 const details=h('details',{id:'fy-market-digest-details',class:'fy-details'},h('summary',{},'指数纪律与原盘面摘要'),output);
 let request=null,role=ctx.role;
 function clear(){
  request?.abort();request=null;output.replaceChildren();
 }
 function syncRole(){
  if(ctx.role!==role){role=ctx.role;clear();details.open=false;}
 }
 details.addEventListener('toggle',async()=>{
  clear();syncRole();
  if(!details.open||ctx.signal?.aborted||role!=='edit')return;
  const controller=new AbortController(),readerRole=role;
  request=controller;
  const current=()=>request===controller&&details.open&&!ctx.signal?.aborted&&ctx.role===readerRole;
  output.textContent='正在读取原盘面摘要…';
  try{
   const digest=await ctx.api('/api/mobile-digest',{signal:controller.signal});
   if(!current())return;
   if(!digest||typeof digest!=='object'||Array.isArray(digest)||digest.ok===false)throw Error('digest unavailable');
   output.replaceChildren(digestDiscipline(digest));
   const url=digestUrl(ctx.state);
   if(url){
    try{
     const historical=await ctx.api(url,{signal:controller.signal});
     if(current())output.append(h('p',{},digestFacts(ctx.state,historical)));
    }catch{if(current())output.append(h('p',{},'收盘批次无法核对，请刷新行情。'));}
   }
  }catch{
   if(current())output.textContent='原盘面摘要读取失败。收起后重新展开可再试。';
  }
 });
 ctx.signal?.addEventListener('abort',clear,{once:true});
 ctx.onState?.(syncRole);
 return details;
}
function referenceIndexDetails(ctx){
  const status=h('small',{class:'fy-muted',role:'status'}),receipt=h('div');
  const details=h('details',{class:'fy-details'},h('summary',{},'查看四大指数原始回执'),status,receipt);
  let reading=false,lastReceiptAt=-Infinity;
  details.addEventListener('toggle',async()=>{
   if(!details.open||reading||performance.now()-lastReceiptAt<5000)return;
   reading=true;status.textContent='正在读取指数回执…';
   try{
    const result=await ctx.api('/api/reference-indexes',{signal:ctx.signal});
    if(ctx.signal?.aborted)return;
    const checked=indexReceiptRows(result),quotes=Object.values(checked);
    const cards=quotes.map(row=>h('article',{class:'fy-index-receipt-row'},h('strong',{},row.name),
     h('b',{class:direction(row.changePct)},format(row.price),Number.isFinite(row.changePct)?'　'+percent(row.changePct):''),
     Number.isFinite(row.previousClose)?h('small',{},'昨收 '+format(row.previousClose)):null,
     h('small',{},'源端 '+dateTime(quoteAt(row))+' · 接收 '+dateTime(row.receivedAt)),
     h('small',{class:'fy-muted'},row.quoteStatus==='stale'?'到达时已过期，仅作历史参考':'仅作原时点参考，未独立校验')));
    const reasons={'invalid-record':'原始记录格式异常','code-mismatch':'证券代码与响应不符','invalid-clock':'原始时钟无效','invalid-price':'价格无效','conflicting-values':'同批记录冲突','clock-conflict':'同一源端时点数值冲突，等待更新','older-observation':'源端时点早于已核对记录'};
    const gaps=Object.entries({sh:'上证指数',sz:'深证成指',cyb:'创业板指',kc50:'科创50'}).filter(([k])=>!Object.hasOwn(checked,k)).map(([k,label])=>h('p',{},label+' · '+(reasons[result.rejected?.[k]]||'无可核实记录')));
    receipt.replaceChildren(...cards,...gaps,h('details',{class:'fy-details'},h('summary',{},'查看原始字段'),renderEvidence(result)));
    if(quotes.length)lastReceiptAt=performance.now();
    status.textContent=[indexProvider(result.source),quotes.length+' 个指数有原始报价',result.asOf?'取回于 '+dateTime(result.asOf):''].filter(Boolean).join(' · ');
   }catch(error){if(!ctx.signal?.aborted){status.textContent='本次未取得可核对指数 · '+error.message;receipt.replaceChildren();}}
   finally{reading=false;}
  });
  return details;
}
export function renderPulse(route,ctx) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 if(!route.sub||route.sub==='overview')return renderAllOpportunities(ctx);
 if(route.sub!=='market-overview')return renderMarket(route,ctx);
 const view=h('div',{class:'fy-market-workspace fy-stack'}),digest=marketDigestDetails(ctx),indices=referenceIndexDetails(ctx);
 // Created once so switching indices and accumulated intraday observations
 // survive state repaints; the panel itself never requests data.
 const chartPanel=indexChartPanel(ctx);
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 function paint(){
 const state=ctx.state||{},dashboard=state.dashboard||{},rows=unique(rowsFrom(dashboard.rows)),mood=dashboard.mood||{};
 const recovery=state.marketRecovery,phase=recoveredMetric(recovery,'emotion');
 const metrics=observedMarketValues(recovery,[['upLimit','涨停',' 家'],['downLimit','跌停',' 家'],['adv','上涨',' 家'],['dec','下跌',' 家'],['breakRate','炸板率','%'],['amount','成交额',' 亿元'],['height','连板高度',' 板'],['leader','高标反馈','%'],['diffusion','题材扩散度','%'],['premium','昨日涨停溢价','%'],['trend','全A趋势',''],['sh','上证趋势',''],['cy','创业板趋势',''],['theme','主线题材','']]);
 const marketDay=reviewDate(state.snapshotFieldDays?.dashboard||dashboard.snapshotDay||state.snapshotDay);
 const moodSource=dashboard.source||mood.source;
 const validBreadth=!liveMarket(state)&&marketDay&&moodSource&&dashboardBreadthRatio(dashboard,marketDay)!=null;
 // 涨跌排行 within the delivered candidate sample only — labelled as such,
 // never presented as a whole-market ranking. One compact row per stock;
 // provenance folds into the section footer instead of repeating per row.
 const ranked=rows.filter(r=>/^\d{6}$/.test(r?.code||'')&&Number.isFinite(r.pct)&&Number.isFinite(r.price)&&r.price>0&&
  Number.isSafeInteger(quoteAt(r))&&quoteAt(r)>0&&quoteAt(r)<=Date.now()&&!r.sourceConflict&&!r.quoteSourceConflict)
  .slice().sort((a,b)=>b.pct-a.pct);
 const gainers=ranked.slice(0,5),losers=ranked.slice(-5).reverse();
 expiry.watch(quoteExpiries([...gainers,...losers],state));
 const rankRow=row=>h('button',{type:'button',class:'fy-compact-row fy-rank-row','data-code':row.code,
  onClick:event=>ctx.selectStock(row.code,row,event.currentTarget)},
  h('span',{class:'fy-compact-main'},h('span',{class:'fy-compact-name'},(row.name||row.code)+' '+row.code),
   h('small',{class:'fy-compact-meta'},'原始报价 '+dateTime(quoteAt(row)).split(' ').at(-1))),
  h('span',{class:'fy-compact-value'},h('strong',{},format(row.price)),
   h('b',{class:'fy-compact-sub '+direction(row.pct)},percent(row.pct))));
 const moves=state.fastStockMoves,now=Date.now();
 const fastRows=moves?.tradeDate&&Number.isSafeInteger(moves.checkedAt)&&moves.checkedAt<=now?
  (moves.items||[]).filter(r=>/^\d{6}$/.test(r?.code||'')&&Number.isFinite(r.risePct)&&Number.isFinite(r.spanMs)&&r.spanMs>0&&
   Number.isSafeInteger(r.quoteAt)&&r.quoteAt>0&&r.quoteAt<=moves.checkedAt&&(r.quoteSource||r.source)).slice(0,3):[];
 updateReadout(view,
  h('header',{class:'fy-view-heading'},h('h1',{},'实时行情'),h('p',{},marketDay?'原始快照 '+marketDay:'原始交易日待核验'),h('p',{class:'fy-muted'},state.trading===false||state.isSnapshot===true||dashboard.isSnapshot===true?'当前为休市或历史快照，不能当作实时信号。':'重点股实时判断逐股核对来源和原始报价的 15 秒时效。')),
  h('p',{class:'fy-muted'},listingLabel(state.exchangeListing)),
  turnoverDisclosure(state),
  // Detail belongs here; the home page keeps only the compact strip summary
  // of the same quotes, so no index/sentiment/counter cards are repeated.
  section('指数行情','切换指数看分时观测与日收盘走势，与首页同一报价来源',chartPanel,indices),
  h('nav',{class:'fy-inline','aria-label':'行情相关入口'},
   button('板块强弱与资金',()=>ctx.navigate('pulse','sectors'),'quiet'),
   button('盘中异动',()=>ctx.navigate('opportunities','movement'),'quiet'),
   button('ETF 及大资金',()=>ctx.navigate('pulse','etf'),'quiet'),
   button('资讯',()=>ctx.navigate('inbox','all'),'quiet'),
   button('全球行情',()=>ctx.navigate('pulse','global'),'quiet'),
   button('政策与重要事件',()=>ctx.navigate('pulse','events'),'quiet')),
  h('div',{class:'fy-wide-grid fy-market-detail-grid'},
   section('板块强弱','同日已核对样本内比较，详情在板块窗口',sectorFlowSummary(state,ctx),
    button('查看全部板块',()=>ctx.navigate('pulse','sectors'),'quiet')),
   section('涨跌排行','已回传候选样本内排行，非全市场榜单',
    ranked.length?h('div',{class:'fy-compact-list fy-rank-list'},h('h3',{},'涨幅靠前'),gainers.map(rankRow),
     h('h3',{},'跌幅靠前'),losers.map(rankRow),
     h('small',{class:'fy-muted'},'样本 '+ranked.length+' 只 · 逐股原始报价时点见行内时间 · 来源逐股核验')):
     h('p',{class:'fy-muted'},'暂无带原始报价时点的候选样本可排行。'),
    fastRows.length?h('div',{class:'fy-compact-list fy-rank-list'},h('h3',{},'盘中异动摘要'),
     fastRows.map(row=>h('button',{type:'button',class:'fy-compact-row fy-rank-row','data-code':row.code,
      onClick:event=>ctx.selectStock(row.code,row,event.currentTarget)},
      h('span',{class:'fy-compact-main'},h('span',{class:'fy-compact-name'},(row.name||row.code)+' '+row.code),
       h('small',{class:'fy-compact-meta'},(row.quoteSource||row.source)+' · '+dateTime(row.quoteAt))),
      h('span',{class:'fy-compact-value'},h('b',{class:'fy-positive'},'+'+format(row.risePct,2)+'% / '+Math.round(row.spanMs/1000)+' 秒'))))):null,
    button('查看全部异动',()=>ctx.navigate('opportunities','movement'),'quiet'))),
  distributionPanel(state),metrics.length?professionalDetails('历史收盘参考与原指标（非盘中）',h('div',{class:'fy-grid four'},metrics)):null,coveragePanel(recovery),
  h('details',{class:'fy-details fy-data-quality'},h('summary',{},'数据质量与覆盖'),
   dataQualityCoverageLines(state).map(line=>h('p',{class:'fy-muted'},line)),
   h('p',{class:'fy-muted'},'缺失字段标暂未取得；节流计数与覆盖率不代表送达或源端正常。')),
  recoveryDisclosure(state),
  phase||validBreadth?professionalDetails('历史情绪判定与报价样本（非盘中）',phase?h('p',{},(phase.historical?'最近已判定周期 · ':'')+phase.value+' · '+phase.date+' · '+phase.source+' · 取得 '+dateTime(phase.knownAt)):null,
   validBreadth?h('div',{class:'fy-climate'},h('strong',{},breadthPercentLabel(mood.upRatio)),h('span',{},'上涨家数占比 · '+marketDay+' · '+moodSource)):null):null,digest);

 }
 ctx.onState?.(paint);paint();return view;
}
function externalQuoteLink(link){
 return link?h('a',{class:'fy-button quiet',href:link.url,target:'_blank',rel:'noopener noreferrer',referrerpolicy:'no-referrer'},link.label+' ↗'):null;
}
function boardPicker(state,boardLink,pick){
 const data=state.sectors,rows=Array.isArray(data)?data:data?.items||[];
 const industry=new Set((state.sectorsInd||[]).map(b=>b.code));
 const entries=rows.map(r=>{
  const name=r?.name||r?.sector||'';
  const kind=industry.has(r?.code)||['industry','行业'].includes(r?.category||r?.kind)?'industry':
    ['concept','概念'].includes(r?.category||r?.kind)?'theme':'unknown';
  const link=boardLink({name,kind});
  return link?{key:JSON.stringify([r.code||'',name]),name,rawCode:r.code,link}:null;
 }).filter(Boolean);
 if(!entries.length)return null;
 const items=[...new Map(entries.map(r=>[r.key,r])).values()];
 const select=h('select',{id:'fy-sector-picker-'+encodeURIComponent(items.map(r=>r.key).join('|')),'aria-label':'选择核对板块'},items.map(r=>h('option',{value:r.key},r.name+(r.rawCode?' · '+r.rawCode:''))));
 const dest=h('span',{});const set=r=>{pick.key=r.key;select.value=r.key;dest.replaceChildren(externalQuoteLink(r.link));};
 set(items.find(r=>r.key===pick.key)||items[0]);
 select.addEventListener('change',()=>{const item=items.find(r=>r.key===select.value);if(item)set(item);});
 return h('div',{class:'fy-inline'},h('label',{},'板块行情 ',select),dest);
}
function linkedSectorDataset(ctx,reader,boardLink,pick,repaint){
 const selection=ctx.decisionSelection,evidence=reader.read(),key=selection.code+':'+selection.day;
 if(pick.selection!==key){pick.selection=key;pick.key='';}
 const chosen=evidence.rows.find(row=>row.key===pick.key)||evidence.rows[0];
 pick.key=chosen?.key||'';
 const options=evidence.rows.length?evidence.rows.map(row=>h('option',{value:row.key},row.name+(row.code?' · '+row.code:''))):
  [h('option',{value:''},evidence.membership.join(' / ')||'题材归属缺失')];
 const control=h('select',{id:'fy-decision-sector-picker-'+encodeURIComponent(key+'|'+evidence.rows.map(row=>row.key).join('|')),
  'aria-label':'当前股票对应板块',disabled:!evidence.rows.length,onChange:event=>{pick.key=event.currentTarget.value;repaint();}},options);
 control.value=pick.key;
 const link=chosen&&boardLink?.({name:chosen.name,kind:chosen.kind});
 const title=(selection.row?.name||selection.code)+' '+selection.code+' · '+selection.day;
 const content=chosen?h('article',{'data-selected-sector':chosen.code||chosen.key,'data-day':selection.day},
  h('h3',{},chosen.name),h('p',{},'主力净额 ',h('strong',{class:direction(chosen.value)},money(chosen.value)+'元')),
  h('dl',{class:'fy-facts'},h('div',{},h('dt',{},'板块涨跌幅'),h('dd',{},percent(chosen.pct))),
   h('div',{},h('dt',{},'资金归属日'),h('dd',{},chosen.day,h('br'),h('small',{},chosen.dateBasis))),h('div',{},h('dt',{},'资金来源'),h('dd',{},chosen.source)),
   h('div',{},h('dt',{},'实际取得'),h('dd',{},dateTime(chosen.retrievedAt))),
   h('div',{},h('dt',{},'源端资金时刻'),h('dd',{},chosen.sourceTimestamp?dateTime(chosen.sourceTimestamp):'未提供'))),
  h('p',{class:'fy-muted'},'供应商按订单大小估算的主力净额，单位为人民币元。'),
  h('details',{class:'fy-details',id:'fy-sector-record-'+encodeURIComponent(key+'|'+chosen.key)},h('summary',{},'查看板块资金原始记录'),renderEvidence(chosen.raw,ctx))):
  empty(evidence.loading?'正在读取所选交易日板块资金':'该股所选日期缺少板块资金',evidence.missing.join('；'));
 const panel=section('联动板块资金',title,h('div',{class:'fy-inline'},field('对应题材与行业',control),externalQuoteLink(link)),content);
 panel.dataset.sectorSelection=selection.code;panel.dataset.day=selection.day;
 return panel;
}
// Original source validator owns amount/day/unit checks. Compare only
// accepted rows within the same returned classification, never infer causality.
export function sectorBarPercent(value,maxAbs){
 return Number.isFinite(value)&&Number.isFinite(maxAbs)&&maxAbs>0?Math.min(100,Math.abs(value)/maxAbs*100):0;
}

// Signed presentation of an accepted value. Each half uses the same local
// scale; a known zero is not given a minimum bar and missing is not zero.
export function sectorSignedMeter(value,maxAbs){
 if(!Number.isFinite(value)||!Number.isFinite(maxAbs)||maxAbs<0||Math.abs(value)>maxAbs)return {side:'unknown',percent:null};
 if(value===0)return {side:'flat',percent:0};
 return {side:value>0?'up':'down',percent:sectorBarPercent(value,maxAbs)};
}
export function sectorCapitalGroups(rows){
 const accepted=Array.isArray(rows)?rows.filter(r=>r&&Number.isFinite(r.value)):[];
 return {groups:[['行业','industry'],['概念','theme']].map(([label,kind])=>{
  const sample=accepted.filter(r=>r.kind===kind);
  const ranked=sample.slice().sort((a,b)=>b.value-a.value).slice(0,5);
  return {label,kind,total:sample.length,rows:ranked,maxAbs:Math.max(0,...ranked.map(r=>Math.abs(r.value)))};
 }),unclassified:accepted.filter(r=>!['industry','theme'].includes(r.kind)).length};
}
export function sectorMeter(value,maxAbs){
 const meter=sectorSignedMeter(value,maxAbs);
 const half=side=>h('span',{class:'fy-sector-meter-half','data-half':side},
  meter.side===side?h('i',{'data-side':side,style:'width:'+meter.percent.toFixed(2)+'%'}):null);
 return h('div',{class:'fy-sector-meter fy-sector-signed-meter','data-meter-state':meter.side,'aria-hidden':'true'},half('down'),half('up'));
}

function sectorFlowSummary(state,ctx){
 const day=sectorDay(state?.sectorsDay||state?.snapshotFieldDays?.sectors),flow=projectSectorFlows(state||{},{day});
 const original=()=>h('details',{class:'fy-details'},h('summary',{},'查看全部原始板块记录与依据 · '+flow.total+' 条'),renderEvidence(state?.sectors,ctx));
 if(!flow.rows.length)return h('div',{class:'fy-stack'},h('p',{class:'fy-note'},'板块资金待核验 · '+(flow.missing.join('；')||'暂无满足来源、时点和口径的记录')),h('p',{class:'fy-muted'},sectorCoverageLine(flow,state)),original());
 const row=(r,key,maxAbs)=>h('article',{class:'fy-sector-compact-row'},h('strong',{},r.name),h('span',{class:direction(r.pct)},r.pct===null?'涨跌幅未知':percent(r.pct)),
  h('b',{class:direction(r.value)},money(r.value)+'元'),
  sectorMeter(r[key],maxAbs),
  h('small',{},'来源 '+(r.source||'待核验')+' · 归属日 '+(r.day||day||'待核验')+' · '+(r.dateBasis||'日期口径待核验')+' · 原时点 '+(r.sourceTimestamp?dateTime(r.sourceTimestamp):'未提供')+' · 取得 '+dateTime(r.retrievedAt)));
 const ranked=(rows,key,asc)=>rows.filter(r=>Number.isFinite(r[key])).slice().sort((a,b)=>asc?a[key]-b[key]:b[key]-a[key]).slice(0,3);
 const block=(label,rows,key)=>{
  const maxAbs=Math.max(0,...rows.map(r=>Math.abs(r[key])));
  return h('section',{class:'fy-stack fy-sector-rank','data-rank-metric':key},h('h3',{},label),rows.length?h('div',{class:'fy-sector-compact'},h('small',{class:'fy-muted'},'左负、右正；零值无条形。按本榜展示样本的'+(key==='pct'?'涨跌幅':'估算净额')+'最大绝对值缩放；不可跨榜比较。'),rows.map(r=>row(r,key,maxAbs))):h('p',{class:'fy-muted'},'该已核对样本无对应记录'));
 };
 const buckets=[['行业','industry'],['概念','theme'],['分类未确认','unknown']].flatMap(([label,kind])=>{
  const rows=flow.rows.filter(r=>r.kind===kind);if(kind==='unknown')return rows.length?[h('p',{class:'fy-note'},label+' · '+rows.length+' 条；不能确认同类口径，保留原始记录而不参与强弱或资金排名。')]:[];return rows.length?[h('section',{class:'fy-stack fy-sector-classification','data-sector-kind':kind},h('h3',{},label+' · '+rows.length+' 个已核对样本'),h('div',{class:'fy-grid two fy-sector-rank-grid'},
   block('涨幅靠前',ranked(rows,'pct',false),'pct'),block('涨幅靠后',ranked(rows,'pct',true),'pct'),block('估算净流入靠前',ranked(rows.filter(r=>r.value>0),'value',false),'value'),block('估算净流出靠前',ranked(rows.filter(r=>r.value<0),'value',true),'value')))]:[];
 });
 return h('div',{class:'fy-stack'},h('p',{},day+' · '+sectorCoverageLine(flow,state)+'；只在各类别已核对样本内比较。'),h('p',{class:'fy-muted'},plainResearchMeaning('主力净额')+' 不等于当前实时资金。'),
  ...(flow.rejected.length?[h('p',{class:'fy-note'},'未通过原来源/口径检查的记录 '+flow.rejected.length+' 条，未进入排名。')]:[]),buckets,original());
}
export function renderMarket(route,ctx) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 const sub=route.sub||'sectors';
 if(sub==='review')return renderDailyReview(ctx);
 const top=h('div',{class:'fy-subnav'},[['sectors','板块地图'],['global','全球与资金'],['auction-review','竞价复盘'],['plans','交易计划'],['review','复盘与学习']].map(([key,label])=>button(label,()=>ctx.navigate('pulse',key),key===sub?'primary':'quiet')));
 const view=h('div',{class:'fy-stack'},ctx.workspaceNavigation?null:top);
 if(sub==='plans')view.append(renderParticipationLifecycle(ctx,{scope:'candidates'}));
 const labels=[['sectors','板块地图'],['global','全球与资金'],['plans','交易计划'],['review','复盘与学习']];
 if(sub==='auction-review') {
  const code=h('input',{name:'code',inputmode:'numeric',pattern:'[0-9]{6}',placeholder:'六位股票代码',value:ctx.stock||'',required:true});
  const date=h('input',{name:'date',type:'date',value:closeSessionDay(ctx.state||{})||reviewDate(ctx.state?.auction?.date)||''}),output=h('div'),archive=h('div');
  let turn=0;
  const clear=()=>{turn++;output.replaceChildren()};
  for(const control of [code,date])for(const event of ['input','change'])control.addEventListener(event,clear);
  async function readAuction(log){
   const id=++turn,symbol=code.value,day=date.value;
   const current=()=>!ctx.signal.aborted&&id===turn&&symbol===code.value&&day===date.value;
   output.textContent='读取中…';
   try{
    if(!log&&(!/^\d{6}$/.test(symbol)||!poolArchiveDate(day)))throw Error('请填写六位代码与交易日');
    const url=log?'/api/auction-log?n=80':'/api/auction-review?'+new URLSearchParams({code:symbol,date:day});
    const r=await ctx.api(url,{signal:ctx.signal});
    if(!current())return;
    if(!r?.ok)throw Error(r?.error||'未取得竞价记录');
    if(!log&&(r.signal?.code!==symbol||poolArchiveDate(r.signal.date)!==day||
      [r.sigDay,r.outcome?.signalDay].some(bar=>bar!=null&&poolArchiveDate(bar.date)!==day)||
      r.outcome?.pending===false&&!(poolArchiveDate(r.outcome.date)>day)))throw Error('竞价证据与所选股票或交易日不符');
    const {arAggregate,arOutcomeBadges,arMinutes,arFollowup}=await import('./auction-review-summary.mjs');
    if(!current())return;
    if(log&&(!Array.isArray(r.items)||r.items.length!==r.count||r.items.some(x=>!x?.outcome||!poolArchiveDate(x.date)||!/^\d{6}$/.test(x.code))))throw Error('竞价流水数量或身份待核对');
    if(log&&!r.items.length){
     output.replaceChildren(h('p',{role:'status'},'尚未取得可核对的竞价信号留档。'));
     return;
    }
    const summary=h('div');
    summary.innerHTML=log?arAggregate(r.items):arOutcomeBadges(r.outcome);
    const description=scope=>scope==='opening'?'撮合后开盘观察':scope==='indicative'?'撮合前指示价':'竞价时点待核';
    const facts=(row,scope)=>{
     const e=row.auctionSignalEvidence;
     return h('p',{},description(scope)+' · '+row.code+' '+(row.name||'')+' · '+poolArchiveDate(row.date),
      scope==='opening'||scope==='indicative'?' · '+e.source+' · '+format(e.price)+' 元 · 报价 '+dateTime(e.quoteAt)+' · 留档 '+dateTime(e.recordedAt):'');
    };
    const details=log?h('div',{class:'fy-list'},r.items.map(row=>h('div',{class:'fy-item','data-auction-log':row.code},
     facts(row,row.reviewScope),arFollowup(h,row,row.followup,dateTime),button('复盘 '+row.code,()=>{code.value=row.code;date.value=poolArchiveDate(row.date);readAuction(false)},'quiet')))):
     h('div',{},facts(r.signal,r.reviewScope),arFollowup(h,r.signal,r.followup,dateTime,true),arMinutes(h,r,dateTime));
    output.replaceChildren(summary,details,renderEvidence(r));
   }catch(error){if(current())output.textContent=error.message}
  }
  const logButton=button('读取最近竞价流水',async()=>{
   if(logButton.disabled)return;
   logButton.disabled=true;logButton.textContent='正在读取竞价流水…';
   try{await readAuction(true)}
   finally{logButton.disabled=false;logButton.textContent='读取最近竞价流水';}
  });
  const paintAuction=()=>{
   const state=ctx.state||{},card=state.closeSession?.cards?.auction,items=rowsFrom(card?.items);
   const live=state.auction;
   const target=closeSessionDay(state)||state.marketClock?.day,day=items.length?reviewDate(card.snapshotDay):reviewDate(live?.date);
   const rows=target===day?(items.length?items:[1,2,3].includes(live?.phase)?rowsFrom(live?.strong):[]):[];
   archiveExpiry.watch(auctionDeadlines(state.auctionObservations));
   const opening=state.auctionObservations?.day===target?auctionOpeningPanel(state.auctionObservations,ctx):null;
   updateReadout(archive,...(opening?[opening]:[]),...(rows.length?[section('竞价策略归档',day,renderEvidence(rows,ctx))]:
    [h('p',{class:'fy-muted'},'尚未取得当日策略归档。可按股票和交易日查询原竞价信号。')]));
  };
  const archiveExpiry=createExpiryRepaint({signal:ctx.signal,repaint:paintAuction});
  paintAuction();ctx.onState?.(paintAuction);
  view.append(section('开盘前发生了什么','竞价原始记录与逐股复盘',archive,h('form',{class:'fy-form',onSubmit:e=>{e.preventDefault();return readAuction(false)}},h('div',{class:'fy-grid two'},field('股票代码',code),field('交易日',date)),h('button',{type:'submit',class:'fy-button primary'},'读取竞价复盘')),logButton,output));
  return view;
 }
 const datasetKeys=sub==='sectors'?[['板块强度','sectors'],['涨停题材','ztBySector'],['市场主线','mainline'],['板块联动','extLink']]:sub==='global'?[['全球市场','global'],['外部资金与商品','external'],['外围预选','preselect'],['资金异动','bigMoney']]:sub==='plans'?[['下一交易日计划','nextplan'],['十四条判定','myrules'],['启动前埋伏','pre'],['补涨线索','buzhang']]:[['复盘','review'],['历史学习','learn'],['学习记录','learnHistory'],['宽度与纪律','breadth']];
 const datasets=h('div',{class:'fy-grid two'});
 let pendingPaint=false;
 const memory=ctx.viewMemory||{},boardPick=memory.sectorBoardPick||(memory.sectorBoardPick={key:''});
 const selectedPick=memory.decisionSectorPick||(memory.decisionSectorPick={selection:'',key:''});
 const sectorReader=sub==='sectors'?decisionSectorReader(ctx):null;let boardLink=null;
 const paintDatasets=()=>{
  if(ctx.signal?.aborted)return;
  const linked=sub==='sectors'&&ctx.decisionSelection;
  if(!linked&&datasets.contains(document.activeElement)){pendingPaint=true;return;}
  pendingPaint=false;
  const descriptions={sectors:'同日已核对样本，行业与概念分开。',global:'不同市场交易时段与日期可能不同，不自动推断A股方向。',external:'外汇、商品及其他市场原观测；方向关联仍需证据。',preselect:'外部市场研究候选，不是A股正式入选。',bigMoney:'原资金异常观测，需核对来源和统计口径。'};
  const all=datasetKeys.map(([title,key])=>section(title,descriptions[key]||'同一份服务端市场状态',key==='sectors'&&boardLink?boardPicker(ctx.state||{},boardLink,boardPick):null,key==='sectors'?sectorFlowSummary(ctx.state||{},ctx):key==='mainline'?h('div',{},mainlineReadout(ctx.state?.mainline,ctx),h('details',{class:'fy-details'},h('summary',{},'全部原始主线聚合字段'),renderEvidence(ctx.state?.mainline,ctx))):renderEvidence(ctx.state?.[key],ctx)));
  if(linked){
   const day=sectorDay(ctx.state?.sectorsDay||ctx.state?.snapshotFieldDays?.sectors);
   updateReadout(datasets,linkedSectorDataset(ctx,sectorReader,boardLink,selectedPick,paintDatasets),
    h('details',{class:'fy-details',id:'fy-sector-global-context'},h('summary',{},'全市场背景 · '+(day||'板块日期缺失')),h('div',{class:'fy-grid two'},all)));
  }else updateReadout(datasets,all);
 };
 if(sub==='sectors')import('./shortline/quote-links.mjs').then(m=>{boardLink=m.thsBoardLink;paintDatasets();}).catch(()=>{});
 datasets.addEventListener('focusout',()=>queueMicrotask(()=>{if(pendingPaint)paintDatasets();}));
 paintDatasets();if(sectorReader)sectorReader.subscribe(paintDatasets);else ctx.onState?.(paintDatasets);
 view.append(h('header',{class:'fy-view-heading'},h('span',{class:'fy-eyebrow'},'FAYO / CONTEXT'),h('h1',{},labels.find(x=>x[0]===sub)?.[1]||'市场上下文')),
  ...(sub==='sectors'?[linkedDecisionPanel(ctx)].filter(Boolean):[]),datasets);
 if(sub==='sectors'){
  // Summary only here: the switchable index chart and raw receipts live in
  // the market window; sentiment/environment/risk summaries live on home.
  const radar=h('div',{},marketOverviewParts(ctx.state||{}).indexStrip);
  ctx.onState?.(()=>updateReadout(radar,marketOverviewParts(ctx.state||{}).indexStrip));
  view.append(section('指数概览','与首页同一报价来源',radar,
   button('查看指数行情（分时/日K）',()=>ctx.navigate('pulse','market-overview'),'quiet')));
 }
 if(ctx.role==='edit')view.append(section('刷新专项数据','主动重算与普通读取分别操作',h('div',{class:'fy-inline'},[['sectors','板块'],['global','全球'],['auction','竞价'],['pool','候选'],['ext','外围联动'],['yier','一进二'],['lianban','连板']].map(([module,label])=>button(label+'重算',async()=>{try{await ctx.api('/api/refresh',{method:'POST',body:{module}});await ctx.refresh();ctx.notify('专项刷新已提交');}catch(error){ctx.notify(error.message,'error');}})))));
 return view;
}
export function renderEvidence(data,ctx,depth=0) {
 if(data==null||Array.isArray(data)&&!data.length)return empty('尚无该项历史记录','保留真实缺数状态，数据就绪后在这里显示。');
 if(depth>6)return h('span',{class:'fy-muted'},'展开上层证据查看详情');
 if(typeof data!=='object')return h('p',{},typeof data==='string'?scrubSensitiveString(data):String(data));
 const labels={name:'名称',code:'代码',pct:'涨跌幅',price:'快照价',score:'评分',mainInflow:'主力净额',time:'时间',source:'来源',note:'说明',reason:'依据',day:'交易日',date:'日期',prob:'原始研究值（口径见来源）',count:'数量',items:'明细',rows:'记录',picked:'候选',plan:'计划',strong:'强势观察',status:'状态',total:'合计',
  candidateFactor:'候选研究因子',promotionEligible:'晋级正式策略资格（候选研究）',shadowWorkerEligible:'影子工作者资格',validated:'已验证',preregistered:'预注册',holdoutInspected:'留出集已查看',trialBudgetConsumed:'试错预算已消耗',
  label:'条件',value:'因子值',threshold:'阈值',operator:'比较规则',satisfied:'是否满足',conditionEvidence:'逐票条件证据',conditionCoverage:'条件覆盖',dims:'因子维度',risks:'风险/反证',invalid:'失效条件'};
 if(Array.isArray(data)) {
  const stocks=ctx?rowsFrom(data):[],records=stocks.length?stocks:data,size=stocks.length?12:40;
  const list=h('div',{class:stocks.length?'fy-stock-grid':'fy-list'}),more=button('显示更多记录',()=>appendMore(),'quiet');let shown=0;
  function appendMore(){const next=records.slice(shown,shown+size);list.append(...next.map(item=>stocks.length?stockCard(item,ctx):h('div',{class:'fy-item'},renderEvidence(item,ctx,depth+1))));shown+=next.length;more.hidden=shown>=records.length;more.textContent='再显示 '+Math.min(size,records.length-shown)+' 条 / 共 '+records.length+' 条';}
  appendMore();return h('div',{class:'fy-stack'},list,more);
 }
 const entries=Object.entries(data).filter(([key])=>!isSensitiveKey(key));
 return h('dl',{class:'fy-facts'},entries.map(([key,value])=>h('div',{},h('dt',{},labels[key]||key),h('dd',{},typeof value==='object'&&value? h('details',{class:'fy-details'},h('summary',{},Array.isArray(value)?value.length+' 条记录':'查看详情'),renderEvidence(value,ctx,depth+1)):typeof value==='number'?format(value,key==='count'||key==='total'?0:2):value==null?'未判定':typeof value==='boolean'?(value?'是':'否'):scrubSensitiveString(String(value))))));
}
const seconds=ms=>Number.isFinite(ms)?format(ms/1000,1)+' 秒':'待核验';
const fastPhase=phase=>({'auction-revocable':'竞价初段','auction-fixed':'竞价后段',morning:'上午',afternoon:'下午'})[phase]||phase;
// A monitor round and its individual quotes do not expire together.
// The timer is display-only. Never refresh the supplier's timestamp.
export function fastObservationWindow(data,now){
 const checked=data?.checkedAt;
 if(!Number.isSafeInteger(checked)||checked<=0||checked>now||now-checked>15000)
  return {current:false,deadlines:[],fresh:()=>false};
 const valid=row=>Number.isSafeInteger(row?.quoteAt)&&row.quoteAt>0&&row.quoteAt<=checked;
 const times=[checked];
 for(const rows of [data.items,data.recentItems]){
  if(Array.isArray(rows))for(const row of rows)if(valid(row))times.push(row.quoteAt);
 }
 return {current:true,deadlines:times.map(t=>t+15001).filter(t=>t>now),
  fresh:row=>valid(row)&&now-row.quoteAt<=15000};
}
export function fastMovesPanel(state,ctx,auctionOnly,expanded){
 const data=state.fastStockMoves;
 const auction=data?.phase?.startsWith('auction-');
 if(!data?.phase||auctionOnly&&!auction)return empty('当前没有可比较的重点股时点');
 const observation=fastObservationWindow(data,Date.now());
 const cached=state.trading!==true||state.isSnapshot===true||!observation.current;
 const c=data.cadence;
 const counts=['noRow','duplicate','conflict','invalid','staleAtReceipt','expiredWaiting'];
 const pairs=['withinTarget','unchanged','longInterval','unpaired'];
 const valid=n=>Number.isSafeInteger(n)&&n>=0;
 const sum=keys=>keys.reduce((total,key)=>total+c[key],0);
 const coherent=c&&c.targetMs===5000&&valid(data.requested)&&valid(data.observed)&&
  (c.intervalMs===null||valid(c.intervalMs))&&[...counts,...pairs,'overAge'].every(k=>valid(c[k]))&&
  sum(counts)+data.observed===data.requested&&sum(pairs)===data.observed&&c.overAge+c.withinTarget<=data.observed&&
  (!c.withinTarget||c.intervalMs>0&&c.intervalMs<=c.targetMs);
 const review=data.confirmation;
 const reviewed=review&&review.checkedAt===data.checkedAt&&
  [review.nominated,review.admitted,review.pending,review.withdrawn,review.missingDispatch].every(valid)&&
  review.nominated>0&&review.nominated<=data.requested&&review.missingDispatch<=review.pending&&
  review.nominated===review.admitted+review.pending+review.withdrawn;
 const timing=coherent?h('details',{class:'fy-details','data-fast-section':'cadence',open:expanded.has('cadence')},
  h('summary',{},'5 秒监控核对 · '+(!data.requested?'未请求证券':c.intervalMs===null?'缺前轮':c.withinTarget+' / '+data.requested+' 只符合本轮条件')),
  reviewed&&h('p',{},(cached?'历史轮次':'本轮')+'公开提名 '+review.nominated+' 只，复核准入 '+review.admitted+
   '，撤回 '+review.withdrawn+'，待核 '+review.pending+'。其中 '+review.missingDispatch+' 只回包缺少本轮请求发起凭据。准入仅表示可进入策略判断。'),
  h('p',{},'同一时段相邻两轮完成间隔 '+(c.intervalMs===null?'未知':c.intervalMs+' 毫秒')+'。同股同源报价须前进，报价间隔、本轮报价年龄和两轮完成间隔均不超过 5 秒。'),
  h('p',{},'有效报价中，重复时点 '+c.unchanged+'，间隔超标 '+c.longInterval+'，其余不可比较或不符合 '+c.unpaired+'。其中报价年龄超过 5 秒 '+c.overAge+'（不重复计数）。'),
  h('p',{},'未返回 '+c.noRow+'，重复行 '+c.duplicate+'，冲突 '+c.conflict+'，到达已超 15 秒 '+c.staleAtReceipt+'，等待后超 15 秒 '+c.expiredWaiting+'，其余无效 '+c.invalid+'。'),
  h('p',{},'本轮因同源端点冲突或更正撤回的历史涨速线索 '+(valid(c.retractedClues)&&c.retractedClues<=data.requested?c.retractedClues+' 条':'未知')+'。'),
  h('small',{},'按本轮请求名册统计，未包含排队未入选的证券。轮次空档不能直接推断漏扫次数或设备送达。')):
  h('p',{class:'fy-muted'},'缺少可核实的 5 秒采样记录，无法判断本轮监控时效。');
 const judged=!data.failed&&valid(data.requested)&&valid(data.observed)&&data.observed<=data.requested&&
  valid(data.comparable)&&data.comparable>0&&data.comparable<=data.observed&&valid(data.count)&&data.count<=data.comparable&&
  Array.isArray(data.items)&&data.items.length===Math.min(data.count,20)&&Number.isFinite(data.thresholdPct);
 const status=(cached?'历史观察 · ':'')+dayLabel(data.tradeDate)+' · '+dateTime(data.checkedAt);
 const caption=state.readAt?'最近读取 '+dateTime(state.readAt):null;
 const stockRows=(items,retained=false)=>h('div',{class:'fy-stack'},items.map(row=>{
  const oldest=state.servedAt-row.quoteAt+state.readMs;
  return h('div',{class:'fy-item','data-move-key':[row.code,row.quoteSource,row.quoteAt,retained].join('|')},h('div',{class:'fy-inline'},
   button(row.name&&row.name!==row.code?row.name+' '+row.code:row.code,()=>ctx.selectStock(row.code,{...row,poolDay:data.tradeDate}),'quiet'),
   h('strong',{class:'fy-positive'},'+'+format(row.risePct,2)+'% / '+Math.round(row.spanMs/1000)+' 秒')),
   h('small',{class:'fy-muted'},format(row.basePrice)+' → '+format(row.price)+' · '+quoteLabel(row)),
   retained?h('small',{class:'fy-muted'},'捕捉于 '+dateTime(row.detectedAt)):
    !observation.fresh(row)?h('small',{class:'fy-muted'},'仅历史观察 · 报价时效待核'):
    !cached&&oldest>=0&&oldest<=15000&&h('small',{class:'fy-muted'},'到页面约不超过 '+seconds(oldest)));
 }));
 const sources=(data.sources||[]).map(row=>h('li',{},reviewSupplier(row.source)+' · '+row.observed+' 只 · 原始报价到服务端中位 '+seconds(row.medianAgeMs)+' · 95 分位 '+seconds(row.p95AgeMs)));
 const totals=(data.sessionTotals||[]).map(row=>h('li',{},fastPhase(row.phase)+' · '+row.rounds+' 轮 · 有效 '+row.observed+' / '+row.requested+' 次 · 可比较 '+row.comparable+' 次 · 采集失败 '+row.failedRounds+' 轮'+
  (valid(row.overTargetRounds)&&valid(row.withinTarget)&&row.withinTarget<=row.observed&&row.overTargetRounds<row.rounds?
   ' · 超过 5 秒的完成间隔 '+row.overTargetRounds+' 次 · 符合本轮条件累计 '+row.withinTarget+' 股次':'')));
 const limits=(Array.isArray(state.providerLimits)?state.providerLimits:[]).map(row=>h('li',{},providerLimitLine(row)));
 return h('div',{class:'fy-stack'},h('p',{class:'fy-muted'},(auction?'集合竞价虚拟匹配价 · ':'盘中报价 · ')+status),
  h('p',{class:'fy-muted'},'有效报价 '+data.observed+' / '+data.requested+' 只 · 可比较 '+data.comparable+' 只 · '+(judged?'可比较样本中达到 '+data.thresholdPct+'% '+data.count+' 只':'达标数未知')),
  timing,caption&&h('small',{class:'fy-muted','data-fast-read-time':''},caption),
  data.watchTotal>0&&h('small',{class:'fy-muted'},'自选本轮纳入 '+data.watchRequested+' / '+data.watchTotal+' 只'),
  data.items?.length?stockRows(data.items):empty(data.failed?'这轮采集失败':judged?'可比较样本中未见达标股票':data.comparable?'本轮统计待核对':'待取得两个同源时点'),
  data.recentItems?.length&&h('details',{class:'fy-details','data-fast-section':'recent',open:expanded.has('recent')},
   h('summary',{},(cached?'该快照前的近期异动':'最近三分钟异动')+' · '+data.recentItems.length+' 只'),stockRows(data.recentItems,true)),
  (sources.length+totals.length+limits.length>0)&&h('details',{class:'fy-details','data-fast-section':'quality',open:expanded.has('quality')},
   h('summary',{},'采集质量与限流'),h('p',{class:'fy-muted'},'本轮采集 '+seconds(data.fetchMs)),
   sources.length>0&&h('ul',{class:'fy-evidence-list'},sources),totals.length>0&&h('ul',{class:'fy-evidence-list'},totals),
   limits.length>0&&h('p',{class:'fy-muted'},'各源 HTTP 计数 · 本次服务启动以来'),limits.length>0&&h('ul',{class:'fy-evidence-list'},limits)));
}

function fastWatchPanel(ctx){
 const status=h('p',{role:'status',class:'fy-muted'}),items=h('div',{class:'fy-inline'});
 const input=h('input',{type:'text',inputmode:'numeric',maxlength:'6',placeholder:'六位股票代码','aria-label':'自选股票代码'});
 const panel=h('details',{class:'fy-details'},h('summary',{},'自选监控'),
  h('p',{class:'fy-muted'},'自选使用同一轮报价的剩余名额，持仓和策略优先。'),
  h('div',{class:'fy-inline'},input,button('加入自选',()=>save(input.value.trim(),true),'quiet')),status,items);
 let busy=false;
 async function save(code,enabled){
  if(busy)return;
  if(code!==undefined&&!/^\d{6}$/.test(code)){status.textContent='请输入六位股票代码';return;}
  busy=true;items.replaceChildren();status.textContent='正在核对自选监控…';
  try{
   const result=code===undefined ? await ctx.api('/api/fast-stock-moves/watch',{signal:ctx.signal}) : await writeWatch(ctx,{code,enabled});
   if(ctx.signal.aborted)return;
   if(!validWatchList(result))throw Error('当前服务尚未提供自选监控');
   status.textContent=result.items.length+' / '+result.limit+' 只';
   items.replaceChildren(...result.items.map(stock=>button('移除 '+(stock.name&&stock.name!==stock.code?stock.name+' ':'')+stock.code,()=>save(stock.code,false),'quiet')));
   if(enabled)input.value='';
  }catch(error){if(!ctx.signal.aborted)status.textContent=error.message;}
  finally{busy=false;}
 }
 panel.addEventListener('toggle',()=>{if(panel.open)save();});
 return panel;
}

export function auctionDeadlines(tape){
 if(tape?.phase!=='before-match')return [];
 return [tape.matchAt,...(Array.isArray(tape.indicative)?tape.indicative:[]).map(r=>r?.quoteAt+120001)];
}
export function indicativeCurrent(tape,row,now){
 return Number.isSafeInteger(tape.matchAt)&&now<tape.matchAt&&Number.isSafeInteger(row.quoteAt)&&
  row.quoteAt>=tape.matchAt-600000&&row.quoteAt<=now&&now-row.quoteAt<=120000;
}
function auctionOpeningPanel(tape,ctx,{board='all',query=''}={}){
 if(!tape?.day)return null;
 const indicative=tape.phase==='before-match',now=Date.now();
 if(indicative&&!(now<tape.matchAt))return h('section',{class:'fy-panel fy-stack','aria-label':'开盘集合竞价观察'},
  h('h2',{},'09:25 集合竞价观察'),h('p',{},'指示价已结束，等待同日撮合回执。'));
 const batch=indicative?tape.channels?.indicative:null;
 const rows=((indicative?tape.indicative:tape.items)||[]).filter(r=>(!indicative||indicativeCurrent(tape,r,now))&&r.day===tape.day&&r.quoteAt<=r.knownAt&&r.knownAt<=Date.now()&&
  (board==='all'||(board==='gem'?/^30/:/^(00|60)/).test(r.code))&&(!query||(r.name+' '+r.code).toLowerCase().includes(query)));
 const shown=rows.slice(0,5);
 const last=tape.channels?.print;
 const failed=last?.failed>0;
 return h('section',{class:'fy-panel fy-stack','aria-label':'开盘集合竞价观察'},h('h2',{},indicative?'集合竞价指示价':'09:25 集合竞价观察'),
  h('p',{class:'fy-muted'},tape.day+' · '+tape.scope+(shown.length?' · 展示 '+shown.length+' / '+rows.length+' 只':'')),
  batch?h('p',{class:'fy-muted'},'本轮指示价 · 请求 '+batch.requested+' 只 · 有效 '+batch.count+' 只 · 缺少有效报价 '+batch.missing+' 只 · 取数失败 '+batch.failed+' 只',
   batch.reasons?.length?'（'+batch.reasons.join('、')+'）':'',' · '+dateTime(batch.checkedAt)):null,
  !indicative?h('p',{class:'fy-muted'},tape.cutoffReceipt?'09:25 截止回执 · 已知最终证据 '+tape.cutoffReceipt.finalEvidenceCount+' 只 · 指示价记录 '+tape.cutoffReceipt.indicativeRecords+' 条 · 挂牌分母 '+(tape.cutoffReceipt.expectedListed??'未知')+' · 实际归档 '+dateTime(tape.cutoffReceipt.recordedAt):'09:25 当时的冻结回执待核验。后到的记录按实际取得时间展示。'):null,
  shown.length?h('div',{class:'fy-stock-grid'},shown.map(r=>h('article',{class:'fy-stock-card','data-auction-code':r.code},
   h('div',{class:'fy-stock-head'},h('button',{type:'button',class:'fy-button quiet',onClick:e=>ctx.selectStock(r.code,r,e.currentTarget)},r.name+' '+r.code),
    h('span',{class:'fy-tag'},indicative?'指示涨幅 '+percent(r.openPct):r.sealSource?'09:25 封板':'昨日梯队 · 竞价高开 '+percent(r.openPct))),
   indicative?h('p',{},'指示价 '+format(r.price)+' 元'):r.source?h('p',{},'成交 '+format(r.price)+' 元 · '+percent(r.openPct)+' · '+money(r.amountYuan)+'元'):null,
   h('div',{class:'fy-muted'},[r.sealSource,r.source].filter(Boolean).join(' / ')),
   h('small',{class:'fy-muted'},(indicative?'指示报价 ':r.source?'撮合成交 ':'封板 ')+dateTime(r.quoteAt)+' · 回执 '+dateTime(r.knownAt))))):
   indicative?h('p',{class:'fy-muted'},tape.indicativeObserved?.length?'本范围暂无符合展示条件的指示价。':'尚无有效指示价，不能判定是否命中。'):
    query||board!=='all'?h('p',{class:'fy-muted'},'已取得的记录中，此范围暂无匹配。'):
    tape.printCount?h('p',{class:'fy-muted'},'已核对 '+tape.printCount+' 只开盘成交，本范围暂未出现封板或高开 2% 的记录。'):
    failed?null:h('p',{class:'fy-muted'},'正在核对同日逐笔成交与竞价封板回执。'),
  !indicative&&failed?h('p',{class:'fy-muted'},'开盘价量核对 · 本轮 '+last.failed+' / '+last.requested+' 个标的取数失败',
   last.httpStatuses?.length?'（HTTP '+last.httpStatuses.join('、')+'）':'',' · '+dateTime(last.checkedAt)):null);
}
// Navigation categories reuse the original pool endpoints. Risk/history
// point to existing workspaces; no invented exclusion or history pool.
export const POOL_GROUP_STORAGE_KEY='fayo-pool-group-open-v1';
export function readPoolGroupOpen(storage){
 try{
  const raw=(storage??globalThis.localStorage)?.getItem(POOL_GROUP_STORAGE_KEY);
  const value=raw?JSON.parse(raw):null;
  return value&&typeof value==='object'&&!Array.isArray(value)?
   Object.fromEntries(Object.entries(value).filter(([,v])=>typeof v==='boolean')):{};
 }catch{return {};}
}
export function writePoolGroupOpen(label,open,storage){
 const state=readPoolGroupOpen(storage);state[label]=open===true;
 try{(storage??globalThis.localStorage)?.setItem(POOL_GROUP_STORAGE_KEY,JSON.stringify(state));}
 catch{/* private mode: folding still works for this mount */}
 return state;
}
function opportunityDirectory(ctx,activeKey='ranked'){
 const search=h('input',{type:'search','aria-label':'按名称或用途查找选股池',placeholder:'搜索选股池名称或用途'});
 const result=h('div',{class:'fy-pool-nav-groups'}),receipt=h('p',{class:'fy-muted',role:'status'});
 const go=key=>{if(!ctx.signal?.aborted&&opportunityPoolGroups(POOLS,ctx.role).some(([,rows])=>rows.some(r=>r[0]===key)))ctx.navigate('opportunities',key);};
 const chips=h('div',{class:'fy-pool-chips','aria-label':'高频入口'},
  [['ranked','精选'],['intraday','盘中命中'],['trend','趋势'],['relay-next','连板接力']]
   .map(([key,label])=>h('button',{type:'button',
     class:'fy-button '+(key===activeKey?'primary':'quiet'),'aria-current':key===activeKey?'page':null,
     onClick:()=>go(key)},label)));
 function paintDirectory(){
  if(ctx.signal?.aborted)return;
  const all=opportunityPoolGroups(POOLS,ctx.role);
  const groups=filterOpportunityPoolGroups(all,search.value||'');
  const total=all.reduce((n,[,pools])=>n+pools.length,0);
  const count=groups.reduce((n,[,pools])=>n+pools.length,0);
  receipt.textContent='选股池入口 '+count+' / '+total+' 个（非候选数量）';
  const remembered=readPoolGroupOpen();
  result.replaceChildren(...(groups.length?groups.map(([label,pools])=>{
   const details=h('details',{class:'fy-details fy-pool-group','data-pool-group':label,
     open:search.value?true:Object.hasOwn(remembered,label)?remembered[label]:
      pools.some(r=>r[0]===activeKey)},
    h('summary',{},label+'（'+pools.length+'池）'),
    h('div',{class:'fy-signal-pool-links'},pools.map(pool=>{
     const [key,name,description]=pool;
     return h('button',{type:'button',
      class:'fy-button '+(key===activeKey?'primary':'quiet'),'aria-current':key===activeKey?'page':null,
      onClick:()=>go(key)},h('strong',{},name),
      h('small',{},description));
    })));
   details.addEventListener('toggle',event=>{
    if(event.isTrusted&&!search.value)writePoolGroupOpen(label,details.open);
   });
   return details;
  }):[h('p',{class:'fy-muted'},'没有匹配的选股池入口')]));
 }
 search.addEventListener('input',paintDirectory);paintDirectory();
 return h('nav',{class:'fy-pool-nav','aria-label':'选股池分类导航'},chips,search,receipt,result,
  h('div',{class:'fy-pick-directory'},
   h('section',{},h('h3',{},'风险排除'),h('p',{class:'fy-muted'},'排除理由以原后台为准；不从空池推断排除。'),button('查看决策排除原因',()=>ctx.navigate('pulse','overview'),'quiet'),ctx.canEdit?button('查看独立风控',()=>ctx.navigate('assets','risk'),'quiet'):null),
   h('section',{},h('h3',{},'历史复盘'),button('盘后复盘',()=>ctx.navigate('pulse','review'),'quiet'),button('历史回测',()=>ctx.navigate('lab','backtest'),'quiet'))));
}
function formalPickSummary(ctx){
 const host=h('section',{class:'fy-panel fy-section','aria-label':'后台正式决策入选'}),alive=()=>!ctx.signal?.aborted;
 let error='',pending=false;
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 function paint(){
  if(!alive())return;
  const board=readDecisionBoard(ctx.decisionPayload),summary=decisionSelectionSummary(board),guide=decisionReadingGuide(board,error);
  const valid=Number.isSafeInteger(board.calculatedAt)&&!error;
  expiry.watch(valid?[board.calculatedAt+15001,...board.cards.map(card=>card.quoteAt+15001)]:[]);
  updateReadout(host,h('h2',{},'后台正式决策入选'),h('strong',{},valid?summary.title:'正式决策待核验'),h('p',{},error||board.weather.summary),
   h('p',{class:'fy-muted'},guide.watch+'；'+guide.avoid),valid?h('small',{},'原决策计算 '+dateTime(board.calculatedAt)):null,
   ...(valid?board.cards.map(card=>h('p',{},card.name+' '+card.code+' · '+format(card.price)+'元')):[]),button('查看首页完整决策',()=>{if(alive())ctx.navigate('pulse','overview');},'quiet'));
 }
 async function refresh(){if(pending||!alive()||typeof ctx.loadDecisionCenter!=='function')return;pending=true;try{await ctx.loadDecisionCenter();error='';}catch{error='后台决策读取未完成';}finally{pending=false;paint();}}
 ctx.onDecisionCenter?.(paint);ctx.onState?.(refresh);paint();void refresh();return host;
}
// Archive control dates must be exact calendar dates, not a prefix from a
// display label. Invalid clocks cannot qualify even a declared complete zero.
// Only a completed, balanced diagnostic may explain an unavailable pool.
// It cannot supply any candidate, certify a zero, or authorize a trade.
const momentumFields={pct:'涨跌幅',speed:'原生涨速',turnover:'换手率',amount:'成交额',floatCap:'流通市值'};
export function momentumReasons(c){
 const entries=Object.entries(momentumFields).map(([k,v])=>v+' '+c.excludedBy[k]+' 只');
 const details=h('details',{},h('summary',{},'逐股缺项 · '+c.undetermined+' 只'));
 details.addEventListener('toggle',()=>{
  if(!details.open||details.childElementCount>1)return;
  details.append(...c.pendingInputs.map(r=>h('p',{'data-momentum-missing':r.code},
   r.code+' '+r.name+' · 缺'+r.missing.map(k=>momentumFields[k]).join('、')+' · '+r.quoteSource+
   ' · 报价 '+dateTime(r.quoteAt)+' · 接收 '+dateTime(r.receivedAt))));
 });
 return h('div',{},h('p',{},'按首个不满足条件统计 · '+entries.join(' · ')),
  h('p',{},'初筛有效至 '+dateTime(c.validUntil)+'，即时确认须重新核价。'),details);
}
// The producer may shorten the validity window for auxiliary inputs.
// Expire the whole live result, including mixed hits, not just its explanation.
export function poolExpiry(key,data,now=Date.now()){
 if(['scan','steady','ztpre'].includes(key)&&data.dailyWindow){
  const {deadline,message}=data.dailyWindow;
  if(!Number.isSafeInteger(deadline)||now>=deadline)throw Error(message);
  return {deadline,message};
 }
 if((key==='pre'||key==='buzhang')&&data.baseResearchUntil!=null&&!data.isSnapshot&&!data.marketFrozen)
  return {deadline:data.baseResearchUntil+1,message:'板块成分或行情已过期，请读取最新批次。'};
 if(key==='movement'&&data.movementUntil!=null)
  return {deadline:data.movementUntil+1,message:'异动扫描已过期，原记录仅供回查，请读取最新批次。'};
 if(data.marketFrozen===true||data.freezeUnavailable===true)return null;
 if(key==='shortline')return shortlineExpiry(data,now);
 if(key==='preseal')return presealExpiry(data,now);
 const until=key==='intraday'?data.momentumScope?.validUntil:
  (key==='wash'||key==='auction')?data.baseResearchUntil:null;
 if(until==null)return null;
 if(!Number.isSafeInteger(until)||!Number.isSafeInteger(data.stockSnapshotAt)||data.stockSnapshotAt<=0||
    !Number.isSafeInteger(data.asOf)||data.stockSnapshotAt>data.asOf||data.asOf>now||
    until>data.stockSnapshotAt+600000||now>until)throw Error('本批初筛时效无法核验，请读取最新结果。');
 const label=key==='wash'?'洗盘':key==='auction'?'竞价共振':'动量';
 return {deadline:until+1,message:'本批'+label+'初筛已过期，请读取最新结果。'};
}
export function momentumDiagnostic(data,board,now=Date.now()){
 const c=data?.momentumScope;
 if(!c||!['all','gem','main'].includes(board)||data.board!==board||!Array.isArray(data.items))return null;
 const mixed=data.status==='ready'&&c.qualified>0;
 if(mixed){
  if(poolReportedCount(data,'intraday',{state:'live',day:reviewDate(c.day)})!==data.count||
     data.total!==c.qualified||data.count!==data.items.length||!data.count||data.count>Math.min(50,data.total)||
     data.items.some(r=>!r||r.quoteUse!=='base-research-only'||r.canTrade!==false||r.canNotify!==false||
       typeof r.code!=='string'||!/^\d{6}$/.test(r.code))||
     new Set(data.items.map(r=>r.code)).size!==data.count)return null;
 }else if(data.status!=='unavailable'||data.count!==null||data.total!==null||data.items.length||c.qualified!==0)return null;
 if(
    data.completeForScope!==false||data.ok===false||data.error||data.locked||data.stale||data.simulated||
    data.canTrade||data.canNotify||data.isSnapshot||data.conflict||data.withdrawn||data.mock||data.synthetic||
    data.rows?.length||typeof data.note!=='string'||!data.note.trim()||
    !/^[a-f0-9]{64}$/.test(c.rosterHash)||c.invalidQuote!==data.invalidQuote||
    ![data.marketFrozen,data.freezeUnavailable,data.snapshotRetained,data.boardFallback,c.fullMarketCertified,c.zeroHitsVerified].every(x=>x===false)||
    !Number.isSafeInteger(data.stockSnapshotAt)||!Number.isSafeInteger(data.asOf)||data.stockSnapshotAt<=0||
    data.stockSnapshotAt>data.asOf||data.asOf>now||now-data.stockSnapshotAt>600000||
    !/^[a-f0-9]{64}$/.test(data.stockSnapshotVersion)||!reviewDate(c.day)||reviewDate(data.snapshotDay)!==c.day||
    new Date(data.stockSnapshotAt+28800000).toISOString().slice(0,10)!==c.day||
    new Date(now+28800000).toISOString().slice(0,10)!==c.day||
    ![c.expectedListed,c.listedWithoutSource,c.outsideListing,c.receivedRows,c.invalidQuote,c.outsideRows,c.eligibleQuotes,c.policyExcluded,c.outsideBoard,c.inScope,
      c.ruleExcluded,c.undetermined,c.missingSpeed,c.qualified,c.missingInputs].every(n=>Number.isSafeInteger(n)&&n>=0)||
    !c.undetermined||c.missingSpeed>c.undetermined||c.undetermined>c.missingInputs||c.missingInputs>c.inScope||
    !c.expectedListed||c.outsideListing>c.outsideRows||c.expectedListed-c.listedWithoutSource<c.eligibleQuotes||
    c.expectedListed-c.listedWithoutSource>c.receivedRows-c.outsideRows||
    c.receivedRows!==c.invalidQuote+c.outsideRows+c.eligibleQuotes||
    c.eligibleQuotes!==c.policyExcluded+c.outsideBoard+c.inScope||c.inScope!==c.ruleExcluded+c.undetermined+c.qualified)return null;
 const gates=Object.keys(momentumFields);
 if(!Number.isSafeInteger(now)||!Number.isSafeInteger(c.validUntil)||now>c.validUntil||c.validUntil>data.stockSnapshotAt+600000||
    !gates.every(k=>Number.isSafeInteger(c.excludedBy?.[k])&&c.excludedBy[k]>=0)||
    gates.reduce((n,k)=>n+c.excludedBy[k],0)!==c.ruleExcluded||
    !Array.isArray(c.pendingInputs)||c.pendingInputs.length!==c.undetermined||
    c.pendingInputs.some(r=>!r||typeof r.code!=='string'||!/^\d{6}$/.test(r.code)||typeof r.name!=='string'||
     typeof r.quoteSource!=='string'||!r.quoteSource.trim()||!Number.isSafeInteger(r.quoteAt)||!Number.isSafeInteger(r.receivedAt)||
     r.quoteAt>r.receivedAt||r.receivedAt>data.stockSnapshotAt||r.quoteAt+600000<c.validUntil||
     !Array.isArray(r.missing)||!r.missing.length||r.missing.some(k=>!gates.includes(k))||
     new Set(r.missing).size!==r.missing.length)||
    new Set(c.pendingInputs.map(r=>r.code)).size!==c.undetermined||
    data.items.some(item=>c.pendingInputs.some(r=>r.code===item.code))||
    c.pendingInputs.filter(r=>r.missing.includes('speed')).length!==c.missingSpeed)return null;
 return c;
}
function historicalPoolStockCard(row,ctx,day){
 const {currentQuote,currentCardObservation,valuationQuote,...original}=row;
 const cutoff=Date.parse(day+'T23:59:59.999+08:00');
 const input={...original,poolDay:day,historicalClose:true};
 const declaredDates=[row.poolDay,row.sourceTradeDate,row.tradeDate].filter(v=>v!=null&&v!=='');
 const anchored=declaredDates.every(v=>poolArchiveDate(v)===day)&&
  projectCardPrices(input,null,Math.min(Date.now(),cutoff)).record.status!=='原记录待核验';
 // Keep today's quotes, policies, and cross-card hints out of the read-only
 // archive drawer. A different date or late receipt cannot anchor this price.
 return stockCard({...input,...(!anchored?{price:null,pct:null}:{}),
  historicalStrategyArchive:true,canTrade:false,canNotify:false,verifiedLive:false},ctx);
}
export function dailyMarketDetails(state){
 const scan=matchedCloseMarket(state),b=state.localCloseBreadth;
 if(!scan)return note('尚无同日同批的收盘统计。');
 const ix=scan.shanghai,sector=sectorFacts(scan);
 const index=ix&&ix.day===scan.day&&ix.priorDay===scan.priorDay&&ix.symbol==='sh000001'&&ix.source==='tencent-index'&&
  ix.receivedAt<=scan.knownAt&&/^[a-f0-9]{64}$/.test(ix.hash)&&[ix.close,ix.prior].every(v=>Number.isFinite(v)&&v>0);
 const path=scan.indexPath;
 const movement=index&&path?.historicalOnly===true&&path.indexHash===ix.hash&&path.lastDate===scan.day&&
  path.classification==='unknown'&&path.canTrade===false&&path.canTrain===false&&path.canNotify===false&&
  [path.declineFromPeakPct,path.reboundFromTroughPct].every(Number.isFinite);
 return h('div',{class:'fy-stack','data-review-snapshot':scan.snapshotId},
  note(scan.day+' · '+b.source+' · 仅复盘'+(b.observed<b.total?'，未覆盖全部名册':'')),
  h('p',{},'上涨 '+b.adv+' · 下跌 '+b.dec+' · 平盘 '+b.flat+' · 已观察 '+b.observed+'/'+b.total+' · 未判定 '+(b.total-b.observed)),
  h('p',{},Number.isFinite(b.amountYuan)?'有量样本成交额 '+format(b.amountYuan/1e8,2)+' 亿元':'样本成交额待核'),
  h('p',{},index?'腾讯上证指数 '+ix.close+' · 前收 '+ix.prior+' · 取得 '+dateTime(ix.receivedAt):'同日指数待核'),
  movement?h('p',{'data-index-path':scan.snapshotId},
   '上证指数自 '+path.baselineDate+' 起 '+path.sessions+' 个交易日变动 · 较 '+path.peakDate+' 高点 '+format(path.declineFromPeakPct,2)+
   '% · 较 '+path.troughDate+' 低点 +'+format(path.reboundFromTroughPct,2)+'% · 连续非下跌 '+path.confirmationSessions+' 日 · '+
   (Number.isFinite(path.quantityRatio)?'当日成交量为此前窗口中位数的 '+format(path.quantityRatio,2)+' 倍':'同期成交量待核')+
   ' · 缺少同口径成交额序列与原分类阈值，反弹或反转未判定'):null,
  movement?candidateIdentityNode(path,true):null,
  h('p',{},sector||'同批行业分布待核'),
  note('报价 '+dateTime(b.quoteAt)+' · 资料可知 '+dateTime(scan.knownAt)+' · 批次 '+scan.snapshotId));
}
export function themeTurnover(c){
 if(!Array.isArray(c.rows)||!c.rows.length||!Number.isSafeInteger(c.prior)||c.prior<=0||
    !Number.isSafeInteger(c.today)||c.today<=0||c.priorOnly!==undefined&&!Array.isArray(c.priorOnly))throw Error();
 const names=new Set();
 const rows=c.rows.map(x=>{
  if(typeof x.name!=='string'||!x.name.trim()||names.has(x.name)||!Number.isSafeInteger(x.prior)||x.prior<0||
     x.prior>c.prior||!Number.isSafeInteger(x.today)||x.today<=0||x.today>c.today||
     !Array.isArray(x.continued)||new Set(x.continued).size!==x.continued.length||
     x.continued.some(code=>typeof code!=='string'||!/^\d{6}$/.test(code))||
     x.continued.length>Math.min(x.prior,x.today))throw Error();
  names.add(x.name);
  return {...x,added:x.today-x.continued.length,removed:x.prior-x.continued.length};
 });
 for(const x of c.priorOnly||[]){
  if(typeof x.name!=='string'||!x.name.trim()||names.has(x.name)||!Number.isSafeInteger(x.prior)||
     x.prior<=0||x.prior>c.prior)throw Error();
  names.add(x.name);
  rows.push({name:x.name,prior:x.prior,today:0,continued:[],added:0,removed:x.prior});
 }
 return rows;
}
export function themeTurnoverView(c){
 const rows=themeTurnover(c);
 return h('div',{},note('当日新出现 '+rows.filter(x=>!x.prior).length+' 个题材 · 前日独有 '+
  (c.priorOnly?c.priorOnly.length+' 个':'未提供')+' · 按同股同题材统计，允许一股多题材。新增和退出仅表示封板池成员变化，不代表资金迁移。'),
  table([{label:'题材',value:x=>x.name},{label:'前日',value:x=>x.prior},{label:'当日',value:x=>x.today},
   {label:'新增',value:x=>x.added},{label:'退出',value:x=>x.removed},
   {label:'延续代码',value:x=>x.continued.join('、')||'无'}],rows));
}
function compareReviewThemes(ctx,day){
 if(ctx.role!=='edit')return note('请先验证本人身份。');
 const result=h('div',{role:'status'});
 const load=button('核对两日同花顺题材',async()=>{
  const scan=matchedCloseMarket(ctx.state);
  if(!scan||scan.day!==day){result.textContent='同日收盘批次待核';return;}
  result.textContent='正在核对两日原档…';load.disabled=true;
  try{
   const q=new URLSearchParams({scope:'close',day,snapshot:scan.snapshotId});
   const r=await ctx.api('/api/shortline?'+q,{signal:ctx.signal,timeoutMs:25000});
   if(ctx.signal.aborted||!result.isConnected)return;
   const c=r.themeComparison,e=r.evidence;
   if(!c||r.snapshotId!==scan.snapshotId||matchedCloseMarket(ctx.state)?.snapshotId!==scan.snapshotId||
      r.scope!=='shortline-close-review'||r.historicalOnly!==true||r.canTrade!==false||r.canNotify!==false||
      c.source!=='同花顺涨停聚焦'||c.scope!==e.scope||c.day!==day||c.priorDay!==scan.priorDay||
      c.today!==e.today||c.prior!==e.prior||c.knownAt!==Math.max(e.todayAt,e.priorAt)||c.knownAt>r.knownAt||
      !Array.isArray(c.rows)||c.rows.some(x=>x.continued.some(code=>!e.repeated.includes(code))))throw Error();
   result.replaceChildren(note(c.scope+' · '+c.priorDay+' '+c.prior+' 只 → '+day+' '+c.today+' 只 · 单独统计，不替代东财原池'),
    note('同股同题材延续 · '+dateTime(c.knownAt)+' · 档案 '+e.archiveHash.slice(0,12)),
    themeTurnoverView(c));
  }catch{if(!ctx.signal.aborted)result.textContent='两日原档或所属批次未核实，持续性待判。';}
  finally{load.disabled=false;}
 },'quiet');
 return h('div',{},load,result);
}
function reviewPoolDetails(r,day,ctx,tiers){
 const byCode=new Map(r.items.map(x=>[x.code,x]));
 const open=x=>ctx.selectStock(x.code,{code:x.code,name:x.name,poolDay:day,historicalClose:true,
  canTrade:false,canNotify:false,verifiedLive:false});
 function record(x){
  const source=x.limitUp?'连板 '+(x.limitUpDays??'待核')+' · 末封 '+(x.lastSealTime??'待核')+
    ' · 封单 '+(x.sealedFundsCny==null?'待核':money(x.sealedFundsCny)+' 元'):
    '涨停价 '+(x.limitUpPrice==null?'待核':format(x.limitUpPrice)+' 元');
  return h('article',{class:'fy-item','data-limit-close-code':x.code},
   button(x.code+' '+x.name,()=>open(x),'quiet'),
   h('p',{},(x.industry||'行业待核')+' · 首封 '+(x.firstSealTime??'待核')+' · 开板 '+(x.breakCount??'待核')+' · '+source),
   x.limitUp?note(x.reason?.day===day&&x.reason.reportReceivedAt<=Date.now()?x.reason.source+' · '+x.reason.text+' · 报告接收 '+dateTime(x.reason.reportReceivedAt):'同日涨停原因待核'):null,
   h('small',{},'腾讯收盘 '+format(x.price)+' 元 · '+percent(x.pct)+' · '+dateTime(x.quoteAt)));
 }
 const pool=(id,label,kind)=>h('details',{class:'fy-details','data-review-pool':id},
  h('summary',{},label+' · '+r[kind]+' 只'),r.items.filter(x=>x.kind===kind).map(record));
 const down=checkedSupplement(r,'down'),prior=checkedSupplement(r,'yesterday');
 const evidence=data=>note('东财 · '+day+' · 逐股对照腾讯收盘 · 可知时间 '+dateTime(data.knownAt)+' · 原件 '+data.packetHash.slice(0,12));
 const decline=h('details',{class:'fy-details','data-review-pool':'REVIEW04'},
  h('summary',{},'跌停分析 · '+(down.issue?'待核':down.count+' 只')),down.issue?note(down.issue):
  [evidence(down),note('行业名称按来源原样展示。原池未提供经核实的跌停原因，行业归属不能解释个股跌停。'),
   down.items.map(x=>h('article',{class:'fy-item','data-down-code':x.code},
    button(x.code+' '+x.name,()=>open(x),'quiet'),
    h('p',{},(x.industry||'行业待核')+' · 连续跌停 '+x.days+' 天 · 开板 '+x.opened+' 次 · 末封 '+x.lastSealTime),
    h('small',{},'腾讯收盘 '+format(x.price)+' 元 · '+percent(x.pct)+' · '+dateTime(x.quoteAt))))]);
 const ladder=h('details',{class:'fy-details','data-review-pool':'REVIEW05'},
  h('summary',{},'连板梯队 · '+(tiers?tiers.length+' 档':'待核')),
  prior.issue?note('跨日晋级待核 · '+prior.issue):[evidence(prior),
   note('昨日涨停表现池 · '+prior.promotion.previousDay+' 封板 '+prior.count+' 只 · 按昨日板次核对今日晋级'),
   prior.promotion.stages.map(s=>h('details',{class:'fy-details','data-stage':s.level},
    h('summary',{},s.level+' 进 '+(s.level+1)+' · '+s.promoted+'/'+s.total),
    prior.items.filter(x=>x.previousLevel===s.level).map(x=>h('div',{class:'fy-item','data-prior-code':x.code},
     button(x.code+' '+x.name,()=>open(x),'quiet'),
     h('small',{},(x.currentLevel?'晋级至 '+x.currentLevel+' 板':'未晋级')+' · 收盘 '+format(x.price)+' 元 · 涨停价 '+format(x.limitUpPrice)+' 元')))))],
  tiers?tiers.map(t=>h('div',{class:'fy-item','data-review-level':t.boards},h('strong',{},t.boards+' 板 · '+t.count+' 只'),
    t.codes.map(code=>button(code+' '+byCode.get(code).name,()=>open(byCode.get(code)),'quiet')))):
   note('原封板池 '+r.unknownLevel+' 只缺少连板高度，无法核对完整梯队。'));
 const g=rankedReview(r);
 const themes=h('details',{class:'fy-details','data-review-pool':'REVIEW06'},h('summary',{},'题材主线'),
  note('仅按东财封板池中同花顺原标签的覆盖股数排序。一股可有多个标签，不能相加作为总数。'),
  compareReviewThemes(ctx,day),
  g?g.themes.map(t=>h('details',{class:'fy-details','data-theme-count':t.strength},
    h('summary',{},t.name+' · '+t.strength+' 只'),t.codes.map(c=>recordLink(byCode.get(c))))):note('原标签覆盖或排序待核'));
 function recordLink(x){return button(x.code+' '+x.name,()=>open(x),'quiet');}
 const leaders=h('details',{class:'fy-details','data-review-pool':'REVIEW07'},h('summary',{},'龙头榜'),
  note('东财原池按连板高度降序，同高度并列。同花顺同题材多股组单独核对角色，未判定不代表跟风。'),
  g?.leaders?g.leaders.map(x=>h('article',{class:'fy-item','data-leader-code':x.code},recordLink(byCode.get(x.code)),
   h('strong',{},x.score+' 板'),x.roles.length?x.roles.map(v=>note(v.theme+' · '+v.role+' · '+v.basis+' · 组内龙头 '+v.leader)):note('组内角色待判'))):
   note('完整连板高度或角色证据待核'));
 return h('div',{class:'fy-stack'},
  note('原始快照（当日原池：涨停 / 炸板 / 跌停 / 题材 / 龙头）与后效（连板梯队内昨日涨停表现池晋级）分开展示，后效不回写原始快照。'),
  note('东财专题池 · '+day+' · 原池接收 '+dateTime(r.poolReceivedAt)+
  ' · 封板率 '+r.sealed+'/'+r.items.length+'（'+format(r.sealRate*100)+'%） · 炸板率 '+r.broken+'/'+r.items.length+'（'+format(100*r.broken/r.items.length)+'%）。仅核对历史收盘，首封、末封和板次按来源展示，未核实盘中时点或全市场覆盖。'),
  pool('REVIEW02','涨停池','sealed'),pool('REVIEW03','炸板池','broken'),decline,ladder,themes,leaders);
}
function limitPoolCloseReceipt(ctx){
 const target=globalThis.location?.hash?.match(/^#\/pulse\/review-details\?focus=(REVIEW0[1-7])$/)?.[1];
 let requested=false,lastScan,chosenDay='';
 const daily=h('div'),overview=h('details',{class:'fy-details','data-review-pool':'REVIEW01'},h('summary',{},'每日市场复盘'),daily);
 const status=h('p',{role:'status',class:'fy-muted'}),details=h('div');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
 const dateInput=h('input',{type:'date','aria-label':'复盘历史日期',max:today,
  onInput:event=>{chosenDay=event.currentTarget.value||'';
   status.textContent=chosenDay?'已选择 '+chosenDay+'，读取后按该日原始快照核对；无该日留档时明示未判定。':'';}});
 const read=button('读取收盘封板核对',async()=>{
  const day=chosenDay||closeSessionDay(ctx.state);
  if(!day||read.disabled){if(!day)status.textContent='未判定 · 尚无当前收盘日，请选择历史日期再读取。';return;}
  read.disabled=true;
  details.replaceChildren();
  status.textContent='正在核对 '+day+' 原封板池与收盘价…';
  try{
   const data=await ctx.api(retainedReviewUrl(day,'paired'),{signal:ctx.signal});
   if(ctx.signal.aborted||day!==(chosenDay||closeSessionDay(ctx.state)))return;
   const r=data.result;
   const tiers=checkedClosingPair(r,day);
   status.textContent=day+(day===closeSessionDay(ctx.state)?'（当前收盘日）':'（历史日期）')+
    ' · 东方财富原封板 '+r.sealed+' 只 · 原开板 '+r.broken+' 只 · 腾讯收盘价逐股吻合';
   details.replaceChildren(reviewPoolDetails(r,day,ctx,tiers));
   if(target&&target!=='REVIEW01'){
    const group=details.querySelector('[data-review-pool="'+target+'"]');
    group.open=true;group.querySelector('summary').focus();
   }
  }catch(error){if(!ctx.signal.aborted)status.textContent=error.message;}
  finally{read.disabled=false;}
 },'quiet');
 const panel=h('section',{class:'fy-panel fy-stack','aria-label':'原涨停池收盘核对'},
  h('h2',{},'原涨停池收盘核对'),
  h('p',{class:'fy-muted'},'可切换历史日期读取该日留档（close-review-evidence?date=）；不选日期时读当前收盘日。原始快照与后效分开展示。'),
  h('div',{class:'fy-inline'},field('复盘日期',dateInput),
   button('回到当前收盘日',()=>{chosenDay='';dateInput.value='';
    status.textContent='已回到当前收盘日口径。';details.replaceChildren();},'quiet')),
  overview,read,status,details);
 let day=null;
 function sync(){
  const next=closeSessionDay(ctx.state);
  const identity=matchedCloseMarket(ctx.state)?.snapshotId||null;
  if(identity!==lastScan||day!==next){
   daily.replaceChildren(dailyMarketDetails(ctx.state));lastScan=identity;
   if(target==='REVIEW01'){overview.open=true;queueMicrotask(()=>{if(overview.isConnected)overview.querySelector('summary').focus();});}
  }
  if(day!==next){day=next;if(!chosenDay){status.textContent='';details.replaceChildren();}}
  if(next&&target&&target!=='REVIEW01'&&!requested){requested=true;queueMicrotask(()=>{if(!ctx.signal.aborted&&panel.isConnected)read.click();});}
 }
 sync();
 ctx.onState?.(sync);
 return panel;
}
// Keep the independently reconstructed close facts outside the intraday union.
function shortlineCloseFacts(ctx){
 if(ctx.role!=='edit')return null;
 const panel=h('details',{class:'fy-details','data-shortline-close':''}),title=h('summary',{},'短线收盘复算'),body=h('div');
 const reload=button('重读短线收盘依据',()=>load(true),'quiet');
 panel.append(title,body,reload);
 let identity='',turn=0;
 async function load(force=false){
  const scan=ctx.role==='edit'&&!ctx.signal.aborted&&matchedCloseMarket(ctx.state);
  if(!scan||scan.day!==closeSessionDay(ctx.state)){
   identity='';turn++;panel.hidden=true;body.replaceChildren();title.textContent='短线收盘复算';return;
  }
  if(!force&&identity===scan.snapshotId)return;
  const epoch=++turn;
  identity=scan.snapshotId;
  panel.hidden=false;reload.disabled=true;body.replaceChildren();title.textContent='正在核对短线收盘依据…';
  try{
   const query=new URLSearchParams({scope:'close',day:scan.day,snapshot:identity});
   const r=await ctx.api('/api/shortline?'+query,{signal:ctx.signal,timeoutMs:25000});
   if(ctx.signal.aborted||turn!==epoch||ctx.role!=='edit')return;
   const e=r.evidence,t=r.timing,rate=r.strongPositiveRate;
   if(r.scope!=='shortline-close-review'||r.snapshotId!==identity||matchedCloseMarket(ctx.state)?.snapshotId!==identity||
      r.snapshotDay!==scan.day.replaceAll('-','')||r.historicalOnly!==true||r.canTrade!==false||r.canNotify!==false||
      r.decisionUsable!==false||r.snapshotRetained!==false||!Number.isSafeInteger(r.generatedAt)||
      !Number.isSafeInteger(r.knownAt)||r.knownAt>r.generatedAt||r.knownAt<scan.knownAt||
      !e||!Number.isSafeInteger(e.prior)||e.prior<=0||!Number.isSafeInteger(e.today)||e.today<=0||
      !Array.isArray(e.repeated)||e.repeated.length>Math.min(e.prior,e.today)||
      new Set(e.repeated).size!==e.repeated.length||e.repeated.length/e.prior!==rate||
      e.index!=='sh000001'||e.window?.length!==20||e.window.at(-1).tradeDate!==scan.day||
      e.window.some(row=>!Number.isFinite(row.shanghaiClose)||row.shanghaiClose<=0)||
      t?.last!==e.window.at(-1).shanghaiClose||!r.cycle?.stage)throw Error();
   const average=e.window.reduce((s,row)=>s+row.shanghaiClose,0)/20;
   if(t.ma20!==+average.toFixed(2)||t.pass!==(t.last>average))throw Error();
   title.textContent='短线收盘复算 · '+scan.day+' · '+r.cycle.stage+' · '+t.note;
   body.replaceChildren(note(r.note),
    h('p',{},e.source+' · '+e.scope+' · '+e.priorDay+' 封板 '+e.prior+' 只，当日封板 '+e.today+' 只'),
    h('p',{},'连续封板 '+e.repeated.length+' / '+e.prior+' · 正反馈率 '+(rate*100).toFixed(2)+'%'),
    h('p',{},'连续封板代码 '+(e.repeated.join('、')||'无')),
    h('p',{},'腾讯上证指数收盘 '+t.last+' · 20 日均线 '+t.ma20),
    note('资料可知 '+dateTime(r.knownAt)+' · 生成 '+dateTime(r.generatedAt)),
    note('收盘批次 '+identity+' · 短线档案版本 '+e.revision),
    h('details',{class:'fy-details'},h('summary',{},'核对指数与档案'),
     note('封板池接收 '+dateTime(e.priorAt)+'、'+dateTime(e.todayAt)+' · 指数接收 '+dateTime(e.indexAt)),
     h('p',{style:'overflow-wrap:anywhere'},'档案摘要 '+e.archiveHash+' · 指数摘要 '+e.indexHash),
     table([{label:'交易日',value:x=>x.tradeDate},{label:'上证收盘',value:x=>x.shanghaiClose}],e.window)));
  }catch{
   if(epoch===turn&&!ctx.signal.aborted){body.replaceChildren();title.textContent='短线收盘复算 · 同批封板池或上证日线待核对';}
  }finally{if(epoch===turn)reload.disabled=false;}
 }
 ctx.onState?.(()=>load());load();
 ctx.signal.addEventListener('abort',()=>{turn++;panel.hidden=true;body.replaceChildren();},{once:true});
 return panel;
}

function closeTrendBoard(state,key){
 const scan=matchedCloseMarket(state),p=state.closeTrendBoards,b=p?.[key];
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 const historical=x=>x?.historicalOnly===true&&[x.liveCertified,x.canTrade,x.canNotify,x.decisionUsable].every(v=>v===false);
 if(!scan||!b||!historical(p)||p.day!==scan.day||p.snapshotId!==scan.snapshotId||p.knownAt!==scan.knownAt||
    ![p.scope,p.evaluated,p.unjudged,p.missingTurnover,b.matched].every(count)||!p.evaluated||
    p.scope!==scan.counts.prescreened||p.evaluated+p.unjudged!==p.scope||p.missingTurnover>p.unjudged||
    !b.rejected||!Object.values(b.rejected).every(count)||
    Object.values(b.rejected).reduce((a,v)=>a+v,0)+b.matched!==p.evaluated||
    !Array.isArray(b.items)||b.items.length!==Math.min(b.matched,key==='trend'?50:15)||
    new Set(b.items.map(x=>x?.code)).size!==b.items.length)return null;
 const time=t=>Number.isSafeInteger(t)&&t>0&&t<=p.knownAt;
 const close=Date.parse(p.day+'T15:00:00+08:00');
 if(!b.items.every(x=>historical(x)&&/^\d{6}$/.test(x.code)&&x.tradeDate===p.day&&x.quoteSource==='tencent'&&
    time(x.quoteAt)&&x.quoteAt>=close&&x.quoteAt<close+9*3600000&&time(x.receivedAt)&&x.receivedAt>=x.quoteAt&&
    x.priceBasis==='unadjusted'&&x.price>0&&Number.isFinite(x.price)&&Number.isFinite(x.pct)&&
    x.historySource&&time(x.historyReceivedAt)&&count(x.historyBars)&&x.historyBars>=25&&
    [x.trendScore,x.ma5,x.ma20,x.dd60,x.barPct,x.yang8,x.sum8,x.runMax,x.amount,x.previousAmount].every(Number.isFinite)&&
    !x.jumpy&&x.capOk!==false&&(key==='trend'?x.inTrend&&x.channel&&x.proxy:x.steadyRun)))return null;
 const labels={bank:'银行',capital:'流通市值不足',volatile:'波动过大',shape:key==='trend'?'未进入趋势通道':'未达连续小阳条件',
  proxy:'量价条件未通过',mid:'中期趋势不足'};
 return {items:b.items.map((x,i)=>({...x,closeTrendRank:i+1,poolDay:p.day,historicalStrategyArchive:true})),
  snapshotDay:p.day,isSnapshot:true,closeTrend:p.snapshotId,
  facts:['预筛 '+p.scope+' 只 · 实际计算 '+p.evaluated+' 只 · 未判定 '+p.unjudged+' 只 · 入选 '+b.matched+' 只 · 展示 '+b.items.length+' 只',
   Object.entries(b.rejected).map(([k,n])=>(labels[k]||k)+' '+n+' 只').join(' · '),
   '按原量价条件复算，未使用主力资金数值。历史趋势分仅作研究排序。',
   '收盘批次 '+p.snapshotId+' · 依据截至 '+dateTime(p.knownAt)]};
}

export function renderOpportunities(route,ctx) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 if(route.sub==='all')return renderAllOpportunities(ctx);
 if(!route.sub)route={...route,sub:'ranked'};
 if(['relay-first','relay-second'].includes(route.sub))return renderRelayCard(ctx,route.sub);
 let active=POOLS.find(x=>x[0]===route.sub)||POOLS.find(x=>x[0]==='quant'),current=[],query='',board='all',sort='score',cursor='',max=50,loadGeneration=0,matchReceipt=null,closeWatch=null,unarchived=false,emptyReceipt='',archiveState='live',archiveDay=null;
 const curated=active[0]==='ranked';
 let focusPriceRecords=null;
 const auctionHost=active[0]==='auction'?h('div',{'data-auction-observations':''}):null;
 const openingExpiry=auctionHost?createExpiryRepaint({signal:ctx.signal,repaint:paintOpening}):null;
 let endpointAuction=null,readingBoard=null,strategyIssue='';
 const fastMoves=['movement','auction'].includes(active[0])?h('div',{'data-fast-stock-moves':''}):null;
 const fastMovesCard=fastMoves?h('details',{class:'fy-details fy-panel',open:true},h('summary',{},'重点股 · 近一分钟涨速'),
  fastMoves,ctx.canEdit&&fastWatchPanel(ctx)):null;
 const view=h('div',{class:curated?'fy-stack fy-system-picks':'fy-stack'}),body=h('div'),summaryView=h('div',{class:'fy-pool-summary'}),status=h('p',{class:'fy-note',role:'status'}),selector=h('select',{'aria-label':'选择股票池'},POOLS.map(([key,label])=>h('option',{value:key,selected:key===active[0]},label)));
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:()=>paint(true)});
 let liveExpiry=null;
 function expirePool(){
  if(!liveExpiry)return;
  const {message}=liveExpiry;
  if(active[0]==='movement')evidence?.update(ctx.state,true);
  clearPoolResult();
  delete status.dataset.poolOutcome;
  status.textContent=message;
 }
 const poolTimer=['auction','intraday','wash','preseal','shortline','movement','pre','buzhang','scan','steady','ztpre'].includes(active[0])?createExpiryRepaint({signal:ctx.signal,repaint:expirePool}):null;
 let researchBatch=null;
 const researchNote=h('p',{class:'fy-note','aria-live':'polite'});
 const researchExpiry=createExpiryRepaint({signal:ctx.signal,repaint:paintResearchClock});
 function paintResearchClock(){
  const clock=quantResearchClock(researchBatch);
  researchNote.hidden=!clock;
  researchNote.dataset.quantClock=clock?.state||'';
  researchNote.textContent=clock?.text||'';
  researchExpiry.watch(clock?.deadline?[clock.deadline]:[]);
 }
 function setResearchBatch(data){
  researchBatch=data?{asOf:data.asOf,scanCoverage:data.scanCoverage}:null;
  paintResearchClock();
 }
 selector.value=active[0];selector.addEventListener('change',()=>ctx.navigate('opportunities',selector.value));
 const search=h('input',{type:'search',placeholder:'搜索名称、代码或板块','aria-label':'筛选股票池'});
 search.addEventListener('input',()=>{query=search.value.trim().toLowerCase();paint();});
 const boardSelect=h('select',{'aria-label':'市场范围'},[['all','全部市场'],['main','主板'],['gem','创业板']].map(([value,label])=>h('option',{value},label)));
 function clearPoolResult({keepSummary=false}={}){
  focusPriceRecords=null;sortSelect.disabled=false;
  current=[];cursor='';emptyReceipt='';archiveState='live';archiveDay=null;
  matchReceipt=null;closeWatch=null;unarchived=true;loadMore.hidden=true;
  liveExpiry=null;poolTimer?.watch([]);setResearchBatch(null);if(!keepSummary)summaryView.replaceChildren();body.replaceChildren();expiry.watch([]);
 }
 boardSelect.addEventListener('change',()=>{board=boardSelect.value;clearPoolResult();load();});
 const sortSelect=h('select',{'aria-label':'股票池排序'},[['score','评分'],['pct','涨跌幅'],['original','原始顺序']].map(([value,label])=>h('option',{value},label)));
 sortSelect.addEventListener('change',()=>{sort=sortSelect.value;paint();});
 const loadMore=button('加载下一页',()=>load(true));loadMore.hidden=true;
 const readTime=curated?h('time',{class:'fy-muted','data-system-picks-read-time':'true'}):null;
 // Explicit editor action only. Polls, board selections, pagination and
 // automatic retries stay on the original publication read path.
 const canRecompute=()=>ctx.connected!==false&&ctx.canEdit===true&&ctx.role==='edit'&&!ctx.readOnlyPreview&&!ctx.signal.aborted&&
  ctx.state?.trading===true&&!ctx.state?.closeSession;
 let recomputing=false;
 const executablePool=['quant','auction','intraday','wash'].includes(active[0]);
 const recompute=executablePool&&ctx.canEdit&&ctx.role==='edit'&&!ctx.readOnlyPreview?
  button('盘中重算本池',async()=>{
   if(recomputing||!canRecompute())return;
   recomputing=true;recompute.disabled=true;
   try{await load(false,false,true);}
   finally{recomputing=false;recompute.disabled=!canRecompute();}
  },'quiet'):null;
 if(recompute){
  recompute.disabled=!canRecompute();
  ctx.onConnection?.(()=>{recompute.disabled=recomputing||!canRecompute();});
 }
 const refreshResults=button(curated?'刷新结果':'读取最新结果',()=>curated||ctx.state?.closeSession?ctx.refresh({showSuccess:false}):load(),'primary');
 if(curated)view.append(
  h('header',{class:'fy-view-heading'},h('div',{},h('h1',{},active[1]),h('p',{},active[2])),refreshResults),
  h('div',{class:'fy-system-picks-meta'},status,readTime),
  formalPickSummary(ctx),h('p',{class:'fy-muted'},'下方为策略研究精选及收盘观察，研究排名不等于正式决策入选。'),
  h('div',{class:'fy-system-picks-tools'},search,field('范围',boardSelect),button('全部候选',()=>ctx.navigate('opportunities','all'),'quiet')),opportunityDirectory(ctx,active[0]));
 else {
  view.append(h('header',{class:'fy-view-heading'},h('h1',{},active[1])));
  if(active[0]==='intraday')view.append(intradayDiscoveryPanel(ctx));
  if(auctionHost)view.append(auctionHost,
   button('查看竞价复盘',()=>ctx.navigate('pulse','auction-review'),'quiet'));
  if(fastMovesCard)view.append(fastMovesCard);
  view.append(simpleNavigation(ctx,active[0]),opportunityDirectory(ctx,active[0]),
   h('div',{class:'fy-opportunity-toolbar'},field('观察池',selector),search,field('范围',boardSelect),field('排序',sortSelect),refreshResults,recompute),status);
 }
 if(active[0]==='matches'&&ctx.role==='edit')view.append(strategyHistory(ctx));
 if(active[0]==='shortline'&&ctx.role==='edit')view.append(shortlineCloseFacts(ctx));
 if(['quant','matches'].includes(active[0])){setResearchBatch(null);view.append(researchNote);}
 const evidence=['movement','conditions'].includes(active[0])?createPoolEvidence(active[0]):null;
 if(evidence)view.append(evidence.host);
 view.append(summaryView,body,loadMore);
 if(active[0]==='relay-next')view.append(relayClosePanel(ctx,'relay-next'));
 if(['matches','quant'].includes(active[0]))bindScan(view,ctx,active[3]);
 if(active[0]==='conditions')mountFourteen(view,ctx);
 if(active[0]==='limits')view.append(limitPoolCloseReceipt(ctx));
 if(active[0]==='scan'){
  const proof=h('div');
  view.append(proof);
  function syncCloseProof(){
   const meta=matchedCloseMarket(ctx.state);
   updateReadout(proof,...(meta?[h('section',{class:'fy-panel fy-stack','data-close-market-batch':meta.snapshotId},
    h('h2',{},'同批收盘扫描回执'),h('p',{},scanFacts(meta)),
    meta.counts.unobserved?h('p',{},scanOmissionFacts(ctx.state)):null,
    h('p',{},'收盘批次 '+meta.snapshotId+' · 六条件收盘复算。趋势扫描结果见上方原池。'),
    button('查看本批六条件与命中',()=>ctx.navigate('opportunities','matches'),'quiet'))]:[]));
  }
  syncCloseProof();
  ctx.onState?.(syncCloseProof);
 }
 function paintOpening(){
  if(!auctionHost)return;
  const state=ctx.state||{},day=closeSessionDay(state)||state.marketClock?.day;
  const tape=[state.auctionObservations,endpointAuction].filter(t=>t&&t.day===day).sort((a,b)=>
   (b.asOf||0)-(a.asOf||0)||b.items.length-a.items.length||b.printCount-a.printCount)[0];
  openingExpiry.watch(auctionDeadlines(tape));
  const panel=auctionOpeningPanel(tape,ctx,{board,query});
  updateReadout(auctionHost,...(panel?[panel]:[]));
 }
 function ownerPresent(){
  if(!ctx.signal.aborted&&ctx.role==='edit')return true;
  clearPoolResult();delete status.dataset.poolOutcome;
  status.textContent='请先验证本人身份。';
  return false;
 }
 function openComparison(row,trigger){
  if(ctx.signal.aborted||ctx.role!=='edit'||!body.contains(trigger)||!focusPriceRecords?.includes(row))return;
  const identity={code:row.code,name:row.name,tradeDate:systemPickDay(row)};
  focusComparisons.set(identity,row);
  ctx.selectStock(row.code,identity,trigger);
 }
 function paint(background=false) {
  if(!ownerPresent())return;
  paintOpening();
  const replaceList=(...children)=>refreshPoolList(body,background,children);
  let rows=(focusPriceRecords||current).filter(r=>(!query||[r.name,r.code,r.sector].some(x=>String(x||'').toLowerCase().includes(query)))&&(board==='all'||(board==='gem'?/^30/:/^(00|60)/).test(r.code)));
  // A price comparison is still valid without a selection receipt. Do not
  // rank these records, attach old signals or pass a pick to stock detail.
  if(focusPriceRecords){
   expiry.watch(quoteExpiries(rows,ctx.state));
   replaceList(h('p',{class:'fy-note'},'本批入选待核验。原记录仅供核价，不计入当前候选。'),
    ...(rows.length?[h('div',{class:'fy-pool-board fy-lanes-1','aria-label':'原记录核价'},
     h('section',{},rows.map(row=>h('button',{type:'button',class:'fy-stock-card','data-code':row.code,
      onClick:e=>openComparison(row,e.currentTarget)},
      h('div',{class:'fy-stock-head'},h('strong',{},symbolName(row)),h('span',{class:'fy-muted'},row.code)),
      stockPriceReadout(row,ctx)))))] : []));
   return;
  }
  if(sort!=='original')rows=[...rows].sort((a,b)=>(Number.isFinite(b[sort])?b[sort]:-Infinity)-(Number.isFinite(a[sort])?a[sort]:-Infinity));
  if(curated){
   if(archiveState==='date-conflict'){
    expiry.watch([]);replaceList(h('p',{class:'fy-note'},'当前归档日期无法核对，不能判断本交易日入选数量。'));return;
   }
   const picks=selectResearchPicks(ctx.state,{board,query});
   expiry.watch(quoteExpiries(picks.items,ctx.state));
   const {selected,observed,count}=partitionResearchPicks(picks);
   const localZero=count===null&&!!(query||board!=='all')&&picks.label==='策略精选';
   status.textContent='系统精选 · '+(count===null?(localZero?'0 只（当前筛选）':'待核验'):count+' 只')+(picks.day?' · 原始交易日 '+picks.day:'')+(observed.length?' · 收盘研究候选 '+observed.length+' 只':'');
   replaceList(selected.length?h('div',{class:'fy-stock-grid','aria-label':'系统精选股票'},selected.map(row=>stockCard(row,ctx,true))):
    empty(query||board!=='all'?'当前筛选未取得策略精选':'尚无可确认的策略精选','研究列表为空不能证明后台已完成筛选；正式零入选以上方原决策回执为准。'),
    ...(observed.length?[h('section',{class:'fy-curated-observation','aria-label':'收盘研究候选'},h('h2',{},'收盘观察 · 研究候选（'+observed.length+' 只）'),
     h('p',{},'历史观察结果，不计入系统精选，不代表当前有效报价或交易建议。'),h('div',{class:'fy-stock-grid'},observed.map(row=>stockCard(row,ctx))))]:[]));
   return;
  }
  const observation=closingWatchPanel(closeWatch,ctx,{board,query});
  expiry.watch(archiveState==='historical'?[]:quoteExpiries(rows,ctx.state));
  const oldArchive=archiveState==='historical'?h('section',{'aria-label':'历史策略归档','data-historical-pool':archiveDay},
   h('h2',{},'历史策略归档 · '+dayLabel(archiveDay)),
   h('p',{class:'fy-muted'},current.length?'原归档名录，仅供回查，不计入本交易日候选或信号。':'这份旧归档未列出股票，不能据此判断本交易日结果。'),
   rows.length?h('div',{class:'fy-stock-grid'},rows.map(row=>historicalPoolStockCard(row,ctx,archiveDay))):
    current.length?h('p',{class:'fy-muted'},'当前筛选没有匹配的历史股票。'):null):null;
  if(unarchived&&(!current.length||archiveState!=='live'&&archiveState!=='same-session')){
   replaceList(observation||h('p',{class:'fy-note'},auctionHost&&strategyIssue?'竞价共振未判定 · '+strategyIssue:'当前范围尚未取得完整扫描回执；不能据此判断本交易日入选数量。'),...(oldArchive?[oldArchive]:[]));
   return;
  }
  const signal=r=>Array.isArray(r.signals)&&r.signals.length||['triggered','sent','pending'].includes(r.stage);
  const groups=[['正在探索',rows.filter(r=>!signal(r)&&!r.focused),'研究候选'],['重点跟踪',rows.filter(r=>!signal(r)&&r.focused),'重点关注'],['已有信号',rows.filter(signal),'已返回的策略信号']];
  const populatedGroups=groups.filter(([,list])=>list.length);
  const stageStrip=h('div',{class:'fy-stage-strip','aria-label':'观察阶段数量'},groups.map(([label,list])=>h('span',{class:'fy-stage-chip'},label,h('b',{},list.length))));
  replaceList(stageStrip,populatedGroups.length?h('div',{class:'fy-pool-board fy-lanes-'+populatedGroups.length},populatedGroups.map(([label,list,description])=>h('section',{class:'fy-pool-column'},h('header',{},h('h2',{},label),h('span',{class:'fy-tag'},list.length)),h('p',{class:'fy-muted'},description),h('div',{class:'fy-stock-grid'},list.map(r=>stockCard(r,ctx,true)))))):auctionHost?h('p',{class:'fy-muted'},strategyIssue||'本轮没有通过板块共振条件的策略信号。'):empty('当前筛选没有匹配',emptyReceipt),...(observation?[observation]:[]));
 }
 const fastExpiry=fastMoves&&createExpiryRepaint({signal:ctx.signal,repaint:paintFastMoves});
 function paintFastMoves() {
  if(!fastMoves)return;
  const selected=fastMoves.contains(document.activeElement)?document.activeElement.closest('[data-move-key]')?.dataset.moveKey:null;
  const expanded=new Set([...fastMoves.querySelectorAll('details[open][data-fast-section]')].map(node=>node.dataset.fastSection));
  const focused=fastMoves.contains(document.activeElement)?document.activeElement.parentElement.dataset.fastSection:null;
  const frame=ctx.fastFrame,shared=ctx.state||{};
  const source=frame&&frame.servedAt>=(shared.now||0)?frame:shared;
  fastExpiry.watch(source.trading===true&&!source.isSnapshot?fastObservationWindow(source.fastStockMoves,Date.now()).deadlines:[]);
  fastMoves.replaceChildren(fastMovesPanel(source,ctx,active[0]==='auction',expanded));
  if(selected){
   const retained=[...fastMoves.querySelectorAll('[data-move-key]')].find(el=>el.dataset.moveKey===selected);
   (retained?.querySelector('button')||fastMovesCard.querySelector('summary')).focus({preventScroll:true});
  }
  if(focused)(fastMoves.querySelector('[data-fast-section="'+focused+'"] summary')||fastMovesCard.querySelector('summary')).focus({preventScroll:true});
 }
 async function load(append=false,background=false,recalculate=false) {
  if(!ownerPresent()){++loadGeneration;readingBoard=null;return;}
  if(recompute)recompute.disabled=recomputing||!canRecompute();
  if(recalculate&&!canRecompute())return;
  if(!recalculate&&recomputing&&readingBoard===board&&canRecompute())return;
  paintOpening();
  if((auctionHost||active[0]==='matches')&&background&&readingBoard===board)return;
  const state=ctx.state||{},turn=++loadGeneration,requestedBoard=board;
  const declaredTarget=closeSessionDayValue(state),target=poolArchiveDate(declaredTarget);
  readingBoard=board;
  paintFastMoves();
  evidence?.update(state);
  loadMore.disabled=true;
  if(!background){delete status.dataset.poolOutcome;status.className='fy-note';status.textContent='正在读取 '+active[1]+'…';}
  let data,requestPath;
  try {
   if(active[3].startsWith('state:')) {
    data=curated?{items:[],snapshotDay:target}:poolStateResult(active,state);
    focusPriceRecords=data.priceRecords?.length?unique(data.priceRecords):null;
    sortSelect.disabled=!!focusPriceRecords;
    sortSelect.value=focusPriceRecords?'original':sort;
    if(['trend','smallyang'].includes(active[0])&&state.closeSession?.archiveOnlyRead&&!data.items.length){
     const replay=closeTrendBoard(state,active[0]);
     if(replay)data=replay;
    }
    current=unique(data.items);
   } else {
    const params=active[0]==='matches'?new URLSearchParams({limit:String(max),...(append&&cursor?{cursor}:{})}):new URLSearchParams({board:requestedBoard,max:String(max)});
    if(active[0]==='wash'){
     params.set('max','30');
     if(!recalculate)params.set('publishedOnly','1');
    }
    requestPath=active[3]+'?'+params;
    data=await ctx.readPool(active[0]+':'+requestedBoard,()=>ctx.api(requestPath,{
     ...(recalculate?{method:'POST',body:{}}:{}),signal:ctx.signal,timeoutMs:60000
    }),{append,recalculate});
    if(ctx.signal.aborted||turn!==loadGeneration)return;
    if(recalculate){
     if(auctionHost&&canRecompute()&&!data?.marketFrozen&&!data?.snapshotRetained&&
        data?.isSnapshot&&data.auctionEvidence?.stale===true)
      throw Error('当日竞价证据不可用，'+(data.auctionEvidence.reason||'竞价时点待核实'));
     if(!canRecompute()||data?.marketFrozen||data?.isSnapshot||data?.snapshotRetained)
      throw Error('交易时段已变化，请读取最新归档。');
     if(data?.board&&data.board!==requestedBoard&&!(data.boardFallback===true&&data.board==='all'))
      throw Error('重算结果与请求的市场范围不一致。');
    }
    if(auctionHost&&data?.auctionObservations){endpointAuction=data.auctionObservations;paintOpening();}
    if(!(active[0]==='intraday'&&!state.closeSession&&data.status==='unavailable'&&momentumDiagnostic(data,requestedBoard))&&!(state.closeSession&&data.status==='pending')&&!(state.closeSession&&data.status==='unknown'))requirePoolReady(data);
    const matches=active[0]==='matches';
    if(matches&&(append||data.ok===true||data.items?.length||data.hasMore)){
     checkMatchPage(data,append?current.length:0);
     if(append)data=aggregateNextPage(matchReceipt,data);
    }
    if(matches&&!append&&data.ok===true)data=retainMatchPages(data,matchReceipt);
    const incoming=unique(rowsFrom(data.items||data)).map(row=>active[0]==='preseal'?{
     ...row,presealEvent:true,selectionWhy:presealEventText(row),
     selectionRisk:(data.sourceRecheckPending?'保留记录待复核。':'')+
      (row.priorAt?'首次封板早于或等于留档时间的记录不计入提前发现。':'没有可确认的首封前记录，不计入提前发现。')+'不代表可成交。'
    }:data.forwardTracking&&!row.forwardTracking?{...row,forwardTracking:data.forwardTracking}:row);
    if(matches)matchReceipt=data.ok===true?data:null;
    current=append&&!matches?unique([...current,...incoming]):incoming;
    cursor=data.nextCursor||'';loadMore.hidden=!data.hasMore;
   }
   if(ctx.signal.aborted||turn!==loadGeneration)return;
   strategyIssue='';status.className='fy-note';
   // Only an explicit server closeSession declares the closed archive day.
   // The retained snapshotDay fallback is a data date (weekend banner or an
   // older snapshot); using it as the target would demote a live pool or a
   // complete empty scan to a historical/date-conflict archive.
   const archive=!state.closeSession&&poolArchiveDate(data.snapshotDay)?{state:'live',day:poolArchiveDate(data.snapshotDay)}
    :closedPoolArchiveState(data,state.closeSession?declaredTarget:null),day=archive.day;
   archiveState=archive.state;archiveDay=day;
   const outsideSession=archiveState!=='live'&&archiveState!=='same-session';
   summaryView.replaceChildren(...(outsideSession?[]:['cycle','timing','feedback','sectorView']).filter(key=>data[key]).map(key=>h('details',{class:'fy-details'},h('summary',{},({cycle:'短线周期',timing:'时机反馈',feedback:'历史反馈',sectorView:'板块结构'})[key]),renderEvidence(data[key]))));
   if(['pre','buzhang'].includes(active[0])&&!outsideSession&&data.quoteCoverage){
    summaryView.append(h('details',{class:'fy-details','data-board-coverage':active[0]},h('summary',{},'板块成分核验'),
     ...boardCoverageLines(data).map(line=>h('p',{},line))));
   }
   if(active[0]==='intraday'&&!outsideSession){
    const c=momentumDiagnostic(data,requestedBoard);
    if(c)summaryView.append(h('section',{class:'fy-panel fy-stack','data-momentum-scope':data.stockSnapshotVersion},
     h('h2',{},c.qualified?'盘中动量 · 部分未判定':'盘中动量 · 未判定'),
     h('p',{},'原批次 '+dateTime(data.stockSnapshotAt)+' · 收到 '+c.receivedRows+' 行 · 名册外 '+c.outsideRows+' 行 · 无效报价 '+c.invalidQuote+' 行'),
     h('p',{'data-momentum-roster':c.rosterHash},'同日名册 '+c.expectedListed+' 只 · 未收到报价 '+c.listedWithoutSource+' 只 · 有效初筛报价 '+c.eligibleQuotes+' 只。未收到报价的股票不计入条件排除。'),
     h('p',{},'规则范围外 '+c.policyExcluded+' 只 · 板块范围外 '+c.outsideBoard+' 只 · 范围内 '+c.inScope+' 只'),
     h('p',{},'条件排除 '+c.ruleExcluded+' 只 · 未判定 '+c.undetermined+' 只，其中缺原生涨速 '+c.missingSpeed+' 只。'+(c.qualified?'已筛出 '+c.qualified+' 只，当前展示 '+data.count+' 只。':'不能据此认定零命中。')),momentumReasons(c)));

   }
   if(active[0]==='limits'&&!outsideSession){
    const receipt=data.limitMapReceipt;
    summaryView.append(receipt?h('section',{class:'fy-panel fy-stack','data-limit-map':receipt.tradeDate},
      h('h2',{},'涨停图谱 · '+receipt.tradeDate),
      h('p',{},'东方财富原池 '+receipt.reported+' 只 · 退市整理排除 '+receipt.excluded.length+' 只 · 展示 '+receipt.selected+' 只'),
      receipt.excluded.length?h('p',{},'排除代码 '+receipt.excluded.join('、')):null,
      h('p',{},'原始接收 '+dateTime(receipt.receivedAt)+' · '+(receipt.sourceDayProbed?'原档日期已探测':'保留记录，来源待复核')+
       '。仅核对当批，不代表当前全市场。')):
      h('p',{class:'fy-note'},'原始涨停池的同批数量或日期无法核对，不能据此判断全市场封板数量。'));
   }
   const retained=active[0]==='shortline'&&retainedShortline(data,archive);
   if(active[0]==='shortline'&&data.marketFrozen===true&&!retained){
    const absent=data.freezeUnavailable===true&&data.snapshotRetained===false;
    summaryView.append(h('p',{class:'fy-note','data-shortline-archive':'pending'},
      absent?'收盘冻结 · 未保留短线快照，入选数量待核验。':'收盘冻结 · 短线归档依据待核验。'));
   }
   if(active[0]==='shortline'&&data.screening&&(retained||!outsideSession&&!data.marketFrozen&&!data.snapshotRetained)){
    const e=data.evidence;
    summaryView.append(h('section',{class:'fy-panel fy-stack','data-shortline-batch':data.snapshotDay},
      h('h2',{},(retained?'历史短线反馈 · ':'短线反馈 · ')+(day||'交易日待核')),
      retained&&h('p',{},'原始生成 '+dateTime(data.generatedAt)+' · 收盘冻结 · 已保留快照 · 仅供历史核对'),
      e?h('p',{},e.source+' · '+e.scope+' · '+e.priorDay+' 封板 '+e.priorCount+' 只 · '+e.day+' 在池 '+e.currentCount+
       ' 只 · 连续 '+e.continued.length+' 只 · 正反馈率 '+(data.strongPositiveRate*100).toFixed(2)+'%'+' · '+data.cycle.stage):
       h('p',{},'缺少连续两日同口径封板池，正反馈率待核验。'),
      e&&h('p',{},'上期档案 '+dateTime(e.priorKnownAt)+' · 本次取得 '+dateTime(e.receivedAt)+' · 连续封板 '+(e.continued.join('、')||'无')),
      h('p',{},(retained?'原批次择时 · ':'')+data.timing.note+(data.timing.through?' · '+data.timing.source+' '+data.timing.through+' 未收盘日线 · 取得 '+dateTime(data.timing.receivedAt):'')),
      !retained&&data.screening.bound&&data.screening.validUntil!=null&&
       h('p',{},'行情批次 '+dateTime(data.screening.stockSnapshotAt)+' · 原池发布 '+dateTime(data.screening.finishedAt)+
        ' · 本批初筛有效至 '+dateTime(data.screening.validUntil)),
      h('p',{},data.note+(data.screening.bound?' '+(shortlineScope(data)||'原池数量待核验')+'。':'')+'仅供研究。')));
   }
   if(['quant','matches'].includes(active[0]))setResearchBatch(outsideSession?null:data);
   if(!outsideSession&&['quant','matches'].includes(active[0])&&data.scanCoverage){
    const c=data.scanCoverage;
    const reconciled=alignedQuantScope(data);
    const identity=typeof c.stockSnapshotVersion==='string'&&/^[a-f0-9]{64}$/.test(c.stockSnapshotVersion)?c.stockSnapshotVersion:null;
    summaryView.append(h('details',{class:'fy-details','data-quant-coverage':active[0],style:'overflow-wrap:anywhere'},
     h('summary',{},'六条件扫描依据与排除 · '+(reconciled?'已评估 '+c.evaluated+' 只':'分母待核对')),
     h('p',{},'行情批次 '+(identity||'待核验')+' · 取得 '+dateTime(c.stockSnapshotAt)),
     Number.isSafeInteger(c.baseResearchUntil)&&h('p',{},'本批基础研究有效至 '+dateTime(c.baseResearchUntil)+'，到期后仅供历史核对。'),
     data.snapshotId&&h('p',{},'扫描快照 '+data.snapshotId+' · 计算 '+dateTime(data.asOf)),
     ['saved','restored'].includes(data.archiveStatus)&&/^[a-f0-9]{64}$/.test(data.matchArchiveChecksum)&&
      h('p',{},'六条件名单归档摘要 '+data.matchArchiveChecksum),
     reconciled&&h('p',{},'收到 '+c.receivedRows+' 行 · 规则排除 '+c.excludedByPolicy+' · 板块范围外 '+c.outsideBoard+
      ' · 名册外 '+c.excludedOutsideListing+' · 缺日线 '+c.missingHistory+' · 日线校验未通过 '+c.invalidHistory),
     reconciled&&h('p',{},'标识无效 '+c.invalidIdentifiers+' · 重复 '+c.duplicateRows+' · 代码冲突 '+c.ambiguousSymbols+' · 行情无效 '+c.invalidQuote),
     reconciled&&Number.isSafeInteger(c.invalidBatchClock)&&c.invalidBatchClock>=0&&c.invalidBatchClock<=c.invalidQuote&&
      h('p',{},'无效行情中，报价或接收时点与批次不符 '+c.invalidBatchClock+' 只，已在排名前排除。'),
     h('p',{},matchScopeText(data)+'。研究结果不代表即时交易信号。'),
     c.rule5==='not-evaluated'&&h('p',{},'板块热度证据不足，不能将条件5视为未命中。')));
   }
   if(active[0]==='preseal'&&!outsideSession){
    const facts=presealFacts(data);
    summaryView.append(h('section',{class:'fy-panel fy-stack','data-preseal-day':data.day},
     h('h2',{},'封板前哨 · '+facts.day),h('p',{},facts.summary),h('small',{},facts.source)));
   }
   if(['scan','steady','ztpre'].includes(active[0])){
    const p=data.trendPublication;
    const prog=active[0]==='scan'?state.trendScanProg:active[0]==='ztpre'?state.ztPreProg:null;
    if(p)summaryView.append(h('section',{class:'fy-panel fy-stack','data-trend-publication':p.scannedAt},
     h('h2',{},active[1]+' · 日线扫描 · '+data.snapshotDay),
     h('p',{},'读取 '+p.scanned+' 只 · 进入排序 '+p.screened+' 只 · 正常排除 '+p.excluded+' 只 · 未判定 '+p.unjudged+' 只'),
     h('p',{},p.reasons.map(r=>r.label+' '+r.count+' 只').join(' · ')),
     h('small',{},'扫描于 '+dateTime(p.scannedAt)+' · 模型 v'+p.ver+' · '+p.n+' 个训练样本 · 仅供研究，未经样本外校准'),
     h('small',{},'模型指纹 '+p.model.slice(0,16)+(active[0]==='ztpre'?'':' · 流通市值缺失时未执行市值过滤'))));
    else if(data.completeForScope)summaryView.append(h('p',{class:'fy-note'},'已核对本批日线 '+data.totalScanned+' 只，仅限本次扫描范围。'));
    else summaryView.append(h('p',{class:'fy-note'},'未取得可与榜单核对的日线扫描回执，批次与入选数量待核验。'));
    if(prog?.ok===false&&prog.t>(p?.scannedAt||0))
     summaryView.append(h('p',{class:'fy-note'},'最近一次扫描失败，保留原榜。'));
   }
   if(data.closeTrend)summaryView.append(h('section',{class:'fy-panel fy-stack','data-trend-close-batch':data.closeTrend},
    h('h2',{},active[1]+' · '+data.snapshotDay+' 收盘复算'),data.facts.map(text=>h('p',{},text))));
   if(data.sourceDateUnknown)summaryView.append(h('p',{class:'fy-note'},'封板池交易日待核验，暂不展示为正式候选。'));
   const outcome=!current.length&&!curated?emptyPoolOutcome(data,active[0],archive):null;
   if(outcome)status.dataset.poolOutcome=outcome.state;
   else delete status.dataset.poolOutcome;
   const completeEmpty=outcome?.state==='zero-hit';
   if(executablePool){
    const [heading,...lines]=poolReceiptLines(data,active[0],archive);
    summaryView.append(h('details',{class:'fy-details','data-pool-receipt':active[0]},
     h('summary',{},(recalculate?'主动重算':'读取结果')+' · '+heading),
     ...auctionReceipt(data,archive).map(line=>h('p',{},line)),
     ...lines.map(line=>h('p',{},line))));
   }
   emptyReceipt=!current.length&&completeEmpty?[day?'原始交易日 '+day:'',active[1]+' · 当前范围已完成筛选，0只'].filter(Boolean).join(' · '):'';
   unarchived=outsideSession||!!outcome&&!completeEmpty;
   closeWatch=target&&(unarchived||day&&day!==target)?closingWatch(state):null;
   status.textContent=archiveState==='date-conflict'?active[1]+' · 策略归档日期无法核对':
    outcome?[active[1],target||day,outcome.label].filter(Boolean).join(' · '):
    curated?active[1]+' · '+(target||'等待读取'):
    [active[1],current.length+' 只',day?'原始交易日 '+day:'',data.isSnapshot||data.snapshotRetained?'保留快照':''].filter(Boolean).join(' · ');
   if(readTime){
    const at=ctx.lastRead;
    readTime.textContent='最近读取 '+(at?dateTime(at):'待读取');
    if(at)readTime.setAttribute('datetime',new Date(at).toISOString());
   }
   if(active[0]==='matches'&&matchReceipt&&!unarchived)
    status.textContent+=' · 量化六条件共命中 '+matchReceipt.totalStocks+' 只，'+matchReceipt.totalSignals+' 条信号'+
      ' · '+matchScopeText(matchReceipt);
   if(data.note&&!unarchived)status.textContent+=' · '+data.note;
   if(poolTimer){
    liveExpiry=poolExpiry(active[0],data);
    poolTimer.watch(liveExpiry?[liveExpiry.deadline]:[]);
    if(liveExpiry&&Date.now()>=liveExpiry.deadline)return expirePool();
   }
   paint(background);
  }catch(error){
   if(ctx.signal.aborted||turn!==loadGeneration)return;
   const reply=error.body||data;
   const pending=active[0]==='wash'&&!recalculate&&reply?.status==='not-ready'&&
    reply.completeForScope===false&&!reply.error&&reply.ok!==false;
   const waiting=!target&&!state.closeSession&&!append&&requestPath&&
    ['auction','intraday','wash'].includes(active[0])&&(pending||error.message.includes('行情未就绪'));
   if(!append){delete status.dataset.poolOutcome;clearPoolResult({keepSummary:waiting});}
   if(append&&error.body?.status==='snapshot-changed'){
    // Restart once from page one. A failed initial read must not start a loop.
    clearPoolResult();
    return load(false);
   }
   if(waiting){
    // Preserve the producer's explanation even if the transient toast has gone.
    // Only the existing board/limit query is rendered, never headers or raw payloads.
    const scope=reply?.momentumScope;
    const missing=active[0]==='intraday'&&reply?.status==='unavailable'&&reply.completeForScope===false&&
     reply.count===null&&scope?.receivedRows===0&&scope.eligibleQuotes===0&&scope.zeroHitsVerified===false;
    status.className=pending?'fy-note fy-pool-waiting':'fy-note fy-pool-waiting error';
    status.textContent=active[1]+' · '+scrubSensitiveString(error.message)+'。'+
     (missing?'本批未收到行情记录。':'')+'命中数待核验，请稍后读取最新结果。';
    updateReadout(summaryView,h('details',{class:'fy-details','data-pool-unavailable':active[0],'data-fy-professional':'true'},
     h('summary',{},'本次读取详情'),
     h('p',{},(recalculate?'POST ':'GET ')+requestPath),
     pending||reply?.status==='unavailable'?h('p',{},'状态 '+reply.status+(reply.completeForScope===false?' · 当前范围未完成筛选':'')):null,
     Number.isSafeInteger(reply?.asOf)&&reply.asOf>0&&reply.asOf<=Date.now()?
      h('p',{},'结果时点 '+dateTime(reply.asOf)+'（非报价时点）'):null));
   }
   if(target){closeWatch=closingWatch(state);unarchived=!current.length;status.textContent=target+' · '+active[1]+'读取未完成：'+error.message+'；历史参考单独展示。';paint(background);}
   else if(auctionHost){
    strategyIssue=error.message.includes('行情未就绪')?'共振筛选正在等本交易日的个股与板块行情。':error.message;
    if(!waiting)status.textContent='竞价共振策略';
    paint(background);
   }else if(waiting){
    if(!background)ctx.notify(active[1]+' · '+scrubSensitiveString(error.message)+'，命中数待核验',pending?'':'error',ctx.signal);
   }else{
    const failed=error.body, coverage=failed?.scanCoverage;
    const noQuotes=active[0]==='quant'&&failed?.status==='unavailable'&&failed.ok===false&&
     failed.count===null&&failed.totalScanned===0&&failed.completeForScope===false&&
     coverage?.receivedRows===0&&coverage.evaluated===0&&coverage.zeroHitsVerified===false;
    status.textContent=noQuotes?'量化候选 · 未收到行情':error.message;
    status.className='fy-note error';
    if(!current.length)body.replaceChildren(empty('此次读取未完成',noQuotes?
     '收到 '+coverage.receivedRows+' 行行情，评估 '+coverage.evaluated+' 只股票，无法判断命中数量。请检查行情源授权和采集状态。':error.message));
    if(!background&&!/^正在计算[.。…]*$/.test(error.message))ctx.notify(error.message,'error',ctx.signal);
   }
  }
  finally{if(turn===loadGeneration){loadMore.disabled=false;readingBoard=null;}}
 }
 ctx.onState?.((_,options)=>load(false,options?.manual===false));
 if(fastMoves)ctx.onFastMoves?.(paintFastMoves);
 load();
 return view;
}

export function isSecondBoard(row) {
 return Number(row?.level??row?.limitUpCount)===2&&
  (row?.targetLevel==null||Number(row.targetLevel)===3);
}
function trendPublication(basis,items,now){
 const p=basis?.publication,day=poolArchiveDate(basis?.day);
 const count=n=>Number.isSafeInteger(n)&&n>=0;
 if(!day||!p||![p.scannedAt,p.scanned,p.n,p.ver].every(n=>count(n)&&n>0)||p.scannedAt>now||
    !/^[a-f0-9]{64}$/.test(p.model)||![p.screened,p.excluded,p.unjudged].every(count)||
    p.screened+p.excluded+p.unjudged!==p.scanned||(!p.screened&&p.unjudged)||
    !Array.isArray(p.reasons)||!p.reasons.every(r=>r?.label&&count(r.count))||
    p.reasons.reduce((n,r)=>n+r.count,0)!==p.excluded+p.unjudged||
    !Array.isArray(p.codes)||items.length!==p.codes.length||new Set(p.codes).size!==items.length||
    items.length>p.screened||(!items.length&&p.screened)||
    !items.every((r,i)=>r.code===p.codes[i]&&r.trendScannedAt===p.scannedAt&&r.researchEvidence?.tradeDate===day&&
     r.researchEvidence.source&&count(r.researchEvidence.receivedAt)&&r.researchEvidence.receivedAt>0&&
     r.researchEvidence.receivedAt<=p.scannedAt))return null;
 return p;
}

export function poolStateResult(pool,state,now=Date.now()) {
 const key=pool[3].slice(6);
 if(boardPoolHeld(state,key,now))return {items:[],snapshotDay:null,boardHeld:true};
 if(key==='focused')return focusForState(state,now);
 let items=rowsFrom(state[key]);
 const isSnapshot=state.isSnapshot||state.dashboard?.isSnapshot;
 if((key==='pre'||key==='buzhang')&&state[key]?.quoteCoverage?.selected!=null){
  const {stockSnapshotAt,quoteCoverage,baseResearchUntil}=state[key];
  return {items,isSnapshot,marketFrozen:state.marketFrozen,quoteCoverage,baseResearchUntil,
   snapshotDay:new Date(stockSnapshotAt+28800000).toISOString().slice(0,10)};
 }
 if(key==='abMove'){
  const movement=stateMovement(state,now);
  if(!movement)return {items:[],snapshotDay:null,isSnapshot,note:'异动原批次未核实，待重新读取。'};
  const {scan,until,expired}=movement;
  if(expired)return {items:[],snapshotDay:null,isSnapshot,note:'异动扫描已过期，原记录仅供回查。'};
  const days=new Set(items.map(r=>r.evidenceDay));
  return {items,isSnapshot,snapshotDay:days.size===1?items[0].evidenceDay:null,
   movementUntil:until,totalScanned:scan.totalScanned};
 }
 if(['trendScan','steadyUp','ztPre'].includes(key)){
  const basis=state[key+'Basis'],p=trendPublication(basis,items,now);
  const window=dailyPublicationWindow(state,key,now);
  if(window.invalid)return {status:'unavailable',items:[],count:null,snapshotDay:null,isSnapshot,note:window.message};
  const timing=window.deadline?{dailyWindow:window}:{};
  if(!items.length){
   const receipt=dailyEmptyReceipt(state,key,now);
   return {items,isSnapshot,snapshotDay:basis?.day||null,...receipt,...timing,...(p?{trendPublication:p}:{})};
  }
  if(p)return {items:items.map(r=>({...r,poolDay:basis.day,trendProof:key})),snapshotDay:basis.day,isSnapshot,trendPublication:p,...timing};
  if(window.deadline)return {items,snapshotDay:null,isSnapshot,...timing};
 }
 if(key==='myrules'){
  const day=poolArchiveDate(state.myrules?.date),fieldDay=state.snapshotFieldDays?.myrules,now=Date.now();
  // These rows are rule evaluations. Their batch date comes from the producer,
  // while any supplied row dates and quote clocks must agree with it.
  const matches=day&&day<=new Date(now+28800000).toISOString().slice(0,10)&&
   (fieldDay==null||poolArchiveDate(fieldDay)===day)&&items.every(row=>
    [row.tradeDate,row.sourceTradeDate,row.poolDay].every(value=>value==null||poolArchiveDate(value)===day)&&
    [row.quoteAt,row.vendorQuoteAt,row.quoteTimestamp].every(at=>at==null||Number.isSafeInteger(at)&&at>0&&at<=now&&
     new Date(at+28800000).toISOString().slice(0,10)===day));
  const records=matches&&originalRules(state.myrules,now);
  if(records)items=items.map(r=>records.has(r.code)?ruleCard(r,records.get(r.code)):r);
  return {items,snapshotDay:matches?day:null,isSnapshot};
 }
 if(key==='ztPool'&&state.limitMapReceipt){
  const proof=state.limitMapReceipt;
  if(proof.tradeDate===reviewDate(state.ztDay)&&proof.selected===items.length&&items.every(r=>
    r.receivedAt===proof.receivedAt&&reviewDate(r.sourceTradeDate)===proof.tradeDate)){
   return {items:items.map(r=>({...r,poolDay:proof.tradeDate,limitMapRecord:true,
    selectionRisk:'封板记录不能证明当前仍封板或可以成交。'})),snapshotDay:proof.tradeDate,isSnapshot,limitMapReceipt:proof};
  }
 }
 if(pool[0]==='relay-second')items=items.filter(isSecondBoard);
 if(['yierList','lianbanList'].includes(key)&&items.some(row=>row.sourceDateUnknown))
  return {items:[],snapshotDay:null,isSnapshot,sourceDateUnknown:true};
 const field=key==='pool'?'candidatePool':key;
 const dates=[...new Set(items.map(row=>{
  const at=quoteAt(row);
  return Number.isSafeInteger(at)&&at>0&&at<=Date.now()?new Date(at+28800000).toISOString().slice(0,10):null;
 }))];
 const quotedDay=dates.length===1?dates[0]:null;
 const day=key==='yierList'?(state.yierAsOf||quotedDay):key==='lianbanList'?(state.lianbanAsOf||quotedDay):
  key==='ztPool'?state.ztDay:dates.length>1?null:dates[0]||state.snapshotFieldDays?.[field];
 return {items,snapshotDay:reviewDate(day)||null,isSnapshot};
}
export {invalidPoolObservation};
// A withdrawal, risk veto or changed source day can arrive without a new tick.
export function pickRevision(row){
 if(!row)return null;
 return [invalidPoolObservation(row),eligiblePick(row),row.poolDay,row.tradeDate,row.sourceTradeDate,
  row.vendorQuoteAt,row.quoteTimestamp,row.name,row.sector,row.paths,row.pathWhy,row.reasons,row.why,row.hit];
}
// Both selection-backed pools and the index-independent home read must
// observe changes to the same publication. Exclude live quote overlays:
// those have their own ordering, conflict checks and repaint path.
export function selectionRevision(state,membershipOnly=false){
 const d=state.dashboard,rows=Array.isArray(d?.rows)&&d.rows.length?d.rows:state.pool;
 return [state.authenticated,state.isSnapshot,state.marketFrozen,state.snapshotRetained,
  d?.observedAt,d?.snapshotVersion,d?.candidateDisplay?.pending,d?.candidateDisplay?.finishedAt,
  d?.counts?.focused,d?.counts?.candidates,d?.isSnapshot,d?.marketFrozen,d?.snapshotRetained,
  state.closeSession?.day,state.trading,state.poolDay,state.snapshotFieldDays?.pool,
  state.snapshotFieldDays?.dashboard,state.snapshotFieldDays?.candidatePool??d?.snapshotDay,d?.snapshotDay,
  state.marketRecovery?.closeWatch?.knownAt,state.review?.date,state.ztReviewPoolMeta?.tradeDate,
  // A quote becoming stale alone does not withdraw the selected security.
  // pickRevision still rejects any source-status or risk veto.
  Array.isArray(rows)&&rows.map(r=>[r?.code,r?.quoteAt,r?.price,r?.score,r?.focused,r?.blocked,
   membershipOnly?null:r?.quoteStatus,membershipOnly&&r?.missingReason==='stale-original-time'?null:r?.missingReason,
   r?.sourceConflict,r?.signals,r?.explanation,pickRevision(r)])];
}
// C03 displays the current dashboard selection. The quant tab may have
// been opened on a different day and has a separate publication clock.
export function publishedSelectionDay(state,now=Date.now()){
 const d=state?.dashboard,p=d?.candidateDisplay,day=poolArchiveDate(d?.snapshotDay);
 if(!day||state.authenticated!==true||state.sessionRole!=='edit'||state.marketClock?.trading!==true||
    state.trading===false||d.trading===false||state.marketClock.day!==day||selectionUnconfirmed(state,now)||
    !p||p.receivedAt!==d.observedAt||!Number.isSafeInteger(p.receivedAt)||!Number.isSafeInteger(p.finishedAt)||
    !/^[a-f0-9]{64}$/.test(d.snapshotVersion)||p.snapshotVersion!==d.snapshotVersion||
    !Array.isArray(d.rows)||!d.rows.length||p.published!==d.rows.length||d.counts?.candidates!==p.published||
    new Date(p.receivedAt+28800000).toISOString().slice(0,10)!==day||
    new Date(now+28800000).toISOString().slice(0,10)!==day)return null;
 if([state.snapshotDay,state.snapshotFieldDays?.dashboard,state.snapshotFieldDays?.candidatePool]
    .some(v=>v!=null&&poolArchiveDate(v)!==day))return null;
 return d.rows.every(r=>r&&systemPickDay(r,day,now)===day)?day:null;
}
export function systemPicks(state={}) {
 if(selectionUnconfirmed(state))return {items:[],snapshotDay:null};
 const dashboardRows=rowsFrom(state.dashboard?.rows),useDashboard=dashboardRows.length>0;
 const dates=state.snapshotFieldDays||{};
 const declared=reviewDate(useDashboard?
  (dates.dashboard??state.dashboard?.snapshotDay??dates.candidatePool):
  (Object.hasOwn(dates,'pool')?dates.pool:Object.hasOwn(dates,'candidatePool')?dates.candidatePool:state.poolDay));
 const base=useDashboard?dashboardRows:rowsFrom(state.pool);
 const originals=new Set(base.map(r=>{
  const at=quoteAt(r);return Number.isSafeInteger(at)&&at>0&&at<=Date.now()?new Date(at+28800000).toISOString().slice(0,10):null;
 }));
 const day=declared||(originals.size===1?[...originals][0]:null);
 const leadership=sectorLeadershipEvidence(state);
 const items=unique(base).map(row=>{
  const poolDay=row.poolDay||systemPickDay(row,day)||undefined;
  return {...row,poolDay,sectorLeadership:leadership({...row,poolDay}).status,
   signals:row.signals||row.paths,explanation:row.explanation||(typeof row.pathWhy==='string'?[row.pathWhy]:row.pathWhy)};
 })
  .sort((a,b)=>(Number.isFinite(b.score)?b.score:-Infinity)-(Number.isFinite(a.score)?a.score:-Infinity));
 return {items,snapshotDay:day,isSnapshot:state.isSnapshot||state.dashboard?.isSnapshot};
}
// A short observation list. The production score and frozen research pools stay intact.
export function selectResearchPicks(state={}, {level,board='all',query='',native,now=Date.now()}={}){
 const target=closeSessionDay(state)||(state.trading===true?new Date(now+28800000).toISOString().slice(0,10):null);
 const pool=native||(level?{items:[]}:systemPicks(state)),day=reviewDate(pool.snapshotDay),watch=closingWatch(state,now);
 const byCode=new Map((watch?.items||[]).map(row=>[row.code,row]));
 const permitted=eligiblePick;
 const matches=row=>watchBoard(row.code,board)&&(!query||[row.code,row.name,row.sector].some(x=>String(x||'').toLowerCase().includes(query)));
 const datedFact=row=>{const s=state.dabanke;return s?.day===(row.poolDay||target||watch?.day)&&s.knownAt<=now?s.facts?.[row.code]:null;};
 const risks=row=>{
  const fact=datedFact(row),list=(fact?.risks||[]).map(name=>'打板客同日形态「'+name+'」');
  if(fact?.dragon?.net<0)list.push('龙虎榜披露净卖 '+money(-fact.dragon.net)+'（'+(fact.dragon.span.multi?'多日榜':'单日榜')+'）');
  if(Number.isInteger(row.breakCount)&&row.breakCount>0)list.push('当日开板 '+row.breakCount+' 次，关注再次开板后的承接');
  if(row.aboveMa5===false)list.push('收盘位于五日线下方');
  if(row.level>=3)list.push(row.level+' 连板后，关注次日分歧和高位回撤');
  if(!list.length&&!row.firstSeal&&!row.level)return '尚缺同日风险依据，需核对后续行情和公告。';
  return list.length?list.join('；'):row.breakCount===0&&row.firstSeal?'当日 '+row.firstSeal+' 首封后未开板；下一交易日若再开板，核对能否回封。':'观察下一交易日是否继续封板及同题材助攻数。';
 };
 const qualified=[];
 for(const row of pool.items||[]){
  const own=systemPickDay(row,day,now);
  if(!permitted(row)||!own||day&&own!==day||target&&own!==target||row.tradeDate&&reviewDate(row.tradeDate)!==own)continue;
  const observed=own===watch?.day?byCode.get(row.code):null;
  const why=pickReasons(row);
  if(!why.length&&native&&level)why.push('已列入 '+own+' 的'+(level===1?'一进二':'二进三')+'策略归档');
  if(!why.length)continue;
  // Only same-day review facts may annotate a selection. Preserve the
  // separate observation so future vendor fields cannot leak into its quote.
  const combined={...row,poolDay:own};
  if(observed){
   combined.closeObservation=observed;
   for(const key of ['name','sector','industry','level','firstSeal','lastSeal','breakCount','reasonRaw','reason','reasonSource','reasonTradeDate','reasonDateStatus','detailSource'])
    if(!Object.hasOwn(row,key)&&Object.hasOwn(observed,key))combined[key]=observed[key];
  }
  qualified.push({...combined,selectionWhy:why.slice(0,3).join('；'),selectionRisk:risks(combined),pickSource:'V6 策略命中'});
 }
 if(qualified.length)return {day:target||qualified[0].poolDay,label:'策略精选',items:topSystemPicks(qualified.filter(matches))};
 const sealed=[];
 for(const row of byCode.values()){
  if(!permitted(row)||systemPickDay(row,watch.day,now)!==watch.day||row.reasonKnownAt>now||level&&row.level!==level||!(Number.isInteger(row.level)&&row.level>0)||!Number.isInteger(row.breakCount)||row.breakCount<0||!/^\d{2}:\d{2}:\d{2}$/.test(row.firstSeal||''))continue;
  const proof=limitReasonEvidence(row,row.reasonRaw||row.reason,watch.day)||datedFact(row)?.logic;
  if(!proof)continue;
  // Select on actual seal stability and timing. A one-board afternoon or repeatedly broken seal alone is insufficient.
  if(row.level===1&&(row.breakCount!==0||row.firstSeal>'10:30:00'))continue;
  sealed.push({...row,observationReason:proof.reasonSource&&proof.reason?proof.reasonSource+' · '+proof.reason:null,poolDay:watch.day,pickSource:'收盘观察精选',selectionWhy:row.level+' 板，'+row.firstSeal+' 首封，'+(row.breakCount?'盘中开板 '+row.breakCount+' 次':'盘中未开板'),selectionRisk:risks(row)});
 }
 sealed.sort((a,b)=>b.level-a.level||a.breakCount-b.breakCount||a.firstSeal.localeCompare(b.firstSeal)||a.code.localeCompare(b.code));
 return {day:watch?.day||target,label:'收盘观察精选',items:sealed.filter(matches).slice(0,3)};
}
export function researchPickPanel(picks,ctx){
 return section(picks.label+' · '+picks.items.length+' 只',picks.day||'',picks.items.length?
  h('div',{class:'fy-stock-grid'},picks.items.map(row=>stockCard(row,ctx))):empty('本期无符合条件的标的'));
}
export function combinePoolResults(entries,now=Date.now()) {
 const byCode=new Map();
 // Keep each source's evidence intact. Never graft one pool's quote time onto another price.
 for(const entry of entries)for(const raw of rowsFrom(entry.data)) {
  const proof={pool:entry.label,day:entry.data?.snapshotDay||raw.poolDay||null,row:raw};
  let item=byCode.get(raw.code);
  const at=quoteAt(raw),validAt=Number.isFinite(raw.price)&&raw.price>0&&Number.isSafeInteger(at)&&at>0&&at<=now?at:0;
  if(!item){item={row:raw,at:validAt,day:proof.day,conflict:false,proofs:[]};byCode.set(raw.code,item);}
  else if(validAt>item.at){item.row=raw;item.at=validAt;item.day=proof.day;item.conflict=false;}
  else if(validAt&&validAt===item.at&&raw.price!==item.row.price)item.conflict=true;
  item.proofs.push(proof);
 }
 return [...byCode.values()].map(item=>({...item.row,...(item.conflict?{price:null,pct:null,quoteSourceConflict:true}:{}),poolDay:item.day,
  poolLabels:[...new Set(item.proofs.map(proof=>proof.pool))],poolEvidence:item.proofs}));
}
// Only a verified decision card can raise a row into priority research.
export function opportunityResearchLevel(row,board,now){
 const day=systemPickDay(row,row.poolDay,now);
 const unverified=basis=>({label:'风险或资料待核验',basis});
 if(!eligiblePick(row)||row.sourceConflict||row.quoteSourceConflict)return unverified('证券风险、报价或研究资格需要复核');
 if(!day||day!==board.day)return unverified(day?'原结果日期 '+day:'缺少一致的结果日期');
 const conflicting=row.poolEvidence?.some(proof=>systemPickDay(proof.row,proof.day,now)===day&&
  (!eligiblePick(proof.row)||proof.row.sourceConflict||proof.row.quoteSourceConflict));
 if(conflicting)return unverified('同日其他来源存在风险或资料冲突');
 const conclusion=stockConclusion({code:row.code,conclusion:board.conclusions[row.code]},{day,now});
 if(conclusion.authority&&conclusion.label==='回避')return unverified(conclusion.reason);
 const card=board.cards.find(item=>item.code===row.code);
 if(card)return {label:'优先研究',basis:card.conclusion.reason};
 if(conclusion.authority&&conclusion.label==='等待回封'&&board.sessionOpen&&board.weather.canConsider&&
    Number.isSafeInteger(conclusion.quoteAt)&&conclusion.quoteAt<=now&&now-conclusion.quoteAt<=15000)
  return {label:'等待确认',basis:conclusion.reason};
 if(!stockReasons(row).length&&!row.focused)return unverified('尚缺可追溯的入池依据');
 return {label:'持续观察',basis:'已有同日来源记录，等待后台条件和风险复核'};
}
function turnoverDisclosure(state){
 const content=turnoverDetails(state);
 if(!content)return null;
 const node=h('details',{'data-turnover-review':state.exchangeListing.day,style:'overflow-wrap:anywhere'},
  h('summary',{},state.exchangeListing.day+' 流通股本与换手率复算'));
 node.insertAdjacentHTML('beforeend',content);
 return node;
}
export function listingLabel(listing){
 if(!listing)return '全 A 股挂牌数量待三所名册核验';
 if(listing.changes?.status==='differences-pending')return listing.day+' · 三所当批返回 '+listing.reportedListed+' 只 · 挂牌总数待逐股核对，上次名册 '+listing.changes.previousDay+'，未解释新增 '+listing.changes.unexplainedAdded.length+'、移出 '+listing.changes.unexplainedRemoved.length+' 只';
 const q=listing.quotes,base=marketBaseCoverage(listing);
 return listing.day+' · 沪深北挂牌 '+listing.listed+' 只 · '+(q?'当批名册内有记录 '+q.matched+' 只，缺 '+q.absent+' 只 · 同日有时点价格 '+q.dated+' 只，冲突 '+q.conflict+' 只 · 报价批次 '+dateTime(q.batchAt):'当日行情覆盖待核验')+
  ' · 全市场 10 分钟基础覆盖 '+(base?base.eligible+' / '+base.expected+' 只':'待核验')+
  (listing.announcements?' · 供应商停复牌披露涉及当日挂牌 '+listing.announcements.overlappingListed+' 只':'')+' · 全市场可交易数待核验';
}
function marketBaseCoverage(listing){
 const q=listing?.quotes,base=q?.base10m;
 if(!base||listing.changes?.status==='differences-pending'||base.maxAgeMs!==600000||
    ![base.expected,base.eligible,base.expired,base.unverified].every(n=>Number.isSafeInteger(n)&&n>=0)||
    base.expected<=0||base.expected!==listing.listed||base.eligible+base.expired+base.unverified!==base.expected||
    !Number.isSafeInteger(base.checkedAt)||base.checkedAt<=0||base.checkedAt>8e15||
    !Number.isSafeInteger(q.batchAt)||q.batchAt<=0||q.batchAt>base.checkedAt||
    new Date(base.checkedAt+28800000).toISOString().slice(0,10)!==listing.day)return null;
 return base;
}
function marketCountDetails(listing,board){
 const details=h('details',{class:'fy-details'},h('summary',{},'全市场数量 · 十二项口径'));
 const q=listing?.quotes,base=marketBaseCoverage(listing),scan=board.scan?.receipt;
 const day=listing?.day,receipt=day&&scan?.day===day?scan:null;
 const n=value=>Number.isSafeInteger(value)&&value>=0?String(value):'待核验';
 const attribution=receipt?.strategyAttribution,stats=attribution?.items;
 const level=decisionSelectionSummary(board);
 const data=[
  ['挂牌总数',n(listing?.listed)],
  ['当日具备交易状态','待交易资格核验'],
  ['停牌及其他受限',listing?.announcements?'待完整状态表，停复牌披露涉及 '+n(listing.announcements.overlappingListed):'待核验'],
  ['名册内取得行情记录',n(q?.matched)],
  ['全市场 10 分钟基础覆盖',base?n(base.eligible)+' / '+n(base.expected)+' 只，核对 '+dateTime(base.checkedAt):'待核验'],
  ['基础覆盖缺项及名册差异',(base?'超过 10 分钟 '+n(base.expired)+' 只，未核 '+n(base.unverified)+' 只':'10 分钟回执待核验')+
   (q?' · 原名册批次早于当日 '+n(q.priorDay)+'，缺记录 '+n(q.absent)+'，冲突 '+n(q.conflict)+'，证据未知 '+n(q.unknown):'')],
  ['基础筛查','实际进入主池预筛名单 '+n(receipt?.prescreened)],
  ['已完成策略分析','主池已评分 '+n(receipt?.coverage?.funnel?.scored)+'，全四套覆盖待核验'],
  ['尚未完成分析','本批挂牌未取得主池评分 '+n(receipt?.coverage?.listedWithoutPoolScore)+'（含不适用范围），全四套待核验'],
  ['各策略入选','原候选池明确归属 · '+[['rule14','十四条'],['bazi','八字'],['gpt','GPT'],['python','Python']].map(([key,label])=>label+' '+n(stats?.[key]?.count)).join(' / ')],
  ['四策略去重入选','有明确归属 '+n(attribution?.explicitUnique)+'，归属未核记录 '+n(attribution?.unresolvedRows)],
  ['证据及风险审查后入选',level.title+' · '+n(level.count)]
 ];
 details.append(h('p',{class:'fy-muted'},'名册 '+(day||'日期待核验')+' · 行情批次 '+(q?dateTime(q.batchAt):'待核验')+
  ' · 主池扫描 '+(receipt?dateTime(receipt.finishedAt):'待核验')+' · 决策复核 '+(board.calculatedAt?dateTime(board.calculatedAt):'待核验')),
  h('p',{class:'fy-muted'},'重点股实时判断、风控、信号与通知使用原始报价的 15 秒时效门槛。'),
  h('dl',{class:'fy-stack'},data.map(([label,value])=>h('div',{},h('dt',{},label),h('dd',{},value)))));
 return details;
}
export function intradayDiscoveryPanel(ctx,options={}){return opportunityRadarPanel(ctx,options);}

function simpleNavigation(ctx,active='all') {
 return h('nav',{class:'fy-grid two fy-pick-shortcuts','aria-label':'常用卡片'},
  [['all','全部选股','opportunities'],['review','今日复盘','pulse'],['relay-first','一进二','opportunities'],['relay-second','二进三','opportunities']]
   .map(([key,label,view])=>button(label,()=>ctx.navigate(view,key),active===key?'primary':'secondary')));
}
function advancedPools(ctx) {
 const selector=h('select',{'aria-label':'选择股票池'},h('option',{value:'all'},'全部候选'),POOLS.map(([key,label])=>h('option',{value:key},label)));
 selector.addEventListener('change',()=>ctx.navigate('opportunities',selector.value));
 return h('details',{class:'fy-details'},h('summary',{},'更多筛选与工具'),field('单独查看股票池',selector),
  h('div',{class:'fy-inline'},button('市场总览',()=>ctx.navigate('pulse','market-overview')),button('板块行情',()=>ctx.navigate('pulse','sectors')),button('策略研究',()=>ctx.navigate('lab','strategies'))));
}
export function poolFundsArchiveReadout(receipt){
 const a=receipt?.fundsArchive;
 if(!a||a.status==='not-received')return null;
 if(a.status==='not-retained')return '本次留存状态已超出查询范围，请按收件日期核对原档案';
 const unknown='资金批次留存状态待核';
 if(!Number.isSafeInteger(a.capturedAt)||a.capturedAt<=0||!Number.isSafeInteger(receipt.finishedAt)||a.capturedAt>receipt.finishedAt)return unknown;
 if(a.status==='archived'){
  if(!/^[a-f0-9]{64}$/.test(a.archiveHash||'')||!Number.isSafeInteger(a.recordedAt)||!Number.isSafeInteger(a.asOf)||
   a.recordedAt<a.asOf||a.asOf>a.capturedAt)return unknown;
  if(a.day!==receipt.day)return '资金批次按实际收件日留存，对应交易日仍待核';
  return '资金批次已留存 '+a.archiveHash.slice(0,12)+'，原资金时点仍待核';
 }
 const labels={queued:'资金批次等待留存，尚无落盘回执',saving:'资金批次正在留存，尚无落盘回执',
  waiting:'资金批次等待后台空闲，尚无落盘回执',cancelled:'授权已变化，资金批次留存未确认',
  'not-authorized':'本批次无有效保存授权，未确认留存',
  'capacity-rejected':'待存资金批次已满，本次留存未确认','invalid-capture':'原资金批次回执不完整，未确认留存',
  unavailable:'资金批次留存失败，请核对原档案容量与状态','not-retained':'本次留存状态已超出查询范围'};
 return typeof a.status==='string'&&Object.hasOwn(labels,a.status)?labels[a.status]:unknown;
}
export function poolFundsReadout(receipt){
 const v=receipt?.poolFunds;
 if(!v||!['scored','published'].includes(receipt.stage))return null;
 const unknown='多日资金口径待核';
 if(!reviewDate(v.day)||v.day!==receipt.day||typeof v.blocked!=='boolean'||typeof v.independentToday!=='boolean')return unknown;
 if(v.status==='historical-estimate'||v.status==='five-session-estimate'){
  const days=v.status==='historical-estimate'?3:5;
  if(v.blocked||v.independentToday||v.days!==days||!Number.isFinite(v.total)||
   (days===3?!/^[a-f0-9]{64}$/.test(v.evidenceHash||''):
    !Number.isSafeInteger(v.sourceTimestamp)||v.sourceTimestamp<=0||v.sourceTimestamp>8e15||
    !Number.isSafeInteger(receipt.finishedAt)||v.sourceTimestamp>receipt.finishedAt||
    new Date(v.sourceTimestamp+28800000).toISOString().slice(0,10)!==receipt.day))return unknown;
  return days+'日主力净流入估算 '+format(v.total,2)+' 元';
 }
 if(v.total!==null||v.days!==null)return unknown;
 if(v.status==='missing')return !v.blocked&&!v.independentToday?'未取得多日资金记录':unknown;
 const reasons={stale:'原记录未覆盖目标日',incomplete:'连续三日资金不全',unsettled:'资金记录未到收盘确认时点',
  rejected:'资金原件校验未通过',conflict:'资金记录与交易日历冲突','calendar-unavailable':'交易日历未核实',
  'unverified-snapshot':'五日资金缺少可核对的本批时点或来源'};
 if(!Object.hasOwn(reasons,v.status)||v.blocked===v.independentToday||v.blocked&&receipt.stage==='published')return unknown;
 return reasons[v.status]+(v.blocked?'，未通过资金门槛':'，另有当日净流入依据');
}

function aggregateResearchClock(entry,now){
 if(!entry||entry.stale||entry.close)return null;
 if(['quant','matches'].includes(entry.id))return quantResearchClock(entry.data,now);
 if(!entry.data||!['auction','intraday','wash','preseal','shortline','scan','steady','ztpre'].includes(entry.id))return null;
 // Individual pools and the combined view must drop a timed-out source
 // together. Other sources, including the independent auction tape, survive.
 try{
  const expiry=poolExpiry(entry.id,entry.data,now);
  return expiry?{state:'research',deadline:expiry.deadline}:null;
 }catch(error){return {state:'unknown',text:error.message};}
}
// The sector fallback is a screen over the stock publication. Its date
// describes that input only. It cannot date or certify an opening auction.
function sectorObservation(entry){
 const d=entry?.data;
 return entry?.id==='auction'&&!entry.close&&!entry.stale&&d?.board==='all'&&
  !d.marketFrozen&&!d.snapshotRetained&&d.baseResearchUntil!=null&&
  d.auctionEvidence?.eligibleForAuctionEvidence===false&&
  Array.isArray(d.items)&&d.items.length>0&&d.items.every(row=>row?.auctionInputStatus==='sector-only');
}
function replacedStockInput(previous,next,now){
 if(![previous,next].every(p=>p?.source==='quant-picks-scan'&&p.scope==='quant-picks-six-rules'&&(p.board==null||p.board==='all')&&
  !p.marketFrozen&&!p.snapshotRetained&&!p.isSnapshot&&!p.stale&&!['restored','restored-legacy'].includes(p.archiveStatus)&&
  alignedQuantScope(p)&&p.snapshotDay&&Number.isSafeInteger(p.asOf)&&p.asOf<=now&&
  /^[a-f0-9]{64}$/.test(p.scanCoverage.stockSnapshotVersion)))return null;
 const prior=previous.scanCoverage,current=next.scanCoverage;
 return current.stockSnapshotAt>prior.stockSnapshotAt&&current.stockSnapshotVersion!==prior.stockSnapshotVersion?
  {at:prior.stockSnapshotAt,version:prior.stockSnapshotVersion}:null;
}
function aggregatePoolFacts(entry,target,closeSnapshot,now){
 const data=entry?.data,archive=closedPoolArchiveState(data||{},target);
 const loaded=new Set(rowsFrom(data).map(row=>row.code)).size;
 const day=archive.day?' · 原交易日 '+archive.day:' · 原交易日待核验';
 if(entry?.locked)return '请先验证本人身份。';
 if(entry?.stale)return (entry.error||'本次读取失败')+day;
 if(!data)return '待取得回执';
 const clock=aggregateResearchClock(entry,now);
 if(clock&&clock.state!=='research')return clock.text+'，已移出当前汇总'+day;
 if(entry.close){
  return archive.day===target&&data.snapshotId===closeSnapshot?
   '收盘复算'+day+' · 批次 '+data.snapshotId+' · 已评估 '+data.totalScanned+' 只 · '+
    (loaded?'已读取 '+loaded+' / '+data.totalStocks+' 只已核实命中':'尚无已核实命中')+
    (data.hasMore?' · 还有后续页':'')+' · 范围未完整核验':
   '收盘批次待重新读取'+day;
 }
 if(archive.state==='unavailable')return '未取得盘中归档'+day+(typeof data.note==='string'?' · '+data.note:'');
 if(archive.state==='undated'&&target)return '归档日待核验'+day;
 if(archive.state==='historical')return '保留旧交易日归档，暂停纳入当前汇总'+day+(loaded?' · '+loaded+' 条已读记录':'');
 if(archive.state==='date-conflict')return '归档日期不符'+day;
 if(!loaded)return emptyPoolOutcome(data,entry.id,archive).label+day+(typeof data.note==='string'?' · '+data.note:'');
 if(!target&&sectorObservation(entry)){
  const inputDay=poolArchiveDate(data.auctionEvidence.stockSnapshotDay);
  const sameDay=inputDay&&[data.stockSnapshotAt,data.asOf,data.baseResearchUntil].every(at=>
   Number.isSafeInteger(at)&&at>0&&at<8e15&&new Date(at+28800000).toISOString().slice(0,10)===inputDay)&&
   (!archive.day||archive.day===inputDay)&&data.items.every(row=>poolArchiveDate(row.tradeDate)===inputDay);
  const scanned=Number.isSafeInteger(data.totalScanned)&&data.totalScanned>=data.items.length;
  return ['仅板块观察 '+loaded+' 只',sameDay?'行情日 '+inputDay:'行情日待核验',
   scanned?'本批扫描 '+data.totalScanned+' 行':'扫描分母待核验','完整范围待核验','未取得这些股票的有效竞价依据'].join(' · ');
 }
 if(data.scope==='quant-picks-six-rules')
  return '批次 '+data.snapshotId+' · 已读取 '+loaded+' / '+data.totalStocks+' 只 · '+matchScopeText(data)+(data.hasMore?' · 还有后续页':'')+day;
 if(entry.id==='quant'){
  const count=poolReportedCount(data,'quant',archive);
  return '已读取 '+loaded+' / '+(count??'待核验')+' 只 · '+matchScopeText(data)+day;
 }
 const complete=data.completeForScope===true;
 return [data.snapshotId?'批次 '+data.snapshotId:null,
  '已读取 '+loaded+(complete&&Number.isSafeInteger(data.totalStocks)?' / '+data.totalStocks:'')+' 只',
  complete&&Number.isSafeInteger(data.totalScanned)?'已扫描 '+data.totalScanned+' 只':'扫描分母待核验',
  data.hasMore?'还有后续页':null].filter(Boolean).join(' · ')+day;
}

// A paged publication is evidence of an earlier scan. Its quotes and receipt
// belong together even when the shared stock detail has advanced.
export function matchSnapshotFacts(data,now=Date.now()){
 const clock=quantResearchClock(data,now);
 const restored=['restored','restored-legacy'].includes(data.archiveStatus);
 const historical=restored||data.marketFrozen===true||data.isSnapshot===true||data.snapshotRetained===true||data.stale===true||clock?.state==='expired';
 const label=historical?'历史快照':'研究快照';
 const cutoff=Number.isSafeInteger(data.asOf)&&data.asOf>0&&data.asOf<=now?dateTime(data.asOf):'待核对';
 return {label,historical,lines:[
  '六条件 · '+label+' · '+matchScopeText(data),
  '批次 '+(data.snapshotId||data.stockSnapshotVersion||'待核验')+' · 扫描时间 '+cutoff+' · 原交易日 '+(data.snapshotDay||'待核验'),
  '扫描范围完整 '+(data.completeForScope===false?'否':data.completeForScope===true&&alignedQuantScope(data)?'是（限六条件）':'待核验'),
  (historical?'历史记录仅供核对':clock?.text||'未核实即时性')+'。命中价来自原快照，个股详情可能已有更新。不可用于即时确认。'
 ],expiry:!historical&&clock?.state==='research'?{deadline:clock.deadline,message:'命中快照研究期限已到，请重新读取。'}:null};
}
export function checkMatchPage(data,offset){
 const issue=liveMatchPageIssue(data);
 if(data.ok!==true||issue||data.offset!==offset||data.limit!==50)throw Error(issue?.issue||'命中页位置与本次请求不符');
 return data;
}
function sameScan(previous,next){
 return !!previous?.snapshotId&&['source','scope','kind','snapshotId','snapshotDay','asOf','totalScanned','totalStocks',
  'totalSignals','matchListComplete','completeForScope','limit','matchArchiveChecksum',
  'stockSnapshotAt','stockSnapshotVersion','liveCertified'].every(key=>previous[key]===next[key])&&
  JSON.stringify(previous.coverage)===JSON.stringify(next.coverage)&&
  JSON.stringify(previous.scanCoverage)===JSON.stringify(next.scanCoverage)&&
  JSON.stringify(previous.scan?.ruleCoverage)===JSON.stringify(next.scan?.ruleCoverage);
}
export function aggregateNextPage(previous,next){
 if(!sameScan(previous,next)||!previous.hasMore||next.offset!==previous.items.length)
  throw Object.assign(Error('扫描快照已更新'),{body:{status:'snapshot-changed'}});
 const items=[...previous.items,...next.items];
 if(!next.items.length||items.length>next.totalStocks||new Set(items.map(row=>row.code)).size!==items.length||
    next.hasMore!==(items.length<next.totalStocks)||!!next.nextCursor!==next.hasMore)
  throw Error('分页数量或证券代码不符；保留上一页');
 checkRuleWindow(next,items);
 return {...next,items};
}

// The immutable live list and the independent close reconstruction use
// different cursor formats. Only fall back when the original publisher said
// not-ready, never on an error or when a retained list is available.
export function poolMatchFirst(state,data,previous){
 const review=state?.reviewSession;
 if(state?.closeSession?.archiveOnlyRead===true&&data?.ok===false&&data.status==='not-ready'&&
    data.scope==='quant-picks-six-rules'&&review?.matchesArchiveAvailable===false&&
    review.historicalOnly===true&&review.canTrade===false&&review.canNotify===false&&
    review.tradeDate===state.closeSession.day&&review.cards?.matches)data=review.cards.matches;
 requirePoolReady(data);
 if(data.source==='dated-close-scan'){
  const meta=matchedCloseMarket(state);
  if(!meta||meta.day!==state.closeSession?.day||!closeUrl('/api/v6/matches',state,meta.day))
   throw Error('收盘复算与市场批次不符');
  checkedPage('/api/v6/matches',meta,data,0);
 }else checkMatchPage(data,0);
 return retainMatchPages(data,previous);
}
function retainMatchPages(data,previous){
 if(!sameScan(previous,data)||previous.items.length<=data.items.length)return data;
 // Original input clocks, prices and the rule hits must agree before reusing
 // a previous tail. Never replace today's volume-at-read with the old copy.
 const identity=r=>[r.code,r.quoteAt,r.receivedAt,r.price,r.pct,r.quoteSource,r.hit];
 if(data.items.some((r,i)=>JSON.stringify(identity(r))!==JSON.stringify(identity(previous.items[i]))))
  throw Error('同批次首屏证券或原始证据冲突');
 return {...previous,items:[...data.items,...previous.items.slice(data.items.length)]};
}
export function poolMatchUrl(state,previous){
 const path='/api/v6/matches';
 if(previous.source!=='dated-close-scan')return path+'?limit=50&cursor='+encodeURIComponent(previous.nextCursor);
 const meta=matchedCloseMarket(state);
 const url=meta?.snapshotId===previous.snapshotId&&closeUrl(path,state,previous.snapshotDay,previous.nextCursor);
 if(!url)throw Error('原收盘批次已变化，请重新读取');
 return url;
}
export function poolMatchAppend(state,previous,next){
 requirePoolReady(next);
 if(previous.source==='dated-close-scan'){
  const meta=matchedCloseMarket(state);
  if(!meta||meta.day!==state.closeSession?.day||meta.snapshotId!==previous.snapshotId)
   throw Error('原收盘批次已变化，请重新读取');
  checkedPage('/api/v6/matches',meta,next,previous.items.length);
 }else checkMatchPage(next,previous.items.length);
 return aggregateNextPage(previous,next);
}

export function renderAllOpportunities(ctx) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 const output=h('div'),status=h('p',{class:'fy-note',role:'status'}),diagnostics=h('div'),indexes=h('div'),closing=h('div');
 const search=h('input',{type:'search',placeholder:'搜索股票名称或代码','aria-label':'筛选全部候选'});
 let query='',shown=24,remote=[],busy=false,lastAttempt=0,generation=0;
 let retiredInput=null;
 function retiredSelection(state){
  const d=state?.dashboard;
  return !!retiredInput&&!closeSessionDay(state)&&state.trading===true&&
   d?.observedAt===retiredInput.at&&d.snapshotVersion===retiredInput.version;
 }
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 const more=button('显示更多股票',()=>{shown+=24;paint();});more.hidden=true;
 const refreshButton=button('刷新结果',async()=>{if(ctx.role==='edit'){await ctx.refresh();await loadRemote(true);}},'primary');
 let tier='all',source='all';
 const tiers=['优先研究','等待确认','持续观察','风险或资料待核验'];
 const tierSelect=h('select',{'aria-label':'研究等级'},h('option',{value:'all'},'全部等级'),tiers.map(name=>h('option',{value:name},name)));
 const sourceSelect=h('select',{'aria-label':'候选来源'},h('option',{value:'all'},'全部来源'));
 const remotePools=POOLS.filter(pool=>pool[3].startsWith('/api/'));
 const matchPool=remotePools.find(pool=>pool[0]==='matches');
 const matchEntry=()=>remote.find(entry=>entry.label===matchPool[1]);
 const nextMatches=button('读取更多命中',loadMoreMatches);
 const lookupStatus=h('p',{class:'fy-muted',role:'status'});
 let lookupGeneration=0;
 const lookup=button('查本次扫描去向',async()=>{
  if(ctx.role!=='edit'||ctx.signal?.aborted)return;
  const code=search.value.trim(),turn=++lookupGeneration;
  if(!/^\d{6}$/.test(code)){lookupStatus.textContent='请先输入六位股票代码';return;}
  lookupStatus.textContent='正在读取 '+code+' 的原扫描记录';
  try{
   const value=await ctx.api('/api/decision-center?scanCode='+code,{signal:ctx.signal});
   if(ctx.signal?.aborted||turn!==lookupGeneration||ctx.role!=='edit')return;
   lookupStatus.textContent=value.ok&&value.code===code?
    [value.day,code,stages[value.stage]||'原扫描状态未知',poolFundsReadout(value),poolFundsArchiveReadout(value),value.finishedAt?dateTime(value.finishedAt):null].filter(Boolean).join(' · '):'原扫描回执不可用';
  }catch{if(!ctx.signal?.aborted&&turn===lookupGeneration)lookupStatus.textContent='未能读取原扫描记录';}
 });
 const allowed=()=>ctx.role==='edit'?POOLS:[];
 function entries(){const state=ctx.state||{},retired=retiredSelection(state);return [
  ...allowed().filter(pool=>pool[3].startsWith('state:')&&pool[0]!=='relay-second'&&!(pool[0]==='limits'&&state.ztPoolFromCloseWatch)&&
   !(retired&&['ranked','focused'].includes(pool[0]))).map(pool=>({id:pool[0],label:pool[0]==='ranked'?'候选池快照':pool[1],data:poolStateResult(pool,state)})),
  {label:'首页候选',data:{items:retired||selectionUnconfirmed(state)?[]:state.dashboard?.rows||[],snapshotDay:state.dashboard?.snapshotDay||state.snapshotFieldDays?.dashboard||state.snapshotDay}},
  ...remote.filter(entry=>!entry.close&&(!entry.private||ctx.role==='edit')&&!entry.stale&&
   (!closeSessionDay(state)||closedPoolArchiveState(entry.data,closeSessionDay(state)).state==='same-session'))];}
 function paint(){
  if(ctx.signal?.aborted)return;
  if(ctx.role!=='edit'){
   generation++;lookupGeneration++;remote=[];view.replaceChildren(note('请先验证本人身份。'));return;
  }
  indexes.replaceChildren(ticker(ctx.state));
  const now=Date.now(),board=readDecisionBoard(ctx.decisionPayload,{now});
  const available=entries(),sources=available.filter(entry=>{
   const clock=aggregateResearchClock(entry,now);
   return !clock||clock.state==='research';
  }),labels=[...new Set(available.map(entry=>entry.label))];
  if(!labels.includes(source))source='all';
  if(sourceSelect.dataset.labels!==JSON.stringify(labels)){
   sourceSelect.replaceChildren(h('option',{value:'all'},'全部来源'),...labels.map(label=>h('option',{value:label},label)));
   sourceSelect.dataset.labels=JSON.stringify(labels);sourceSelect.value=source;
  }
  const all=combinePoolResults(sources,now),counts=new Map(tiers.map(name=>[name,0]));
  const rows=[];
  for(const row of all){
   const research=opportunityResearchLevel(row,board,now);
   counts.set(research.label,counts.get(research.label)+1);
   if((tier==='all'||tier===research.label)&&(source==='all'||row.poolLabels.includes(source))&&
      (!query||[row.name,row.code,row.sector].some(value=>String(value||'').toLowerCase().includes(query)))){
    rows.push({...row,researchLevel:research.label,researchBasis:research.basis});
   }
  }
  expiry.watch([...quoteExpiries([...rows.slice(0,shown),...rowsFrom(ctx.state?.dashboard?.indices)],ctx.state),
   ...sources.map(entry=>aggregateResearchClock(entry,now)?.deadline),
   board.calculatedAt+15001,...board.cards.map(card=>card.quoteAt+15001),
   ...Object.values(board.conclusions).map(conclusion=>conclusion?.quoteAt+15001)]);
  // Scores from different strategies are not calibrated against one another.
  const target=closeSessionDay(ctx.state||{}),watch=!all.length&&target?closingWatch(ctx.state):null;
  status.textContent=watch?target+' · 收盘观察名单':((all.length?'已汇总 '+all.length+' 只候选':'候选数量待核验')+' · 各股票池自动合并去重'+(busy?' · 正在读取更多结果…':''));
  status.textContent+=' · '+listingLabel(ctx.state?.exchangeListing);
  if(retiredSelection(ctx.state))status.textContent+=' · 首页候选来自旧批次，待重新读取';
  if(all.length)status.textContent+=' · '+tiers.map(name=>name+' '+counts.get(name)).join(' / ');
  replaceKeepingStockFocus(output,rows.length?h('div',{class:'fy-stock-grid'},rows.slice(0,shown).map(row=>stockCard(row,ctx,true))):watch?closingWatchPanel(watch,ctx,{query}):empty(query||tier!=='all'||source!=='all'?'当前筛选范围没有已读取的候选':'暂未取得候选结果'));
  const dated=remote.filter(entry=>entry.close&&!entry.stale&&entry.data?.snapshotId===ctx.state?.closeScan?.snapshotId&&
   poolArchiveDate(entry.data.snapshotDay)===target);
  const rowsAtClose=combinePoolResults(dated,now);
  const visibleClose=rowsAtClose.filter(row=>!query||[row.code,row.name].some(value=>String(value||'').toLowerCase().includes(query)));
  replaceKeepingStockFocus(closing,...(rowsAtClose.length?[h('section',{class:'fy-panel fy-stack','data-aggregate-close':target},
   h('h2',{},'同批收盘命中'),h('p',{},target+' · 已读取去重 '+rowsAtClose.length+' 只 · 仅供盘后核对'),
   h('div',{class:'fy-stock-grid'},visibleClose.slice(0,shown).map(row=>h('div',{'data-aggregate-code':row.code},
    stockCard({...row,poolDay:target,historicalClose:true,historicalStrategyArchive:true,
     closeDay:target,closeSnapshotId:ctx.state.closeScan.snapshotId},ctx)))))]:[]));
  more.hidden=shown>=Math.max(rows.length,visibleClose.length);
  more.textContent='显示更多股票（剩余 '+Math.max(0,Math.max(rows.length,visibleClose.length)-shown)+' 只）';
  const scan=board.scan;
  if(scan?.receipt){
   const r=scan.receipt;
   status.textContent+=' · 后台候选扫描 '+r.day+'：收到 '+(r.observed??'未知')+'，预筛 '+(r.prescreened??'未知')+'，已评分 '+(r.scored??'未知')+'，缺证 '+(r.evidenceMissing??'未知');
  }
  const match=matchEntry(),receipt=match?.data;
  const closeReady=match?.close&&dated.includes(match);
  nextMatches.hidden=!!match?.stale||match?.close&&!closeReady||!receipt?.hasMore||!receipt?.nextCursor;
  nextMatches.disabled=busy;
  if(!match?.stale&&receipt?.scope==='quant-picks-six-rules'){
   const clock=aggregateResearchClock(match,now);
   if(clock&&clock.state!=='research')status.textContent+=' · 六条件快照'+clock.text+'，已移出当前汇总';
   else if(!receipt.totalStocks)status.textContent+=' · 六条件快照'+matchScopeText(receipt)+'，'+
    emptyPoolOutcome(receipt,'matches',closedPoolArchiveState(receipt,target),now).label;
   else status.textContent+=' · 六条件快照'+matchScopeText(receipt)+'，命中 '+receipt.totalStocks+' 只，已读取 '+receipt.items.length+' 只';
  }
  if(match?.error)status.textContent+=' · 全部命中：'+match.error;
  const countDetails=marketCountDetails(ctx.state?.exchangeListing,board);
  countDetails.open=diagnostics.firstElementChild?.open===true;
  const batches=batchPanel(ctx.state);
  if(batches)batches.open=diagnostics.querySelector('[data-batch-timing]')?.open===true;
  diagnostics.replaceChildren(countDetails,...(batches?[batches]:[]),...remotePools.map(pool=>{
   const entry=pool[4]==='edit'&&ctx.role!=='edit'?{locked:true}:remote.find(row=>row.id===pool[0]);
   return h('p',{class:'fy-muted','data-aggregate-pool':pool[0]},pool[1]+' · '+aggregatePoolFacts(entry,target,ctx.state?.closeScan?.snapshotId,now));
  }),
   h('p',{class:'fy-muted'},(scan?.receipt?.coverage?.listing?scan.receipt.day+' 三所挂牌 '+scan.receipt.coverage.listing.listed+' 只，名册内取得行情 '+scan.receipt.coverage.listing.matched+' 只。':'全市场挂牌总数待证券名册核验。')+'后台候选扫描、六条件快照和各池汇总分别计数。各池日期和依据分别保留，收盘后不补造盘中结果。'));
 }
 async function readAggregatePool(pool,{cursor='',previous=null,close=false}={}){
  if(ctx.role!=='edit'||ctx.signal?.aborted)throw Error('请先验证本人身份。');
  if(close){
   const state=ctx.state||{},meta=matchedCloseMarket(state);
   const url=closeUrl(pool[3],state,meta?.day,cursor);
   if(!url||previous&&previous.snapshotId!==meta.snapshotId)throw Error('原收盘批次已变化，请重新读取');
   const data=await ctx.api(url,{signal:ctx.signal,timeoutMs:60000});
   if(matchedCloseMarket(ctx.state)?.snapshotId!==meta.snapshotId)throw Error('原收盘批次已变化，请重新读取');
   return checkedPage(pool[3],meta,data,previous?.items.length||0);
  }
  const params=pool[0]==='matches'?new URLSearchParams({limit:'50',...(cursor?{cursor}:{})}):
   new URLSearchParams({board:'all',max:pool[0]==='wash'?'30':'50',...(pool[0]==='wash'?{publishedOnly:'1'}:{})});
  const data=await ctx.readPool(pool[0]+':all',()=>ctx.api(pool[3]+'?'+params,{signal:ctx.signal,timeoutMs:60000}),{append:!!cursor});
  try{
   requirePoolReady(data);
   return pool[0]==='matches'?checkMatchPage(data,previous?.items.length||0):data;
  }
  catch(error){error.body=data;throw error;}
 }
 async function loadMoreMatches(){
  const entry=matchEntry(),previous=entry?.data;
  if(ctx.role!=='edit'||busy||ctx.signal?.aborted||entry?.stale||!previous?.snapshotId||!previous.nextCursor)return;
  const coupled=entry.close?remote.find(row=>row.id==='quant'&&row.close&&!row.stale&&
   row.data.snapshotId===previous.snapshotId&&row.data.items.length===previous.items.length&&row.data.nextCursor):null;
  const selected=[entry,...(coupled?[coupled]:[])];
  busy=true;refreshButton.disabled=true;paint();
  try{
   const pages=await Promise.all(selected.map(async row=>{
    const prev=row.data,pool=remotePools.find(item=>item[0]===row.id);
    return aggregateNextPage(prev,await readAggregatePool(pool,{cursor:prev.nextCursor,previous:prev,close:row.close}));
   }));
   if(ctx.signal?.aborted)return;
   pages.forEach((data,i)=>{selected[i].data=data;delete selected[i].error;});
  }catch(error){
   if(ctx.signal?.aborted)return;
   entry.error=error.message;
   if(error.body?.status==='snapshot-changed'&&!entry.close){
    // The quant preview is the first slice of the same six-rule scan.
    // Superseding its cursor invalidates both views, even if rereading fails.
    const preview=remote.find(row=>row.id==='quant'&&!row.close&&row.data?.snapshotId===previous.snapshotId);
    if(preview){preview.stale=true;preview.error='原量化批次已更新，旧候选已移出汇总';}
    entry.data=null;
    try{
     entry.data=await readAggregatePool(matchPool);
     if(ctx.signal?.aborted||ctx.role!=='edit'||entry!==matchEntry())return;
     delete entry.error;
     // Retire only a dependent screen on the exact superseded publication.
     // Independent auction records and other sources keep their own clocks.
     const prior=replacedStockInput(previous,entry.data,Date.now());
     // A second cursor reset must not revive the first retired selection
     // while the independent state read is still catching up.
     if(prior&&!retiredSelection(ctx.state))retiredInput=prior;
     for(const row of remote)if(prior&&sectorObservation(row)&&row.data.stockSnapshotAt===prior.at&&
        row.data.stockSnapshotVersion===prior.version){
      row.stale=true;
      row.error='原行情批次已更新，旧板块观察已移出汇总';
     }
    }catch(reloadError){entry.error=reloadError.message;}
   }
  }finally{busy=false;refreshButton.disabled=false;paint();}
 }
 async function loadRemote(force=false){
  if(ctx.role!=='edit'||busy||ctx.signal?.aborted||!ctx.state?.closeSession&&!force&&lastAttempt&&Date.now()-lastAttempt<60000)return;
  busy=true;lastAttempt=Date.now();const turn=++generation;refreshButton.disabled=true;paint();
  const pools=allowed().filter(pool=>pool[3].startsWith('/api/'));
  const results=await Promise.allSettled(pools.map(async pool=>{
   const target=closeSessionDay(ctx.state);
   const old=remote.find(entry=>entry.id===pool[0]),prior=old?.data;
   let data,close=false,unavailable;
   try{data=await readAggregatePool(pool);}
   catch(error){unavailable=error;}
   if(target&&['quant','matches'].includes(pool[0])&&matchedCloseMarket(ctx.state)?.day===target&&
      (!data||closedPoolArchiveState(data,target).state!=='same-session')){
    data=await readAggregatePool(pool,{close:true});
    close=true;
   }else if(unavailable)throw unavailable;
   const sameSnapshot=(close||pool[0]==='matches')&&old?.close===close&&sameScan(prior,data)&&
    Array.isArray(prior.items)&&Array.isArray(data.items)&&prior.items.length>data.items.length;
   return {id:pool[0],label:pool[1],private:pool[4]==='edit',close,data:sameSnapshot?retainMatchPages(data,prior):data};
  }));
  if(ctx.role!=='edit'||ctx.signal?.aborted||turn!==generation)return;
  remote=results.map((result,i)=>result.status==='fulfilled'?result.value:{id:pools[i][0],label:pools[i][1],private:pools[i][4]==='edit',
   stale:true,data:result.reason?.body||null,error:(result.reason?.message||'读取失败')+'；该来源暂不计入当前汇总'});
  busy=false;refreshButton.disabled=false;paint();
 }
 search.addEventListener('input',()=>{query=search.value.trim().toLowerCase();shown=24;lookupGeneration++;lookupStatus.textContent='';paint();});
 const view=h('div',{class:'fy-stack'},h('header',{class:'fy-view-heading'},h('h1',{},'选好的票，直接看'),h('p',{},'按代码合并各个股票池，保留每只候选的来源。')),indexes,simpleNavigation(ctx),h('nav',{class:'fy-inline','aria-label':'交易时段研究'},button('集合竞价',()=>ctx.navigate('opportunities','auction'),'quiet'),button('盘中新机会',()=>ctx.navigate('opportunities','intraday'),'quiet')),opportunityDirectory(ctx,'all'),h('div',{class:'fy-inline'},search,ctx.role==='edit'?lookup:null,field('研究等级',tierSelect),field('候选来源',sourceSelect),refreshButton),lookupStatus,status,output,closing,more,nextMatches,advancedPools(ctx),h('details',{class:'fy-details'},h('summary',{},'数据状态与覆盖范围'),diagnostics,shortlineCloseFacts(ctx)));
 tierSelect.addEventListener('change',()=>{tier=tierSelect.value;shown=24;paint();});
 sourceSelect.addEventListener('change',()=>{source=sourceSelect.value;shown=24;paint();});
 ctx.onDecisionCenter?.(paint);
 const refreshDecision=()=>ctx.role==='edit'&&ctx.loadDecisionCenter?.().catch(()=>paint());
 ctx.onState?.(()=>{paint();loadRemote();refreshDecision();});paint();loadRemote();refreshDecision();return view;
}
function relayStrategyReceipt(ctx,r,wanted){
 if(ctx.role!=='edit')return null;
 const s=r.strategy,scan=matchedCloseMarket(ctx.state);
 if(!s)return h('p',{class:'fy-note'},'尚未取得同批策略依据，以下仅为封板记录。');
 const pending=()=>h('p',{class:'fy-note'},'策略批次或逐股依据不符，请刷新后重新核对。');
 if(!scan||s.snapshotId!==scan.snapshotId||s.day!==r.day||s.historicalOnly!==true||
    [s.learnedAdjustment,s.canNotify,s.canTrade,s.decisionUsable].some(x=>x!==false)||
    !Number.isSafeInteger(s.knownAt)||s.knownAt<r.knownAt||s.knownAt>Date.now()||
    !Number.isFinite(s.floor)||s.high!==Math.max(...r.items.map(x=>x.level))||
    !Array.isArray(s.decisions)||s.decisions.length!==r.items.length)return pending();
 const names=new Map(r.items.map(row=>[row.code,row.name]));
 const ordered=[[],[]];
 for(const [i,x] of s.decisions.entries()){
  const original=r.items[i];
  if(!x||x.code!==original.code||x.level!==original.level||x.breakCount!==original.breakCount||
     !['unknown','excluded','capped','ranked'].includes(x.status)||!x.reason||
     x.history&&(!Number.isSafeInteger(x.history.receivedAt)||x.history.receivedAt>s.knownAt||x.history.bars<25||
       x.history.turnoverCheck&&(x.history.turnoverCheck.code!==x.code||x.history.turnoverCheck.tradeDate!==s.day||
         x.history.turnoverCheck.receivedAt>s.knownAt))||
     !Number.isFinite(x.amount)||x.amount<=0||!Number.isFinite(x.sealAmount)||x.sealAmount<0||
     !Number.isFinite(x.turnover)||x.turnover<0)return pending();
  if(x.status==='ranked'){
   if(!x.history||!Number.isFinite(x.score)||x.score<s.floor||x.score>100||x.level>3)return pending();
   ordered[x.level===1?0:1].push(x);
  }else if(x.rank!=null||x.status==='unknown'&&x.score!=null)return pending();
 }
 for(const rows of ordered){
  rows.sort((a,b)=>a.rank-b.rank);
  if(rows.some((x,i)=>x.rank!==i+1||i>0&&x.score>rows[i-1].score))return pending();
 }
 const scope=s.decisions.filter(x=>wanted?x.level===wanted:x.level>=2);
 const rows=scope.slice().sort((a,b)=>(a.rank??Infinity)-(b.rank??Infinity));
 const total=status=>scope.filter(x=>x.status===status).length;
 return h('section',{class:'fy-stack','data-relay-batch':s.snapshotId},
  h('h3',{},'原策略收盘复算 · '+r.day),
  h('p',{},'研究入榜 '+total('ranked')+' 只 · 排除 '+total('excluded')+' 只 · 名额外 '+total('capped')+' 只 · 未判定 '+total('unknown')+' 只'),
  h('p',{class:'fy-muted'},'排序门槛 '+s.floor+' 分 · 最高 '+s.high+' 板 · 依据截至 '+dateTime(s.knownAt)+' · '+s.snapshotId),
  h('p',{class:'fy-muted'},'仅复算原模型，未使用后续学习修正。排序分不代表成功率，缺少同口径主力资金时不计资金加分。'),
  rows.map(x=>h('div',{'data-relay-decision':x.code,'data-verdict':x.status},
   button(x.code+' '+names.get(x.code),e=>ctx.selectStock(x.code,null,e.currentTarget),'quiet'),
   h('span',{},' '+x.level+' 板 · '+({ranked:'研究榜第 '+x.rank+' 位',excluded:'排除',unknown:'未判定',capped:'名额外'})[x.status]+(Number.isFinite(x.score)?' · '+x.score+' 分':'')),
   h('p',{},x.reason),
   h('small',{class:'fy-muted'},x.sector+' · 东财换手 '+format(x.turnover)+'% · 封单 '+format(x.sealAmount/10000)+' 万元 · 开板 '+x.breakCount+' 次'+
     (x.level===3&&s.high<7?' · 最高不足 7 板，仅观察':'')+(x.history?' · '+x.history.source+' 日线 '+x.history.bars+' 根':'')),
   x.history?.turnoverCheck&&h('p',{class:'fy-muted'},'换手交叉核对 · 腾讯 '+x.history.turnoverCheck.quoteTurnover+'% · 同花顺 '+
    x.history.turnoverCheck.historyTurnover+'% · 新浪 '+x.history.turnoverCheck.sinaTurnover+'% · '+dateTime(x.history.turnoverCheck.receivedAt)))));

}
function relayClosePanel(ctx,key){
 const status=h('p',{class:'fy-muted',role:'status'}),result=h('div');
 const wanted=key==='relay-first'?1:key==='relay-second'?2:null;
 const title=wanted===1?'首板收盘记录':wanted===2?'二板收盘记录':'连板收盘记录';
 const read=button('核对'+title,async()=>{
  const day=closeSessionDay(ctx.state);
  if(!day||read.disabled)return;
  read.disabled=true;
  result.replaceChildren();
  status.textContent='正在核对同日封板与板位…';
  try{
   const data=await ctx.api(retainedReviewUrl(day,'relay'),{signal:ctx.signal});
   if(ctx.signal.aborted||closeSessionDay(ctx.state)!==day)return;
   const r=data.result,closeAt=Date.parse(day+'T15:00:00+08:00');
   const count=n=>Number.isSafeInteger(n)&&n>=0;
   if(!r||r.day!==day||r.source!=='eastmoney+tencent'||r.levelBasis!=='eastmoney-reported-consecutive-limits'||
      r.historicalOnly!==true||['canTrade','canNotify','decisionUsable','intradayTimeVerified','fullMarketVerified'].some(k=>r[k]!==false)||
      ![r.sealed,r.excludedBroken,r.unknownLevel].every(count)||
      ![r.poolReceivedAt,r.knownAt].every(n=>Number.isSafeInteger(n)&&n>=closeAt&&n<=Date.now())||r.poolReceivedAt>r.knownAt||
      !Array.isArray(r.counts)||!Array.isArray(r.items)||r.items.length+r.unknownLevel!==r.sealed||
      new Set(r.items.map(x=>x.code)).size!==r.items.length)throw Error('收盘接力回执无法核对');
   const levels=new Map();
   for(const x of r.items){
    if(!/^\d{6}$/.test(x.code)||x.kind!=='sealed'||!count(x.level)||x.level===0||
       !Number.isFinite(x.price)||x.price<=0||!Number.isFinite(x.pct)||
       !Number.isSafeInteger(x.quoteAt)||!Number.isSafeInteger(x.receivedAt)||
       x.quoteAt<closeAt||x.quoteAt>=closeAt+9*3600000||x.quoteAt>x.receivedAt||x.receivedAt>r.knownAt||
       x.breakCount!==null&&!count(x.breakCount))throw Error('收盘接力逐股记录无法核对');
    levels.set(x.level,(levels.get(x.level)||0)+1);
   }
   if(r.counts.length!==levels.size||r.counts.some((x,i)=>x.count!==levels.get(x.level)||i>0&&x.level<=r.counts[i-1].level))
    throw Error('板位汇总与原池记录不一致');
   const rows=r.items.filter(x=>wanted?x.level===wanted:x.level>=2);
   status.textContent=day+' · 东财封板 '+r.sealed+' 只 · 开板另列 '+r.excludedBroken+' 只 · 板位待核 '+r.unknownLevel+' 只';
   result.replaceChildren(
    h('p',{class:'fy-muted'},'东财原池板位 · 腾讯同股收盘价核对 · 原池接收 '+dateTime(r.poolReceivedAt)+'。仅供盘后复核。'),
    ...(ctx.role==='edit'?[relayStrategyReceipt(ctx,r,wanted)]:[]),
    rows.length?h('details',{class:'fy-details'},h('summary',{},'查看'+title+'（'+rows.length+' 只）'),rows.map(x=>
     h('p',{'data-relay-close-code':x.code,'data-relay-level':x.level},x.code+' '+x.name+' · '+x.level+' 板 · '+format(x.price)+' 元 · '+
      (x.industry||'行业待核')+' · '+(x.breakCount==null?'开板次数待核':x.breakCount?'东财报开板 '+x.breakCount+' 次，关注承接':'东财报开板 0 次')+
      ' · 腾讯 '+dateTime(x.quoteAt)))):h('p',{class:'fy-muted'},'本批原封板档未列出可核对的该板位记录。'));
  }catch(error){if(!ctx.signal.aborted&&closeSessionDay(ctx.state)===day)status.textContent=error.message;}
  finally{read.disabled=false;}
 },'quiet');
 const panel=h('section',{class:'fy-panel fy-stack','aria-label':title},h('h2',{},title),read,status,result);
 let day=null,batch=null;
 function sync(){
  const next=closeSessionDay(ctx.state);
  const current=matchedCloseMarket(ctx.state)?.snapshotId;
  if(current!==batch){batch=current;status.textContent='';result.replaceChildren();}
  panel.hidden=!next;
  if(day!==next){day=next;status.textContent='';result.replaceChildren();}
 }
 sync();
 ctx.onState?.(sync);
 return panel;
}

export function renderRelayCard(ctx,key) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 const pool=POOLS.find(pool=>pool[0]===key),output=h('div'),message=h('p',{class:'fy-note',role:'status'});
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:paint});
 function paint(){
  if(ctx.signal?.aborted)return;
  if(ctx.role!=='edit'){expiry.watch([]);output.replaceChildren(empty('此卡片需要管理者身份','账户授权保持原有权限。'));return;}
  const data=poolStateResult(pool,ctx.state||{}),day=reviewDate(data.snapshotDay);
  const target=closeSessionDay(ctx.state||{}),watch=target&&(!data.items.length||target!==day)?closingWatch(ctx.state):null;
  message.textContent=data.sourceDateUnknown?'封板池交易日待核验，暂不展示为正式候选。':data.items.length?[pool[1],data.items.length+' 只',day?'原始交易日 '+day:''].filter(Boolean).join(' · '):
   target?target+' · '+pool[1]+'尚无该日策略归档':pool[1]+'候选正在同步';
  const rows=data.items.length&&!watch?selectResearchPicks(ctx.state,{native:{items:data.items,snapshotDay:day},level:key==='relay-first'?1:2}).items:[];
  expiry.watch(quoteExpiries(rows,ctx.state));
  updateReadout(output,...(data.items.length&&!watch?[h('div',{class:'fy-stack'},rows.map(row=>detailedStockCard(row,ctx,true)))]:[]),
   ...(watch?[researchPickPanel(selectResearchPicks(ctx.state,{level:key==='relay-first'?1:2}),ctx)]:!data.items.length?[empty('等待'+pool[1]+'策略归档')]:[]));
 }
 const refreshButton=button('刷新'+pool[1],async()=>{
  refreshButton.disabled=true;
  try{
   if(ctx.role==='edit'&&!closeSessionDay(ctx.state||{})&&ctx.state?.trading!==false){
    const result=await ctx.api('/api/refresh',{method:'POST',body:{module:key==='relay-first'?'yier':'lianban'},signal:ctx.signal});
    if(result.errors?.length)throw Error(result.errors.join('；'));
    if(result.note)ctx.notify(result.note);
   }
   await ctx.refresh();paint();
  }catch(error){if(!ctx.signal?.aborted)ctx.notify(error.message,'error');}
  finally{refreshButton.disabled=false;}
 },'primary');
 const view=h('div',{class:'fy-stack'},h('header',{class:'fy-view-heading'},h('h1',{},pool[1])),simpleNavigation(ctx,key),refreshButton,message,output,relayClosePanel(ctx,key),advancedPools(ctx));
 ctx.onState?.(paint);paint();return view;
}
export function reviewDate(value) {
 const day=String(value||'').replace(/[-/]/g,'').slice(0,8);
 return /^\d{8}$/.test(day)?day.slice(0,4)+'-'+day.slice(4,6)+'-'+day.slice(6):null;
}
function closeSessionDayValue(state) {
 if(Object.hasOwn(state,'closeSession'))return state.closeSession?.day??null;
 if(state.trading!==false&&!state.isSnapshot&&!state.dashboard?.isSnapshot)return null;
 return state.marketRecovery?.referenceDay||state.snapshotDay||state.dashboard?.snapshotDay||null;
}
export function closeSessionDay(state={}) {
 return reviewDate(closeSessionDayValue(state));
}
// This watchlist is a public close observation. It never enters strategy scores,
// signal counts, the candidate union, or the execution state.
export function closingWatch(state={},now=Date.now()) {
 const day=closeSessionDay(state);
 if(!day||!(Date.parse(day+'T15:00:00+08:00')<=now))return null;
 const watch=state.marketRecovery?.closeWatch;
 if(watch?.day===day&&Number.isSafeInteger(watch.knownAt)&&watch.knownAt<=now&&watch.source&&watch.complete&&Array.isArray(watch.items))return watch;
 const meta=state.ztReviewPoolMeta;
 if(reviewDate(meta?.tradeDate)===day){
  const items=rowsFrom(state.ztReviewPool).filter(r=>!r.heldRecord&&r.currentSourceConfirmed!==false&&
   [r.tradeDate,r.sourceTradeDate].filter(Boolean).length&&[r.tradeDate,r.sourceTradeDate].every(d=>!d||reviewDate(d)===day))
   .map(r=>({...r,reasonRaw:r.reasonRaw||r.reason,level:r.limitUpCount??r.lb??r.level}));
  if(items.length)return {day,source:'V6 来源涨停池',scope:'同日逐股记录',items:unique(items)};
 }
 if(reviewDate(state.review?.date)===day){
  const items=rowsFrom(state.review).filter(r=>[r.tradeDate,r.sourceTradeDate].every(d=>!d||reviewDate(d)===day))
   .map(r=>({...r,level:r.limitUpCount}));
  if(items.length)return {day,source:'V6 收盘复盘',scope:'已分析明细',items:unique(items)};
 }
 return null;
}
// A read-only projection used by all native market views. Server state, account
// records, and strategy inputs stay separate from display-only closing evidence.
const closedViews=new WeakMap();
export function projectClosingWorkspace(state,now=Date.now()){
 if(!state||!closeSessionDay(state))return state;
 if(closedViews.has(state))return closedViews.get(state);
 const watch=closingWatch(state,now);
 if(!watch)return state;
 const day=watch.day,raw=reviewDate(state.review?.date)===day?state.review:null;
 const official=rowsFrom(raw).filter(r=>[r.tradeDate,r.sourceTradeDate].every(d=>!d||reviewDate(d)===day));
 const rawByCode=new Map(official.map(r=>[r.code,r]));
 const records=watch.items.map(r=>{
  const existing=rawByCode.get(r.code)||{};
  const prior=limitReasonEvidence(existing,existing.reasonRaw,day),fresh=limitReasonEvidence(r,r.reasonRaw||r.reason,day);
  const reason=prior&&/^同花顺|^ths$/.test(prior.reasonSource)?prior:fresh||prior;
  const metrics=Object.fromEntries(['price','sealAmount','turnover','mainInflow','amount','floatCap','breakCount'].filter(k=>Number.isFinite(r[k])).map(k=>[k,r[k]]));
  return {...r,...existing,...metrics,sector:existing.sector||r.sector,tradeDate:day,sourceTradeDate:day,
   aboveMa5:typeof r.aboveMa5==='boolean'?r.aboveMa5:existing.aboveMa5,
   breakHigh:typeof r.breakHigh==='boolean'?r.breakHigh:(existing.breakHigh??existing.brokeHighHold),
   limitUpCount:existing.limitUpCount??r.level,breakCount:existing.breakCount??r.breakCount,
   ...(reason?{reasonRaw:reason.reason,reason:reason.reason,reasonSource:reason.reasonSource,reasonDateStatus:'matched',reasonTradeDate:day}:{})};
 });
 const recordMap=new Map(records.map(r=>[r.code,r]));
 // A real report keeps its own population; the complete watch population is
 // used only when there is no same-day report with analysed rows.
 const items=official.length?official.map(r=>recordMap.get(r.code)||r):records;
 const review={...raw,date:day,items,displayOnly:!official.length,displaySource:watch.source,displayScope:watch.scope};
 const result={...state,review,closeWatch:watch,snapshotFieldDays:{...state.snapshotFieldDays}};
 const groups=summarizeReview(review).groups;
 if(!state.ztBySector?.length||reviewDate(state.snapshotFieldDays?.ztBySector||state.ztDay)!==day){
  result.ztBySector=groups.map(g=>({sector:g.name,count:g.count,stocks:g.items.map(r=>({code:r.code,name:r.name,lb:r.limitUpCount,firstSeal:r.firstSeal,amount:r.amount,floatCap:r.floatCap}))}));
  result.snapshotFieldDays.ztBySector=day;
 }
 if(!state.ztPool?.length||reviewDate(state.ztDay)!==day){
  result.ztPool=records.map(r=>({...r,lb:r.limitUpCount}));result.ztPoolFromCloseWatch=true;result.ztDay=day;result.snapshotFieldDays.ztPool=day;
 }
 if(!state.ztReviewPool?.length||reviewDate(state.ztReviewPoolMeta?.tradeDate)!==day){
  result.ztReviewPool=records.map(r=>({...r,source:watch.source,reason:r.reasonRaw,lb:r.limitUpCount}));
  result.ztReviewPoolMeta={tradeDate:day,status:'close-observation',scope:watch.scope,displaySource:watch.source};
 }
 closedViews.set(state,result);return result;
}
function watchBoard(code,board){return board==='all'||(board==='gem'?/^30/:/^(00|60)/).test(code);}
export function closingWatchPanel(watch,ctx,{level,board='all',query='',limit=12}={}) {
 if(!watch)return null;
 const list=watch.items.filter(r=>(!level||r.level===level)&&watchBoard(r.code,board)&&
  (!query||[r.code,r.name,r.sector].some(v=>String(v||'').toLowerCase().includes(query))));
 const title=level===1?'首板收盘观察':level===2?'二板收盘观察':'涨停收盘观察';
 const row=r=>{
  const proof=limitReasonEvidence(r,r.reasonRaw||r.reason,watch.day);
  return h('button',{type:'button',class:'fy-watch-row','data-code':r.code,onClick:e=>ctx.selectStock(r.code,{...r,poolDay:watch.day},e.currentTarget)},
   h('span',{},h('strong',{},r.name||r.code),h('small',{},r.code)),h('span',{},r.sector||''),h('b',{},Number.isInteger(r.level)&&r.level>0?r.level+' 板':'收盘涨停'),
   proof?h('small',{class:'fy-watch-reason'},'涨停原因 · '+proof.reason+' · '+reviewSupplier(proof.reasonSource)):null);
 };
 return h('section',{class:'fy-close-watch','aria-label':title},h('h3',{},title+' · '+list.length+' 只'),
  h('p',{class:'fy-muted'},[watch.day,watch.source,watch.scope].filter(Boolean).join(' · ')),
  list.slice(0,limit).map(row),list.length>limit?h('details',{class:'fy-details'},h('summary',{},'其余 '+(list.length-limit)+' 只'),list.slice(limit).map(row)):null);
}
export function publishedReasons(state,ctx,report){
 const day=reviewDate(report?.day||closeSessionDay(state)||state.review?.date||state.ztReviewPoolMeta?.tradeDate||state.ztDay);
 if(!day)return null;
 const reasons=new Map();
 const add=(code,name,reason,source)=>{
  if(!reason||!source||!/^\d{6}$/.test(code))return;
  const prior=reasons.get(code);
  if(!prior||/^同花顺|^ths$/.test(source))reasons.set(code,{code,name,reason,source:reviewSupplier(source)});
 };
 for(const row of dailyReviewEvidence(state).rows)if(row.reasonDay===day)add(row.code,row.name,row.reason,row.reasonSource);
 if(reviewDate(state.review?.date)===day)for(const row of rowsFrom(state.review)){
  const reason=limitReasonEvidence(row,row.reasonRaw,day);
  if(reason)add(row.code,row.name,reason.reason,reason.reasonSource);
 }
 const watch=closingWatch(state);
 if(watch?.day===day)for(const r of watch.items){
  const proof=limitReasonEvidence(r,r.reasonRaw||r.reason,day);
  if(proof)add(r.code,r.name,proof.reason,proof.reasonSource);
 }
 if(report?.day===day)for(const r of report.rows||[])add(r.code,r.name,r.reason,r.reasonSource);
 const brief=[report?.thsBrief,state.marketRecovery?.thsBrief].find(x=>x?.day===day&&x.knownAt<=Date.now());
 if(!reasons.size&&!brief)return null;
 const row=r=>h('div',{class:'fy-published-reason'},button((r.name||r.code)+' '+r.code,()=>ctx.selectStock(r.code,{...r,poolDay:day}),'quiet'),h('span',{},r.reason),h('small',{},r.source+' · '+day));
 const list=[...reasons.values()].sort((a,b)=>Number(b.source.startsWith('同花顺'))-Number(a.source.startsWith('同花顺'))||a.code.localeCompare(b.code));
 return h('section',{class:'fy-close-watch','aria-label':'逐股涨停原因'},h('h3',{},list.length?'涨停原因 · '+list.length+' 只':'同花顺每日复盘'),
  brief?h('article',{class:'fy-ths-daily'},h('strong',{},'同花顺每日复盘 · '+day),h('p',{},brief.summary),
   brief.themes?.length?h('p',{},'主流看点 · '+brief.themes.join('、')):null,safeLink(brief.url,'查看同花顺每日复盘')):null,
  list.slice(0,3).map(row),list.length>3?h('details',{class:'fy-details'},h('summary',{},'查看其余 '+(list.length-3)+' 只涨停原因'),list.slice(3).map(row)):null,
  list.some(r=>r.source.startsWith('同花顺'))?safeLink('https://data.10jqka.com.cn/limit_up/','同花顺涨停聚焦'):null,
  brief?.url?safeLink(brief.url,'同花顺收盘复盘原文'):null);
}
export const reviewBreakCount=n=>Number.isSafeInteger(n)&&n>=0?n:null;
// The native close report uses brokeHighHold; a recovered daily bar projects
// that same flag as breakHigh. Never infer a negative from an absent flag.
const highFlag=row=>row.breakHigh??row.brokeHighHold;
const fieldNames={level:'板次',sector:'题材归属',opened:'开板次数',ma:'均线标记',high:'前高标记'};
export function reviewCount(summary,key,count,unit=''){
 const known=summary.observed[key],total=summary.rows.length;
 const note=known?'已核 '+known+'/'+total:total?'缺'+fieldNames[key]:'暂无明细';
 return {value:known?String(count):'缺项',note,
  text:known?count+unit+(known<total?'（'+note+'）':''):note};
}
export function summarizeReview(review) {
 const rows=unique(rowsFrom(review)),sectors=new Map(),ladder=new Map();
 let unknownLevel=0;
 for(const row of rows){
  const level=row.limitUpCount;
  if(Number.isInteger(level)&&level>0){if(!ladder.has(level))ladder.set(level,[]);ladder.get(level).push(row);}else unknownLevel++;
  const name=typeof row.sector==='string'&&row.sector.trim()?row.sector.trim():null;
  if(name){if(!sectors.has(name))sectors.set(name,[]);sectors.get(name).push(row);}
 }
 const groups=[...sectors].map(([name,items])=>({name,items,count:items.length,highest:Math.max(0,...items.map(row=>Number.isInteger(row.limitUpCount)?row.limitUpCount:0))})).sort((a,b)=>b.count-a.count||b.highest-a.highest||a.name.localeCompare(b.name,'zh-CN'));
 const withBreaks=rows.filter(row=>reviewBreakCount(row.breakCount)!==null);
 const opened=withBreaks.filter(row=>row.breakCount>0);
 const withHigh=rows.filter(row=>typeof highFlag(row)==='boolean');
 const belowMa=rows.filter(row=>row.aboveMa5===false),missingHistory=rows.filter(row=>typeof row.aboveMa5!=='boolean');
 const seals=rows.filter(row=>typeof row.sealAmount==='number'&&Number.isFinite(row.sealAmount)&&row.sealAmount>0).sort((a,b)=>b.sealAmount-a.sealAmount);
 const observed={level:rows.length-unknownLevel,sector:groups.reduce((n,g)=>n+g.count,0),
  opened:withBreaks.length,ma:rows.length-missingHistory.length,high:withHigh.length};
 return {rows,groups,observed,newHigh:withHigh.filter(highFlag),ladder:[...ladder].sort((a,b)=>b[0]-a[0]),unknownLevel,opened,belowMa,missingHistory,seals,
  first:ladder.get(1)?.length||0,continued:rows.length-(ladder.get(1)?.length||0)-unknownLevel,
  highest:ladder.size?Math.max(...ladder.keys()):null,reported:typeof review?.ztN==='number'&&Number.isFinite(review.ztN)?review.ztN:null};
}
export function reviewCoverage(review) {
 const rows=unique(rowsFrom(review)),members=Array.isArray(review?.poolMembers)?unique(review.poolMembers):null;
 const codes=new Set(rows.map(row=>row.code)),day=reviewDate(review?.date);
 const batches=(Array.isArray(review?.poolEvidence)?review.poolEvidence:[]).filter(e=>e&&e.source==='em'&&reviewDate(e.tradeDate)===day&&day&&Number.isSafeInteger(e.reportedCount)&&e.reportedCount>=0&&Number.isSafeInteger(e.returnedCount)&&e.returnedCount>=0&&Number.isSafeInteger(e.uniqueCount)&&e.uniqueCount>=0);
 const source=batches.length===1?batches[0]:null;
 return {source,analyzed:rows.length,missing:members?members.filter(row=>!codes.has(row.code)):null,
  supplements:members?members.filter(row=>row.src==='derive'):[],
  sourceIncomplete:source?source.reportedCount!==source.uniqueCount||source.returnedCount!==source.uniqueCount:null};
}
export function renderDailyReview(ctx) {
 if(ctx?.role!=='edit')return note('请先验证本人身份。');
 let updateSource;
 const sourceContext={get state(){return ctx.state;},signal:ctx.signal,selectStock:(...args)=>ctx.selectStock(...args),onState:fn=>{updateSource=fn;}};
 const output=h('div',{class:'fy-stack'}),sourcePool=renderSourceReviewPool(sourceContext,stockCard);
 const openRow=row=>button((row.name||row.code)+' '+row.code,()=>ctx.selectStock(row.code,row),'quiet');
 const metric=(label,value)=>h('div',{class:'fy-kpi'},h('span',{},label),h('strong',{},value));
 function paint(){
  if(ctx.signal?.aborted||output.contains(document.activeElement))return;
  const state=ctx.state||{},review=state.review,day=reviewDate(review?.date),today=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Shanghai'}).format(new Date());
  const summary=summarizeReview(review),coverage=reviewCoverage(review),current=day===today,marketDay=reviewDate(state.dashboard?.snapshotDay||state.snapshotFieldDays?.dashboard||state.snapshotDay);
  if(!review){output.replaceChildren(empty('今日复盘尚未生成','等待服务端收盘行情与复盘任务，刷新只读取实际结果。'),sourcePool);return;}
  const dateNote=current?'原始交易日 '+day+' · 生成于 '+(review.time||'时间待核验'):day?'今天的报告尚未返回，下面保留 '+day+' 的原报告。':'报告缺少原始日期，不能标记为今日复盘。';
  const countText=(key,n)=>reviewCount(summary,key,n,' 只').text;
  const summaryPanel=section(current?'今日复盘':day?'最近复盘 · '+day:'日期待核验的复盘',dateNote,
   h('div',{class:'fy-grid two'},metric('复盘股票',summary.rows.length+' 只'),metric('首板',countText('level',summary.first)),metric('连板',countText('level',summary.continued)),metric('最高连板',summary.highest==null?'未知':summary.highest+' 板')),
   h('p',{},summary.groups.length?'本次涨停样本最集中的板块是'+summary.groups[0].name+'，共 '+summary.groups[0].count+' 只；'+(summary.highest?'最高高度为 '+summary.highest+' 板。':'连板高度待核验。'):'板块证据不足，暂不判断主线。'),
   h('p',{class:'fy-muted'},'统计范围仅为这份复盘返回的股票，不代表全市场。'+(summary.reported!=null&&summary.reported!==summary.rows.length?'报告记录的输入数量 '+summary.reported+' 与明细 '+summary.rows.length+' 不一致，覆盖范围待核验。':'')+(summary.unknownLevel?'其中 '+summary.unknownLevel+' 只缺少有效连板高度。':'')),
   review.head&&h('details',{class:'fy-details'},h('summary',{},'原始收盘摘要'),h('p',{},review.head)));
  const coveragePanel=section('涨停数量核对','数据源总数、接收明细和分析数量分别保留',
   h('p',{},coverage.source?'东财池统计 '+coverage.source.reportedCount+' 只 · 实收 '+coverage.source.returnedCount+' 条 · 有效代码 '+coverage.source.uniqueCount+' 只 · 本报告 '+coverage.analyzed+' 只':'本报告 '+coverage.analyzed+' 只；未保存可核验的源端总数，不能认定已覆盖全部涨停。'),
   coverage.sourceIncomplete&&note('源端总数与实收明细不一致，覆盖范围待核验；不按现有明细数量代替总数。'),
   coverage.missing===null?note('原报告未保存输入股票名单，暂不能定位未分析股票。'):coverage.missing.length?h('div',{},note('同批涨停池中有 '+coverage.missing.length+' 只未进入本报告：'),h('div',{class:'fy-inline'},coverage.missing.map(openRow))):h('p',{class:'fy-muted'},'本报告已覆盖保存的输入股票名单；不代表源端全市场覆盖已验证。'),
   coverage.supplements.length>0&&h('div',{},h('p',{},'另有快照推导补充 '+coverage.supplements.length+' 只，与东财原始池分开核对：'),h('div',{class:'fy-inline'},coverage.supplements.map(openRow))));
  const market=section('市场概况','市场快照与复盘日期分别核对',marketDay===day&&day?ticker(state):note('市场快照日期 '+(marketDay||'未知')+'，与本次复盘未确认一致，暂不合并为今日市场结论。'),
   marketDay===day&&day&&h('p',{},state.dashboard?.mood?.note||'尚无可用的市场情绪摘要。'));
  const sectors=section('强势主线','按复盘股票的主板块分组；集中度不等于次日表现',summary.groups.length?h('div',{class:'fy-grid two'},summary.groups.slice(0,6).map(group=>h('article',{class:'fy-item'},h('h3',{},group.name),h('p',{},group.count+' 只 · 最高 '+(group.highest||'未知')+' 板'),h('div',{class:'fy-inline'},group.items.slice(0,3).map(openRow)),h('p',{class:'fy-muted'},'来源：'+(review.themeSrc||'来源待核验'))))):empty('缺少板块归属','不能从股票名称推测题材。'));
  const ladder=section('连板梯队','直接查看各高度股票',summary.ladder.length?h('div',{class:'fy-grid two'},summary.ladder.map(([level,rows])=>h('article',{class:'fy-item'},h('h3',{},level===1?'首板':level+' 板'),h('p',{},rows.length+' 只'),h('div',{class:'fy-inline'},rows.slice(0,8).map(openRow)),rows.length>8&&h('small',{},'其余股票见下方完整清单')))):empty('连板数据不足'));
  const seals=section('封单与开板情况','仅分析本次涨停样本，不把涨停股中的开板记录当作全市场炸板率',
   h('p',{},'接口记录有盘中开板的涨停股：'+countText('opened',summary.opened.length)+'。未提供完整炸板池，无法计算全市场封板率、炸板率和晋级成功率。'),
   summary.seals.length?table([{label:'股票',value:openRow},{label:'封单额',value:row=>money(row.sealAmount)},{label:'接口记录开板次数',value:row=>reviewBreakCount(row.breakCount)!==null?format(row.breakCount,0):'未知'}],summary.seals.slice(0,5)):empty('没有可核验的封单金额'));
  const risks=section('风险线索','逐条对应现有记录，不把缺失当作零风险',
   h('p',{},'有开板记录 '+countText('opened',summary.opened.length)+'；接口标记未站上 MA5 '+countText('ma',summary.belowMa.length)+'；MA5 状态缺失 '+summary.missingHistory.length+' 只。'),
   h('div',{class:'fy-inline'},unique([...summary.opened,...summary.belowMa]).slice(0,6).map(openRow)),
   note('现有复盘未提供完整资金原始时间、逐条新闻因果证据及失败样本；暂不据此推断资金持续流入或次日上涨概率。'));
  const plans=section('下一交易日观察重点','只采用与本次复盘同日的接力候选；候选不等于买入指令',
   h('div',{class:'fy-grid two'},['relay-first','relay-second'].map(key=>{
    const pool=POOLS.find(item=>item[0]===key),data=poolStateResult(pool,state),sameDay=day&&reviewDate(data.snapshotDay)===day;
    return h('article',{class:'fy-item'},h('h3',{},pool[1]),ctx.role!=='edit'?note('此候选池需要管理者身份'):sameDay&&data.items.length?h('div',{class:'fy-stack'},data.items.slice(0,3).map(row=>h('div',{},openRow(row),h('p',{},reasons(row).join('；')||'未返回选择依据，暂不作判断。')))):note('暂无与本次复盘同日的候选'+(data.snapshotDay?'；最近结果日期 '+dayLabel(data.snapshotDay):'')),button('查看'+pool[1],()=>ctx.navigate('opportunities',key)));
   })),h('p',{class:'fy-muted'},'竞价、成交量和板块延续需在下一交易日由新数据确认；条件未确认前保持观察。'));
  const records=section('完整复盘清单','点击股票查看原始依据与走势',summary.rows.length?renderEvidence(summary.rows.map(row=>({...row,poolDay:day})),ctx):empty('尚无复盘股票明细',review.note||'源数据未就绪或尚未生成明细，不能认定为今日无涨停。'));
  output.replaceChildren(summaryPanel,coveragePanel,sourcePool,market,sectors,section('涨停板 · 板块分类','龙头 / 龙二 / 中军 / 跟风沿用服务端分类；题材强势可包含未涨停股。每板最多返回 10 只，涨停总数与展示数口径不同。',sectorRoleCards(state,day,ctx)),ladder,seals,risks,plans,section('次日计划 · 条件与风险','保留原计划的依据、确认条件与失效条件',nextPlanCards(state,day,ctx)),records,h('details',{class:'fy-details'},h('summary',{},'原始报告与覆盖证据'),renderEvidence(review,ctx)));
 }
 const refreshButton=button('刷新复盘',async()=>{refreshButton.disabled=true;try{await ctx.refresh();paint();}finally{refreshButton.disabled=false;}},'primary');
 const view=h('div',{class:'fy-stack'},h('header',{class:'fy-view-heading'},h('h1',{},'今日复盘')),simpleNavigation(ctx,'review'),refreshButton,limitPoolCloseReceipt(ctx),output,
  h('details',{class:'fy-details'},h('summary',{},'更多记录'),button('人工交易执行记录',()=>ctx.navigate('assets','closure')),button('历史学习',()=>ctx.navigate('lab','learning'))));
 ctx.onState?.(()=>{updateSource?.();paint();});paint();return view;
}

const aggregate=aggregateCandles;

const quoteCheckStatuses={'sources-agree-unverified':'可比报价在原设容差内','partial-source-agreement-unverified':'部分报价在原设容差内，有来源分歧',
 'source-price-or-time-conflict':'来源价格或时点有冲突','ambiguous-price-groups':'来源结果存在多组分歧',
 'insufficient-comparable-sources':'可比来源不足','duplicate-upstream-evidence':'来源上游重复',
 'cached-evidence-expired':'原报价已过期','clock-invalid':'核对时钟异常','session-closed':'非连续竞价时段，未联网核对','rate-limited':'核对请求较密，请稍后再试',unavailable:'暂时无法核对'};
const providerNames={tencent:'腾讯行情',eastmoney:'东方财富',sina:'新浪财经',ifind:'同花顺 iFinD'};
const ifindReasons={'credentials-required':'待配置官方接口凭据','invalid-credential-format':'凭据格式无效','free-entitlement-or-budget-unconfirmed':'免费授权尚未确认','free-budget-unavailable':'免费额度不足或未核实','trading-calendar-unavailable':'交易日历未知','outside-research-trading-calendar':'非研究交易日','outside-weekday-session':'非连续竞价时段','provider-request-blocked':'请求受限','provider-or-contract-failure':'接口或数据校验未通过','replica-disabled':'只读副本不采集','quote-expired':'原报价已过期'};
// A settled comparison can still expire while its drawer is open. Never
// restamp a quote at render time or recalculate a smaller consensus here.
function comparisonDeadline(report){
 const rows=Array.isArray(report?.sourceStatuses)?report.sourceStatuses:[];
 const votes=rows.filter(row=>row?.inConsensus===true);
 if(!votes.length&&!['sources-agree-unverified','partial-source-agreement-unverified'].includes(report?.status))return null;
 const checked=Date.parse(report?.checkedAt);
 if(votes.length<2||!Number.isSafeInteger(checked)||checked>Date.now()||
    votes.some(row=>!Number.isSafeInteger(row.quoteAt)||row.quoteAt<=0||row.quoteAt>checked))return 0;
 return Math.min(...votes.map(row=>row.quoteAt))+15001;
}
// Only describe pairs present in the original comparison. A price
// difference under the configured tolerance may still be several ticks.
export function quoteComparisonLines(report){
 if(!Array.isArray(report?.pricePairs)||!Array.isArray(report.sourceStatuses))return null;
 const votes=report.sourceStatuses.filter(v=>v?.publisherCandidate===true&&v.status==='eligible-for-comparison');
 if(votes.length>8||report.pricePairs.length!==votes.length*(votes.length-1)/2||
    new Set(votes.map(r=>r.provider)).size!==votes.length||votes.some(r=>!Object.hasOwn(providerNames,r.provider)||
      !r.upstreamGroup||!Number.isSafeInteger(r.quoteAt)||r.quoteAt<=0||r.withdrawn||r.revoked||r.conflict))return null;
 const fen=n=>{const f=Math.round(n*100);return Number.isSafeInteger(f)&&f>0&&f/100===n?f:null;};
 const gap=(a,b)=>fen(a)==null||fen(b)==null?null:Math.abs(fen(a)-fen(b));
 const lines=[],unit=d=>d==null?'精度待核验':d+' 分';
 let shared=false;
 for(const [i,a] of votes.entries())for(const b of votes.slice(i+1)){
  const p=report.pricePairs[lines.length];
  const common=[a.provider,a.upstreamGroup].some(k=>[b.provider,b.upstreamGroup].includes(k));
  if(!Array.isArray(p?.providers)||p.providers.length!==2||p.providers[0]!==a.provider||p.providers[1]!==b.provider||
     p.timeGapMs!==Math.abs(a.quoteAt-b.quoteAt)||p.sameSecond!==(Math.floor(a.quoteAt/1000)===Math.floor(b.quoteAt/1000))||
     p.sharedUpstream!==common||p.priceGapFen!==gap(a.observedPrice,b.observedPrice)||
     p.previousCloseGapFen!==gap(a.observedPreviousClose,b.observedPreviousClose))return null;
  shared||=common;
  lines.push(providerNames[a.provider]+' / '+providerNames[b.provider]+' · '+(common?'同一上游 · ':'')+
    (p.sameSecond?'同秒':'不同秒')+'，相隔 '+p.timeGapMs+' 毫秒 · 现价差 '+unit(p.priceGapFen)+' · 前收差 '+unit(p.previousCloseGapFen));
 }
 if(shared&&(report.status!=='duplicate-upstream-evidence'||votes.some(r=>r.inConsensus)))return null;
 return lines;
}
export function quoteCrossCheckPanel(ctx,readCode,signal=ctx.signal,codeInput=null) {
 const output=h('div',{class:'fy-stack','aria-live':'polite'});
 let generation=0;
 const reset=()=>{generation++;expiry.watch([]);output.replaceChildren();};
 function paintAge(){
  if(!output.isConnected){expiry.stop();return;}
  const slots=Array.from(output.querySelectorAll('[data-comparison-until]'));
  const dates=slots.map(slot=>Number(slot.dataset.comparisonUntil));
  expiry.watch(dates);
  for(const [index,slot] of slots.entries()){
   if(Date.now()>=dates[index]){
    slot.textContent=slot.dataset.scope+'原报价已过期或时点无效，仅保留核对时的历史记录';
    slot.removeAttribute('data-comparison-until');
   }
  }
 }
 function age(report,scope){
  const end=comparisonDeadline(report);
  return end===null?[]:[h('small',{'data-comparison-until':end,'data-scope':scope},scope+'仅供本次核对，不作为交易许可')];
 }
 const expiry=createExpiryRepaint({signal,repaint:paintAge});
 codeInput?.addEventListener('input',reset,{signal});
 const run=button('核对报价',async()=>{
  reset();
  const turn=generation,code=readCode();
  if(!/^(?:60|68|00|30)\d{4}$/.test(code||'')){output.replaceChildren(note('请输入支持核对的沪深 A 股六位代码'));return;}
  run.disabled=true;output.replaceChildren(note('正在读取 '+code+' 的公开来源…'));
  try{
   const result=await ctx.api('/api/quote-cross-check?'+new URLSearchParams({code}),{method:'POST',signal});
   if(turn!==generation||signal?.aborted||!output.isConnected)return;
   if(readCode()!==code){output.replaceChildren();return;}
   if(result.code!==code)throw Error('返回股票与所选代码不一致');
   const sources=Array.isArray(result.sourceStatuses)?result.sourceStatuses:[];
   const extra=result.ifindResearch?.sourceStatuses?.find(row=>row.provider==='ifind');
   const probe=result.ifindProbe,pairs=quoteComparisonLines(result);
   if(!pairs&&['sources-agree-unverified','partial-source-agreement-unverified'].includes(result.status))
    throw Error('原始报价差异与来源回执待核对，暂停显示一致结论。');
   output.replaceChildren(...age(result,'公开来源 · '),...age(result.ifindResearch,'补充研究 · '),note(code+' · '+(quoteCheckStatuses[result.status]||'结果待核验')+' · '+dateTime(result.checkedAt)),
    ...(pairs?.length?[note('上游独立性未经认证，价差仅供核对。'),...pairs.map(line=>note(line))]:[]),
    ...(probe?[note('同花顺 iFinD · '+(ifindReasons[probe.reason]||(extra?(quoteCheckStatuses[result.ifindResearch.status]||'结果待核验'):'待核实'))+(extra?'（补充研究核对）':''))]:[]),
    ...(extra?[h('div',{class:'fy-item'},h('strong',{},'同花顺 iFinD'),h('p',{},format(extra.observedPrice)+' 元 · 前收 '+format(extra.observedPreviousClose)+' 元'),h('small',{class:'fy-muted'},dateTime(extra.quoteAt)+' · '+(extra.inConsensus?'核对时参与补充研究核对':extra.status==='dated-snapshot'?'历史报价':'时效或一致性待核验')))]:[]),
    ...sources.map(source=>h('div',{class:'fy-item'},h('strong',{},providerNames[source.provider]||source.provider),
     h('p',{},format(source.observedPrice)+' 元 · 前收 '+format(source.observedPreviousClose)+' 元'),
     h('small',{class:'fy-muted'},dateTime(source.quoteAt)+' · '+(source.inConsensus?'核对时参与一致结论':source.status==='dated-snapshot'?'历史、停牌或时点不可比':source.status==='eligible-for-comparison'?'未形成一致结论':'来源不可用或校验未通过')))));
   paintAge();
  }catch(error){if(turn===generation&&!signal?.aborted&&output.isConnected)output.replaceChildren(note(error.message));}
  finally{run.disabled=false;}
 },'primary');
 return section('多源报价核对','对照同股、同交易日、相近时点的最新价和前收盘价。',ctx.role==='edit'?run:note('请先验证本人身份。'),output);
}

export function createStockDrawer(ctx) {
 let chartInspectionDate=null;
 const dailyReceipts=new Map();
 let rebuiltTail=false,precedingHistory=null,historyVolumeUnit='',historySource='',historyBasis='',historyReceivedAt=null,historyTimeIssue='',controller=null,code='',row=null,boundEvidence=false,displayedQuoteAt=null,displayedObservation=null,quotePrefix='',marketQuoteAtOpen=null,period='day',tab='chart',daily=[],generation=0,previousFocus=null,historyLoading=false,loadQueued=false;
 let leadershipKey='',verifyingLeadership=false,historyPending=false,minutesPending=false,minutesError='',offlineTheme='',archived=new Map(),livePoints=new Map(),themes=[],chartDay='';
 let study=null,studyRequest=null,minuteData=null,minuteUntil=0,minuteRequest=0,historyError='',historyIdentity='',historyMore=false,historyPage=null;
 const minuteSlot=h('div',{class:'fy-minute-slot'});
 let periodControls;
 const overview=h('section',{class:'fy-drawer-summary','aria-label':'个股概况'});
 let dailyFacts=null,basisReview=null;
 const stockRisk=createRiskSummary(ctx,{title:'个股风险与执行约束',autoload:false});stockRisk.hidden=true;
 const decisionLinks=linkedDecisionPanel(ctx,{compact:true,when:selected=>selected.code===code&&selected.day===chartDay&&!row?.historicalStrategyArchive&&!!row?.decisionPlan});
 const decisionRadar=createDrawerRadar(ctx,()=>({code,day:chartDay}));
 const decisionRadarWrap=h('div',{class:'fy-nine-axis-research','data-nine-axis-entry':''},
  h('h3',{},'九项候选评分入口'),h('p',{class:'fy-muted','data-nine-axis-research':''},NINE_AXIS_RESEARCH_NOTE),decisionRadar);
 let maVisible=true,maObserver=null;
 function paintSummary({localOnly=false}={}){
  const state=ctx.state||{},now=Date.now(),historical=row?.historicalClose;
  const fact=!row?.historicalStrategyArchive&&state.dabanke?.day===chartDay&&state.dabanke.knownAt<=now?state.dabanke.facts?.[code]:null;
  const tags=[...new Set([...(historical?[]:[offlineTheme]),...(Array.isArray(row?.themes)?row.themes:[]),...themes,...(fact?.themes||[])].filter(x=>typeof x==='string'&&x.trim()))];
  const cutoff=historical?Math.min(now,Date.parse(chartDay+'T23:59:59+08:00')):now;
  const issuer=historical?[]:row?.issuerEvidence?.events||[];
  const events=[...issuer,...(historical?[]:newsRows(state)).filter(e=>e.codes?.includes(code)&&/公告|巨潮/.test(e.source||''))]
   .filter(e=>{const t=typeof e.publishedAt==='number'?e.publishedAt:Date.parse(e.publishedAt);return t>0&&t<=cutoff&&e.title&&e.url;})
   .sort((a,b)=>new Date(b.publishedAt)-new Date(a.publishedAt));
  const uniqueEvents=[...new Map(events.map(e=>[e.url,e])).values()].slice(0,3);
  const why=[row?.selectionWhy,...pickReasons(row||{}),row?.reasonRaw,row?.reason,fact?.logic].find(x=>typeof x==='string'&&x.trim());
  const conclusion=historical?null:ctx.decisionPayload?.conclusions?.[code]||row?.conclusion;
  const formal=historical?null:readDecisionBoard(ctx.decisionPayload,{now}).cards.find(card=>card.code===code&&card.day===chartDay&&card.decisionId===row?.decisionPlan?.decisionId);
  const risk=[row?.selectionRisk,...(Array.isArray(fact?.risks)?fact.risks:[])].filter(x=>typeof x==='string'&&x.trim());
  const invalidation=formal?'原计划止损 '+format(formal.plan.stop)+' 元；报价及决策时效到期或原风控不再通过，须重新核验。':'未取得同股同日有效决策计划，不能确认当前失效价位；历史记录不用于当前执行。';
  const support=pickReasons(row||{}).slice(0,3).join('；');
  const readings=[why&&h('p',{},h('strong',{},'研究原因'),why),support&&support!==why&&h('p',{},h('strong',{},'已列明支持依据'),support),
   risk.length&&h('p',{class:'fy-note'},h('strong',{},'风险与反向观察'),risk.join('；')),formal&&h('p',{},h('strong',{},'判断失效条件'),invalidation)].filter(Boolean);
  const facts=dailyFacts?.code===code&&dailyFacts.date<=chartDay?dailyFacts:null;
  const basis={unadjusted:'未复权',qfq:'前复权',hfq:'后复权'}[facts?.priceBasis]||'复权口径未提供';
  updateReadout(overview,
   facts&&h('section',{class:'fy-stock-daily-facts','data-stock-facts':code,'aria-label':'日线行情事实'},
    h('header',{},h('strong',{},facts.date+' 日线'),h('small',{},reviewSupplier(facts.source==='tx'?'tencent':facts.source)+' · '+basis)),
    h('dl',{},facts.fields.map(field=>h('div',{},h('dt',{},field.label),h('dd',{},field.key==='amount'?money(field.value):field.key==='volume'?format(field.value,0)+' '+field.unit:format(field.value)+' '+field.unit))))),
   historical?h('p',{class:'fy-note'},'历史价格/原记录展示；当时可知的证据请进入联动回放，不用于当前执行。'):conclusionBar({...row,conclusion},{day:chartDay,now}),
   readings.length&&h('div',{class:'fy-stock-reading'},...readings),
   (tags.length||row?.sector)&&h('p',{class:'fy-muted'},tags.length?'所属题材 · '+tags.join(' / '):'所属行业或板块 · '+row.sector),
   h('details',{class:'fy-details fy-stock-data-status'},h('summary',{},'资料状态 · '+(!risk.length?'本记录无风险明细':!why?'暂无研究依据':'查看来源')),
    !risk.length&&h('p',{},'当前个股记录未附风险明细，不能据此认定无风险。'),!facts&&h('p',{},historyPending?'历史行情读取中':'尚无本次可展示的完整收盘日线'),
    h('p',{},'公告匹配 '+uniqueEvents.length+' 条；策略结论、行情及研究记录分别核对。')),
   h('details',{class:'fy-details',id:'fy-stock-notices-'+code},h('summary',{},'近期公告 · '+uniqueEvents.length+' 条'),
    uniqueEvents.length?uniqueEvents.map(e=>h('p',{},safeLink(e.url,e.title),' · '+dateTime(e.publishedAt))):h('p',{},'本次公告源中没有该股的匹配记录。')));
  if(!localOnly){
   decisionLinks.refresh();
   decisionRadarWrap.hidden=row?.historicalStrategyArchive===true;
   decisionRadar.hidden=decisionRadarWrap.hidden;
   if(!decisionRadar.hidden)decisionRadar.refresh();
  }
  armExpiry();
 }
 function archivedEvents(){
  const radar=ctx.state?.opportunityRadar,record=radar?.items?.find(r=>r.code===code);
  if(!record||radar.day!==chartDay||row?.historicalClose)return [];
  const labels={observed:'条件确认',waiting:'条件观察',invalid:'机会失效',conflict:'证据冲突',unknown:'条件待核验'};
  const transitions={near:'临界条件',confirmed:'条件确认',strengthened:'信号增强',weakened:'信号减弱',risk:'风险触发',invalidated:'机会失效'};
  const history=(record.history||[]).flatMap(e=>(Array.isArray(e.eventTypes)?e.eventTypes.map(t=>transitions[t]):[labels[e.kind]]).map(label=>({at:e.at,price:e.price,label})));
  return [{at:record.firstDiscoveredAt,price:record.firstPrice,label:'首次发现'},...history,
   ...(record.notifications||[]).map(n=>({at:n.at,label:n.status}))].filter(e=>e.label&&Number.isSafeInteger(e.at)&&e.at>0&&e.at<=Date.now()&&new Date(e.at+28800000).toISOString().slice(0,10)===chartDay)
   .map(e=>({...e,day:chartDay}));
 }
 function researchTimeline(){return projectStockRadarTimeline({radar:ctx.state?.opportunityRadar,selected:row,code,day:chartDay,canEdit:ctx.role==='edit'&&ctx.canEdit===true});}
 function intraday(){
  const native=minuteData?.sessionMode==='intraday'?minuteReadout(minuteData,{code,day:chartDay,period:'line'}):null;
  if(native?.points.length)return section('分时走势',native.basis,
   priceLine(native.points,'原始分时价格',{timeLabel:p=>p.minute,events:archivedEvents(),maxGapMinutes:native.step}),
   h('small',{class:'fy-muted'},native.message+' · 缺失分钟及午休不连线'));
  const groups=[...livePoints.values(),archived].filter(x=>x.size).sort((a,b)=>b.size-a.size);
  const points=groups.length?[...groups[0].values()].sort((a,b)=>a.at-b.at):[];
  return section('分时走势',chartDay||'',points.length?priceLine(points,'原始分时价格',{timeLabel:p=>p.minute,events:archivedEvents(),maxGapMinutes:points[0].source.endsWith(' / 5m')?5:1}):h('p',{class:'fy-muted'},minutesPending?'分时记录加载中…':minutesError||'该交易日尚无可核实的分时记录。'),
   points.length?h('small',{class:'fy-muted'},points[0].source+' · '+points.length+' 个实际观测时点 · 缺失分钟及午休不连线'+(minutesError?' · '+minutesError:'')):null);
 }
 const overlay=h('div',{class:'fy-drawer-backdrop',hidden:true}),drawer=h('aside',{class:'fy-stock-drawer',role:'dialog','aria-modal':'true','aria-label':'股票研究面板',hidden:true,tabindex:'-1'}),title=h('h2',{class:'fy-drawer-title'}),quote=h('div',{class:'fy-drawer-quote'}),body=h('div',{class:'fy-drawer-body'}),meta=h('p',{class:'fy-quote-time'});
 const expiry=createExpiryRepaint({signal:ctx.signal,repaint:()=>{if(drawer.hidden)return;refreshQuoteLabel();paintSummary({localOnly:true});}});
 function armExpiry(){
  const conclusion=ctx.decisionPayload?.conclusions?.[code]||row?.conclusion,now=Date.now();
  const peer=independentQuote(ctx.state,code);
  const dates=[...(row?.historicalClose?[]:[displayedQuoteAt,conclusion?.asOf]),peer?.quoteAt]
   .filter(at=>Number.isSafeInteger(at)&&at>0&&at<=now).map(at=>at+15001);
  if(peer?.validUntil!==undefined||peer?.expiresAt!==undefined){
   const due=cardQuoteExpiry(peer);
   if(due>now)dates.push(due);
  }
  // A historical record is immutable. Only its independent live peer expires.
  if(!row?.historicalClose&&focusComparisons.has(row))
   dates.push(...quoteExpiries([focusComparisons.get(row)],ctx.state,now));
  expiry.watch(dates);
 }
 function refreshQuoteLabel(){
  if(focusComparisons.has(row)){
   quote.hidden=false;meta.hidden=false;
   updateReadout(quote,stockPriceReadout(focusComparisons.get(row),ctx));
   meta.textContent='仅核对原记录价格，未引用原入选理由。';
   armExpiry();
  }else if(displayedObservation&&!meta.hidden)meta.textContent=quotePrefix+quoteLabel(displayedObservation);
 }
 const batchPrice=h('small',{class:'fy-quote-time',hidden:true});
 const conflictProof=h('details',{class:'fy-details',hidden:true,'data-stock-conflict':true});
 const shortline=h('section',{class:'fy-drawer-shortline',hidden:true,'aria-live':'polite','aria-label':'短线校验'});
 let newsExpiry;
 const sectorChip=h('div',{class:'fy-stock-role-summary',hidden:true});
 const close=()=>{
  clearTimeout(newsExpiry);
  expiry.watch([]);
  shortline.replaceChildren();shortline.hidden=true;
  batchPrice.hidden=true;batchPrice.textContent='';batchPrice.removeAttribute('data-batch-code');
  generation++;controller?.abort();stockRisk.clear();drawer.hidden=true;overlay.hidden=true;document.body.classList.remove('fy-drawer-open');
  // A shared-state refresh may replace the originating opportunity while the
  // drawer is open. Restore the same stock in the current DOM in that case.
  const origin=previousFocus?.isConnected&&previousFocus.getClientRects().length?previousFocus:
   [...document.querySelectorAll('.fy-stock-card[data-code="'+code+'"]')].find(node=>!node.disabled&&node.getClientRects().length);
  origin?.focus?.({preventScroll:true});
 };
 const closeButton=button(icon('close'),close,'quiet');closeButton.setAttribute('aria-label','关闭股票研究面板');
 const tabNav=h('div',{class:'fy-tabs',role:'group','aria-label':'股票研究分类'});
 function revealDetailTab(target){
  if(!target||target.parentElement!==tabNav||target.hidden||!tabNav.clientWidth||tabNav.scrollWidth<=tabNav.clientWidth)return;
  const bounds=tabNav.getBoundingClientRect(),item=target.getBoundingClientRect();
  const left=bounds.left+tabNav.clientLeft,right=left+tabNav.clientWidth;
  tabNav.scrollLeft+=stockDetailTabScrollDelta(left,right,item.left,item.right);
 }
 tabNav.addEventListener('focusin',event=>revealDetailTab(event.target.closest?.('[data-detail-tab]')));
 for(const[key,label]of [['chart','走势'],['visual','图层与归因'],['evidence','依据'],['leadership','带动性'],['company','公告'],['sources','核对'],['tracking','跟踪'],['analysis','诊断'],['marks','当日标记'],['replay','联动回放']])tabNav.append(h('button',{type:'button','data-detail-tab':key,onClick:event=>{tab=key;paint();revealDetailTab(event.currentTarget);}},label));
 const researchActions=h('div',{class:'fy-stock-research-actions'},
  button('在实验室继续研究',()=>ctx.navigateResearch?.('lab/records',{code,day:chartDay}),'quiet'),
  button('查看同股冻结复盘',()=>ctx.navigateResearch?.('assets/daily-review',{code,day:chartDay}),'quiet'),
  button('五维历史相似研究',()=>ctx.navigateResearch?.('lab/evolution',{code,day:chartDay}),'quiet'));
 const researchScope=h('small',{class:'fy-muted'});
 drawer.append(h('header',{class:'fy-drawer-header'},h('div',{},h('span',{class:'fy-eyebrow'},'FAYO / STOCK LENS'),title,sectorChip),closeButton),batchPrice,quote,meta,conflictProof,overview,decisionLinks,stockRisk,decisionRadarWrap,tabNav,body,shortline,h('footer',{class:'fy-drawer-footer fy-stock-research-footer'},researchScope,researchActions));
 overlay.addEventListener('click',close);
 drawer.addEventListener('keydown',event=>{
  if(event.key==='Escape'){event.preventDefault();close();}
  if(event.key==='Tab'){const nodes=[...drawer.querySelectorAll('button:not(:disabled),a[href],input,select,[tabindex="0"]')].filter(n=>n.getClientRects().length);const first=nodes[0],last=nodes.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}
 });
 function paintLeadership(){
  const proof=sectorLeadershipEvidence(ctx.state)(row),key=JSON.stringify(proof);
  if(key===leadershipKey&&body.firstElementChild?.hasAttribute('data-leadership-panel'))return;
  const expanded=body.querySelector('[data-following-peers]')?.open;
  const counts=proof.firstSeal?'早于本股 '+proof.earlierCount+' 只 · '+(proof.openingAuction?'同一竞价批次 ':'同刻 ')+proof.tiedCount+' 只 · 晚于本股 '+proof.later.length+' 只':null;
  const verify=proof.tradeDate&&proof.status==='pending'&&!['not-applicable','historical-unavailable'].includes(proof.verificationStatus)?button('核验同日资料',async()=>{
   if(verifyingLeadership)return;
   const ticket=generation,signal=controller?.signal;
   verifyingLeadership=true;verify.disabled=true;
   try{
    const result=await ctx.api('/api/refresh',{method:'POST',body:{module:'review-evidence',tradeDate:proof.tradeDate},signal});
    if(signal?.aborted||ticket!==generation)return;
    await ctx.refresh({showSuccess:false});
    const receipt=result.reviewVerification;
    ctx.notify(receipt?.status==='available'?'同日资料已核验并保存':receipt?.reason||result.note||'已提交核验，请查看来源回执',receipt?.status==='failed'?'error':undefined);
   }catch(error){if(!signal?.aborted&&ticket===generation)ctx.notify(error.message,'error');}
   finally{verifyingLeadership=false;if(ticket===generation&&tab==='leadership'){leadershipKey='';paintLeadership();}}
  },'quiet'):null;
  if(verify){verify.disabled=verifyingLeadership;verify.setAttribute('data-verify-review','');}
  const panel=section('同业带动性',proof.industry?proof.industry+' · '+dayLabel(proof.tradeDate):dayLabel(proof.tradeDate),
   h('p',{class:'fy-note','data-sector-leadership':proof.status},sectorLeadershipLabel(proof.status,proof)),
   proof.reason&&h('p',{},proof.reason),
   proof.verification?.status==='failed'&&proof.verification.reason!==proof.reason&&
    h('p',{class:'fy-note','data-review-verification-error':''},proof.verification.reason),
   proof.verification?.finishedAt&&h('p',{class:'fy-muted'},'最近核验 '+dateTime(proof.verification.finishedAt)+
    (proof.verification.nextRetryAt>Date.now()?' · 下次重试 '+dateTime(proof.verification.nextRetryAt):'')),
   verify,
   proof.industry&&h('div',{class:'fy-stack'},
    h('p',{},'本股首封 '+(proof.firstSeal||'待核验')+(counts?' · '+counts:'')),
    h('p',{class:'fy-muted'},'同业首封时点有效 '+proof.timedCount+' / '+proof.peerCount+' 只（已剔除本股）'),
    h('p',{class:'fy-muted'},'东方财富 · 已标行业的涨停记录 · 批次接收 '+dateTime(proof.sourceAt)),
    h('p',{class:'fy-muted'},proof.crossListed===null?'财联社同日收录待核对':
     '财联社同日收录 · 本股'+(proof.crossListed?'已收录':'该批次未收录')+' · 同业 '+proof.crossListedPeers+' / '+proof.peerCount+' 只'),
    proof.later.length>0&&h('details',{class:'fy-details','data-following-peers':'',open:expanded},h('summary',{},'查看随后封板的同业'),
     h('ul',{class:'fy-evidence-list'},proof.later.map(peer=>h('li',{},peer.name+' '+peer.code+' · '+peer.firstSeal)))),
    h('small',{class:'fy-muted'},'较强线索要求来源批次完整、本股在样本中独自先封、至少 4 只同业随后封板。开盘集合竞价上报保留原时点，同一竞价批次不推断秒级先后；首封顺序只反映涨停样本，因果关系仍待验证。')));
  panel.setAttribute('data-leadership-panel','');
  leadershipKey=key;body.replaceChildren(panel);
 }
 function paint() {
  clearTimeout(newsExpiry);
  const day=reviewDate(row?.poolDay||row?.tradeDate)||(Number.isSafeInteger(quoteAt(row))?new Date(quoteAt(row)+28800000).toISOString().slice(0,10):'');
  const roleInfo=row?.historicalClose?row.closeRole:sectorRoles(ctx.state,day,row?.sector||row?.industry).get(code);
  const roleKey=JSON.stringify([code,day,roleInfo]);
  if(sectorChip.dataset.key!==roleKey){
   sectorChip.dataset.key=roleKey;sectorChip.hidden=!roleInfo;
   sectorChip.replaceChildren(...(roleInfo?[roleBadge(roleInfo),h('small',{},[roleInfo.evidence,roleInfo.also?.evidence].filter(Boolean).join(' · '))]:[]));
  }
  tabNav.querySelectorAll('button').forEach(b=>{
   b.hidden=Boolean(row?.historicalClose&&!['chart','evidence','replay'].includes(b.dataset.detailTab)||b.dataset.detailTab==='replay'&&!ctx.canEdit);
   b.setAttribute('aria-pressed',String(b.dataset.detailTab===tab));
  });
  if(tab!=='visual'&&studyRequest){studyRequest.abort();studyRequest=null;study=null;}
  if(tab==='visual'){
   if(study){study.update(ctx.state?.opportunityRadar?.revision);return;}
   if(studyRequest)return;
   const scope=new AbortController(),parent=controller.signal;
   studyRequest=scope;
   parent.addEventListener('abort',()=>{scope.abort();if(studyRequest===scope){study=null;studyRequest=null;}},{once:true,signal:scope.signal});
   body.replaceChildren(note('正在打开专业图层…'));
   import('./opportunity-stock.mjs').then(({mountStockStudy})=>{
    if(scope.signal.aborted)return;
    study=mountStockStudy(ctx,{code,day:row?.radarDay||chartDay,historical:!!row?.historicalClose,signal:scope.signal,getBars:()=>daily,getBasis:()=>historyBasis});
    body.replaceChildren(study.host);
   }).catch(error=>{if(!scope.signal.aborted){body.replaceChildren(note(error.message));studyRequest=null;}});
  }else if(tab==='chart'){
   // A late chart or research reply must not detach a button between pointerdown and click.
   const controls=periodControls??=h('div',{class:'fy-tabs',role:'group','aria-label':'K线周期'},stockChartPeriods.map(([key,label])=>
    h('button',{type:'button','data-period':key,'aria-pressed':String(period===key),onClick:()=>{
     const repeat=period===key;
     if(!repeat)chartInspectionDate=null;
     period=key;paint();body.querySelector('[aria-pressed="true"][data-period]')?.focus({preventScroll:true});
     if(isMinuteChart(key)&&!minutesPending&&(repeat||!minuteData||Date.now()>=minuteUntil))void loadMinutes();
     if((key==='month'||key==='year')&&historyMore)void loadHistory(true);
    }},label)));
   for(const control of controls.children)control.setAttribute('aria-pressed',String(period===control.dataset.period));
   const minute=isMinuteChart(period);
   const intradaySeries=minute&&minuteData?minuteReadout(minuteData,{code,day:chartDay,period}):{rows:[]};
   const bars=minute?intradaySeries.rows:historicalStockPeriod(daily,period);
   const markOutput=h('div',{class:'fy-stack','aria-live':'polite'});
   const events=archivedEvents();
   const selectMarker=items=>markOutput.replaceChildren(...items.map(e=>note(dateTime(e.at)+' · '+e.label+(Number.isFinite(e.price)?' · 原报价 '+format(e.price)+' 元':''))),button('查看原始条件与证据',()=>{tab='visual';paint();}));
   const chartTurn=generation,chartPeriod=period;
   const chartActive=()=>!drawer.hidden&&generation===chartTurn&&period===chartPeriod&&tab==='chart';
   const historyEvidence=h('p',{class:'fy-chart-provenance'},minute?
    intradaySeries.rows.length?intradaySeries.basis+' · '+intradaySeries.message:
     intradaySeries.message||minutesError||(minutesPending?'正在读取分钟记录…':chartDay+' · 暂无可核实的完整分时 K 线'):
    '历史记录 · '+(historySource||'待核验')+' · '+({unadjusted:'未复权',qfq:'前复权',hfq:'后复权',forward:'前复权',backward:'后复权'}[historyBasis]||'复权口径待核验')+' · '+(historyReceivedAt?'原取得 '+dateTime(historyReceivedAt):historyTimeIssue||'原取得时点未知'));
   if(!minute&&historyPage)historyEvidence.append(' · '+dailyPageLabel(historyPage));
   if(!minute&&rebuiltTail)historyEvidence.append(' · 末根按收盘快照校正，不作原始学习样本');
   else if(!minute&&daily.at(-1)?.sourceKind==='ths-realhead-close')
    historyEvidence.append(' · 末根为同花顺盘后快照，腾讯收盘交叉核对，仅供历史研究');
   const status=minute?null:historyPending?'正在读取日线记录…':historyError;
   const indicatorView=period==='day'&&bars.length?h('p',{class:'fy-muted','data-stock-oscillators':code}):null;
   function updateIndicators(date){
    if(!indicatorView)return;
    const basis=historyIdentity==='matched'&&['qfq','unadjusted','hfq'].includes(historyBasis);
    if(!basis){indicatorView.textContent='日线证券或复权口径待核实，技术指标暂缺。';return;}
    const result=computeOscillators(bars.filter(b=>b.date<=date).slice(-240).map(b=>({...b,code})),code);
    indicatorView.textContent=result.status==='ok'?date+' · RSI(14) '+format(result.rsi14,2)+' · MACD(12,26,9) DIF '+format(result.macdDif,3)+' / DEA '+format(result.macdDea,3)+' / 柱 '+format(result.macdHist,3)+' · KDJ '+[result.k,result.d,result.j].map(value=>format(value,2)).join(' / '):date+' · 技术指标缺少可核对的量价输入。';
   }
   if(indicatorView)updateIndicators(chartInspectionDate||bars.at(-1).date);
   const plot=h('div',{class:'fy-chart','data-stock-chart':code,'data-chart-period':period,'data-chart-count':bars.length},
    chart(bars,period==='day'?events:[],selectMarker,{selectedDate:chartInspectionDate,onSelect:date=>{
     if(!chartActive())return;chartInspectionDate=date;
     updateIndicators(date);
    },active:chartActive,intraday:minute,volumeUnit:minute?'shares':historyVolumeUnit,
      readDailyReceipt:period==='day'?date=>dailyReceipts.get(date):undefined}));
   // Existing chart draws MA 5/10/20 polylines without a toggle option;
   // the switch only shows/hides those already-drawn lines, never redraws data.
   maObserver?.disconnect();maObserver=null;
   const applyMa=()=>plot.querySelectorAll('polyline')
    .forEach(line=>{line.style.display=maVisible?'':'none';});
   const maToggle=(!minute||bars.some(r=>Number.isFinite(r.ma5)))&&bars.length?h('button',{type:'button',class:'fy-button quiet',
    'data-ma-toggle':'','aria-pressed':String(maVisible),
    onClick:event=>{maVisible=!maVisible;
     event.currentTarget.setAttribute('aria-pressed',String(maVisible));
     event.currentTarget.textContent='MA 线（5/10/20）'+(maVisible?'已显示':'已隐藏');
     applyMa();}},'MA 线（5/10/20）'+(maVisible?'已显示':'已隐藏')):null;
   if(maToggle){applyMa();
    if(typeof MutationObserver==='function'){
     maObserver=new MutationObserver(applyMa);
     maObserver.observe(plot,{childList:true,subtree:true});
    }}
   updateReadout(minuteSlot,intraday());
   const check=period==='day'&&basisReview;
   const comparison=check&&h('details',{'data-close-basis':check.status,class:'fy-muted'},
    h('summary',{},check.tradeDate+' · '+(check.label?check.label+' · ':'')+
     (check.status==='aligned'?'报价与前复权日线一致':'报价与前复权日线有差异，待核实')),
    h('p',{},check.previousDay+' 前复权收盘 '+check.adjustedPrevious+' 元 · 行情前收 '+check.preClose+' 元'),
    h('p',{},'当日收盘 '+check.adjustedClose+' 元 · 报价 '+check.price+' 元 · 上报涨幅 '+check.reportedPct+'% · 按行情前收复算 '+check.changePct+'%'),
    h('p',{},check.source+' · 报价时点 '+dateTime(check.quoteAt)+' · 报价取得 '+dateTime(check.receivedAt)+' · 日线取得 '+dateTime(check.historyReceivedAt)),
    h('p',{},'仅供历史核对，证券简称标记不能证明分红金额。'));
   if(body.firstChild!==controls)body.replaceChildren(controls);
   else while(controls.nextSibling)controls.nextSibling.remove();
   body.append(...[maToggle,historyEvidence,comparison,status&&note(status),
    ...(bars.length?[plot]:[]),indicatorView,markOutput,
    bars.length&&h('p',{class:'fy-muted'},bars.length+' 根 · '+(minute?'缺时点不补造；午休分开':period==='day'?'原始日线':'按原日线聚合；首末周期可能不完整')),
    minute?(!minutesPending&&!bars.length&&!intradaySeries.waiting&&button('重试分时周期',()=>loadMinutes(),'quiet')):
     historyError?button('重试当前周期',()=>loadHistory(daily.length>0),'quiet'):
     historyMore&&button('加载更早的历史',()=>loadHistory(true),'quiet'),
    ...(!minute?[minuteSlot]:[])].filter(Boolean));
   const timeline=researchTimeline();
   if(timeline.events.length)body.append(h('details',{class:'fy-details fy-stock-timeline-disclosure'},h('summary',{},'查看个股研究时间轴 · '+timeline.events.length+' 条原记录'),stockRadarTimelineView(timeline)));
   if(events.length)body.append(h('details',{class:'fy-details'},h('summary',{},'查看原图表归档标记 · '+events.length),
     events.sort((a,b)=>a.at-b.at).map(e=>h('p',{},dateTime(e.at)+' · '+e.label))));
  }else if(tab==='evidence'){
   const review=row?.historicalClose?row:dailyReviewEvidence(ctx.state||{}).rows.find(item=>item.code===code&&item.reasonDay===day);
   const source=ctx.state?.dabanke;
   const dbk=row?.historicalClose?row.closeFact:source?.day===day&&source.knownAt<=Date.now()?source.facts?.[code]:null;
   const watchCode=code,signal=controller.signal;
   const watch=ctx.canEdit&&!row?.historicalClose&&button('加入自选监控',async()=>{
    watch.disabled=true;
    try{
     const result=await writeWatch(ctx,{code:watchCode,enabled:true},signal);
     if(!signal.aborted){if(!Array.isArray(result.items)||!result.items.some(item=>item.code===watchCode))throw Error('当前服务尚未提供自选监控');ctx.notify('已加入自选监控');}
    }catch(error){if(!signal.aborted)ctx.notify(error.message,'error');}
    finally{watch.disabled=false;}
   },'quiet');
   body.replaceChildren(
    dbk?section('打板客逐股复盘',day,[dbk.tier,dbk.status,dbk.performance,dbk.firstSeal&&'首封 '+dbk.firstSeal,dbk.history,
     ...(dbk.patterns||[]),...(dbk.risks||[]),...(dbk.themes||[]),dbk.logic,
     dbk.dragon&&'龙虎榜第 '+dbk.dragon.rank+' 名 · '+dbk.dragon.span.start+' 至 '+dbk.dragon.span.end+' · 披露买入 '+money(dbk.dragon.buy)+' · 净额 '+money(dbk.dragon.net)].filter(Boolean).join(' · ')):document.createDocumentFragment(),
    Number.isFinite(row?.risePct)?section('近一分钟异动',day,h('p',{},'+'+format(row.risePct,2)+'% / '+Math.round(row.spanMs/1000)+' 秒 · '+quoteLabel(row))):document.createDocumentFragment(),
    section('涨停原因',day,review?.reason?h('p',{},review.reason+' · '+reviewSupplier(review.reasonSource)):note('当前没有该股同日的原始涨停原因')),
    ...(watch?[watch]:[]),stockTactics(daily,day,Date.now(),historySource),section('实际命中与风险','只展示当前返回的条件',reasons(row).length?h('ol',{class:'fy-evidence-list'},reasons(row).map(r=>h('li',{},r))):empty('尚未返回逐条命中依据','可以在实验室读取同股研究档案。')),stockConditionEvidenceNode(row),h('details',{class:'fy-details'},h('summary',{},'原始条件记录'),renderEvidence(row?.conditions||row?.conditionEvidence||row?.conditionInputs||row?.items||null)),h('details',{class:'fy-details'},h('summary',{},'完整研究记录（含原策略、技术与基本面字段）'),renderEvidence(row)));
  }else if(tab==='leadership'){
   paintLeadership();
  }else if(tab==='company'){
   const issuer=row?.issuerEvidence,requested=code,turn=generation,signal=controller.signal;
   body.replaceChildren(section('公司原始公告','公告时间与价格时点分别核验',issuer?.events?.length?h('div',{class:'fy-stack'},issuer.events.map(item=>h('article',{class:'fy-item'},safeLink(item.url,item.title),h('p',{class:'fy-muted'},dateTime(item.publishedAt)+' · '+(item.reason||'标题线索'))))):empty('没有匹配的公告证据','没有记录不代表该公司没有风险。'),
    archivedDividendPanel(ctx,{symbol:requested,signal,isCurrent:()=>turn===generation&&requested===code&&tab==='company'&&!drawer.hidden})));
  }else if(tab==='sources'){
   const requested=code,signal=controller.signal,output=h('div',{class:'fy-stack','aria-live':'polite'});
   const good=new Set(ctx.state?.goodNews?.items||[]),bad=new Set(ctx.state?.badNews?.items||[]);
   const linked=newsRows(ctx.state||{}).flatMap(item=>{
    const direct=Array.isArray(item.codes)&&item.codes.includes(requested);
    const sector=Array.isArray(item.related?.indirect)&&item.related.indirect.find(stock=>stock.code===requested)?.via;
    return direct||sector?[{item,association:direct?'直接关联':'板块关联 '+sector}]:[];
   }).slice(0,6);
   const relatedNews=h('details',{class:'fy-details'},h('summary',{},'关联资讯 · '+linked.length+' 条'),
    ...linked.map(({item,association})=>h('div',{class:'fy-item'},safeLink(item.url,item.title||'查看原文'),
     h('small',{class:'fy-muted'},association+' · '+(good.has(item)?'利好线索':bad.has(item)?'利空线索':'公告')+' · '+dateTime(item.publishedAt??item.t)+' · '+(item.source||'来源未知')))));
   const news=button('读取推送避险状态',async()=>{
    news.disabled=true;
    clearTimeout(newsExpiry);
    output.replaceChildren(note(requested+' · 正在核对原快讯…'));
    try{
     const result=await ctx.api('/api/stock-news-risk?'+new URLSearchParams({code:requested}),{signal});
     if(signal.aborted||!output.isConnected)return;
     if(result.code!==requested)throw Error('返回股票与所选代码不一致');
     const facts=newsRiskFacts(result,requested);
     if(!facts.length){
      output.replaceChildren(note(requested+' · 快讯覆盖或证据不足，股票推荐暂停'));
      return;
     }
     output.replaceChildren(...facts.map(text=>note(text)));
     newsExpiry=setTimeout(()=>{
      if(!signal.aborted&&output.isConnected)output.replaceChildren(note(requested+' · 快讯已过期，请重新读取，当前风险待核验。'));
     },Math.max(0,result.coverage.validUntil-Date.now()));
    }catch(error){if(!signal.aborted&&output.isConnected)output.replaceChildren(note(error.message));}
    finally{news.disabled=false;}
   });
   body.replaceChildren(quoteCrossCheckPanel(ctx,()=>requested,signal),section('新闻与推送避险','使用推送前的新闻规则检查该股票。',relatedNews,news,output,issuerNote(ctx.api,requested)));
  }else if(tab==='tracking'){
   const report=row?.forwardTracking;
   const historical=row?.historicalClose;
   const cutoff=historical?Math.min(Date.now(),Date.parse(chartDay+'T23:59:59+08:00')):Date.now();
   const tracking=projectForwardTracking(historical&&report&&!Number.isFinite(report.observedAt)?{...report,observedAt:null}:report,code,{now:cutoff});
   body.replaceChildren(stockRadarTimelineView(researchTimeline()),forwardObservationPanel(tracking),
    section('执行与复盘证据','此处的雷达和价格观察不提供成交认证；未关联的成交、复盘或收益保持待核验。',
     ctx.canEdit&&ctx.role==='edit'?button('进入原联动回放',()=>{tab='replay';paint();revealDetailTab(tabNav.querySelector('[data-detail-tab="replay"]'));},'quiet'):note('私有执行及复盘证据需要已授权身份。')));
  }else if(tab==='replay'){
   if(body.firstChild?.dataset?.replayCode!==code){const cutoff=row?.historicalClose&&chartDay?Math.min(Date.now(),Date.parse(chartDay+'T23:59:59+08:00')):null;
    const replay=createResearchReplay(ctx,{symbol:code,asOf:cutoff,signal:controller.signal,memory:ctx.viewMemory});replay.dataset.replayCode=code;body.replaceChildren(replay);}
  }else if(tab==='marks'){
   const date=h('input',{type:'date','aria-label':'标记交易日'}),output=h('div');let markRequest=0;
   if(chartDay)date.value=chartDay;
   date.addEventListener('input',()=>{markRequest++;output.replaceChildren();});
   const editor=ctx.role==='edit'&&ctx.canEdit;
   body.replaceChildren(section('当日信号标记',editor?'与原K线标记接口相同的服务端记录':'只读仅展示算法标记，不含私有成交',field('交易日',date),
    button('读取原始标记',async()=>{
     const requestedCode=code,requestedDate=date.value,turn=generation,requestController=controller,request=++markRequest;
     const current=()=>turn===generation&&code===requestedCode&&date.value===requestedDate&&request===markRequest&&tab==='marks'&&!requestController.signal.aborted&&body.contains(output);
     output.replaceChildren();
     try{
      if(!requestedDate)throw Error('请选择标记交易日');
      const binding=await readBinding();
      if(!current())return;
      if(binding&&requestedDate>binding.day)throw Error('标记日期超过所选收盘批次');
      const q=new URLSearchParams({code:requestedCode,date:requestedDate});
      const receipt=await ctx.api(closeStockUrl('/api/kline-marks?'+q,binding),{signal:requestController.signal});
      if(!current())return;
      const result=checkStockMarks(receipt,requestedCode,requestedDate,binding,editor);
      output.replaceChildren(note(requestedDate+' · 收盘 '+result.focusBar.close+' · '+(result.flowWhy||'资金流见下方记录')),renderEvidence(result));
     }catch(error){if(current()&&error.name!=='AbortError')ctx.notify(error.message,'error');}
    }),output));
  }else{
   let request=0;
   const analyze=button('读取分析',async()=>{
    const requestedCode=code,turn=generation,requestController=controller,serial=++request;
    const current=()=>turn===generation&&code===requestedCode&&tab==='analysis'&&serial===request&&
     !requestController.signal.aborted&&body.contains(analyze);
    try{
     const binding=await readBinding();
     if(!current())return;
     const r=checkCloseStock(await ctx.api(closeStockUrl('/api/analyze?code='+encodeURIComponent(requestedCode),binding),
      {signal:requestController.signal,timeoutMs:60000}),binding);
     if(!current())return;
     if(r?.code!==requestedCode)throw Error('诊断证券与请求不符');
     body.replaceChildren(section('个股诊断',binding?binding.day+' · 收盘复算，仅供研究':'服务端已有计算',
      ...(binding?[h('a',{href:'muse-live.html#'+new URLSearchParams({code:requestedCode,scan:binding.snapshot})},'查看同批策略与证据')]:[]),...stockResearchLines(r,requestedCode).map(line=>note(line)),issuerNote(ctx.api,requestedCode,{day:r.asOf,snapshot:r.closeSnapshotId,quoteId:r.currentQuote?.quoteRecordId}),renderEvidence(r)));
    }catch(error){if(current()&&error.name!=='AbortError')ctx.notify(error.message,'error');}
   },'primary');
   body.replaceChildren(section('个股诊断','主动读取现有分析，不产生交易',empty('尚未读取诊断结果','点击读取后显示已有分析和风险。'),analyze));
  }
 }
 function clearMinuteRead(){
  minuteRequest++;minutesPending=false;minuteData=null;minuteUntil=0;minutesError='';
  archived=new Map();chartInspectionDate=null;
 }
 async function loadMinutes(background=false) {
  const day=chartDay,turn=generation,request=controller,symbol=code;
  if(!day||minutesPending||request.signal.aborted||drawer.hidden)return;
  const serial=++minuteRequest,prior=minuteData;
  const current=()=>serial===minuteRequest&&!request.signal.aborted&&turn===generation&&day===chartDay&&code===symbol&&!drawer.hidden;
  minutesPending=true;minutesError='';
  if(!background&&tab==='chart'&&isMinuteChart(period))paint();
  let changed=true;
  try{
   const query=new URLSearchParams({code:symbol,period:'minute',day});
   const result=await ctx.api('/api/kline?'+query,{signal:request.signal,timeoutMs:25000});
   if(!current())return;
   const view=minuteReadout(result,{code:symbol,day,period:'line'});
   if(previousMinuteIsNewer(prior,result))throw Error('分钟回执时间倒退');
   if(result.code!==symbol||result.day!==day||!result.ok||result.sessionMode==='intraday'&&result.status==='observed'&&!view.rows.length)
    throw Error('分时证券、日期或原始凭据不符');
   minuteData=result;
   minuteUntil=minuteRefreshAt(result);
   if(result.sessionMode!=='intraday'&&result.status==='observed'){
    const points=archivePoints(result.minuteBars,code,day);
    if(points.size>archived.size)archived=points;
   }else archived=new Map();
   if(result.offlineTheme){offlineTheme=result.offlineTheme;paintSummary();}
   if(result.status!=='observed')minutesError=view.message;
   if(background&&prior?.rawHash&&prior.rawHash===result.rawHash&&prior.receivedAt===result.receivedAt&&
      prior.expectedBars===result.expectedBars&&prior.refreshStatus===result.refreshStatus&&
      prior.capital?.sourceHash===result.capital?.sourceHash)changed=false;
  }catch(error){
   if(current()){
    minuteData=null;archived=new Map();minuteUntil=Date.now()+15000;
    minutesError=error.status===401||error.status===403?'当前身份无权读取分钟记录。':'本次分时回执未通过核验，请重读。';
   }
  }finally{
   if(current()){
    minutesPending=false;
    if(changed&&tab==='chart'){if(isMinuteChart(period))paint();else updateReadout(minuteSlot,intraday());}
   }
  }
 }
 async function loadHistory(older=false) {
  const turn=generation,currentController=controller;if(!code||older&&daily.length&&!historyPage?.cursor)return;
  if(historyLoading){if(older)loadQueued=true;return;}historyLoading=true;historyError='';
  try {
   const cutoff=row?.historicalClose||row?.decisionPlan?row.poolDay:null;
   let end=older&&daily.length?historyPage?.cursor:cutoff?new Date(Date.parse(cutoff+'T00:00:00Z')+86400000).toISOString().slice(0,10):'';
   let pages=0;
   do{
    const params=new URLSearchParams({code,n:'240',...(end?{end}:{})});
    const binding=await readBinding();
    if(turn!==generation||currentController.signal.aborted)return;
    const result=checkCloseStock(await ctx.api(closeStockUrl('/api/kline?'+params,binding),
      {signal:currentController.signal,timeoutMs:60000}),binding);
    if(binding&&!older&&result.rows?.at(-1)?.date!==binding.day)throw Error('收盘日线未覆盖本批日期');
    if(turn!==generation||currentController.signal.aborted)return;
    if(result.code!==params.get('code'))throw Error('返回K线与所选股票代码不一致');
    if(!older&&!cutoff&&!binding&&result.quoteReview?.status==='conflict'){
     const review=result.quoteReview;
     if(review.code!==code||!Number.isSafeInteger(review.quoteAt)||review.quoteAt<=0||review.quoteAt>Date.now())
      throw Error('报价冲突回执无法关联当前证券和时点');
     quarantineQuote(review.quoteAt,review);
    }
    const rows=Array.isArray(result.rows)?result.rows:Array.isArray(result.data)?result.data:[];
    if(typeof result.offlineTheme==='string'){offlineTheme=result.offlineTheme;paintSummary();}
    const continuity=result.continuity;
    if(daily.length&&(!precedingHistory||continuity?.through!==precedingHistory||
       !rows.length||rows.some(bar=>!bar?.date||bar.date>=daily[0].date)))
     throw Error('历史日线版本与当前图表不一致，请关闭后重新打开个股。');
    // Only the old drawer header used these two labels. Validate the display
    // copy against every row, retaining the original for all evidence gates.
    const header=result.dataQuality,basis=header?.priceBasis,checkedAt=Date.now();
    const displayHeader=basis==='forward'||basis==='backward'
     ?{...header,priceBasis:basis==='forward'?'qfq':'hfq'}:header;
    if(rows.length&&!validDailyChartPage(rows,displayHeader,code,checkedAt)){
     const stamp=header?.receivedAt;
     if(header?.missingReason==='future-received-time'||stamp!=null&&
        (!Number.isSafeInteger(stamp)||stamp<=0||stamp>checkedAt)){
      if(!daily.length)historyTimeIssue='原取得时点无效或位于未来';
      throw Error('日线取得时间异常，已拒绝本页，请重新读取');
     }
     throw Error('日线的证券、日期、复权或价格不一致，请重新读取');
    }
    const page=dailyPageReceipt(result,rows,historyPage);
    if(!rows.length){if(!daily.length)throw Error('暂无可核对的原始日线');break;}
    const previous=daily.length;
    const amounts=new Map(),quality=result.dataQuality;
    if(quality?.securityIdentity==='conflict')throw Error('返回日线证券标识冲突');
    if(daily.length&&(historyBasis!==(quality?.priceBasis||'unverified')||historySource!==(quality?.source||result.source||historySource)))
     throw Error('更早记录的来源或复权口径与当前日线不一致');
    for(const bar of rows){
     const value=dailyAmount(bar,quality);
     if(value)amounts.set(bar.date,value);
    }
    const unit=rows[0]?.volumeUnit;
    const sameUnit=['shares','lots'].includes(unit)&&rows.every(r=>r.volumeUnit===unit);
    if(daily.length&&historyVolumeUnit!==(sameUnit?unit:''))throw Error('更早记录的成交量单位不一致');
    const originals=new Map();
    for(const bar of rows)if(bar?.date)originals.set(bar.date,originals.has(bar.date)?null:bar);
    const observed=aggregate(rows,'day').filter(b=>!cutoff||b.date<=cutoff).map(bar=>({...bar,...amounts.get(bar.date)}));
    if(!observed.length)break;
    historyPage=page;historyMore=page.more===true;
    historyVolumeUnit=sameUnit?unit:'';
    historyIdentity=daily.length&&historyIdentity!==quality?.securityIdentity?'unverified':quality?.securityIdentity;
    for(const bar of observed)if(!dailyReceipts.has(bar.date))
     dailyReceipts.set(bar.date,dailyCandleReceipt(originals.get(bar.date),quality,{code}));
     const facts=stockDailyFacts({code,rows:observed,quality:quality||{},source:result.source,day:chartDay,now:Date.now()});
     if(facts&&(!dailyFacts||facts.date>=dailyFacts.date))dailyFacts=facts;
    historyBasis=result.dataQuality?.priceBasis||'unverified';
    historySource=result.dataQuality?.source||result.source||historySource;
    const received=result.dataQuality?.receivedAt,readNow=Date.now();
    const receiptKnown=Number.isSafeInteger(received)&&received>0&&received<=readNow&&quality?.missingReason!=='future-received-time';
    precedingHistory=historyMore&&typeof continuity?.preceding==='string'&&/^[a-f0-9]{64}$/.test(continuity.preceding)?continuity.preceding:null;
    if(!previous){
     const q=result.currentQuote,proof=q?.closingBasisReview,last=observed.at(-1);
     basisReview=receiptKnown&&historyIdentity==='matched'&&historyBasis==='qfq'&&
      proof?.code===code&&proof.tradeDate===last?.date&&proof.historyReceivedAt===received&&
      proof.quoteRecordId===q.quoteRecordId&&proof.retrospective===true&&proof.canTrade===false&&
      proof.canNotify===false&&proof.canTrain===false&&['aligned','conflict'].includes(proof.status)?proof:null;
    }
    if(!previous){rebuiltTail=quality?.rebuiltTail===true&&quality.tradeDate===observed.at(-1)?.date;historyReceivedAt=receiptKnown?received:null;historyTimeIssue=received==null?'原取得时点未知':'原取得时点无效或位于未来';}
    const combined=[...daily,...observed],metadata=new Map([...combined].reverse().map(b=>[b.date,b.amountMode?{amount:b.amount,amountMode:b.amountMode}:{}]));
    daily=aggregate(combined,'day').map(b=>({...b,...metadata.get(b.date)}));
    if(row?.historicalClose&&cutoff&&daily.at(-1)?.date===cutoff){
     const cutoffClosed=receiptKnown&&received>=Date.parse(cutoff+'T15:10:00+08:00')&&
      !(quality?.tradeDate===cutoff&&quality.dailyBarFinalityUsable===false);
     quote.hidden=false;meta.hidden=false;quote.textContent=format(daily.at(-1).close);
     meta.textContent=[cutoff,cutoffClosed?'收盘价':'历史日线记录',historySource,receiptKnown?'原取得 '+dateTime(received):historyTimeIssue].filter(Boolean).join(' · ');
    }
    if(!cutoff&&quote.hidden&&historySource&&!result.dataQuality?.missingReason){
     // An undated legacy receipt may still show its original historical rows.
     // The browser clock cannot certify when the supplier returned a close.
     const history=receiptKnown?daily.filter(b=>
      !(b.date===quality?.tradeDate&&quality.dailyBarFinalityUsable===false)&&
      (b.date<new Date(received+28800000).toISOString().slice(0,10)||Date.parse(b.date+'T15:10:00+08:00')<=received)):daily;
     const last=history.at(-1),receipt=dailyReceipts.get(last?.date);
     if(last?.close>0){
      const pct=receipt?.changePct;
      quote.hidden=false;meta.hidden=false;quote.replaceChildren(h('strong',{},format(last.close)),Number.isFinite(pct)?h('span',{class:direction(pct)},percent(pct)):h('small',{},'缺同口径前收'));
      meta.textContent=last.date+' · '+(receiptKnown?'最近收盘':'历史日线记录')+' · '+historySource+' · '+(receiptKnown?'原取得 '+dateTime(received):historyTimeIssue)+(receipt?.comparable?' · 同口径前收 '+format(receipt.previous)+' 元':' · 同口径前收未知');
     }
    }
    if(daily.length===previous)break;
    end=page.cursor;pages++;
    if(!older||period==='day'||!historyMore||rows.length<240)break;
   }while(pages<8&&daily.length<1920);
    historyPending=false;paintSummary({localOnly:true});if(tab==='chart'||tab==='evidence'||tab==='visual')paint();
  }catch(error){if(turn!==generation||error.name==='AbortError')return;historyPending=false;historyError=error.message||'历史数据暂时未能读取';if(tab==='chart')paint();}
  finally{if(turn===generation){historyLoading=false;if(loadQueued){loadQueued=false;loadHistory(true);}}}
 }
 function quarantineQuote(stamp,review){
  if(displayedQuoteAt>stamp)return;
  displayedQuoteAt=stamp;displayedObservation=null;
  batchPrice.hidden=true;batchPrice.textContent='';batchPrice.removeAttribute('data-batch-code');
  ctx.quoteTrail?.quarantine?.(code,stamp);
  const slot=new Date(stamp+28800000).toISOString();
  if(slot.slice(0,10)===chartDay)for(const points of livePoints.values()){
   const minute=slot.slice(11,16);
   if(points.get(minute)?.at<=stamp)points.delete(minute);
  }
  quote.hidden=false;meta.hidden=false;
  quote.replaceChildren(h('small',{},'同一报价时点冲突 · 当前不可用'));
  meta.textContent=dateTime(stamp)+' · 冲突报价不参与判断';
  const lines=conflictLines(stamp,review);
  conflictProof.hidden=!lines.length;
  conflictProof.replaceChildren(h('summary',{},'核对冲突原值'),...lines.map(line=>h('p',{},line)));
 }
 function displayQuote(observation) {
  const stamp=quoteAt(observation);
  if(!Number.isFinite(observation?.price)||observation.price<=0||!Number.isFinite(stamp)||stamp<=0||stamp>Date.now()||!(observation.quoteSource||observation.source||observation.quoteProvider))return;
  if(Number.isFinite(displayedQuoteAt)&&stamp<displayedQuoteAt)return;
  if(stamp===displayedQuoteAt&&displayedObservation?.price!==undefined&&displayedObservation.price!==observation.price){
   quarantineQuote(stamp);return;
  }
  if(stamp===displayedQuoteAt&&displayedObservation===null)return;
  conflictProof.hidden=true;conflictProof.replaceChildren();
  const point=minutePoint(observation,chartDay);
  if(point&&!row?.historicalClose){
   if(!livePoints.has(point.source))livePoints.set(point.source,new Map());
   const points=livePoints.get(point.source),previous=points.get(point.minute);
   if(!previous||point.at>=previous.at)points.set(point.minute,point);
   if(!drawer.hidden&&tab==='chart')updateReadout(minuteSlot,intraday());
  }
  displayedQuoteAt=stamp;
  if(batchPrice.dataset?.batchCode===code){
   batchPrice.dataset.recordPrice=String(observation.price);
   batchPrice.dataset.recordAt=String(stamp);
  }
  displayedObservation={...observation};quotePrefix='原记录/源端观测 · 非实时认证 · ';
  quote.hidden=false;meta.hidden=false;
  quote.replaceChildren(h('strong',{class:direction(observation.pct)},format(observation.price)),...(Number.isFinite(observation.pct)?[h('span',{class:direction(observation.pct)},percent(observation.pct))]:[]));
  meta.textContent=quotePrefix+quoteLabel(observation);
  armExpiry();
 }
 function update({manual=false}={}) {
  if(drawer.hidden||!code)return;
  refreshQuoteLabel();
  paintSummary();
  if(row?.historicalClose)return;
  if(tab==='chart'&&!document.hidden&&!minutesPending&&minuteUntil&&Date.now()>=minuteUntil&&
     (minuteData?.sessionMode==='intraday'||!minuteData)&&
     !row?.decisionPlan&&!row?.historicalStrategyArchive)void loadMinutes(true);
  const next=ctx.findStock(code);
  // A decision is pinned to its original symbol and trading date. Midnight or
  // an arriving next-session quote must not silently move the linked plan.
  if(row?.decisionPlan){
   const nextAt=quoteAt(next);
   if(!Number.isSafeInteger(nextAt)||new Date(nextAt+28800000).toISOString().slice(0,10)!==chartDay)return;
  }
  if(next?.code===code&&!boundEvidence){row=next;title.textContent=symbolName(next)+' / '+code;}
  if(tab==='visual')study?.update(ctx.state?.opportunityRadar?.revision);
  if(tab==='leadership')paintLeadership();
  if(next?.code!==code||focusComparisons.has(row))return;
  if(boundEvidence){
   const at=quoteAt(next);
   // Re-reading an unchanged dashboard is not a new quote. Retain the selected
   // pool's original observation until the feed advances or the user refreshes.
   if(!manual&&Number.isFinite(marketQuoteAtOpen)&&at<=marketQuoteAtOpen)return;
   if(!Number.isFinite(next.price)||next.price<=0||!Number.isFinite(at)||at<=0||at>Date.now()||
      (Number.isFinite(displayedQuoteAt)&&displayedQuoteAt<=Date.now()&&at<=displayedQuoteAt))return;
  }
  const newDay=reviewDate(ctx.state?.marketClock?.day),stamp=quoteAt(next);
  if(newDay&&newDay!==chartDay&&ctx.state?.marketClock?.trading===true&&Number.isSafeInteger(stamp)&&stamp>0&&stamp<=Date.now()&&
    new Date(stamp+28800000).toISOString().slice(0,10)===newDay){
   chartDay=newDay;livePoints=ctx.quoteTrail?.read(code,newDay)||new Map();clearMinuteRead();themes=[];paintResearchActions();
   if(tab==='chart'){paint();void loadMinutes();}
  }
  displayQuote(next);
 }
 async function checkShortline(symbol,sourceRow,signal,turn){
  shortline.replaceChildren();shortline.hidden=false;
  const marketContext=(recovery,date)=>{
   const info=recoveredMetric(recovery,'emotion',date||recovery?.referenceDay);
   return info?h('p',{class:'fy-muted'},(info.historical?'上次市场周期 · ':'市场周期 · ')+info.value+' · '+info.date+' · '+info.source+' · 取得 '+dateTime(info.knownAt)):null;
  };
  const live=()=>!signal.aborted&&turn===generation&&code===symbol&&!drawer.hidden;
  const current=()=>live()&&ctx.canEdit;
  const sourceDay=reviewDate(sourceRow?.poolDay||sourceRow?.tradeDate||sourceRow?.quoteDate);
  let links=null;
  try{
   const {thsStockLink,thsBoardLink}=await import('./shortline/quote-links.mjs');
   if(!live())return;
   const name=sourceRow?.sector||sourceRow?.industry;
   links=h('div',{class:'fy-inline','aria-label':'外部行情核对'},externalQuoteLink(thsStockLink(symbol)),
     name?externalQuoteLink(thsBoardLink({name,kind:sourceRow?.industry===name?'industry':'unknown'})):null);
  }catch{/* The native chart and evidence remain usable without external navigation. */}
  if(!live())return;
  if(!ctx.canEdit){
   const context=marketContext(ctx.state?.marketRecovery,sourceDay);
   if(links)shortline.append(links);if(context)shortline.append(context);shortline.append(recoveryDisclosure(ctx.state));return;
  }
  if(links)shortline.append(links);shortline.append(note('正在读取该股同期校验…'));
  try{
   const [{stockCheckAt},{linkedPage,sampleFor},{activeBook}]=await Promise.all([import('./shortline-host.mjs'),import('./shortline/context.mjs'),import('./shortline/book-session.mjs')]);
   const book=activeBook();if(!current())return;
   const snapshot=await stockCheckAt(ctx,symbol,sourceRow,signal,chartDay);
   if(!current())return;
   if(activeBook()!==book||!snapshot||snapshot.code!==symbol){shortline.replaceChildren(note('本股没有当前研究账户的同期校验记录。'));return;}
   function openResearch(page,strategy){
    if(!current()||activeBook()!==book)return;
    const sub=linkedPage(page,{code:symbol,date:snapshot.date||sourceDay,sample:sampleFor(book),strategy});
    close();ctx.navigate('lab',sub);
   }
   if(snapshot.demo){
    shortline.replaceChildren(h('strong',{},'行情来自正式盘面；当前为演示研究账户'),
      h('div',{class:'fy-inline'},button('查看演示研究账户',()=>openResearch('overview'),'quiet'),
        button('查看演示同题材梯队',()=>openResearch('structure'),'quiet')),...(links?[links]:[]));
    return;
   }
   if(snapshot.date===chartDay){
    const points=archivePoints(snapshot.minuteBars,code,chartDay);if(points.size>archived.size)archived=points;themes=Array.isArray(snapshot.themes)?snapshot.themes:[];
    paintSummary();if(tab==='chart')paint();
   }
   const r=snapshot.record;
   if(quote.hidden&&snapshot.quote){
    const q=snapshot.quote;
    quote.replaceChildren(h('strong',{},format(q.value)));quote.hidden=false;meta.hidden=false;
    meta.textContent='归档日K收盘 · '+q.date+' · '+q.source+' · 取得 '+dateTime(q.knownAt);
   }
   const details=button('查看完整校验',()=>openResearch('new'),'quiet');
   const phase=marketPhaseName(r?.emotion?.stage),strategy=r?.strategy&&!['未匹配','未判定'].includes(r.strategy)?r.strategy:'';
   const proof=[strategy,phase,r?.status].filter(Boolean).join(' · ');
   const recovery=snapshot.recovery||ctx.state?.marketRecovery;
   const publicPhase=!phase&&marketContext(recovery,snapshot.date);
   const prev=snapshot.previousRecord;
   shortline.replaceChildren(h('div',{class:'fy-inline'},h('strong',{},'短线校验'),h('small',{},snapshot.date||''),details,
     button('同题材梯队',()=>openResearch('structure'),'quiet'),
     button('历史回测',()=>openResearch('backtest',strategy),'quiet')),...(links?[links]:[]),
    ...(proof?[h('p',{},proof)]:[]),
    ...(publicPhase?[publicPhase]:[]),
    ...(prev?[h('p',{class:'fy-muted'},'历史校验记录 · '+prev.date+' · '+(prev.method||'V6 校验存档')+' · '+prev.status+' · 归档 '+dateTime(prev.createdAt))]:[]),
    ...(r?.risks?.length?[h('details',{class:'fy-details'},h('summary',{},'校验依据与风险'),h('p',{},r.risks.join('；')))]:[]),
    recoveryDisclosure({marketRecovery:recovery}));
  }catch(error){if(current())shortline.replaceChildren(...(links?[links]:[]),recoveryDisclosure(ctx.state),h('details',{class:'fy-details'},h('summary',{},'同期校验读取记录'),note(error.message)));}
 }
 function paintResearchActions(){
  const eligible=ctx.role==='edit'&&/^\d{6}$/.test(code)&&!!reviewDate(chartDay);
  researchActions.hidden=!eligible;
  researchScope.textContent=(eligible?code+' · '+chartDay+' · 查询原档案，不带入报价或委托':'研究日期或授权待核验')+'；原交易权限不变。';
 }
 let readBinding=()=>null;
 async function open(nextCode,nextRow,trigger) {
  if(!/^\d{6}$/.test(nextCode))return;
  rebuiltTail=false;precedingHistory=null;dailyFacts=null;basisReview=null;dailyReceipts.clear();previousFocus=trigger||document.activeElement;generation++;controller?.abort();controller=new AbortController();code=nextCode;boundEvidence=nextRow?.code===nextCode;row=(boundEvidence?nextRow:ctx.findStock(nextCode))||{code:nextCode};daily=[];historySource='';historyBasis='';historyReceivedAt=null;historyTimeIssue='';historyLoading=false;loadQueued=false;period='day';tab='chart';chartInspectionDate=null;
  const baseline=row.historicalStrategyArchive?null:ctx.findStock(nextCode),baselineAt=quoteAt(baseline);
  const state=ctx.state||{},quoteDay=quoteAt(row)||baselineAt;
  const selection=row,signal=controller.signal;
  let pendingBinding;
  readBinding=()=>selection.historicalClose||selection.decisionPlan||selection.historicalStrategyArchive?null:
    (pendingBinding??=stockCloseBinding(state,nextCode,url=>ctx.api(url,{signal}),selection).catch(error=>{pendingBinding=null;throw error;}));
  chartDay=reviewDate(row.poolDay||row.tradeDate||row.quoteDate)||closeSessionDay(state)||
   (Number.isSafeInteger(quoteDay)&&quoteDay>0&&quoteDay<=Date.now()?new Date(quoteDay+28800000).toISOString().slice(0,10):reviewDate(state.marketClock?.day))||'';
  if(!row.historicalClose&&!row.historicalOnly&&!row.decisionPlan&&!row.historicalStrategyArchive&&!row.poolDay)
   chartDay=minuteSessionDay(state,chartDay);
  paintResearchActions();expiry.watch([]);displayedQuoteAt=null;displayedObservation=null;quotePrefix='';
  historyPending=true;historyError='';historyIdentity='';historyMore=false;historyPage=null;clearMinuteRead();offlineTheme='';themes=[];livePoints=ctx.quoteTrail?.read(nextCode,chartDay)||new Map();paintSummary();
  marketQuoteAtOpen=Number.isFinite(baseline?.price)&&baseline.price>0&&Number.isFinite(baselineAt)&&baselineAt>0&&baselineAt<=Date.now()?baselineAt:null;
  conflictProof.hidden=true;conflictProof.open=false;conflictProof.replaceChildren();
  title.textContent=symbolName(row)+' / '+nextCode;displayedQuoteAt=null;displayedObservation=null;quotePrefix='';quote.replaceChildren();meta.textContent='';quote.hidden=true;meta.hidden=true;
  if(focusComparisons.has(row))refreshQuoteLabel();else displayQuote(row);
  const valuation=row.valuationQuote;
  if(!row.historicalClose&&quote.hidden&&valuation?.valuationKind==='observed-price'){
   displayQuote({...valuation,price:row.lastPrice,code:nextCode});
  }
  if(!row.historicalClose&&quote.hidden&&baseline?.code===nextCode){
   displayQuote(baseline);
   if(!quote.hidden){quotePrefix='同标的独立报价 · ';refreshQuoteLabel();}
  }
  batchPrice.hidden=true;batchPrice.textContent='';batchPrice.removeAttribute('data-batch-code');
  if(!row.historicalClose&&!row.historicalOnly&&!row.closeSnapshotId&&!row.decisionPlan&&
     !row.historicalStrategyArchive&&!row.valuationQuote&&row.quoteReview?.status!=='conflict'){
   batchPrice.dataset.recordAt=String(displayedQuoteAt||0);
   batchPrice.dataset.recordPrice=String(displayedObservation?.price??'');
   batchPrice.dataset.batchCode=nextCode;
  }
  overlay.hidden=false;drawer.hidden=false;document.body.classList.add('fy-drawer-open');paint();tabNav.scrollLeft=0;drawer.scrollTop=0;drawer.focus({preventScroll:true});loadHistory();void loadMinutes();
  stockRisk.clear();if(!row.historicalClose)void stockRisk.refresh({code:nextCode,signal:controller.signal});
  if(row.historicalClose){shortline.replaceChildren();shortline.hidden=true;}
  else void checkShortline(nextCode,row,controller.signal,generation);
 }
 return {element:h('div',{class:'fy-drawer-layer'},overlay,drawer),open,close,update,isOpen:()=>!drawer.hidden,clear:()=>{close();code='';row=null;daily=[];dailyReceipts.clear();title.textContent='';quote.replaceChildren();meta.textContent='';body.replaceChildren();}};
}

export function forwardObservationPanel(tracking){
   let start=0;
   const list=h('div',{class:'fy-stack'}),pages=h('div',{class:'fy-actions'});
   function show(){
   const tracked = tracking.entries.slice(start,start+8).map(entry => {
    const windows = entry.windows.map(window => h('div',{class:'fy-kpi fy-stock-followup-window','data-window-state':window.state},h('span',{},'T+'+window.days+' 交易日'),h('strong',{class:direction(window.pct)},window.pct==null?window.label:percent(window.pct)),h('small',{},window.date||'目标日期待核验'),h('small',{},window.label)));
    return h('article',{class:'fy-item fy-stock-followup-card'},h('strong',{},entry.date+' · '+entry.system),h('p',{class:'fy-muted'},'原冻结信号 '+entry.signalId+' · '+entry.cohort),entry.baselineClose?h('p',{class:'fy-muted'},'信号时点 '+(entry.signalAt?dateTime(entry.signalAt):'未知')+' · 未复权基准收盘 '+entry.baselineClose+' 元'):null,h('div',{class:'fy-grid four fy-stock-followup-grid'},windows));
   });
   list.replaceChildren(...tracked);
   const prev=button('上一页信号',()=>{start-=8;show()},'quiet');
   const next=button('下一页信号',()=>{start+=8;show()},'quiet');
   prev.disabled=start===0;next.disabled=start+8>=tracking.entries.length;
   pages.replaceChildren(prev,h('span',{'aria-live':'polite'},(start+1)+'–'+(start+tracked.length)+' / '+tracking.entries.length),next);
   }
   if(tracking.entries.length)show();
   return section('信号后的原价格观察','T+1 / T+5 / T+20 / T+60 交易日与今日涨跌、模拟和人工成交分开',note(tracking.note),
    tracking.asOf?h('p',{class:'fy-muted'},'观察档案截至 '+tracking.asOf+' · 实际观察 '+(tracking.observedAt?dateTime(tracking.observedAt):'未知')+' · 共 '+tracking.entries.length+' 份原冻结信号'):null,
    tracking.entries.length>8?pages:null,tracking.entries.length?list:empty('尚无与该股匹配的有效跟踪证据','不会显示其他股票或未经协议验证的收益。'));
}
