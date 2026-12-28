// P1-B 样本 manifest 分母指纹校验器。
// 既有 verifyExportManifest（muse-p1b-recon-health-readback）只核
// rowCount+sampleIdHash 两键：同 ID 集换内容、排除行静默缩小分母、
// 分层分母对不上、声称分子/比率与分母不自洽、串数据集/串窗口，
// 均能蒙混过关。本层把 manifest 升级为分母契约，逐项复算：
//  1) 三指纹：sampleIdHash（与既有层同算法兼容，含重复计数）、
//     denominatorIdHash（仅入分母的去重 ID 集）、contentHash
//     （全行规范化内容，行序/键序不敏感、任一字段变必变）；
//  2) 分母语义：分母=入选去重样本数；排除行须显式标记且给理由，
//     无理由排除/无效行/同 ID 内容冲突一律 incomplete-denominator
//     或 rejected，绝不静默缩小分母；精确重复行只计一次并报数；
//  3) 分层分母：manifest.strata 逐层复算且各层和须等于总分母；
//  4) 身份钉住：datasetId/source/window/exportRevision 与调用方
//     expected 逐键比对；previousManifest 同版本内容必同、
//     版本倒退拒绝；新鲜度阈值只由调用方给，本层不自定；
//  5) 声称复算：claimed 的 denominator/numerator/ratePct 逐键复算，
//     分子>分母、比率对不上即 mismatch，未知声称键列明不默认通过。
// 红线：只证明"给定行集与给定 manifest 自洽"，不证明 manifest
// 本身来自真实全集导出（清单真伪靠导出方/集成方）；未 verified
// 时 denominator 停显（null），只给诊断计数；acceptance 恒
// not-formally-accepted，不升级层级、不计签收；不回显 sampleId 原文。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const MAX_ROWS=50000,TOL=0.011;
export const MANIFEST_ROUTE='p1b-sample-manifest-denominator';
const BASE={route:MANIFEST_ROUTE,level:'partial',
  acceptance:'not-formally-accepted',
  conclusionScope:'given-rows-vs-given-manifest-only',
  externalRemainder:'真实全集导出/manifest签发方真实性/正式入口集成/主工程签收'};

