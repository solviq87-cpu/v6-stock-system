'use strict';
// A bounded presentation of the existing immutable research events. This is
// not another scanner, persistence system, notification queue or trade gate.
const {FLAGS,digest}=require('./research-workspace-store');
const {conditionChanges,declaredObservationProblem}=require('./research-workspace-decision');
const {contextVisible}=require('../strategy/research-context-evidence');
const list=x=>Array.isArray(x)?x:[];
const stamp=x=>Number.isSafeInteger(x)&&x>0&&x<8e15;
const text=(x,n=180)=>typeof x==='string'?x.slice(0,n):'';
const day=x=>new Date(x+28800000).toISOString().slice(0,10);
const unique=xs=>[...new Set(xs.filter(Boolean))];
function clock(x){
 if(stamp(x))return x;
 if(typeof x!=='string'||!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(x))return null;
 const d=x.slice(0,10),at=Date.parse(d+'T00:00:00Z');
 if(!Number.isFinite(at)||new Date(at).toISOString().slice(0,10)!==d)return null;
 const parsed=Date.parse(x);return stamp(parsed)?parsed:null;
}
const horizonKnown=x=>Number.isSafeInteger(x)&&x>0&&x<=252||typeof x==='string'&&/^[1-9]\d{0,2}(?:交易日|日|d)$/.test(x)&&parseInt(x,10)<=252||
 x&&typeof x==='object'&&!Array.isArray(x)&&Object.keys(x).length===1&&Number.isSafeInteger(x.tradingDays)&&x.tradingDays>0&&x.tradingDays<=252;
