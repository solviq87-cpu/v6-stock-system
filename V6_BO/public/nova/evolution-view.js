import {createPublicationReader} from './published-research-contract.mjs';
import {h,button,field,section,empty,table,format,dateTime,downloadJSON,professionalDetails} from './ui.js';
import {evidenceFacts} from './card-system.mjs';
import {createPublishedResearch} from './published-research-view.mjs';
import {createResearchStatusCard} from './research-status-card.mjs';
import {createSealedResearchCatalogue} from './sealed-research-catalogue.mjs';
import {similarCaseReadout} from './similar-case-readout.mjs';
import {researchCutoffInput} from './product-workspaces.mjs';
import {isSensitiveKey,scrubSensitiveString} from './phoenix-sensitive.mjs';

// Native, editor-only read model. All text is inserted as textContent by h().
const arr=x=>Array.isArray(x)?x:[];
const finite=x=>typeof x==='number'&&Number.isFinite(x);
const pct=x=>finite(x)?format(x)+'%':'待证据';
const label={all:'全部',selected:'入选',observe:'观察',upgraded:'升级',downgraded:'降级',rejected:'淘汰',reentered:'重新入选',invalidated:'失效',unknown:'未知',pass:'通过',fail:'未通过',partial:'部分可用',observed:'已观察',closed:'已闭合',current:'当前阶段',upcoming:'尚未开始',elapsed:'时段已过',missing:'缺少证据',available:'可用','not-evaluated':'尚不可评估','not-validated':'尚未验证','insufficient-data':'证据不足','insufficient-sample':'样本不足','observed-research-only':'研究观察','calendar-unknown':'日历未知','open-day':'交易日','closed-day':'休市','price-path-only':'价格路径观察',aligned:'方向一致',conflict:'存在分歧',up:'向上',down:'向下',flat:'横向',expired:'已过期',valid:'原条件有效',invalid:'失效','requires-review':'待核查',day:'日线',week:'周线',month:'月线',minute:'分时',evaluated:'已评估'};
Object.assign(label,{'requires-revalidation':'需要重新核验','research-valid':'研究条件仍有效','research-revalidated':'已完成研究复核',
 'inside-range':'原计划区间内','outside-range':'超出原计划区间','stop-condition':'触及原止损条件','target-condition':'触及原目标条件',
 'not-applicable':'不适用','clues-only':'仅有待核验线索','unverified-clue':'待核验线索',comparable:'同口径可比','not-comparable':'当前口径不可比',
 pending:'等待原回执',unavailable:'原证据不可用','separate-sources':'按来源分别统计',
 pathStatistics:'区间路径风险',equalWeight:'四策略等权研究',singleStrategies:'四套原策略',comparisons:'原策略与基准差值',
 nativeStrategy:'原策略同窗结果',netReturnDifferencePct:'净收益差（百分点）',maxDrawdownDifferencePct:'回撤差（百分点）',
 predefinedFusionConfigurations:'事先定义的融合配置数',meanCostDragPct:'平均成本拖累（百分点）',accountEquity:'是否为权威账户净值',
 independentObservations:'是否已证明统计独立',source:'来源',reason:'原因',status:'状态',evidence:'证据',coverage:'覆盖范围'});
