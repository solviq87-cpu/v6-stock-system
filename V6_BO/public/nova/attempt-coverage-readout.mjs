// Read-only projection of governance.factorAttemptCoverageReadout produced by
// src/core/fayo-research-governance.js:347 (buildGovernance :388). The already
// computed descriptive receipt is described, never recomputed: no counter is
// invented, no unavailable observation is zero-filled, and no weight,
// probability, gate, status, approval or trade authority is added. A single
// contract mismatch keeps the whole block unknown with a checkable reason.
export const ATTEMPT_COVERAGE_NOTE='描述性尝试覆盖，不是因子晋级、训练批准或交易权限；未知不填 0';
export const ATTEMPT_COVERAGE_FLAGS=Object.freeze({researchOnly:true,canTrade:false,
 canNotify:false,canApprove:false,productionWeightsChanged:false,writesAccount:false});
export const ATTEMPT_COVERAGE_LIMITATIONS=Object.freeze([
 '描述性尝试覆盖只记录已有研究尝试与对齐计数，不构成因子晋级、训练批准或交易权限。',
 '未知不填 0；未观测不写成失败或零，不补造逐因子记录。',
 '不自动改正式权重、原四策略或模拟盘；不新增状态枚举、阈值或审批逻辑。']);
export const ATTEMPT_COVERAGE_MODE='research-attempt-coverage-v1';
export const ATTEMPT_COVERAGE_STATUSES=Object.freeze(['unknown','descriptive-unverified']);
export const ATTEMPT_COVERAGE_FACTOR_FIELDS=Object.freeze(['factorId','attempts','observed',
 'unknown','observedZero','aligned','notAlignedOrUnknown','coverage']);
const TITLE='描述性研究尝试覆盖（只读）';
const SCOPE=ATTEMPT_COVERAGE_NOTE;
const READOUT_FIELDS=Object.freeze(['status','asOf','mode','attempts','aligned','excluded',
 'duplicateChecks','coverage','reasons','factors','note','limitations',
 ...Object.keys(ATTEMPT_COVERAGE_FLAGS)]);
const OPTIONAL_FIELDS=Object.freeze(['reason','fingerprint','feedFingerprint']);
const FACTOR_COUNTS=Object.freeze(['attempts','observed','unknown','observedZero','aligned',
 'notAlignedOrUnknown']);
const HEX_FIELDS=Object.freeze(['fingerprint','feedFingerprint']);
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const count=value=>Number.isSafeInteger(value)&&value>=0;
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const unit=value=>value===null||finite(value)&&value>=0&&value<=1;
const hex64=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const exactKeys=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
// The frozen ratio is aligned / attempts, or null when no attempt exists. A
// null ratio stays unknown; it is never replaced by zero or by a probability.
const ratio=(value,aligned,attempts)=>value===null||
 finite(value)&&unit(value)&&value===(attempts?aligned/attempts:null);