const refStates=new Set(['observed-unverified','provided-feed-observation-not-provider-certification','source-reported-unverified','imported-unverified']);
function candidateProjection(row,screen,asOf,identityConflict=false){
 const raw=row.researchContext,c=raw&&stamp(raw.sourceAsOf)&&raw.sourceAsOf<=screen.data.asOf?raw:null;
 const sourceAsOf=c?.sourceAsOf??null,current=stamp(sourceAsOf)&&day(sourceAsOf)===day(asOf);
 const expiryDeclarations=[c?.expiresAt,c?.validUntil].filter(x=>x!=null),expiryTimes=expiryDeclarations.map(clock);
 const expiresAt=expiryTimes.length&&expiryTimes.every(stamp)?Math.min(...expiryTimes):null;
 const expired=expiresAt!==null&&asOf>=expiresAt;
 const horizon=c?.horizon??c?.holdingPeriod??null;
 const refs=list(c?.evidenceReferences),refVisible=r=>r&&contextVisible(r,sourceAsOf)&&typeof r.source==='string'&&r.source.trim()&&!/simulat|synthetic|fixture|mock|demo/i.test(r.source)&&
  stamp(r.observedAt)&&r.observedAt<=sourceAsOf&&r.tradeDate===day(sourceAsOf)&&day(r.observedAt)===r.tradeDate&&refStates.has(r.status)&&
  !['retracted','withdrawn','conflict','sourceConflict','simulated','synthetic','mock','fixture','invalidated','expired','superseded'].some(k=>r[k]===true)&&
  ['knownAt','availableAt','recordedAt','receivedAt'].some(k=>stamp(r[k]))&&
  ['knownAt','availableAt','recordedAt','receivedAt'].every(k=>r[k]==null||stamp(r[k])&&r[k]>=r.observedAt&&r[k]<=sourceAsOf);
 const reasons=[];
 if(identityConflict)reasons.push('原筛选存在重复证券或信号身份，不能作为优先或观察候选');
 if(row.status!=='selected')reasons.push(text(row.firstReason)||'原筛选未入选');
 if(!c||c.status!=='recorded')reasons.push('原判断上下文缺失、不完整或超过保存预算');
 if(!current)reasons.push('原观察不是查看当日，不能作当前机会');
 if(expired)reasons.push('原判断有效期已到');
 if(!c?.strategyVersion)reasons.push('原策略版本未提供');
 if(!c?.signalId)reasons.push('原信号身份未提供');
 if(!horizonKnown(horizon))reasons.push('原适用期限缺失或不能核对交易日范围');
 if(expiresAt===null)reasons.push('原有效期未提供');
 if(!refs.length||!refs.every(refVisible))reasons.push('来源或原始可知时点不完整');
 if(!refs.some(r=>r.kind==='market'&&refVisible(r))||!refs.some(r=>r.kind==='sector'&&refVisible(r)))reasons.push('市场与板块同期证据未齐');
 if(!list(row.stages).some(s=>s.stage==='risk'&&s.status==='pass'))reasons.push('原风险过滤未确认通过');
 if(c?.selection?.watchEligible!==true||c?.reviewPriority?.lane!=='observed-watch')reasons.push('原候选仍需风险或证据复核');
 const waiting=unique(list(c?.conditions?.waiting).map(x=>text(x)).concat(list(c?.reviewPriority?.missing).map(x=>text(x))));
 if(waiting.length)reasons.push('原判断仍有待核验条件');
 const counterEvidenceDetails=list(c?.counterEvidence).filter(x=>x!=null);
 const risks=unique(list(c?.risks).map(x=>text(x)).concat(list(c?.reviewPriority?.riskReasons).map(x=>text(x)),
  counterEvidenceDetails.map(x=>typeof x==='string'?text(x):text(x.reason||x.title||x.text||x.id)||'原档案存在待核对反面证据')));
 if(risks.length)reasons.push('原判断保留反面证据或风险');
 if(!list(c?.conditions?.invalidation).length)reasons.push('原失效条件未提供');
 const eligible=!reasons.length;
 return {symbol:row.symbol,name:text(row.name,80),originalRank:row.rank,originalStatus:row.status,sourceScreenId:screen.hash,
  signalId:c?.signalId??null,strategyVersion:c?.strategyVersion??null,strategyConfigHash:c?.strategyConfigHash??null,rationaleVersion:c?.rationaleVersion??null,
  sourceAsOf,recordedAt:screen.recordedAt,current,expiresAt,horizon,expired,eligible,identityConflict,
  sector:c?.sector??null,selection:c?.selection??null,satisfied:list(c?.conditions?.satisfied),waiting,
  counterEvidence:risks,counterEvidenceDetails,invalidation:list(c?.conditions?.invalidation),evidenceReferences:refs,
  ...(c?.strategyEvaluationCoverage?{strategyEvaluationCoverage:c.strategyEvaluationCoverage,strategyEvaluations:list(c.strategyEvaluations)}:{}),
  evidenceIndependence:c?.evidenceIndependence??null,limitations:list(c?.limitations),reasons:unique(reasons),...FLAGS};
}
function screenChanges(previous,current){
 if(!current||!previous)return {status:'first-observation',previousScreenId:null,currentScreenId:current?.hash??null,total:0,rows:[]};
 const prior=new Map(list(previous.data.rows).map(r=>[r.symbol,r])),next=new Map(list(current.data.rows).map(r=>[r.symbol,r]));
 const meaning=r=>r?{status:r.status,reason:r.firstReason??null,strategyVersion:r.researchContext?.strategyVersion??null,
  strategyConfigHash:r.researchContext?.strategyConfigHash??null,signalId:r.researchContext?.signalId??null,risks:r.researchContext?.risks??null,counterEvidence:r.researchContext?.counterEvidence??null,
  waiting:r.researchContext?.conditions?.waiting??null,invalidation:r.researchContext?.conditions?.invalidation??null,
  expiresAt:r.researchContext?.expiresAt??null,validUntil:r.researchContext?.validUntil??null,horizon:r.researchContext?.horizon??null,
  // The archived reference also carries withdrawal clocks and nested quality
  // declarations. A change that removes support must remain visible in the
  // same report's changes section, including when its status string is unchanged.
  holdingPeriod:r.researchContext?.holdingPeriod??null,evidenceState:list(r.researchContext?.evidenceReferences)}:null;
 const rows=[];
 for(const symbol of unique([...prior.keys(),...next.keys()])){
  const a=prior.get(symbol),b=next.get(symbol);
  if(digest(meaning(a))===digest(meaning(b)))continue;
  rows.push({symbol,before:a?.status??'not-in-original-scope',after:b?.status??'not-in-current-scope',
   kind:!a?'newly-observed':!b?'not-reobserved':'judgment-changed',
   reason:!b?'本次扫描未覆盖该股票，不自动视为撤销':text(b?.firstReason)||'原状态、证据或策略版本变化'});
 }
 return {status:'compared',previousScreenId:previous.hash,currentScreenId:current.hash,total:rows.length,rows:rows.slice(0,100),omitted:Math.max(0,rows.length-100)};
}
function buildDailyConclusion(events,{screenEvent,selectedEvent,marketLinkage,asOf=Date.now(),priorityLimit=3,watchLimit=5}={}){
 if(!stamp(asOf)||!Number.isInteger(priorityLimit)||priorityLimit<0||priorityLimit>10||!Number.isInteger(watchLimit)||watchLimit<0||watchLimit>20)throw Error('日常研究范围无效');
 const visible=list(events).filter(e=>e&&stamp(e.recordedAt)&&e.recordedAt<=asOf&&stamp(e.data?.asOf)&&e.data.asOf<=e.recordedAt&&e.data.asOf<=asOf)
  .slice().sort((a,b)=>a.recordedAt-b.recordedAt||(a.sequence||0)-(b.sequence||0));
 const screens=visible.filter(e=>e.kind==='screen'),analyses=visible.filter(e=>e.kind==='analysis');
 const screen=screenEvent?screens.find(e=>e.hash===screenEvent.hash):screens.at(-1);
 const selected=selectedEvent?analyses.find(e=>e.hash===selectedEvent.hash):analyses.at(-1);
 const selectedIndex=analyses.indexOf(selected),previous=selected?analyses.slice(0,selectedIndex).filter(e=>e.data.symbol===selected.data.symbol&&e.data.provider===selected.data.provider).at(-1):null;
 const priorScreen=screen?screens[screens.indexOf(screen)-1]:null;
 const d=selected?.data,currentMarket=!!d&&d.tradeDate===day(asOf)&&day(d.asOf)===d.tradeDate;
 // Keep the selected immutable record, including a withdrawal, rather than
 // recovering an earlier direction. Optional quality declarations constrain
 // the same original observation cutoff without inventing required fields.
 const identity=d?{symbol:d.symbol,provider:d.provider,priceBasis:d.priceBasis}:null;
 const marketUsable=!!d&&!declaredObservationProblem(d,identity,d.asOf)&&
  (d.quality==null||!declaredObservationProblem(d.quality,identity,d.asOf));
 const marketKnown=currentMarket&&marketUsable&&['index-up','index-down','index-flat'].includes(d.regime);
 const market={status:marketKnown?'observed-unverified':d?'historical-or-unknown':'unknown',regime:marketKnown?d.regime:'unknown',
  sourceRunId:selected?.hash??null,sourceAsOf:d?.asOf??null,tradeDate:d?.tradeDate??null,
  scope:'selected-frozen-index-direction-only',meaning:d?.regimeMeaning??'没有已封存的市场环境证据',
  conclusion:marketKnown?({'index-up':'已封存的同期指数方向向上','index-down':'已封存的同期指数方向向下','index-flat':'已封存的同期指数方向持平'})[d.regime]:
   d&&!currentMarket?'现有市场证据来自其他交易日，今天的状态未知':d&&!marketUsable?'原封存市场资料含失效或不一致声明，市场方向未知':'今天的市场状态证据不足'};
 const linkageCurrent=marketUsable&&marketLinkage?.tradeDate===d.tradeDate&&currentMarket&&marketLinkage.sourceRunId===selected.hash&&marketLinkage.asOf===d.asOf;
 const directions=linkageCurrent?list(marketLinkage.boards).filter(b=>b?.category==='industry'&&b.breadth?.coverage>=.8)
  .slice(0,5).map(b=>({code:b.code,name:b.name,relativeReturn:b.relativeReturn??null,breadth:b.breadth,
   concentration:b.concentration??null,phase:b.historyEvidence?.phase??null,sourceRunId:selected.hash,tradeDate:d.tradeDate,
   meaning:'原观察范围内的行业相对表现；完整主线、持续性和拥挤结论需原详情证据'})):[];
 const originalRows=screen?list(screen.data.rows):[],symbols=new Map(),signals=new Map();
 for(const r of originalRows){if(!r)continue;symbols.set(r.symbol,(symbols.get(r.symbol)||0)+1);const id=r.researchContext?.signalId;if(typeof id==='string'&&id.trim())signals.set(id,(signals.get(id)||0)+1);}
 const candidates=originalRows.filter(r=>r&&typeof r==='object').map(r=>candidateProjection(r,screen,asOf,symbols.get(r.symbol)>1||signals.get(r.researchContext?.signalId)>1));
 // Keep the original scanner order. Counts of strategies or shared factors do
 // not add votes and no minimum number of daily candidates is imposed.
 const priority=[],watch=[],dispositions=[];
 for(const c of candidates){
  let destination,reason;
  if(c.identityConflict){destination='unknown';reason=c.reasons[0];}
  else if(c.eligible&&priority.length<priorityLimit){destination='priority';reason='原筛选与本次证据完整性条件满足';priority.push(c);}
  else if(c.eligible){destination='omitted';reason='优先展示上限；原筛选与全部依据保留';}
  else if(c.originalStatus==='selected'&&c.current&&!c.expired&&watch.length<watchLimit){destination='watch';reason=c.reasons[0];watch.push(c);}
  else {destination=c.expired?'expired':c.originalStatus==='rejected'?'rejected':c.current&&c.originalStatus==='selected'?'omitted':'unknown';
   reason=destination==='omitted'?'观察展示上限；原筛选与全部依据保留':c.reasons[0]||'未满足优先条件';}
  dispositions.push({symbol:c.symbol,originalRank:c.originalRank,destination,reason});
 }
 const changes={screen:screenChanges(priorScreen,screen),analysis:{sourceRunId:selected?.hash??null,previousRunId:previous?.hash??null,
  ...(selected?conditionChanges(selected.data,previous?.data):{status:'no-observation',changes:[],systemChanges:[],assessmentChanges:[]})}};
 const riskReasons=unique([...list(d?.decisionAssessment?.blockers).map(x=>text(x)),...candidates.flatMap(c=>c.counterEvidence)]);
 const noOpportunityReason=priority.length?null:!priorityLimit&&candidates.some(c=>c.eligible)?'原条件合格候选存在，但本次优先展示上限为零；详情仍保留在原筛选档案':!screen?'没有已封存的筛选结果':!candidates.length?'本次原扫描没有候选':
  '没有同时满足原筛选、当日来源、版本、期限、风险及完整证据的优先候选；缺口与拒绝原因保留在原档案';
 return {schemaVersion:1,mode:'frozen-daily-research-conclusion',asOf,viewDate:day(asOf),
  sourceScreenId:screen?.hash??null,sourceScreenAsOf:screen?.data.asOf??null,sourceRunId:selected?.hash??null,
  scope:'original-screen-and-selected-analysis; no-cross-time-candidate-enrichment',market,directions,priority,watch,
  noOpportunityReason,risks:{total:riskReasons.length,rows:riskReasons.slice(0,12),omitted:Math.max(0,riskReasons.length-12)},changes,
  coverage:{input:candidates.length,eligible:candidates.filter(c=>c.eligible).length,priority:priority.length,watch:watch.length,
   omitted:dispositions.filter(r=>r.destination==='omitted').length,rejected:dispositions.filter(r=>r.destination==='rejected').length,
   expired:dispositions.filter(r=>r.destination==='expired').length,unknown:dispositions.filter(r=>r.destination==='unknown').length,
   priorityLimit,watchLimit,context:screen?.data.researchContextCoverage??null},dispositions,
  delivery:{status:'report-only',messageId:null,originalSignalIds:unique([...priority,...watch].map(c=>c.signalId)),
   policy:'existing-queue-and-A/B/C-subscription-admission-required; no-send-authority'},
  limitations:['仅整理原封存观察，数据不足保持未知；没有当日完整资料时不会把历史判断包装成今天的事实',
   '优先列表表示研究核查顺序；不构成交易许可、独立支持份数或上涨概率',
   '扫描未覆盖与撤销分别记录；更正及通知必须关联原消息并经过原授权规则'],...FLAGS};
}
function renderDailyConclusion(summary){
 if(summary?.mode!=='frozen-daily-research-conclusion'||summary.canTrade!==false||summary.canNotify!==false)return '';
 const join=xs=>xs.length?xs.join('；'):'暂无足够证据';
 return ['研究结论 · '+summary.viewDate,'市场：'+summary.market.conclusion,
  '方向：'+join(summary.directions.map(b=>b.name+'（行业观察）')),
  '优先候选：'+(summary.priority.length?join(summary.priority.map(c=>c.symbol+' '+c.name+'，期限 '+JSON.stringify(c.horizon))):summary.noOpportunityReason),
  '观察名单：'+join(summary.watch.map(c=>c.symbol+' '+c.name+'，待 '+join(c.waiting.length?c.waiting:c.reasons.slice(0,2)))),
  '风险：'+join(summary.risks.rows),'变化：'+summary.changes.screen.total+' 项筛选变化；完整条件及原引用见研究档案',
  '来源：'+(summary.sourceScreenId??summary.sourceRunId??'无可用档案'),'研究观察不提供成交许可或上涨概率'].join('\n');
}
module.exports={buildDailyConclusion,renderDailyConclusion};