Object.assign(label,{'descriptive-only':'描述性统计','research-only':'仅研究观察'});
const sections={workflow:'交易日研究流程',market:'市场、财务与信号',lifecycle:'候选与反向证据',research:'检验、竞争与融合',trades:'成交深度复盘',ai:'AI 质量与安全'};
const columns={code:'代码',name:'名称',status:'状态',relativeStrength:'相对强度',risk:'风险原因',score:'原评分',date:'观察日期',strategy:'策略',source:'来源',knownAt:'取得时间'};
const priorityNames={risk:'风险与失效条件',workflow:'当前研究阶段',candidates:'候选跟踪',market:'市场相对强度',research:'验证进度',trades:'成交复盘'};
const text=x=>x==null||x===''?'待证据':typeof x==='boolean'?(x?'是':'否'):Object.hasOwn(label,x)?label[x]:String(x);
const countText=x=>Number.isSafeInteger(x)&&x>=0?String(x):'未知';
const rowCountText=x=>Array.isArray(x)?String(x.length):'未知';
const defaults=()=>({groups:[],templates:[],columns:['code','name','status','relativeStrength','risk'],search:'',status:'all',activeGroup:'all',selectedCode:'',sectionOrder:Object.keys(sections),homepagePriority:['risk','workflow','candidates'],expanded:[],scrollTop:0,density:'comfortable'});
const select=(entries,value)=>h('select',{value},entries.map(([id,name])=>h('option',{value:id,selected:id===value},name)));
const facts=items=>h('dl',{class:'fy-facts'},items.map(([key,value])=>[h('dt',{},key),h('dd',{},text(value))]));
const list=items=>arr(items).length?h('ul',{},items.map(value=>h('li',{},typeof value==='object'?value.reason||value.text||value.label||value.id||'待证据':value))):h('p',{class:'fy-muted'},'暂无对应记录；缺失不等于条件通过。');
const details=(title,...children)=>h('details',{class:'fy-details'},h('summary',{},title),...children);
const rowTable=(defs,rows)=>table(defs.map(([name,get])=>({label:name,value:get})),arr(rows));
function evidence(value,depth=0){
 if(value==null)return h('p',{class:'fy-muted'},'尚无归档证据。');
 if(typeof value!=='object')return h('p',{},typeof value==='string'?scrubSensitiveString(value):text(value));
 if(depth>5)return h('p',{class:'fy-muted'},'完整层级可从私有导出查阅。');
 if(Array.isArray(value))return h('div',{class:'fy-stack'},value.length?value.slice(0,80).map((row,i)=>typeof row==='object'?details(text(row?.label||row?.name||row?.code||row?.id||('记录 '+(i+1))),evidence(row,depth+1)):h('p',{},text(row))):h('p',{class:'fy-muted'},'无记录。'),value.length>80?h('p',{},'页面展示前 80 项；完整记录保留在导出中。'):null);
 const scalars=[],nested=[];
 for(const [key,v]of Object.entries(value)){
  if(isSensitiveKey(key))continue;
  if(v&&typeof v==='object')nested.push(details(label[key]||key,evidence(v,depth+1)));
  else scalars.push([label[key]||key,typeof v==='number'&&/At$|asOf/.test(key)?dateTime(v):v]);
 }
 return h('div',{class:'fy-stack'},facts(scalars),nested);
}
function reportSummary(report){
 if(!report)return '尚无结果。';
 return [text(report.status),report.reason,arr(report.missing).filter(x=>typeof x==='string').join('；')].filter(Boolean).join(' · ');
}
// A competition covers the workspace's common candidates, not the stock in
// the query field. Keep the backend's provider, versions and horizon together.
const competitionNames={fourteen:'十四条',bazi:'八字口诀',gpt:'GPT 五策略',python:'Python 三轮'};
const environmentNames={'index-up':'上证上涨','index-down':'上证下跌','index-flat':'上证平盘'};
const providerNames={tencent:'腾讯行情',eastmoney:'东方财富','native-replay':'原生回放'};
const named=(dict,key)=>Object.hasOwn(dict,key)?dict[key]:'未知';
// Legacy buckets can carry a direction label even when the original index
// observation was never frozen. The picker and the body must agree.
const knownDirection=g=>g.regimeEvidence?.status==='frozen'&&Object.hasOwn(environmentNames,g.regime);
function competitionFacts(g,s){
 const a=s.applicability,i=s.invalidation,r=s.riskExposure,u=s.statisticalUncertainty;
 const known=knownDirection(g)&&
  arr(a?.applicableRegimes).length===1&&a.applicableRegimes[0]===g.regime&&
  ['single-environment-observed','covered-environments-observed'].includes(a.status);
 const missing=arr(a?.uncoveredRegimes).map(key=>named(environmentNames,key));
 const scope=known?'仅限同日'+named(environmentNames,g.regime)+
  (missing.length?'。未覆盖'+missing.join('、'):'。其他行情下能否沿用仍未知'):
  '环境未知或原始证据不全。补齐同日上证涨跌、来源与取得时间后复核。';
 const conditions=arr(i?.conditions).filter(x=>typeof x==='string'&&x.trim())
  .map(x=>x.replace('regime证据身份/hash/日期','环境证据的身份、摘要或日期'));
 const gate=g.rankingConclusion?.gate;
 const hasCounts=(...items)=>items.every(n=>Number.isSafeInteger(n)&&n>=0);
 const countsKnown=hasCounts(u?.commonSamples,u?.commonDates,u?.nonOverlappingPeriods);
 const sample=countsKnown?countText(u.commonSamples)+' 个共同样本，跨 '+countText(u.commonDates)+' 个信号日，'+
  countText(u.nonOverlappingPeriods)+' 个不重叠区间。区间之间仍可能相关。':'缺共同样本与日期统计，无法判断稳定性。';
 const gap=countsKnown&&u.status==='insufficient-common-samples'&&hasCounts(gate?.requiredCommonSamples,gate?.requiredCommonDates)&&
  (u.commonSamples<gate.requiredCommonSamples||u.commonDates<gate.requiredCommonDates)
  ?'样本不足，积累到 '+countText(gate.requiredCommonSamples)+' 个共同样本和 '+countText(gate.requiredCommonDates)+' 个信号日后再评估。':'';
 const risk=r?.status==='descriptive-only'&&finite(r.exposurePct)&&hasCounts(r.passed,r.rejected,r.commonSamples)&&
  r.passed+r.rejected===r.commonSamples&&r.commonSamples===g.commonSamples?
  '通过 '+countText(r.passed)+' / '+countText(r.commonSamples)+'（'+pct(r.exposurePct)+'），未通过 '+countText(r.rejected)+
  (finite(r.pathMaxDrawdownPct)?'。纸面路径最大回撤 '+pct(r.pathMaxDrawdownPct)+'。':'。纸面回撤未知，需补齐非重叠区间的完整价格路径。')+
  (r.passed===0?'没有通过样本，无法估算尾部表现。':finite(r.selectedTailMean5Pct)?
  '通过样本中最差 5% 的平均净变化 '+pct(r.selectedTailMean5Pct)+'（'+countText(s.selectedOutcome?.tailCount)+' 个样本）。':
  '缺少通过样本的净变化，补齐后才能估算尾部表现。'):
  '缺少同口径纸面观察，补齐原判断、成本和成熟结果后再评估。';
 return h('div',{class:'fy-stack'},
  h('header',{},h('h3',{},named(competitionNames,s.system)+' · '+(g.versions?.[s.system]||'版本未知')),
   h('p',{},'个股行情 · '+named(providerNames,g.provider)+' · 不复权 · '+countText(g.distinctSymbols)+' 只证券')),
  evidenceFacts([['适用范围',scope],['风险暴露',risk],['统计不确定性',sample+gap],
   ['失效条件',conditions.length?conditions.join('。')+'。上述条件仅限制证据的使用，策略本身何时失效尚未确认。':
    '缺少原失效条件，需由研究和策略负责人核实后重评。']]));
}
// Before rendering either the summary or its raw disclosure, reconcile the
// reported row and candidate totals with the four distinct versioned systems.
// Missing optional risk fields keep the existing unknown readout.
function competitionReconciles(c,asOf){
 const d=c.denominator,ids=Object.keys(competitionNames),count=x=>Number.isSafeInteger(x)&&x>=0;
 const total=o=>o&&Object.values(o).every(count)?Object.values(o).reduce((n,x)=>n+x,0):null;
 if(d?.reconciled!==true||![d.inputRows,d.candidateMemberRows,d.rowExclusionTotal,d.identifiableCandidates,
    d.identifiableCandidatesSeen,d.candidatesExcludedBeforeGrouping,d.excludedCandidates,d.commonCandidates,d.duplicateIdenticalRows].every(count)||
    d.inputRows!==d.candidateMemberRows+d.rowExclusionTotal||total(c.rowExclusions)!==d.rowExclusionTotal||
    d.identifiableCandidatesSeen!==d.identifiableCandidates+d.candidatesExcludedBeforeGrouping||
    d.identifiableCandidates!==d.commonCandidates+d.excludedCandidates||total(c.candidateExclusions)!==d.excludedCandidates||
    ids.length*d.commonCandidates+d.duplicateIdenticalRows>d.candidateMemberRows||c.commonSamples!==d.commonCandidates)return false;
 const seen=new Set();let samples=0;
 for(const g of c.groups){
  if(!g||seen.has(g.id)||!count(g.commonSamples)||!g.commonSamples||
    ![g.distinctSymbols,g.commonDates].every(n=>count(n)&&n>0&&n<=g.commonSamples)||
    !Array.isArray(g.systems)||g.systems.length!==ids.length)return false;
  seen.add(g.id);samples+=g.commonSamples;
  const env=g.regimeEvidence,range=env?.knownAtRange;
  if(range!=null&&(!Array.isArray(range)||range.length!==2||!range.every(count)||range[0]<=0||range[0]>range[1]||range[1]>asOf))return false;
  if(env&&(!count(env.frozenSamples)||!count(env.unknownSamples)||env.frozenSamples+env.unknownSamples!==g.commonSamples||
    env.status==='frozen'&&(env.unknownSamples!==0||knownDirection(g)&&!range)))return false;
  for(const id of ids){
   const s=g.systems.find(x=>x?.system===id),v=g.versions?.[id];
   if(!s||typeof v!=='string'||!v.trim()||v.length>256||s.version!==undefined&&v!==s.version||
      !count(s.passed)||!count(s.rejected)||s.passed+s.rejected!==g.commonSamples||s.commonSamples!==g.commonSamples||
      s.exposurePct!==100*s.passed/g.commonSamples)return false;
   const r=s.riskExposure,u=s.statisticalUncertainty;
   if(r&&(r.passed!==s.passed||r.rejected!==s.rejected||r.exposurePct!==s.exposurePct||
      r.commonSamples!==g.commonSamples||r.commonDates!==g.commonDates))return false;
   if(u&&(u.commonSamples!=null&&u.commonSamples!==g.commonSamples||u.commonDates!=null&&u.commonDates!==g.commonDates||
      u.nonOverlappingPeriods!=null&&u.nonOverlappingPeriods!==s.nonOverlappingPeriods))return false;
  }
 }
 return samples===c.commonSamples;
}
export function competitionPanel(c,{asOf,horizon}){
 const title='四策略竞争',wait=reason=>section(title,'研究工作区 · 共同候选',
  h('p',{class:'fy-note'},reason+' 暂不能判断适用范围、失效条件、风险暴露和统计不确定性。'));
 if(!c||!Array.isArray(c.groups))return wait('未收到原策略比较报告，请刷新证据。');
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now()||c.asOf!==asOf||
  c.groups.some(g=>g?.horizon!==horizon||g.regimeEvidence?.knownAtRange?.[1]>asOf))
  return wait('比较报告的截止时间、证据时点或观察窗口与本次查询不符，请重新读取。');
 if(c.researchOnly!==true||c.canTrade!==false||c.canNotify!==false||c.productionWeightsChanged!==false||
  c.autoPromotion!==false||c.canTrain===true||!competitionReconciles(c,asOf))
  return wait('研究用途或共同样本分母尚未核对，请核实原报告后刷新。');
 const raw=professionalDetails('专业指标、原始样本与检验限制',evidence(c));
 const description='工作区共同候选 · T+'+horizon+' · 截至 '+dateTime(asOf)+'（北京时间）';
 if(!c.groups.length)return section(title,description,
  h('p',{class:'fy-note'},(c.reason||'缺少共同样本')+'。适用范围、失效条件、风险暴露和统计不确定性均未知。积累同窗原判断、行情及成熟结果后再评估。'),raw);
 const groups=select(c.groups.map((g,index)=>[String(index),
  '第 '+(index+1)+' 组 · '+(knownDirection(g)?environmentNames[g.regime]:'环境未核实')]),'0');
 const systems=select(Object.entries(competitionNames),'fourteen');
 groups.setAttribute('aria-label','环境分组');systems.setAttribute('aria-label','原体系');
 const body=h('div',{'aria-live':'polite'});
 function show(){
  const g=c.groups[Number(groups.value)];
  const rows=arr(g?.systems).filter(s=>s?.system===systems.value);
  body.replaceChildren(rows.length===1?competitionFacts(g,rows[0]):
   h('p',{class:'fy-note'},'该组缺少唯一的体系记录，暂不展示指标。请核对版本和样本后重读。'));
 }
 groups.addEventListener('change',show);systems.addEventListener('change',show);show();
 return section(title,description,
  h('p',{},'仅比较四个原体系的纸面结果。通过比例不代表账户仓位，单一环境或期限不能证明长期优势。排名另需独立验证。'),
  h('div',{class:'fy-research-status fy-stack','data-competition-scope':true},
   h('div',{class:'fy-toolbar'},field('环境分组',groups),field('原体系',systems)),body),raw);
}
// C23 candidate-research identity for statistics.stratified conclusions.
// Presentation only: a missing backend field stays 未判定, and no value here
// promotes a conclusion (or the nine-axis score) into a formal strategy.
export const EVOLUTION_NINE_AXIS_NOTE='九项评分（九维雷达）与本分层结论均为候选研究评分/结论，未验证、不晋级正式策略；缺失维度与缺失字段标未判定、不补零、不标正常。';
const stratifiedStatus={active:'研究结论（未晋级）',withdrawn:'已撤回',superseded:'已被取代',degraded:'近期退化（研究观察）',improved:'近期改善（研究观察）',inconclusive:'差异不确定',unverified:'未独立验证','independently-verified':'已独立验证（仍不晋级）','research-only':'仅研究观察','not-evaluated':'尚不可评估'};
const identityBool=(value,yes,no)=>value===true?yes:value===false?no:'未判定';
const identityText=value=>typeof value==='string'&&value.trim()?value.trim():'未判定';
const stratifiedText=value=>Object.hasOwn(stratifiedStatus,value)?stratifiedStatus[value]:identityText(value);
export function stratifiedConclusionLines(c){
 if(!c||typeof c!=='object'||Array.isArray(c))return ['分层结论未判定 · 后端未返回该条结论，不推断为正式策略'];
 const factor=c.candidateFactor&&typeof c.candidateFactor==='object'&&!Array.isArray(c.candidateFactor)?c.candidateFactor:null;
 const promotion=Object.hasOwn(c,'promotionEligible')?c.promotionEligible:factor?.promotionEligible;
 const shadow=Object.hasOwn(c,'shadowWorkerEligible')?c.shadowWorkerEligible:factor?.shadowWorkerEligible;
 const validated=Object.hasOwn(c,'validated')?c.validated:factor?.validated;
 const range=Array.isArray(c.signalDateRange)&&c.signalDateRange.length===2?c.signalDateRange.join(' → '):'未判定';
 return [
  '候选研究身份 · '+(Object.hasOwn(competitionNames,c.system)?competitionNames[c.system]:identityText(c.system))+
   ' · T+'+(Number.isSafeInteger(c.horizon)&&c.horizon>0?c.horizon:'未判定')+
   ' · 环境 '+(Object.hasOwn(environmentNames,c.regime)?environmentNames[c.regime]:'未判定')+
   ' · 状态 '+stratifiedText(c.status)+' · 验证 '+stratifiedText(c.verificationStatus),
  '晋级正式策略：'+(promotion===false?'否（不晋级）':promotion===true?'原字段为是，须统一裁定，前端不晋级':'未判定')+
   ' · 影子工作者：'+identityBool(shadow,'原字段为可启用，须统一裁定','否（未启用）')+
   ' · 已验证：'+identityBool(validated,'原字段为是，须统一裁定','否')+
   (factor?' · 候选因子 '+identityText(factor.id)+' · 版本 '+identityText(factor.version):' · 候选因子：未判定（后端未返回 candidateFactor）'),
  '共同样本 '+(Number.isSafeInteger(c.commonSamples)&&c.commonSamples>=0?c.commonSamples:'未判定')+
   ' · 平均净变化 '+(finite(c.meanNetReturnPct)?pct(c.meanNetReturnPct):'未判定')+
   ' · 信号日 '+range+
   ' · 时间窗 '+stratifiedText(c.timeWindowStatus)+' · 分数分层 '+stratifiedText(c.scoreStatus)+
   ' · 环境分层 '+stratifiedText(c.weatherStatus)+' · 基准超额 '+stratifiedText(c.benchmarkStatus),
  '环境范围 '+identityText(c.environmentScope)+' · 环境限定 '+identityText(c.environmentQualification)+
   (c.crossHorizon?' · 跨期限 '+stratifiedText(c.crossHorizon.status)+' · 限定 '+identityText(c.crossHorizon.qualification):' · 跨期限：未判定')+
   ' · 输入可知时点 '+(Number.isSafeInteger(c.inputKnownAt)&&c.inputKnownAt>0?dateTime(c.inputKnownAt):'未判定')
 ];
}
export function stratifiedCandidateSummary(stratified){
 if(!stratified||typeof stratified!=='object'||Array.isArray(stratified)||!Array.isArray(stratified.conclusions))
  return {present:false,status:'undetermined',conclusions:[],
   lines:['分层候选结论未判定 · 后端未返回 statistics.stratified.conclusions，不推断为正式策略，也不标正常',EVOLUTION_NINE_AXIS_NOTE]};
 const conclusions=stratified.conclusions.map(stratifiedConclusionLines);
 const ranked=Array.isArray(stratified.ranking?.ranked)?stratified.ranking.ranked:null;
 const lines=[
  '分层评估状态 '+stratifiedText(stratified.status)+
   ' · 结论 '+stratified.conclusions.length+' 条'+
   (stratified.reason?' · '+stratified.reason:'')+
   ' · 排名 '+(ranked?ranked.length+' 条入围（研究排名，不晋级、不调权）':'未判定（后端未返回 ranking.ranked）'),
  EVOLUTION_NINE_AXIS_NOTE,
  ...arr(stratified.limitations).filter(x=>typeof x==='string'&&x.trim()).map(x=>'限制：'+x)
 ];
 const allNotPromoted=stratified.conclusions.length>0&&stratified.conclusions.every(c=>c&&typeof c==='object'&&(Object.hasOwn(c,'promotionEligible')?c.promotionEligible:c.candidateFactor?.promotionEligible)===false);
 return {present:true,status:allNotPromoted?'candidate-research':'undetermined',conclusions,lines};
}
export function stratifiedPanel(stratified){
 const summary=stratifiedCandidateSummary(stratified);
 return section('分层候选结论（候选研究）','statistics.stratified · 四维分层描述性结论，未独立验证不进排名、不晋级',
  h('div',{class:'fy-candidate-research','data-stratified-candidate':summary.status},
   summary.lines.map(line=>h('p',{class:'fy-note'},line)),
   summary.conclusions.length?summary.conclusions.map(lines=>h('article',{class:'fy-metric'},
    lines.map(line=>h('p',{},line)))):h('p',{class:'fy-muted'},'暂无分层结论记录；缺失不等于条件通过。')),
  professionalDetails('分层原始样本与检验限制',evidence(stratified)));
}
function riskSummary(r){
 const counter=r.workflow?.counterEvidence,validity=r.market?.signalValidity;
 return [...arr(counter?.opposition).map(x=>x.reason||x.text),...arr(r.market?.financialHealth?.risks).map(x=>x.reason),...arr(validity?.reasons)].filter(Boolean).join('；')||'缺少可核对的风险结论，请检查来源与失效条件。';
}
function priorityCard(id,r){
 const w=r.workflow||{},s=r.statistics||{};
 const messages={risk:riskSummary(r),workflow:arr(w.workflow?.stages).find(x=>x.status==='current')?.label||text(w.workflow?.calendarStatus),candidates:'已记录 '+countText(w.lifecycle?.total)+' 次变化 · 当前 '+rowCountText(w.lifecycle?.current)+' 只',market:reportSummary(r.market?.relativeStrength),research:reportSummary(s.competition),trades:'可核对结算 '+rowCountText(w.trades?.rows)+' 笔 · 未核验 '+rowCountText(w.trades?.unverified)+' 笔'};
 return h('article',{class:'fy-metric','data-priority':id},h('small',{},priorityNames[id]),h('p',{},messages[id]||'待证据'));
}

