// Read-only projection of governance.industryHorizonReadout produced by
// src/core/fayo-research-governance.js:287 (buildGovernance :388). The frozen
// audit is described, never recomputed: no metric is invented, no unavailable
// observation is zero-filled, and no weight, probability, gate, status,
// approval or trade authority is added. A single contract mismatch keeps the
// whole block unknown with a checkable reason.
export const INDUSTRY_HORIZON_NOTE='行业内双侧去均值IC不是行业中性化可成交净收益；不自动改正式权重、原四策略或模拟盘；仅为只读描述，不触发晋级或既有限定判定。';
export const INDUSTRY_HORIZON_FLAGS=Object.freeze({researchOnly:true,canTrade:false,
 canNotify:false,canApprove:false,productionWeightsChanged:false,writesAccount:false});
// Identical to HORIZONS from src/core/forward-signal-observer.js:4, which is
// imported by src/core/factor-industry-multihorizon.js:13 to freeze windows.
export const HORIZONS=Object.freeze([1,5,20,60]);
export const HORIZON_WINDOW_FIELDS=Object.freeze(['tradingDays','signalDays',
 'observedSignals','pendingSignals','missingOrCorporateAction','observedFraction']);
export const HORIZON_FACTOR_FIELDS=Object.freeze(['rawICDays','meanRawIC',
 'industryNeutralICDays','meanIndustryNeutralIC','insufficientIndustryDays',
 'taxonomyMismatchDays','matchedIndustryDays','meanMatchedRawIC',
 'meanMatchedNeutralIC','withinIndustrySelectionDays',
 'meanWithinIndustrySelectionSpreadPct','styleExposure',
 'independentHoldoutCertified','industryNeutralStatus']);
export const CONSISTENCY_STATUSES=Object.freeze([
 'directionally-consistent-descriptive','mixed-horizon-directions',
 'insufficient-multi-horizon-industry-evidence']);
const TITLE='行业多期限 IC 冻结诊断（只读）';
const SCOPE='行业内双侧去均值IC不是行业中性化可成交净收益；不自动改正式权重、原四策略或模拟盘；仅为只读描述，不触发晋级。';
const READOUT_FIELDS=Object.freeze(['status','asOf','batchCount','factorIds',
 'feedFingerprint','fingerprint','windows','consistency','sourceStatus',
 'limitations','note',...Object.keys(INDUSTRY_HORIZON_FLAGS)]);
const FACTOR_COUNTS=['rawICDays','industryNeutralICDays','insufficientIndustryDays',
 'taxonomyMismatchDays','matchedIndustryDays','withinIndustrySelectionDays'];
const FACTOR_METRICS=['meanRawIC','meanIndustryNeutralIC','meanMatchedRawIC',
 'meanMatchedNeutralIC','meanWithinIndustrySelectionSpreadPct'];