function rejection(report,now){
 if(!plain(report))return '缺少原研究报告';
 if(typeof report.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(report.day)||
  !Number.isFinite(Date.parse(report.day+'T00:00:00Z')))return '报告日不是合法日期';
 const g=report.governance;
 if(!plain(g))return '缺少原治理回执';
 if(g.mode!=='fayo-research-governance-readonly')return '治理模式不符合原只读合同';
 if(g.schemaVersion!==1)return '治理 schemaVersion 不符合原只读合同';
 for(const key of ['canTrade','canApprove','canNotify','productionWeightsChanged','writesAccount'])
  if(g[key]!==false)return 'governance.'+key+' 不是 false';
 const r=g.factorAttemptCoverageReadout;
 if(!plain(r))return '缺少 governance.factorAttemptCoverageReadout';
 for(const key of READOUT_FIELDS)if(!Object.hasOwn(r,key))return 'readout.'+key+' 字段缺失';
 const extra=Object.keys(r).filter(key=>!READOUT_FIELDS.includes(key)&&!OPTIONAL_FIELDS.includes(key));
 if(extra.length)return 'readout.'+extra[0]+' 不是原只读回执字段';
 for(const [key,expected] of Object.entries(ATTEMPT_COVERAGE_FLAGS))
  if(r[key]!==expected)return 'readout.'+key+' 不符合只读标志合同';
 if(!ATTEMPT_COVERAGE_STATUSES.includes(r.status))return 'readout.status 不是 unknown 或 descriptive-unverified';
 if(!Number.isSafeInteger(now)||now<=0)return '读取时钟不是合法时间戳';
 if(!Number.isSafeInteger(r.asOf)||r.asOf<=0||r.asOf>now)
  return 'readout.asOf 不是合法且不晚于当前时点的时间戳';
 if(r.asOf>=Date.parse(report.day+'T00:00:00Z')+86400000)return 'readout.asOf 晚于报告日';
 for(const key of HEX_FIELDS)if(Object.hasOwn(r,key)&&(!hex64(r[key])||/^(.)\1{63}$/.test(r[key])))
  return 'readout.'+key+' 不是合法 64 位十六进制指纹';
 if(Object.hasOwn(r,'fingerprint')&&Object.hasOwn(r,'feedFingerprint')&&
  r.fingerprint===r.feedFingerprint)return 'readout.fingerprint 与 feed 指纹不符';
 if(r.note!==ATTEMPT_COVERAGE_NOTE)return 'readout.note 与固定描述文案不一致';
 if(!Array.isArray(r.limitations)||r.limitations.length!==ATTEMPT_COVERAGE_LIMITATIONS.length||
  r.limitations.some((line,i)=>line!==ATTEMPT_COVERAGE_LIMITATIONS[i]))
  return 'readout.limitations 与固定限制文案不一致';
 if(!plain(r.reasons)||Object.keys(r.reasons).some(key=>!key)||
  Object.values(r.reasons).some(value=>!count(value)))
  return 'readout.reasons 不是非负整数原因计数';
 if(!Array.isArray(r.factors))return 'readout.factors 不是数组';
 if(r.status==='unknown'){
  if(typeof r.reason!=='string'||!r.reason.trim())return 'readout.reason 不是可核原因';
  if(r.mode!==null)return 'readout.mode 在 unknown 时不是 null';
  for(const key of ['attempts','aligned','excluded','duplicateChecks','coverage'])
   if(r[key]!==null)return 'readout.'+key+' 在 unknown 时不是 null（未知不填 0）';
  if(r.factors.length)return 'readout.factors 在 unknown 时不为空';
  return null;
 }
 if(Object.hasOwn(r,'reason'))return '合法回执不应携带 unknown 原因字段';
 if(r.mode!==ATTEMPT_COVERAGE_MODE)return 'readout.mode 不是 '+ATTEMPT_COVERAGE_MODE;
 for(const key of ['attempts','aligned','excluded','duplicateChecks'])
  if(!count(r[key]))return 'readout.'+key+' 不是非负整数';
 if(r.aligned+r.excluded>r.attempts)return 'readout 计数算术不自洽';
 if(!ratio(r.coverage,r.aligned,r.attempts))return 'readout.coverage 与对齐计数不自洽';
 if(!r.factors.length)return 'readout.factors 不是非空数组';
 const seen=new Set();
 for(const [index,row] of r.factors.entries()){
  const at='readout.factors['+index+']';
  if(!plain(row)||!exactKeys(row,ATTEMPT_COVERAGE_FACTOR_FIELDS))return at+' 字段结构不合法';
  if(typeof row.factorId!=='string'||!row.factorId.trim()||seen.has(row.factorId))
   return at+'.factorId 不是唯一且非空的因子标识';
  seen.add(row.factorId);
  if(FACTOR_COUNTS.some(key=>!count(row[key])))return at+' 的计数不是非负整数';
  if(row.attempts!==r.attempts)return at+'.attempts 与总尝试数不自洽';
  if(row.observed+row.unknown!==row.attempts||
   row.aligned+row.notAlignedOrUnknown!==row.attempts||
   row.observedZero>row.observed||row.aligned>row.observed)
   return at+' 的计数算术不自洽';
  if(!ratio(row.coverage,row.aligned,row.attempts))return at+'.coverage 与逐因子对齐计数不自洽';
 }
 return null;
}
const reasonFacts=reasons=>Object.entries(reasons).map(([key,value])=>({
 label:'原拒绝原因 · '+key,value,kind:'count'}));