// ---- 确定性指纹（cyrb53 双种子，与 recon-health-readback 同算法）----
const canon=v=>{
  if(Array.isArray(v))return`[${v.map(canon).join(',')}]`;
  if(isObj(v))return`{${Object.keys(v).sort()
    .map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  if(typeof v==='number'&&!Number.isFinite(v))return`"#${String(v)}"`;
  return JSON.stringify(v)??'"#undefined"';};
function hash53(str,seed=0){
  let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
  for(let i=0;i<str.length;i++){const ch=str.charCodeAt(i);
    h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);}
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return(4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');}
const fpOf=v=>`${hash53(canon(v),1)}-${hash53(canon(v),2)}`;
const HASH_RE=/^[0-9a-f]{14}-[0-9a-f]{14}$/i;

// ---- 行集规范化：入选/排除判定、去重、分层、指纹 ----
// 入选标记：inDenominator/included 布尔，或 excluded 布尔；多标记
// 互相矛盾判无效。无标记默认入选（与既有样本行口径一致），但排除
// 必须显式且带 exclusionReason/excludeReason，否则分母不可信。
function analyzeRows(rows){
  const out={ok:false,errors:[],invalidCount:0,duplicateCount:0,
    conflictCount:0,rowCount:null,denominator:null,excludedCount:null,
    strata:null,fingerprints:null};
  if(!Array.isArray(rows)){out.errors.push('rows-not-array');return out;}
  if(rows.length>MAX_ROWS){out.errors.push('rows-too-many-must-shard');
    return out;}
  out.rowCount=rows.length;
  const seen=new Map(); // sampleId -> {canon,included,stratum}
  let excluded=0;const strata={};let strataSeen=false;
  for(const r of rows){
    // 行内容对本层不透明（任意研究字段由 contentHash 覆盖），只拒
    // 模拟标记行；整行信封判定会误杀合法字段名（如 ret），不套用。
    if(!isObj(r)||simulatedMarker(r)){
      out.invalidCount++;continue;}
    const id=r.sampleId;
    if(typeof id!=='string'||!id.trim()){out.invalidCount++;continue;}
    const marks=[];
    if(r.inDenominator!==undefined)marks.push(r.inDenominator);
    if(r.included!==undefined)marks.push(r.included);
    if(r.excluded!==undefined)marks.push(r.excluded===true?false:
      Object.is(r.excluded, false)?true:r.excluded);
    if(marks.some(m=>typeof m!=='boolean')||
       new Set(marks).size>1){out.invalidCount++;continue;}
    const included=marks.length?marks[0]:true;
    const reason=r.exclusionReason??r.excludeReason??null;
    if(r.exclusionReason!=null&&r.excludeReason!=null&&
       String(r.exclusionReason)!==String(r.excludeReason)){
      out.invalidCount++;continue;}
    if(!included&&(typeof reason!=='string'||!reason.trim())){
      out.errors.push('excluded-without-reason');out.invalidCount++;continue;}
    const stratum=r.stratum??r.group??null;
    if(r.stratum!=null&&r.group!=null&&String(r.stratum)!==String(r.group)){
      out.invalidCount++;continue;}
    if(stratum!=null&&(typeof stratum!=='string'||!stratum.trim())){
      out.invalidCount++;continue;}
    const c=canon(r),prev=seen.get(id);
    if(prev){
      if(prev.canon===c)out.duplicateCount++;
      else out.conflictCount++;
      continue;}
    seen.set(id,{canon:c,included,stratum});
    if(included){
      if(stratum!=null){strataSeen=true;
        strata[stratum]=(strata[stratum]??0)+1;}
    }else excluded++;
  }
  const denomIds=[...seen.entries()].filter(([,v])=>v.included)
    .map(([k])=>k).sort();
  out.denominator=denomIds.length;
  out.excludedCount=excluded;
  out.strata=strataSeen?strata:null;
  const sorted=[...rows].sort((a,b)=>
    String(a?.sampleId)<String(b?.sampleId)?-1:
    String(a?.sampleId)>String(b?.sampleId)?1:
    canon(a)<canon(b)?-1:canon(a)>canon(b)?1:0);
  out.fingerprints={
    // 与既有 sampleIdSetFingerprint 同口径：全行 ID 排序、重复保留
    sampleIdHash:fpOf(rows.map(r=>r?.sampleId??null).sort()),
    denominatorIdHash:fpOf(denomIds),
    contentHash:fpOf(sorted)};
  out.ok=!out.errors.length&&!out.invalidCount&&!out.conflictCount;
  return out;
}
export const denominatorFingerprint=rows=>{
  const a=analyzeRows(rows);return a.ok?a.fingerprints.denominatorIdHash:null;};

// ---- manifest 生成（导出方用）：行集不干净拒绝签发，不造清单 ----
export function buildSampleManifest(rows,meta={}){
  if(!isObj(meta)||payloadRejection(meta)||simulatedMarker(meta))
    return{ok:false,errors:['meta-rejected-or-simulated'],manifest:null};
  const a=analyzeRows(rows);
  if(!a.ok)return{ok:false,manifest:null,
    errors:[...new Set([...a.errors,
      ...(a.invalidCount?['rows-invalid']:[]),
      ...(a.conflictCount?['sample-id-content-conflict']:[])])],
    invalidCount:a.invalidCount,conflictCount:a.conflictCount};
  const manifest={schemaVersion:1,
    datasetId:meta.datasetId??null,source:meta.source??null,
    window:meta.window??null,exportRevision:meta.exportRevision??null,
    asOf:meta.asOf??null,
    rowCount:a.rowCount,denominator:a.denominator,
    excludedCount:a.excludedCount,duplicateCount:a.duplicateCount,
    ...a.fingerprints,
    ...(a.strata?{strata:a.strata}:{})};
  return{ok:true,errors:[],manifest};
}

// ---- manifest 字段读取：别名归一，冲突即错，不取其一蒙混 ----
const ALIASES={rowCount:['rowCount','totalRows'],
  denominator:['denominator','denominatorCount','sampleCount'],
  excludedCount:['excludedCount','excluded'],
  duplicateCount:['duplicateCount','duplicates'],
  sampleIdHash:['sampleIdHash','idsHash'],
  denominatorIdHash:['denominatorIdHash','denominatorHash'],
  contentHash:['contentHash','rowsHash'],
  datasetId:['datasetId','dataset','id'],
  exportRevision:['exportRevision','revision'],
  asOf:['asOf','generatedAt','exportedAt']};
function readManifest(m){
  const vals={},errors=[];
  for(const[key,aliases]of Object.entries(ALIASES)){
    const present=aliases.filter(k=>m[k]!==undefined&&m[k]!==null);
    if(present.length>1&&present.some(k=>canon(m[k])!==canon(m[present[0]])))
      errors.push(`${key}-alias-conflict`);
    vals[key]=present.length?m[present[0]]:null;}
  vals.source=m.source??null;vals.window=m.window??null;
  vals.strata=m.strata??null;vals.schemaVersion=m.schemaVersion??null;
  return{vals,errors};
}
const COUNT_KEYS=['rowCount','denominator','excludedCount','duplicateCount'];
const HASH_KEYS=['sampleIdHash','denominatorIdHash','contentHash'];
const REQUIRED=['rowCount','denominator','excludedCount',
  'sampleIdHash','denominatorIdHash','contentHash'];

// ---- 主校验 ----
// input:{rows,manifest,claimed?,expected?,previousManifest?,
//        now?,maxAgeMs?}
// expected:{datasetId?,source?,window?,exportRevision?} 调用方钉住身份。
export function verifySampleManifest(input={}){
  const stop=(state,extra={})=>({...BASE,ok:false,state,denominator:null,
    ratePct:null,...extra});
  if(!isObj(input)||simulatedMarker(input))
    return stop('rejected',{reason:'input-rejected-or-simulated'});
  const{rows:_r,manifest:_m,claimed:_c,expected:_e,
    previousManifest:_p,...envelope}=input;
  if(payloadRejection(envelope))
    return stop('rejected',{reason:'input-rejected-or-simulated'});
  const a=analyzeRows(input.rows);
  const actual={rowCount:a.rowCount,denominator:a.denominator,
    excludedCount:a.excludedCount,duplicateCount:a.duplicateCount,
    invalidCount:a.invalidCount,conflictCount:a.conflictCount,
    strata:a.strata,fingerprints:a.fingerprints};
  if(!Array.isArray(input.rows))
    return stop('unknown',{reason:'rows-missing',actual,
      note:'样本行缺失,分母未验不呈现'});
  if(a.errors.includes('rows-too-many-must-shard'))
    return stop('rejected',{reason:'rows-too-many-must-shard',actual});
  if(a.conflictCount)
    return stop('rejected',{reason:'sample-id-content-conflict',actual,
      note:'同 sampleId 内容冲突(重复计数/串样本),分母停显'});
  if(a.invalidCount||a.errors.length)
    return stop('incomplete-denominator',
      {reason:a.errors[0]??'rows-invalid',actual,
       note:'无效行/无理由排除存在,分母完整性未成立,不静默缩小分母'});
  const m=input.manifest;
  if(m===undefined||m===null)
    return stop('unverified',{reason:'manifest-missing',actual,
      note:'无 manifest,分母是否全集未验'});
  if(!isObj(m)||payloadRejection(m)||simulatedMarker(m))
    return stop('rejected',{reason:'manifest-malformed-or-simulated',actual});
  const{vals,errors:aliasErrors}=readManifest(m);
  if(aliasErrors.length)
    return stop('rejected',{reason:'manifest-alias-conflict',
      differences:aliasErrors,actual});
  if(vals.schemaVersion!=null&&vals.schemaVersion!==1)
    return stop('rejected',{reason:'manifest-schema-unsupported',
      schemaVersion:vals.schemaVersion,actual});
  const missing=REQUIRED.filter(k=>vals[k]===null);
  if(missing.length)
    return stop('unverified',{reason:'manifest-incomplete',
      missingFields:missing,actual,note:'manifest 不全,分母完整性未验'});
  // 类型域：计数须非负安全整数、指纹须本算法格式，域外即拒绝
  const badType=[...COUNT_KEYS.filter(k=>
      !Number.isSafeInteger(vals[k])||vals[k]<0),
    ...HASH_KEYS.filter(k=>typeof vals[k]!=='string'||!HASH_RE.test(vals[k])),
    ...(vals.exportRevision!=null&&
      (!Number.isSafeInteger(vals.exportRevision)||vals.exportRevision<0)
      ?['exportRevision']:[]),
    ...(vals.asOf!=null&&!fin(vals.asOf)?['asOf']:[])];
  if(badType.length)
    return stop('rejected',{reason:'manifest-field-out-of-domain',
      differences:badType,actual});
  // 逐项复算比对（只报键名与计数,不回显 ID 原文）
  const diffs=[];
  for(const k of COUNT_KEYS)
    if(vals[k]!==actual[k])diffs.push(k);
  for(const k of HASH_KEYS)
    if(vals[k].toLowerCase()!==a.fingerprints[k])diffs.push(k);
  // 分母恒等式：rowCount = 分母+排除+精确重复（清单内部也须自洽）
  if(vals.rowCount!==vals.denominator+vals.excludedCount+vals.duplicateCount)
    diffs.push('rowCount-identity');
  if(vals.strata!=null||a.strata!=null){
    if(!isObj(vals.strata)||!a.strata)diffs.push('strata');
    else{
      const keys=new Set([...Object.keys(vals.strata),
        ...Object.keys(a.strata)]);
      for(const k of keys)
        if(vals.strata[k]!==a.strata[k])diffs.push(`strata.${k}`);
      const sum=Object.values(vals.strata)
        .reduce((s,v)=>s+(Number.isSafeInteger(v)?v:NaN),0);
      if(sum!==vals.denominator)diffs.push('strata-sum');}}
  if(diffs.length)
    return stop('mismatch',{reason:'manifest-mismatch',
      differences:[...new Set(diffs)],actual,
      note:'manifest 与实际行集不符(漏行/串样本/分母被改),分母停显'});
  // 身份钉住：串数据集/串来源/串窗口/串版本即拒绝
  if(input.expected!=null){
    if(!isObj(input.expected))
      return stop('rejected',{reason:'expected-not-object',actual});
    const pin=['datasetId','source','window','exportRevision']
      .filter(k=>input.expected[k]!==undefined&&input.expected[k]!==null&&
        canon(input.expected[k])!==canon(vals[k]));
    if(pin.length)
      return stop('rejected',{reason:'expected-identity-mismatch',
        differences:pin,actual,note:'manifest 身份≠调用方期望(疑串样本集)'});
  }
  // 与上一版 manifest 比对：版本倒退拒绝；同版本内容必同
  if(input.previousManifest!=null){
    if(!isObj(input.previousManifest))
      return stop('rejected',{reason:'previous-manifest-not-object',actual});
    const prev=readManifest(input.previousManifest).vals;
    if(Number.isSafeInteger(prev.exportRevision)&&
       Number.isSafeInteger(vals.exportRevision)){
      if(vals.exportRevision<prev.exportRevision)
        return stop('rejected',{reason:'export-revision-regressed',actual,
          previousRevision:prev.exportRevision,
          exportRevision:vals.exportRevision});
      if(vals.exportRevision===prev.exportRevision&&
         HASH_KEYS.some(k=>typeof prev[k]==='string'&&
           prev[k].toLowerCase()!==vals[k].toLowerCase()))
        return stop('mismatch',{reason:'same-revision-content-drift',actual,
          note:'同 exportRevision 指纹变化,导出不稳定,分母停显'});}
  }
  // 新鲜度：仅调用方给阈值时判定,不自定
  let freshness='unverified-no-threshold';
  if(input.maxAgeMs!=null){
    if(!fin(input.maxAgeMs)||input.maxAgeMs<0||!fin(input.now))
      return stop('rejected',{reason:'freshness-input-invalid',actual,
        note:'给 maxAgeMs 须同时给 now(epoch ms),阈值不自定'});
    if(vals.asOf===null)
      return stop('unverified',{reason:'asOf-missing',actual,
        freshness:'unverifiable',note:'给了阈值但 manifest 无 asOf,未验'});
    if(vals.asOf>input.now)
      return stop('rejected',{reason:'asOf-in-future',actual});
    if(input.now-vals.asOf>input.maxAgeMs)
      return stop('stale',{reason:'manifest-stale',actual,
        freshness:'stale',note:'manifest 时点超出调用方阈值,分母停显'});
    freshness='within-threshold';}
  if(a.denominator===0)
    return stop('empty-denominator',{reason:'denominator-zero',actual,
      freshness,note:'分母为零,比率无定义,不填假零'});
  // 声称复算：分母/分子/比率逐键核,未知键列明
  let numerator=null,ratePct=null;const uncompared=[];
  if(input.claimed!=null){
    if(!isObj(input.claimed))
      return stop('rejected',{reason:'claimed-not-object',actual});
    const mism=[];
    for(const[k,val]of Object.entries(input.claimed)){
      if(k==='denominator'){if(val!==a.denominator)mism.push(k);}
      else if(k==='numerator'){
        if(!Number.isSafeInteger(val)||val<0||val>a.denominator)mism.push(k);
        else numerator=val;}
      else if(k==='ratePct'){
        const n=input.claimed.numerator;
        if(!Number.isSafeInteger(n)||n<0||n>a.denominator||!fin(val)||
           Math.abs(val-n/a.denominator*100)>TOL)mism.push(k);
        else ratePct=n/a.denominator*100;}
      else uncompared.push(k);}
    if(mism.length)
      return stop('mismatch',{reason:'claimed-mismatch',
        claimedMismatches:mism,uncomparedClaimedKeys:uncompared,actual,
        note:'声称分母/分子/比率与复算不符,分母停显'});
    if(numerator!=null&&ratePct===null)
      ratePct=numerator/a.denominator*100;
  }
  return{...BASE,ok:true,state:'verified',
    denominator:a.denominator,numerator,ratePct,
    excludedCount:a.excludedCount,duplicateCount:a.duplicateCount,
    strata:a.strata,fingerprints:a.fingerprints,
    identity:{datasetId:vals.datasetId,source:vals.source,
      window:vals.window,exportRevision:vals.exportRevision},
    freshness,uncomparedClaimedKeys:uncompared,
    note:'行集与 manifest 三指纹/分母/分层全等;manifest 本身真伪靠导出方,不升级签收'};
}

// 后台只读 handler：loadExport(query) 由集成方注入真实导出
// {rows,manifest,claimed?}；异常只报 unknown 不回显原文。
export function createSampleManifestHandler(loadExport,opts={}){
  if(typeof loadExport!=='function')
    throw new Error('p1b-manifest: 必须注入 loadExport 真实样本导出函数');
  return async({query={}}={})=>{
    let got;
    try{got=await loadExport(query);}
    catch{return{...BASE,ok:false,state:'unknown',
      reason:'sample-export-error',denominator:null,ratePct:null};}
    if(!isObj(got))return{...BASE,ok:false,state:'unknown',
      reason:'sample-export-missing',denominator:null,ratePct:null};
    return verifySampleManifest({...got,
      expected:opts.expected??got.expected,
      previousManifest:opts.previousManifest??got.previousManifest,
      maxAgeMs:opts.maxAgeMs,
      now:typeof opts.now==='function'?opts.now():opts.now});
  };}

// ---- 导出方组装入口：真实行 + 严格 manifest 一次成型 ----
// 主工程导出侧用 buildSampleExport(rows,meta,{claimed?,ctx?}) 产出
// loadRows 应返回的 {rows,manifest,claimed?,ctx?}；行集不干净
// （无效/冲突/无理由排除）拒绝组装不造清单。extra 只许 claimed/ctx：
// expected/previousManifest/maxAgeMs/now/thresholdOpts 等判定侧
// 可信注入若混进导出载荷即自证，一律拒绝组装（派发层亦不认）。
export function buildSampleExport(rows,meta={},extra={}){
  if(!isObj(extra)||payloadRejection(extra)||simulatedMarker(extra))
    return{ok:false,errors:['extra-rejected-or-simulated'],export:null};
  const badKeys=Object.keys(extra)
    .filter(k=>!['claimed','ctx'].includes(k));
  if(badKeys.length)
    return{ok:false,export:null,
      errors:badKeys.map(k=>`extra-self-certification-key:${k}`)};
  for(const k of['claimed','ctx'])
    if(extra[k]!==undefined&&(!isObj(extra[k])||
       payloadRejection(extra[k])||simulatedMarker(extra[k])))
      return{ok:false,errors:[`extra-${k}-not-object-or-rejected`],
        export:null};
  const built=buildSampleManifest(rows,meta);
  if(!built.ok)return{ok:false,errors:built.errors,export:null,
    invalidCount:built.invalidCount??null,
    conflictCount:built.conflictCount??null};
  return{ok:true,errors:[],acceptance:'not-formally-accepted',
    export:{rows:rows.slice(),manifest:built.manifest,
      ...(extra.claimed!==undefined?{claimed:extra.claimed}:{}),
      ...(extra.ctx!==undefined?{ctx:extra.ctx}:{})}};}
