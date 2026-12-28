// Read-only projection of governance.modelHistory produced by
// src/core/fayo-research-governance.js:388 (buildGovernance) and attached to
// report.governance by src/core/intelligence-research.js:1041-1045. The already
// computed receipt is described, never recomputed: no version is invented, no
// archived candidate is written as an approved version, no fingerprint or
// timestamp is filled in, and no weight, probability, gate, status, approval
// or trade authority is added. A single contract mismatch keeps the whole
// block unknown with a checkable reason.
export const MODEL_HISTORY_NOTE='仅原批准档案与归档候选的只读对照，不改变权重、不代表可安装运行或可晋级';
export const MODEL_HISTORY_LIMITATIONS=Object.freeze([
 '仅原批准档案与归档候选的只读对照，不改变权重、不代表可安装运行或可晋级。',
 '版本晋级仍需原五关及人工批准。',
 '不构成交易或通知依据。']);
export const MODEL_HISTORY_FLAGS=Object.freeze({canTrade:false,canApprove:false,
 canNotify:false,productionWeightsChanged:false,writesAccount:false});
export const MODEL_HISTORY_VERSION_FIELDS=Object.freeze(['number','candidateId',
 'approvedAt','modelFingerprint','trainingFingerprint','previousVersion','reason']);
export const MODEL_HISTORY_CANDIDATE_FIELDS=Object.freeze(['id','createdAt','status',
 'baseVersion','counts']);
export const MODEL_HISTORY_MAX=20;
const TITLE='原批准档案与归档候选（只读）';
const HEX_FIELDS=Object.freeze(['modelFingerprint','trainingFingerprint']);
const HISTORY_FIELDS=Object.freeze(['approved','candidates']);
const OPTIONAL_FIELDS=Object.freeze(['schemaVersion']);
const plain=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
const finite=value=>typeof value==='number'&&Number.isFinite(value);
const hex64=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
const exactKeys=(value,keys)=>Object.keys(value).length===keys.length&&keys.every(key=>Object.hasOwn(value,key));
// Same instant contract as the producer's time(): a positive safe integer or
// an ISO string with an explicit timezone; anything else stays unknown.
const time=value=>Number.isSafeInteger(value)&&value>0?value:
 typeof value==='string'&&/(?:Z|[+-]\d{2}:\d{2})$/.test(value)&&Number.isFinite(Date.parse(value))?Date.parse(value):null;