export function renderEvolution(ctx){
 if(!ctx.canEdit)return empty('需要研究编辑权限','请使用已获批的编辑设备登录。');
 const memory=ctx.viewMemory||{};
 const root=h('div',{class:'fy-stack fy-evolution','data-testid':'evolution-workbench'});
 const status=h('output',{class:'fy-note',role:'status','aria-live':'polite'},'正在读取原研究档案…');
 const selectionNotice=h('div',{class:'fy-evolution-selection',role:'status'});
 const summary=h('div',{class:'fy-grid fy-evolution-priorities'}),panels=h('div',{class:'fy-stack'}),settings=h('div',{class:'fy-stack'});
 const symbol=h('input',{value:/^\d{6}$/.test(ctx.stock||'')?ctx.stock:'',inputmode:'numeric',maxlength:6,pattern:'[0-9]{6}',placeholder:'六位证券代码','aria-label':'研究证券代码'});
 const at=h('input',{type:'datetime-local','aria-label':'历史时点（北京时间）'}),horizon=select([['1','1 个交易日'],['5','5 个交易日'],['20','20 个交易日'],['60','60 个交易日']],'5');
 at.step='.001';
 const verify=createPublicationReader();
 const published=createPublishedResearch(ctx,{verify,getScope:()=>({symbol:symbol.value.trim(),asOf:at.value?Date.parse(at.value+'+08:00'):Date.now(),explicitCutoff:!!at.value})});
 const researchStatus=createResearchStatusCard(ctx,{verify,getScope:()=>({symbol:symbol.value.trim(),asOf:at.value?Date.parse(at.value+'+08:00'):Date.now()})});
 const sealed=createSealedResearchCatalogue(ctx,{getScope:()=>({symbol:symbol.value.trim(),asOf:at.value?Date.parse(at.value+'+08:00'):Date.now()})});
 const search=h('input',{type:'search',maxlength:120,placeholder:'代码、名称或风险原因','aria-label':'候选搜索'}),state=select(Object.entries(label).filter(([k])=>['all','selected','observe','upgraded','downgraded','rejected','reentered','invalidated','unknown'].includes(k)),'all'),group=select([['all','全部分组']],'all');
 state.setAttribute('aria-label','生命周期状态');group.setAttribute('aria-label','自选分组');horizon.setAttribute('aria-label','观察窗口');
 let data=null,competition=null,draft=defaults(),revision=0,epoch=0,dirty=false,loaded=false,saving=false,pending=null,diagnostics=null,draftTurn=0,layoutReceiptTurn=0;
 if(memory.evolution){draft={...defaults(),...memory.evolution.draft};revision=memory.evolution.revision||0;dirty=memory.evolution.dirty===true;symbol.value=memory.evolution.symbol||symbol.value;at.value=memory.evolution.at||'';horizon.value=memory.evolution.horizon||'5';}
 const linked=ctx.researchLink?.target==='lab/evolution'?ctx.researchLink:null;
 if(linked){symbol.value=linked.code;at.value=researchCutoffInput(linked);}
 const current=turn=>turn===epoch&&!ctx.signal?.aborted&&ctx.canEdit;
 function changed(){draftTurn++;dirty=true;pending=null;status.textContent='布局已修改，点击“保存双端布局”同步。';}
 function query(){
  const q=new URLSearchParams(),code=symbol.value.trim();if(code&&!/^\d{6}$/.test(code))throw Error('请输入六位证券代码。');if(code)q.set('symbol',code);
  if(at.value){const value=Date.parse(at.value+'+08:00');if(!Number.isSafeInteger(value)||value>Date.now())throw Error('历史时点必须是已经发生的北京时间。');q.set('asOf',String(value));}
  q.set('horizon',horizon.value);return q;
 }
 function capture(){
  draft.search=search.value;draft.status=state.value;draft.activeGroup=group.value;draft.selectedCode=symbol.value.trim();
  draft.expanded=[...panels.querySelectorAll('details[data-section][open]')].map(el=>el.dataset.section);
  draft.scrollTop=Math.min(10000000,Math.max(0,Math.round(document.scrollingElement?.scrollTop||0)));
  return structuredClone(draft);
 }
 function applyControls(){
  search.value=draft.search;state.value=draft.status;
  group.replaceChildren(...[['all','全部分组'],...draft.groups.map(g=>[g.id,g.name])].map(([id,name])=>h('option',{value:id},name)));group.value=draft.activeGroup;
  root.dataset.density=draft.density;
 }
 async function load({saved=false,restoreTurn=draftTurn,receiptTurn=layoutReceiptTurn}={}){
  published.refresh();sealed.refresh();researchStatus.refresh();
  const turn=++epoch;status.textContent='读取截至所选时点的研究证据…';reload.disabled=true;
  try{
   const requested=query(),r=await ctx.api('/api/research/evolution?'+requested,{signal:ctx.signal});if(!current(turn))return;
   if(!r.ok||r.result?.mode!=='fayo-intelligence-evolution')throw Error(r.error||'研究报告不可用。');
   if(requested.has('symbol')&&r.result.code!==requested.get('symbol')||requested.has('asOf')&&r.result.asOf!==Number(requested.get('asOf')))throw Error('返回的研究证券或历史截点不匹配。');
   // The original archive chooses the initial symbol. Read that explicit
   // symbol once more so the server can attach its existing live quote.
   if(!requested.has('symbol')&&/^\d{6}$/.test(r.result.code||'')){symbol.value=r.result.code;return await load({saved,restoreTurn,receiptTurn});}
   competition=competitionPanel(r.result.statistics?.competition,{asOf:r.result.asOf,horizon:Number(requested.get('horizon'))});
   data=r.result;diagnostics=null;
   if(Object.hasOwn(data,'publishedResearch')){published.replace(data.publishedResearch);researchStatus.replace(data.publishedResearch);}
   let retainedRestore=false,staleRestore=false;
   if((!loaded&&!memory.evolution)||saved){
    const preferences=data.workflow.preferences;
    staleRestore=saved&&(receiptTurn!==layoutReceiptTurn||preferences.revision<revision);
    retainedRestore=saved&&(staleRestore||restoreTurn!==draftTurn);
    if(retainedRestore){draft=capture();if(restoreTurn!==draftTurn)dirty=true;}
    else{draft={...defaults(),...preferences.value};if(!preferences.revision)draft.expanded=['workflow','market','lifecycle','research'];dirty=false;pending=null;}
    revision=Math.max(revision,preferences.revision);
   }
   if(!retainedRestore)applyControls();if(!symbol.value)symbol.value=data.code||draft.selectedCode;
   const formDraft=[...settings.querySelectorAll('input:not([type=checkbox]):not([type=radio])')].map((el,index)=>({index,value:el.value,focused:el===document.activeElement}));
   loaded=true;if(!retainedRestore)renderSettings();render();
   const fields=[...settings.querySelectorAll('input:not([type=checkbox]):not([type=radio])')];
   for(const saved of formDraft){const el=fields[saved.index];if(el){el.value=saved.value;if(saved.focused)el.focus({preventScroll:true});}}
   status.textContent=(retainedRestore?(staleRestore?'较早恢复回执未覆盖当前布局 · 本页版本 '+revision:'恢复等待期间的新修改仍未保存，请再次保存。'):(dirty?'证据已刷新，未保存的布局仍保留。':'已读取 · 布局版本 '+revision))+' · 研究证券 '+(data.code||'未选择')+' · 证据时点 '+dateTime(data.asOf);
   exportButton.disabled=diagnosticButton.disabled=false;save.disabled=saving||!ctx.canEdit;
   if(!retainedRestore&&(saved||!memory.evolution))requestAnimationFrame(()=>{if(current(turn))window.scrollTo({top:draft.scrollTop,behavior:'instant'});});
  }catch(error){if(current(turn)){status.textContent=(error.message||'读取失败，已有输入保留。')+(data?' · 保留原报告 '+data.code+' · 截点 '+dateTime(data.asOf):'');if(!data)panels.replaceChildren(empty('研究档案暂不可用','可稍后重新读取；当前输入仍保留。'));}}
  finally{if(current(turn))reload.disabled=false;}
 }
 async function saveLayout(){
  if(saving||!loaded||!ctx.canEdit||ctx.signal?.aborted)return;saving=true;save.disabled=true;
  try{
   const value=capture(),turn=draftTurn,key=JSON.stringify({value,expectedRevision:revision});if(!pending||pending.key!==key)pending={key,requestId:'evolution_'+crypto.randomUUID().replaceAll('-','')};
   const r=await ctx.api('/api/research/evolution',{method:'POST',body:{action:'preferences',requestId:pending.requestId,expectedRevision:revision,value},signal:ctx.signal});
   if(ctx.signal?.aborted||!ctx.canEdit)return;if(!r.ok)throw Error(r.error||'保存未完成。');
   // The receipt confirms the submitted snapshot, not edits made while it was pending.
   // Browser focus/reflow may move the viewport without editing layout content.
   const latest=capture(),moved=latest.scrollTop!==value.scrollTop,
    newer=turn!==draftTurn||JSON.stringify({...latest,scrollTop:value.scrollTop})!==JSON.stringify(value);
   const inputs=[...settings.querySelectorAll('input:not([type=checkbox]):not([type=radio])')].map(el=>({label:el.getAttribute('aria-label'),value:el.value,focused:el===document.activeElement,start:el.selectionStart,end:el.selectionEnd}));
   const confirmedRevision=r.result.revision;layoutReceiptTurn++;
   revision=Math.max(revision,confirmedRevision);draft=newer?latest:{...r.result.value,scrollTop:latest.scrollTop};dirty=newer;pending=null;
   // Live edits already own the DOM, including select/checkbox focus.
   if(!newer){
    applyControls();renderSettings();render();
    for(const saved of inputs){
     const el=[...settings.querySelectorAll('input')].find(input=>input.getAttribute('aria-label')===saved.label);
     if(el){el.value=saved.value;if(saved.focused){el.focus({preventScroll:true});if(saved.start!==null)el.setSelectionRange(saved.start,saved.end);}}
    }
   }
   status.textContent=newer?'提交的布局快照已保存 · 版本 '+confirmedRevision+'；在途新修改仍未保存，请再次保存。':'双端布局已保存 · 版本 '+confirmedRevision+' · 刷新或从其他设备登录后可恢复。';
   if(confirmedRevision<revision)status.textContent+=' 本页已知版本 '+revision+'，较早回执未降低版本。';
   if(moved)status.textContent+=' 滚动位置保存的是提交快照；当前页面位置仍保留在本机。';
   if(inputs.some(input=>input.value))status.textContent+=' 分组或模板输入仍保留，添加后可保存。';
  }catch(error){if(!ctx.signal?.aborted)status.textContent=(error.message||'保存未完成。')+' 当前输入仍保留；版本冲突时可点击“恢复已保存布局”。';}
  finally{saving=false;if(!ctx.signal?.aborted)save.disabled=!loaded||!ctx.canEdit;}
 }
 const reload=button('刷新证据',()=>load(),'primary'),save=button('保存双端布局',saveLayout),restore=button('恢复已保存布局',()=>load({saved:true}));save.disabled=true;
 const exportButton=button('导出私有报告',async()=>{
  exportButton.disabled=true;
  try{const q=query();q.set('export','1');const r=await ctx.api('/api/research/evolution?'+q,{signal:ctx.signal});if(ctx.signal?.aborted)return;if(!r.ok)throw Error(r.error||'导出失败');downloadJSON('fayo-evolution-'+(r.result.code||'workspace')+'.json',r.result);status.textContent='已导出本次经授权重新读取的私有报告。';}
  catch(error){if(!ctx.signal?.aborted)status.textContent=error.message;}finally{if(!ctx.signal?.aborted)exportButton.disabled=!loaded;}
 });exportButton.disabled=true;
 const diagnosticButton=button('运行因果与稳定性检查',async()=>{
  diagnosticButton.disabled=true;const turn=epoch;status.textContent='正在检查原策略因果性与指标稳定性…';
  try{const q=Object.fromEntries(query()),r=await ctx.api('/api/research/evolution',{method:'POST',body:{action:'diagnostics',requestId:'diagnostic_'+crypto.randomUUID().replaceAll('-',''),...q},signal:ctx.signal,timeoutMs:60000});if(!current(turn))return;if(!r.ok)throw Error(r.error||'诊断未完成');diagnostics=r.result;render();status.textContent='检查已结束并保存；缺少真实输入的项目会注明尚不可评估。';}
  catch(error){if(current(turn))status.textContent=error.message;}finally{if(current(turn))diagnosticButton.disabled=false;}
 });diagnosticButton.disabled=true;
 const controls=section('研究进化工作台','原档案、原结算与原交易日历共同组成证据；每一项结论均保留其观察时点。',
  h('div',{class:'fy-toolbar'},field('研究证券',symbol),field('历史时点 · 北京时间',at),field('观察窗口',horizon)),
  h('div',{class:'fy-toolbar'},reload,save,restore,exportButton),selectionNotice,status,
  h('div',{class:'fy-toolbar'},button('个股 K 线与原证据',()=>{const code=symbol.value.trim();if(/^\d{6}$/.test(code))ctx.selectStock?.(code);else status.textContent='请选择六位证券代码。';},'quiet'),
   button('在原回测继续',()=>{const code=symbol.value.trim();ctx.navigate('lab','shortline-backtest'+(/^\d{6}$/.test(code)?'/'+code:''));},'quiet'),
   button('查看原结构化复盘',()=>{const code=symbol.value.trim();ctx.navigate('lab','shortline-review'+(/^\d{6}$/.test(code)?'/'+code:''));},'quiet')));
 root.append(controls,summary,details('我的布局与筛选模板',settings),researchStatus.node,published.node,sealed.node,panels);
 ctx.onStockSelection?.(({code})=>{
  if(ctx.signal?.aborted||!ctx.canEdit||!/^\d{6}$/.test(code||'')||code===symbol.value.trim())return;
  const follow=()=>{if(ctx.signal?.aborted||!ctx.canEdit)return;selectionNotice.replaceChildren();symbol.value=code;draft.selectedCode=code;void load();};
  const editing=root.contains(document.activeElement)&&document.activeElement.matches('input,select,textarea,[contenteditable=true]');
  const formDraft=[...settings.querySelectorAll('input:not([type=checkbox]):not([type=radio])')].some(el=>el.value);
  if(!dirty&&!editing&&!formDraft)follow();
  else selectionNotice.replaceChildren(h('p',{},'联动证券已改变；当前输入与布局仍保留。'),button('切换研究到 '+code,follow,'quiet'));
 });
 // Invalidate the previous read before blur, including a pending default-symbol lookup.
 for(const el of [symbol,at,horizon])el.addEventListener(el===symbol?'input':'change',()=>{
  published.refresh();sealed.refresh();researchStatus.refresh();
  epoch++;reload.disabled=false;diagnosticButton.disabled=exportButton.disabled=true;changed();
  status.textContent='查询条件已改变，请点击“刷新证据”。'+(data?'当前报告仍属于 '+(data.code||'未选择证券')+' · '+dateTime(data.asOf):'');
 });
 for(const el of [search,state,group])el.addEventListener(el===search?'input':'change',event=>{draft.search=search.value;draft.status=state.value;draft.activeGroup=group.value;changed();if(!event.isComposing)render();});
 search.addEventListener('compositionend',()=>{draft.search=search.value;changed();render();});
 ctx.signal?.addEventListener('abort',()=>{memory.evolution={draft:capture(),revision,dirty,symbol:symbol.value,at:at.value,horizon:horizon.value};epoch++;data=null;competition=null;diagnostics=null;panels.replaceChildren();summary.replaceChildren();settings.replaceChildren();},{once:true});
 function renderSettings(){
  settings.replaceChildren();const density=select([['comfortable','舒适'],['compact','紧凑']],draft.density);density.setAttribute('aria-label','显示密度');density.addEventListener('change',()=>{draft.density=density.value;applyControls();changed();});
  const groupName=h('input',{maxlength:40,placeholder:'例如：核心观察','aria-label':'新分组名称'}),symbols=h('input',{placeholder:'600000,000001','aria-label':'分组证券代码'});
  const groups=h('div',{class:'fy-stack'},draft.groups.map(g=>h('div',{class:'fy-toolbar'},h('span',{},g.name+' · '+g.symbols.join('、')),button('删除 '+g.name,()=>{draft.groups=draft.groups.filter(x=>x.id!==g.id);draft.templates=draft.templates.filter(x=>x.groupId!==g.id);if(draft.activeGroup===g.id)draft.activeGroup='all';applyControls();renderSettings();render();changed();},'quiet'))));
  const addGroup=button('添加自选分组',()=>{const name=groupName.value.trim(),codes=[...new Set(symbols.value.split(/[\s,，、]+/).filter(Boolean))];if(!name||codes.some(x=>!/^\d{6}$/.test(x))||codes.length>200||draft.groups.length>=20){status.textContent='请填写分组名及六位证券代码；每组最多 200 只，最多 20 组。';return;}draft.groups.push({id:'g_'+crypto.randomUUID().slice(0,8),name,symbols:codes});applyControls();renderSettings();changed();});
  const templateName=h('input',{maxlength:40,placeholder:'模板名称','aria-label':'筛选模板名称'}),templates=select([['','选择筛选模板'],...draft.templates.map(t=>[t.id,t.name])],'');
  templates.setAttribute('aria-label','已保存模板');
  templates.addEventListener('change',()=>{const t=draft.templates.find(t=>t.id===templates.value);if(!t)return;Object.assign(draft,{search:t.search,status:t.status,activeGroup:t.groupId,columns:[...t.columns]});applyControls();renderSettings();render();changed();});
  const saveTemplate=button('保存当前筛选为模板',()=>{const name=templateName.value.trim();if(!name||draft.templates.length>=20){status.textContent='请输入模板名称，最多保存 20 个。';return;}draft.templates.push({id:'t_'+crypto.randomUUID().slice(0,8),name,search:search.value,status:state.value,groupId:group.value,columns:[...draft.columns]});renderSettings();changed();});
  const checks=h('div',{class:'fy-toolbar'},Object.entries(columns).map(([id,name])=>{const control=h('input',{type:'checkbox',checked:draft.columns.includes(id)});control.addEventListener('change',()=>{if(control.checked)draft.columns.push(id);else if(draft.columns.length>1)draft.columns=draft.columns.filter(c=>c!==id);else control.checked=true;changed();render();});return field(name,control);}));
  const order=h('div',{class:'fy-evolution-order'},draft.sectionOrder.map((id,i)=>h('div',{class:'fy-toolbar'},h('span',{},(i+1)+' · '+sections[id]),button('上移 '+sections[id],()=>{if(i===0)return;[draft.sectionOrder[i-1],draft.sectionOrder[i]]=[id,draft.sectionOrder[i-1]];captureExpanded();renderSettings();render();changed();},'quiet'))));
  const priorities=h('div',{class:'fy-toolbar'},Object.entries(priorityNames).map(([id,name])=>{const c=h('input',{type:'checkbox',checked:draft.homepagePriority.includes(id),disabled:id==='risk'});c.addEventListener('change',()=>{draft.homepagePriority=c.checked?[...draft.homepagePriority,id]:draft.homepagePriority.filter(x=>x!==id);changed();render();});return field(name,c);}));
  settings.append(h('div',{class:'fy-toolbar'},field('显示密度',density),field('已保存模板',templates)),checks,
   h('div',{class:'fy-toolbar'},field('分组名称',groupName),field('分组证券',symbols),addGroup),groups,
   h('div',{class:'fy-toolbar'},field('筛选模板',templateName),saveTemplate),
   ...draft.templates.map(t=>button('删除模板 '+t.name,()=>{draft.templates=draft.templates.filter(x=>x.id!==t.id);renderSettings();changed();},'quiet')),
   details('区块顺序',order),details('首页优先信息',priorities),h('p',{class:'fy-muted'},'保存会同步自选分组、筛选模板、栏目、区块顺序、首页优先信息、展开状态和当前页面位置。'));
 }
 function captureExpanded(){draft.expanded=[...panels.querySelectorAll('details[data-section][open]')].map(x=>x.dataset.section);}
 function panel(id,description,...children){
  const node=h('details',{class:'fy-panel fy-evolution-panel','data-section':id,open:draft.expanded.includes(id)},h('summary',{},h('span',{},sections[id]),h('small',{},description)),h('div',{class:'fy-stack'},...children));
  node.addEventListener('toggle',()=>{if(ctx.signal?.aborted||!node.isConnected)return;captureExpanded();});return node;
 }
 function render(){
  if(!data)return;const focused=document.activeElement,selection=focused===search?[search.selectionStart,search.selectionEnd]:null;
  const m=data.market||{},w=data.workflow||{},s=data.statistics||{},similar=data.similar||{};
  summary.replaceChildren(...draft.homepagePriority.map(id=>priorityCard(id,data)));
  const stages=arr(w.workflow?.stages);
  const workflow=panel('workflow',text(w.workflow?.calendarStatus)+' · '+text(w.workflow?.day),
   h('div',{class:'fy-evolution-stages'},stages.map(row=>h('article',{class:'fy-evolution-stage '+(row.status==='current'?'is-current':'')},
    h('h3',{},row.label||row.name||row.id),h('p',{},text(row.status)+' · '+countText(row.evidenceCount)+' 条来源引用'),h('p',{class:'fy-muted'},row.reason),
    details('阶段证据与待办',h('p',{},'阶段截止：'+dateTime(row.evaluatedThrough)),
     ...arr(row.sections).map(part=>details(part.title+' · '+text(part.status)+' ('+part.count+')',part.note?h('p',{},part.note):null,
      arr(part.missing).length?list(part.missing):null,evidence(part.rows))),
     arr(row.nextChecks).length?section('待处理事项','',list(row.nextChecks)):null,
     arr(row.originalRiskItems).length?section('原日报未解决风险','',evidence(row.originalRiskItems)):null),
    button('打开相关记录',()=>ctx.navigate('lab',row.id==='post-market'?'shortline-review':'records'),'quiet')))),details('阶段来源与时点',evidence(w.workflow)));
  const rs=m.relativeStrength||{},mt=m.multiTimeframe||{},fin=m.financialHealth||{},valid=m.signalValidity||{};
  const op=fin.operatingReview;
  const market=panel('market',text(rs.status)+' · '+text(valid.status),
   section('相对强弱',reportSummary(rs),rowTable([['基准',x=>x.label+' '+x.id],['窗口',x=>x.window+' 日'],['个股',x=>pct(x.stockReturnPct)],['基准收益',x=>pct(x.benchmarkReturnPct)],['超额百分点',x=>finite(x.excessPct)?format(x.excessPct):'待证据'],['识别 / 缺失',x=>arr(x.tags).join('、')||arr(x.missing).join('；')||text(x.status)]],rs.comparisons),details('因子与独立增量验证',evidence(rs.independentGain))),
   section('多周期确认与冲突',reportSummary(mt),rowTable([['周期',x=>text(x.period)],['状态',x=>text(x.status)],['方向',x=>text(x.direction)],['变化',x=>pct(x.returnPct)],['最后闭合',x=>x.latest?.cycleEnd||'待证据'],['未闭合 / 缺失',x=>arr(x.incompleteCycles).join('、')||'—']],mt.frames),list(mt.conflicts),details('多周期独立增量验证',evidence(mt.independentGain))),
   section('财务健康',`${countText(fin.coverage?.observed)} / ${countText(fin.coverage?.total)} 项有原始证据`,rowTable([['指标',x=>x.label],['数值',x=>finite(x.value)?format(x.value)+' '+(x.unit||''):'未知'],['风险',x=>text(x.risk)],['报告 / 可得时间',x=>x.evidence?x.evidence.reportDate+' · '+dateTime(x.evidence.availableAt):'缺少原始回执']],fin.metrics),op?details('同报告期经营指标',facts([
    ['报告期 / 本地取得',op.reportDate+' / '+dateTime(op.receivedAt)],
    ['净利率 × 总资产周转率 × 权益乘数',op.dupont?format(op.dupont.productPct)+'%（披露比率乘积）':'未知'],
    ['按净利率、周转率、权益乘数顺序替换的同比变化',op.dupont?.contributionsPct?.map(x=>format(x)+' 个百分点').join('、')||'未知'],
    ['应收天数 + 存货天数 − 应付天数',op.cashConversion?format(op.cashConversion.cycleDays)+' 天（供应商周转口径）':'未知'],
    ['扣非归母净利润（元）',op.recurring?format(op.recurring.adjustedParentNetProfitCny):'未知'],
    ['归母净利润减扣非归母净利润（元）',op.recurring?format(op.recurring.excludedProfitCny):'未知'],
    ['利息保障倍数',finite(op.reportedInterestCoverage)?format(op.reportedInterestCoverage):'未知'],
    ['扣非基本每股收益（元/股）',finite(op.adjustedBasicEps)?format(op.adjustedBasicEps):'未知']
   ])):null,details('财报修订及原有九轴证据',evidence(fin))),
   section('财务披露与风险','审计、股权变化、减值和重大风险分别核验；公告标题保留为线索。',
    rowTable([['类别',x=>x.label],['核验状态',x=>text(x.status)],['已核对内容',x=>arr(x.items).map(i=>i.auditLabel||i.description).join('；')||x.missingReason||'未知'],['线索',x=>arr(x.clues).map(i=>i.title).join('；')||'未取得'],['原始来源',x=>details('披露及修订回执',evidence(x))]],fin.disclosures?.categories)),
   section('估值与行业对照','仅比较同期、同口径并有归属版本的行业样本。',
    rowTable([['指标',x=>x.label],['个股数值',x=>finite(x.value)?format(x.value)+(x.unit==='percent'?'%':' 倍'):'未知'],['原观察时间',x=>dateTime(x.observedAt)],['行业中位数',x=>finite(x.industryComparison?.value)?format(x.industryComparison.value):'未知'],['核验',x=>text(x.industryComparison?.status)+' · '+(x.industryComparison?.reason||'待证据')]],fin.valuation?.metrics)),
   section('信号时效',text(valid.status),facts([['原判断时间',dateTime(valid.decisionAt)],['失效时间',dateTime(valid.expiresAt)]]),list(valid.reasons),
    details('冻结价格核验',facts([['状态',text(valid.priceReview?.status)],['原买入下沿',valid.priceReview?.entryMin],['原买入上沿',valid.priceReview?.entryMax],['原始报价',valid.priceReview?.price],['报价时点',dateTime(valid.priceReview?.quoteAt)],['来源',valid.priceReview?.source]]),h('p',{},valid.priceReview?.reason||'尚无原计划报价核验'),h('p',{class:'fy-muted'},'价格、区间和核验结果均来自原后端；此页不生成交易资格。')),
    details('条件变化与重新核验',evidence(valid))));
  const lc=w.lifecycle||{},counter=w.counterEvidence||{},selectedGroup=draft.groups.find(g=>g.id===group.value),q=search.value.trim().toLowerCase();
  const candidates=arr(lc.current).filter(row=>(state.value==='all'||row.state===state.value)&&(!selectedGroup||selectedGroup.symbols.includes(row.code))&&(!q||[row.code,row.name,row.reason].join(' ').toLowerCase().includes(q)));
  const getters={code:x=>button(x.code,()=>{symbol.value=x.code;draft.selectedCode=x.code;changed();void load();},'quiet'),name:x=>x.name||'—',status:x=>text(x.state),relativeStrength:x=>x.code===data.code&&rs.comparisons?.find(x=>x.window===5)?.excessPct!=null?format(rs.comparisons.find(x=>x.window===5).excessPct)+' 点':'选择个股后核对',risk:x=>x.reason||'待证据',score:x=>x.score??'未知',date:x=>x.day||'未知',strategy:x=>x.version||'未知',source:x=>x.provenance||'未知',knownAt:x=>dateTime(x.recordedAt)};
  const lifecycle=panel('lifecycle',countText(lc.total)+' 次变化 · '+(Array.isArray(lc.current)?candidates.length:'未知')+' 只当前候选',
   h('div',{class:'fy-toolbar'},field('搜索',search),field('生命周期状态',state),field('自选分组',group)),rowTable(draft.columns.map(id=>[columns[id],getters[id]]),candidates),
   section('支持、反对与失效条件',riskSummary(data),h('div',{class:'fy-grid'},section('支持证据','',list(counter.support)),section('反对证据','',list(counter.opposition))),list(counter.invalidations),details('四策略分歧与缺失',evidence({disagreement:counter.disagreement,missing:counter.missing,maximumRisk:counter.maximumRisk}))),
   details('完整生命周期',rowTable([['代码',x=>x.code],['变化',x=>text(x.previousState)+' → '+text(x.state)],['依据',x=>x.reason],['原观察时间',x=>dateTime(x.at)],['版本',x=>x.version||'未知']],lc.rows)),details('入选与落选后续路径',evidence(lc.followup)));
  const research=panel('research',reportSummary(s.competition),
   section('历史相似案例','相似度用于检索；收益分布只来自已成熟且合格的标签。',similarCaseReadout(similar,{symbol:data.code,asOf:data.asOf},ctx,{onResearch:code=>{if(!at.value)at.value=researchCutoffInput({cutoff:data.asOf});symbol.value=code;draft.selectedCode=code;ctx.setReadingStock?.(code);void load();}}),details('分布、失败样本与维度',evidence({distributions:similar.distributions,failures:similar.failure,excursions:similar.excursions,missing:similar.missing,optionalMissing:similar.optionalMissing,dimensions:similar.dimensions}))),
   competition,
   stratifiedPanel(s.stratified),
   ...[['benchmarks','同窗基准'],['robustness','稳健性与敏感性'],['overfitting','多重试验与过拟合'],['fusion','研究融合与消融'],['expectation','净交易期望']].map(([id,title])=>section(title,reportSummary(s[id]),professionalDetails('专业指标、原始样本与检验限制',evidence(s[id])))),
   section('未来泄漏审计与指标预热','使用原策略函数检查截断、未来扰动、增量更新及重启恢复。',diagnosticButton,evidence(diagnostics||s.diagnostics)),
   details('第四阶段指标与成熟标签',h('p',{class:'fy-muted'},'复用原日线和已保存诊断，按真实取得时点读取。当前只展示研究值；增量选股效果和成交能力尚未认证。'),
    (diagnostics||s.diagnostics)?.stage4Indicators?.reason?h('p',{},(diagnostics||s.diagnostics).stage4Indicators.reason):null,
    ...arr((diagnostics||s.diagnostics)?.stage4Indicators?.series).map(x=>details(x.symbol+' · '+x.source+' · '+(x.sampleSet==='test'?'合成算术样本':'来源观察，未经独立认证'),
     facts([['原日线截止',x.observedThrough],['实际取得时点',dateTime(x.inputKnownAt)],['完整日线数',x.bars],['复权口径',({unadjusted:'不复权',qfq:'前复权',hfq:'后复权'})[x.priceBasis]||'未知']]),
     ...arr(x.items).map(item=>details(item.taskId+' · '+item.title+' · '+text(item.status),
      facts([['单位',item.unit],['未算原因',item.reason||'已计算，尚未认证选股贡献']]),
      evidence({数值:item.metrics,覆盖:item.coverage,标签成熟时点:item.label,初始化假设:item.initialization,限制:item.limitations,证据摘要:item.evidenceIds}))),
     details('同窗简单基线',evidence(x.baseline))))),
   details('跨资产、挑战模型与覆盖地图',h('p',{class:'fy-muted'},'仅使用原研究档案中有明确时点的证据。ETF成交额不等于资金流，跨市场价差不等于套利；离线模型检查不等于A股样本外增益。'),
    (diagnostics||s.diagnostics)?.stage4CrossAsset?.reason?h('p',{},(diagnostics||s.diagnostics).stage4CrossAsset.reason):null,
    ...arr((diagnostics||s.diagnostics)?.stage4CrossAsset?.items).map(item=>details(item.taskId+' · '+({D04:'ETF与板块',D05:'同主体跨市场',D06:'经营敏感性',D08:'共同压力截面',E02:'可解释离线挑战',F06:'分层覆盖地图',F07:'冻结协议与试验预算'})[item.taskId]+' · '+text(item.status),
     facts([['实际取得时点',dateTime(item.inputKnownAt)],['未算原因',item.reason||'已列证据与适用限制']]),evidence({数值:item.metrics,限制:item.limits,证据摘要:item.evidenceIds})))),
   details('研究校验、缺失与共同样本对照',h('p',{class:'fy-muted'},'运行原诊断后读取。仅比较同一候选范围、版本、成本和成熟结果；缺少研究前提时保留未知，尚未认证样本外增益。'),
    (diagnostics||s.diagnostics)?.stage4Validation?.reason?h('p',{},(diagnostics||s.diagnostics).stage4Validation.reason):null,
    ...arr((diagnostics||s.diagnostics)?.stage4Validation?.items).map(item=>details(item.taskId+' · '+({E03:'分组层级收缩',E04:'缺失输入',E05:'冻结因子交互',E06:'跨窗口目标',E07:'样本权重三口径',E08:'分布外界限',F01:'伪事件对照',F02:'条件内排列',F04:'时序误差',F05:'同日配对',F08:'极端样本影响'})[item.taskId]+' · '+text(item.status),
     facts([['实际取得时点',dateTime(item.inputKnownAt)],['样本外效果已认证',false]]),
     item.reason?h('p',{class:'fy-muted'},'资料尚未满足本项研究前提；原策略与权限不受影响。'):null,
     professionalDetails('原数值、样本与适用限制',evidence({数值:item.metrics,未算原因:item.reason,限制:item.limits,证据摘要:item.evidenceIds}))))),
   details('波动与价格路径研究',h('p',{class:'fy-muted'},'运行原诊断后可读取。OHLC估计无法还原逐笔波动；隔夜跳空、日内波动及日收盘路径分别列示。'),
    ...arr((diagnostics||s.diagnostics)?.volatilityResearch).map(x=>details(x.symbol+' · '+(x.samplePurpose==='synthetic-arithmetic'?'合成算术样本':'来源观察，未经独立认证')+' · '+text(x.status),
     x.reason?h('p',{},x.reason):facts([['观察收益数',x.sample?.returnObservations],['起止',x.sample?.from+' → '+x.sample?.to],['复权口径',({unadjusted:'不复权',qfq:'前复权',hfq:'后复权'})[x.priceBasis]||'未知'],['当时可得性已认证',false]]),
     rowTable([['估计',r=>r.name],['日对数收益方差',r=>r.value?.dailyVariance],['年化波动',r=>pct(r.value?.annualizedVolatilityPct)]],Object.entries(x.estimates||{}).map(([name,value])=>({name,value}))),
     x.estimatedSpread?details('日高低价差估算',facts([
      ['有涨跌幅边界且两日均在界内',finite(x.estimatedSpread.verifiedInsideLimitsMeanBps)?format(x.estimatedSpread.verifiedInsideLimitsMeanBps)+' 基点':'未知'],
      ['缺制度价格边界的样本',finite(x.estimatedSpread.limitsUnavailableMeanBps)?format(x.estimatedSpread.limitsUnavailableMeanBps)+' 基点':'未知'],
      ['两组相邻日对数',x.estimatedSpread.counted.verifiedInsideLimits+' / '+x.estimatedSpread.counted.limitsUnavailable],
      ['前收在次日区间外 / 日期断档',x.estimatedSpread.counted.outsidePriorClose+' / '+x.estimatedSpread.counted.dateGap],
      ['负估计按零截断的日对数',x.estimatedSpread.negativeEstimates]
     ])):null,
     details('隔夜、日内与价格风险',evidence({decomposition:x.decomposition,pathRisk:x.pathRisk})),x.sequenceResearch&&details('连续交易日的收益结构',
      x.sequenceResearch.reason?h('p',{},x.sequenceResearch.reason):facts([['连续正收益段（最长）',x.sequenceResearch.longestPositive],['连续负收益段（最长）',x.sequenceResearch.longestNegative],['方向翻转 / 有效相邻对',x.sequenceResearch.flips+' / '+x.sequenceResearch.comparablePairs],['三日收盘排列熵（0–1）',finite(x.sequenceResearch.permutationEntropy?.normalized)?format(x.sequenceResearch.permutationEntropy.normalized,3):null],['剔除最大上涨日的对数收益',finite(x.sequenceResearch.logReturnExcludingLargestGain)?format(x.sequenceResearch.logReturnExcludingLargestGain,4):null]]),
      professionalDetails('自相关、方差比及有效样本',evidence(x.sequenceResearch))),details('公式及适用边界',evidence({formulas:x.formulas,limitations:x.limitations}))))),
   details('原指标公式与可用时点',h('p',{class:'fy-muted'},'原 RSI14 使用窗口涨跌和，不能与 Wilder RSI 混用；量比为此前五根日线口径。未完成 K 线不用于此历史计算。'),
    ...arr(s.indicatorDictionary?.indicators).map(x=>details(x.label,
     facts([['唯一标识',x.id],['单位',x.unit],['首次数值所需K线',x.warmupBars],['种子',x.seed]]),
     h('p',{},x.formula),h('p',{class:'fy-muted'},x.caveat||''),h('p',{class:'fy-muted'},x.availability))),
    s.indicatorDictionary?evidence({formulaFingerprint:s.indicatorDictionary.fingerprint,limitations:s.indicatorDictionary.limitations}):h('p',{},'当前后端未提供公式字典。')));
  const tr=w.trades||{};
  const trades=panel('trades',rowCountText(tr.rows)+' 笔可核对结算',
   h('p',{class:'fy-muted'},tr.note),rowTable([['成交',x=>x.code+' · '+x.id],['来源',x=>x.settlementSource],['净盈亏',x=>format(x.netPnl)],['费用',x=>format(x.fees)],['净回报',x=>pct(x.netReturnPct)],['持有小时',x=>format(x.holdingHours)],['证据',x=>details('成交路径与计划偏差',evidence(x))]],tr.rows),
   details('未核验成交',evidence(tr.unverified)),details('未执行原因',evidence(tr.notExecuted)),button('进入原人工执行记录',()=>ctx.navigate('assets','closure')));
  const ai=panel('ai',text(w.aiEvaluation?.status),h('p',{class:'fy-muted'},'检查现有规则回答的证据、时间、概率语言、拒答、提示注入和越权条件；模型调用状态单独披露。'),
   facts([['外部模型是否实际调用',w.aiEvaluation?.modelInvoked],['回答类型',w.aiEvaluation?.answerKind]]),rowTable([['检查',x=>x.label||x.id],['结果',x=>text(x.status)],['依据',x=>x.reason||x.message||'见原证据']],w.aiEvaluation?.checks),details('完整检查证据',evidence(w.aiEvaluation)));
  const nodes={workflow,market,lifecycle,research,trades,ai};panels.replaceChildren(...draft.sectionOrder.map(id=>nodes[id]));root.dataset.density=draft.density;
  if([search,state,group].includes(focused)&&focused.isConnected){focused.focus({preventScroll:true});if(selection)search.setSelectionRange(...selection);}
 }
 queueMicrotask(()=>{void researchStatus.read();load();});return root;
}