const NEUTRAL_STATUSES=['descriptive-only','insufficient-independent-days'];
const WINDOW_COUNTS=['signalDays','observedSignals','pendingSignals','missingOrCorporateAction'];
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const count=value=>Number.isSafeInteger(value)&&value>=0;
const metric=value=>value===null||(typeof value==='number'&&Number.isFinite(value));
const unit=value=>value===null||(typeof value==='number'&&Number.isFinite(value)&&value>=0&&value<=1);
const hex64=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const exactKeys=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
function rejection(report,now){
 const g=report?.governance;
 if(!plain(g))return '缺少原治理回执';
 if(g.mode!=='fayo-research-governance-readonly')return '治理模式不符合原只读合同';
 if(g.schemaVersion!==1)return '治理 schemaVersion 不符合原只读合同';
 for(const key of ['canTrade','canApprove','canNotify','productionWeightsChanged','writesAccount'])
  if(g[key]!==false)return 'governance.'+key+' 不是 false';
 const r=g.industryHorizonReadout;
 if(!plain(r))return '缺少 governance.industryHorizonReadout';
 for(const key of READOUT_FIELDS)if(!Object.hasOwn(r,key))return 'readout.'+key+' 字段缺失';
 for(const [key,expected] of Object.entries(INDUSTRY_HORIZON_FLAGS))
  if(r[key]!==expected)return 'readout.'+key+' 不符合只读标志合同';
 if(Object.hasOwn(r,'schemaVersion')&&r.schemaVersion!==1)return 'readout.schemaVersion 不符合原只读合同';
 if(r.status==='unknown')return '原只读回执状态为 unknown'+
  (typeof r.reason==='string'&&r.reason?'（'+r.reason+'）':'');
 if(r.status!=='descriptive-unverified')return 'readout.status 不是 descriptive-unverified';
 if(Object.hasOwn(r,'reason'))return '合法回执不应携带 unknown 原因字段';
 if(!Number.isSafeInteger(now)||now<=0)return '读取时钟不是合法时间戳';
 if(!Number.isSafeInteger(r.asOf)||r.asOf<=0||r.asOf>now)
  return 'readout.asOf 不是合法且不晚于当前时点的时间戳';
 if(!hex64(r.fingerprint))return 'readout.fingerprint 不是 64 位十六进制指纹';
 if(!hex64(r.feedFingerprint))return 'readout.feedFingerprint 不是 64 位十六进制指纹';
 // A sealed audit fingerprint and its feed fingerprint are distinct digests;
 // a constant placeholder is never a frozen sha256 of the audit payload.
 if(/^(.)\1{63}$/.test(r.fingerprint)||r.fingerprint===r.feedFingerprint)
  return 'readout.fingerprint 与冻结审计指纹不符';
 if(/^(.)\1{63}$/.test(r.feedFingerprint))return 'readout.feedFingerprint 与冻结来源指纹不符';
 if(!count(r.batchCount))return 'readout.batchCount 不是非负整数';
 if(!Array.isArray(r.factorIds)||!r.factorIds.length||
  r.factorIds.some(id=>typeof id!=='string'||!id.trim())||
  new Set(r.factorIds).size!==r.factorIds.length)
  return 'readout.factorIds 不是非空且不重复的字符串数组';
 if(r.sourceStatus!=='imported-unverified')return 'readout.sourceStatus 不是 imported-unverified';
 if(!Array.isArray(r.limitations)||!r.limitations.length||
  r.limitations.some(x=>typeof x!=='string'||!x.trim()))
  return 'readout.limitations 不是非空字符串数组';
 if(r.note!==INDUSTRY_HORIZON_NOTE)return 'readout.note 与固定描述文案不一致';
 if(!Array.isArray(r.windows)||r.windows.length!==HORIZONS.length)
  return 'readout.windows 不是 '+HORIZONS.length+' 个期限窗口';
 for(const [index,w] of r.windows.entries()){
  const at='readout.windows['+index+']';
  if(!plain(w)||!exactKeys(w,[...HORIZON_WINDOW_FIELDS,'factors']))
   return at+' 字段结构不合法';
  if(w.tradingDays!==HORIZONS[index])return at+'.tradingDays 与冻结期限 '+HORIZONS[index]+' 不符';
  if(WINDOW_COUNTS.some(key=>!count(w[key])))return at+' 的信号计数不是非负整数';
  if(!unit(w.observedFraction))return at+'.observedFraction 不是 [0,1] 或 null';
  const factors=w.factors;
  if(!plain(factors)||!exactKeys(factors,r.factorIds))return at+'.factors 未按 factorIds 逐项齐备';
  for(const id of r.factorIds){
   const f=factors[id],where=at+'.factors['+id+']';
   if(!plain(f)||!exactKeys(f,HORIZON_FACTOR_FIELDS))return where+' 字段结构不合法';
   if(FACTOR_COUNTS.some(key=>!count(f[key])))return where+' 的天数不是非负整数';
   if(FACTOR_METRICS.some(key=>!metric(f[key])))return where+' 的均值不是有限值或 null';
   if(f.styleExposure!==null&&!plain(f.styleExposure))return where+'.styleExposure 结构不合法';
   if(f.independentHoldoutCertified!==false)return where+'.independentHoldoutCertified 不是 false';
   if(!NEUTRAL_STATUSES.includes(f.industryNeutralStatus))return where+'.industryNeutralStatus 不是原限定状态';
  }
 }
 const c=r.consistency;
 if(!plain(c)||!exactKeys(c,r.factorIds))return 'readout.consistency 未按 factorIds 逐项齐备';
 for(const id of r.factorIds){
  const row=c[id];
  if(!plain(row)||!CONSISTENCY_STATUSES.includes(row.status)||
   row.safeForAutomaticProductionPromotion!==false||
   !(row.signs===null||Array.isArray(row.signs)&&row.signs.length===HORIZONS.length&&
    row.signs.every(sign=>[-1,0,1].includes(sign))))
   return 'readout.consistency['+id+'] 不是原三态一致性回执';
 }
 return null;
}
const unknown=reason=>({status:'unknown',title:TITLE,reason,
 description:'行业多期限 IC 冻结诊断未知：原治理回执或冻结字段不满足只读合同。',
 facts:[{label:'可核原因',value:reason},
  {label:'处置',value:'不生成指标、不补零，也不提供可操作入口；交易权限与生产权重不变。'}],
 rows:[],limits:[SCOPE]});
/**
 * Pure, serializable data projection. `facts` are {label,value,kind} triples,
 * `rows` are flattened window x factor records and `limits` are verbatim
 * limitations. Rendering helpers (detail/table/paragraph/format/ic/dateTime)
 * live in intelligence-view.mjs, so this module never touches the DOM.
 */
export function industryHorizonReadoutView(report,{now=Date.now()}={}){
 const reason=rejection(report,now);
 if(reason)return unknown(reason);
 const r=report.governance.industryHorizonReadout;
 const facts=[
  {label:'诊断状态',value:r.status},{label:'来源状态',value:r.sourceStatus},
  {label:'回执时点',value:r.asOf,kind:'time'},
  {label:'观察批次数',value:r.batchCount,kind:'count'},
  {label:'冻结因子',value:r.factorIds.join('、')},
  {label:'feed 指纹',value:r.feedFingerprint},
  {label:'audit 指纹',value:r.fingerprint},
  ...r.factorIds.map(id=>({label:'一致性 · '+id,
   value:r.consistency[id].status+' · 期限符号 '+(r.consistency[id].signs?
    r.consistency[id].signs.join(' / '):'未知')}))];
 const rows=r.windows.flatMap(w=>r.factorIds.map(id=>({
  horizon:w.tradingDays,factorId:id,signalDays:w.signalDays,
  observedSignals:w.observedSignals,pendingSignals:w.pendingSignals,
  missingOrCorporateAction:w.missingOrCorporateAction,
  observedFraction:w.observedFraction,consistency:r.consistency[id].status,
  ...w.factors[id]})));
 return {status:r.status,title:TITLE,
  description:'描述性未验证回执：'+r.status+' · '+r.sourceStatus+' · 观察批次 '+r.batchCount+
   ' · 冻结期限 '+HORIZONS.join(' / ')+' 日；行业内双侧去均值 IC、行业内中性 IC 天数与均值、观察 / 待到期 / 缺失或公司行动信号及日覆盖比例按窗口和因子分列。'+SCOPE,
  facts,rows,limits:[...r.limitations,r.note,SCOPE]};
}