function rejection(report,now){
 if(!plain(report))return '缺少原研究报告';
 if(typeof report.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(report.day)||
  !Number.isFinite(Date.parse(report.day+'T00:00:00Z')))return '报告日不是合法日期';
 const g=report.governance;
 if(!plain(g))return '缺少原治理回执';
 if(g.mode!=='fayo-research-governance-readonly')return '治理模式不符合原只读合同';
 if(g.schemaVersion!==1)return '治理 schemaVersion 不符合原只读合同';
 for(const [key,expected] of Object.entries(MODEL_HISTORY_FLAGS))
  if(g[key]!==expected)return 'governance.'+key+' 不是 false';
 if(!Number.isSafeInteger(now)||now<=0)return '读取时钟不是合法时间戳';
 if(!Number.isSafeInteger(g.asOf)||g.asOf<=0||g.asOf>now)
  return 'governance.asOf 不是合法且不晚于当前时点的时间戳';
 const m=g.modelHistory;
 if(!plain(m))return '缺少 governance.modelHistory';
 for(const key of HISTORY_FIELDS)if(!Object.hasOwn(m,key))return 'modelHistory.'+key+' 字段缺失';
 const extra=Object.keys(m).filter(key=>!HISTORY_FIELDS.includes(key)&&!OPTIONAL_FIELDS.includes(key));
 if(extra.length)return 'modelHistory.'+extra[0]+' 不是原只读回执字段';
 // WB-79 precedent: the receipt has no schemaVersion of its own, so missing or
 // exactly 1 is accepted; no kind/scope/mode field is invented here.
 if(Object.hasOwn(m,'schemaVersion')&&m.schemaVersion!==1)
  return 'modelHistory.schemaVersion 不符合原只读合同';
 if(!Array.isArray(m.approved)||m.approved.length>MODEL_HISTORY_MAX)
  return 'modelHistory.approved 不是不超过 20 项的数组';
 if(!Array.isArray(m.candidates)||m.candidates.length>MODEL_HISTORY_MAX)
  return 'modelHistory.candidates 不是不超过 20 项的数组';
 for(const [index,row] of m.approved.entries()){
  const at='modelHistory.approved['+index+']';
  if(!plain(row)||!exactKeys(row,MODEL_HISTORY_VERSION_FIELDS))return at+' 字段结构不合法';
  if(!finite(row.number))return at+'.number 不是数字';
  if(typeof row.candidateId!=='string'||!row.candidateId.trim())return at+'.candidateId 不是存在的候选标识';
  // The producer filters approvedAt against the same asOf clock, so a future
  // approval relative to the receipt is a contract mismatch, not a valid row.
  const approvedAt=time(row.approvedAt);
  if(approvedAt===null||approvedAt>now||approvedAt>g.asOf)
   return at+'.approvedAt 不是合法且不晚于回执时点的时点';
  for(const key of HEX_FIELDS)if(row[key]!==null&&!hex64(row[key]))
   return at+'.'+key+' 不是 64 位十六进制指纹或 null';
  if(row.previousVersion!==(row.number||1)-1)return at+'.previousVersion 与原版本号不自洽';
  if(row.reason!==null&&typeof row.reason!=='string')return at+'.reason 不是字符串或 null';
 }
 for(const [index,row] of m.candidates.entries()){
  const at='modelHistory.candidates['+index+']';
  // Archived candidates keep their own descriptive fields; an approved
  // version disguised as a candidate is rejected instead of being displayed.
  if(!plain(row)||!exactKeys(row,MODEL_HISTORY_CANDIDATE_FIELDS))
   return at+' 不是原归档候选字段结构';
 }
 return null;
}
const unknown=reason=>({status:'unknown',title:TITLE,reason,
 description:'原批准档案与归档候选未知：原治理回执或版本历史字段不满足只读合同。整段不生成逐版本行、不补零、不把归档候选写成已批准版本。'+MODEL_HISTORY_NOTE,
 facts:[{label:'可核原因',value:reason},
  {label:'处置',value:'不生成指标、不补零，也不提供可操作入口；交易权限与生产权重不变。'}],
 rows:[],candidates:[],candidateCount:null,limits:[...MODEL_HISTORY_LIMITATIONS,MODEL_HISTORY_NOTE],
 note:MODEL_HISTORY_NOTE,asOf:null,approved:[],...MODEL_HISTORY_FLAGS});
/**
 * Pure, serializable data projection. `facts` are {label,value,kind} triples,
 * `rows` are the per-version archive records and `limits` are verbatim
 * limitations. Rendering helpers (detail/table/paragraph/format/dateTime) live
 * in intelligence-view.mjs, so this module never touches the DOM or the report.
 */
export function modelHistoryReadoutView(report,{now=Date.now()}={}){
 const reason=rejection(report,now);
 if(reason)return unknown(reason);
 const g=report.governance,m=g.modelHistory;
 const rows=m.approved.map(row=>Object.fromEntries(MODEL_HISTORY_VERSION_FIELDS
  .map(key=>[key,row[key]])));
 const candidates=m.candidates.map(row=>Object.fromEntries(MODEL_HISTORY_CANDIDATE_FIELDS
  .map(key=>[key,row[key]])));
 const facts=[
  {label:'诊断状态',value:'descriptive-unverified'},
  {label:'回执时点',value:g.asOf,kind:'time'},
  {label:'原批准版本',value:rows.length,kind:'count'},
  {label:'归档候选条数',value:candidates.length,kind:'count'}];
 return {status:'descriptive-unverified',title:TITLE,reason:null,
  description:'原批准档案与归档候选只读对照：版本 '+rows.length+' 条 · 归档候选 '+
   candidates.length+' 条；逐版本只列原批准时点、候选标识、前序版本、模型与训练指纹及原批准原因，归档候选只计条数。'+MODEL_HISTORY_NOTE,
  facts,rows,candidates,candidateCount:candidates.length,
  limits:[...MODEL_HISTORY_LIMITATIONS],note:MODEL_HISTORY_NOTE,
  asOf:g.asOf,approved:rows,...MODEL_HISTORY_FLAGS};
}