export function renderEvolutionPriority(ctx){
 if(!ctx.canEdit)return null;
 const content=h('div',{class:'fy-grid fy-evolution-priorities'}),root=section('我的优先信息','',content,button('打开研究进化工作台',()=>ctx.navigate('lab','evolution'),'quiet'));
 const active=()=>!ctx.signal?.aborted&&ctx.canEdit;
 async function load(){
  if(!active())return;
  content.replaceChildren(h('p',{class:'fy-muted'},'正在读取优先信息'));
  try{
   const r=await ctx.api('/api/research/evolution',{signal:ctx.signal,headers:{'X-V6-Research-View':'home'},retryWorkspaceBusy:false});
   if(!active())return;
   const order=r.result?.workflow?.preferences?.value?.homepagePriority;
   if(!r.ok||r.result?.mode!=='fayo-intelligence-evolution'||!Array.isArray(order))throw Error();
   content.replaceChildren(...(order.length?order.map(id=>priorityCard(id,r.result)):[h('p',{class:'fy-muted'},'尚未选择首页优先信息')]));
  }catch(e){
   if(!active())return;
   const message=e?.body?.code==='WORKSPACE_HOME_TIMEOUT'?'研究档案读取超时。':
    e?.body?.code==='WORKSPACE_BUSY'?'研究档案繁忙。':'优先信息暂不可用，可在研究工作台重新读取。';
   content.replaceChildren(h('p',{class:'fy-muted'},message),button('重新读取优先信息',load,'quiet'));
  }
 }
 void load();
 ctx.signal?.addEventListener('abort',()=>content.replaceChildren(),{once:true});return root;
}