const unknown=(reason,reasons)=>({status:'unknown',title:TITLE,reason,
 description:'描述性研究尝试覆盖未知：原治理回执或尝试覆盖字段不满足只读合同。计数保持 null、逐因子记录为空，未知不填 0；不生成指标、不补零。'+SCOPE,
 facts:[{label:'可核原因',value:reason},
  {label:'处置',value:'不生成指标、不补零，也不提供可操作入口；交易权限与生产权重不变。'},
  ...reasonFacts(reasons)],
 rows:[],limits:[...ATTEMPT_COVERAGE_LIMITATIONS,SCOPE],note:SCOPE,
 asOf:null,mode:null,attempts:null,aligned:null,excluded:null,duplicateChecks:null,
 coverage:null,reasons,factors:[],...ATTEMPT_COVERAGE_FLAGS});
/**
 * Pure, serializable data projection. `facts` are {label,value,kind} triples,
 * `rows` are per-factor coverage records and `limits` are verbatim limitations.
 * Rendering helpers (detail/table/paragraph/format/dateTime) live in
 * intelligence-view.mjs, so this module never touches the DOM or the report.
 */
export function attemptCoverageReadoutView(report,{now=Date.now()}={}){
 const r=report?.governance?.factorAttemptCoverageReadout;
 const preserved=plain(r?.reasons)?Object.fromEntries(Object.entries(r.reasons)
  .filter(([key,value])=>key&&count(value))):{};
 const reason=rejection(report,now);
 if(reason)return unknown(reason,preserved);
 if(r.status==='unknown')return unknown(r.reason,{...r.reasons});
 const facts=[
  {label:'诊断状态',value:r.status},{label:'来源模式',value:r.mode},
  {label:'回执时点',value:r.asOf,kind:'time'},
  {label:'研究尝试数',value:r.attempts,kind:'count'},
  {label:'已对齐尝试',value:r.aligned,kind:'count'},
  {label:'排除尝试',value:r.excluded,kind:'count'},
  {label:'重复检查',value:r.duplicateChecks,kind:'count'},
  {label:'对齐覆盖比例',value:r.coverage,kind:'unit'},
  {label:'逐因子记录',value:r.factors.length,kind:'count'},
  ...HEX_FIELDS.filter(key=>Object.hasOwn(r,key)).map(key=>({label:key==='fingerprint'?'audit 指纹':'feed 指纹',value:r[key]})),
  ...reasonFacts(r.reasons)];
 const rows=r.factors.map(row=>Object.fromEntries(ATTEMPT_COVERAGE_FACTOR_FIELDS
  .map(key=>[key,row[key]])));
 return {status:r.status,title:TITLE,reason:null,
  description:'描述性未验证回执：'+r.status+' · '+r.mode+' · 研究尝试 '+r.attempts+
   ' 次 · 已对齐 '+r.aligned+' 次 · 排除 '+r.excluded+' 次 · 重复检查 '+
   r.duplicateChecks+' 次 · 逐因子 '+r.factors.length+
   ' 项；尝试、对齐、排除、重复检查与逐因子观察 / 未知 / 对齐 / 未对齐计数及覆盖比例按原回执分列。'+SCOPE,
  facts,rows,limits:[...r.limitations,r.note],note:r.note,
  asOf:r.asOf,mode:r.mode,attempts:r.attempts,aligned:r.aligned,excluded:r.excluded,
  duplicateChecks:r.duplicateChecks,coverage:r.coverage,reasons:{...r.reasons},
  factors:rows,...ATTEMPT_COVERAGE_FLAGS};
}
