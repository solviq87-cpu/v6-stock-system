// P1-B113 对账/策略健康可自主项补强：统一派发 + 回读接线 + STR05 复算。
// 背景（validation）：策略健康研究21（batch71-line04）只有离线复算、未接
// 派发；对账/策略健康9（muse-p1b-recon-health-recalc）已接 hub 但只有
// 单读 handler；两批共同剩余均为"真实全集导出/分母完整性指纹未给"。
// 本层补三件可自主的事，不改共享 hub/正式入口（集成方注入即可）：
//  1) STR05 共振增益（同一样本对照）逐样本配对复算——113 中等清单里
//     唯一未被 21+9 覆盖的策略健康研究项；
//  2) 31 条（21+9+STR05）统一 dispatchReconHealth，编号大小写归一；
//  3) 回读接线：同一导出读两次逐字段指纹比对，漂移即停（不合并、
//     不呈现计算值）；导出清单 manifest（rowCount+sampleIdHash）核对
//     分母完整性，缺清单如实 unverified，不冒充全集。
// 红线同前：只证明给定行算术自洽+两次读一致，不证明来源真实/长周期
// 有效；acceptance 恒 not-formally-accepted，不升级层级、不计签收。
import {payloadRejection,simulatedMarker} from './muse-wiring-state.mjs';
import {recalcStudy21,STUDY21_IDS} from './muse-batch71-line04-recalc.mjs';
import {recalcReconHealth9,RECON_HEALTH9_IDS}
  from './muse-p1b-recon-health-recalc.mjs';
import {verifySampleManifest} from './muse-p1b-manifest.mjs';
import {applyThresholdConfig,validateThresholdOptsShape}
  from './muse-p1b-threshold-contract.mjs';

const fin=v=>typeof v==='number'&&Number.isFinite(v);
const isObj=v=>v&&typeof v==='object'&&!Array.isArray(v);
const rate=(n,d)=>d?n/d*100:null;
const mean=a=>a.length?a.reduce((s,x)=>s+x,0)/a.length:null;
const MAX_ROWS=50000,TOL=0.011;

export const P1B_RECON_HEALTH_IDS=Object.freeze(
  [...STUDY21_IDS,...RECON_HEALTH9_IDS,'STR05'].sort());
const BY_LOWER=new Map(P1B_RECON_HEALTH_IDS.map(id=>[id.toLowerCase(),id]));
export const normalizeReconHealthId=id=>
  typeof id==='string'?BY_LOWER.get(id.trim().toLowerCase())??null:null;

// ---- 确定性指纹（cyrb53 双种子，浏览器/Node 同结果，无依赖）----
// 导出方用 sampleIdSetFingerprint(rows) 生成 manifest.sampleIdHash。
const canon=v=>{
  if(Array.isArray(v))return`[${v.map(canon).join(',')}]`;
  if(isObj(v))return`{${Object.keys(v).sort()
    .map(k=>`${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`;
  if(typeof v==='number'&&!Number.isFinite(v))return`"#${String(v)}"`;
  return JSON.stringify(v)??'"#undefined"';
};
function hash53(str,seed=0){
  let h1=0xdeadbeef^seed,h2=0x41c6ce57^seed;
  for(let i=0;i<str.length;i++){
    const ch=str.charCodeAt(i);
    h1=Math.imul(h1^ch,2654435761);h2=Math.imul(h2^ch,1597334677);
  }
  h1=Math.imul(h1^(h1>>>16),2246822507)^Math.imul(h2^(h2>>>13),3266489909);
  h2=Math.imul(h2^(h2>>>16),2246822507)^Math.imul(h1^(h1>>>13),3266489909);
  return(4294967296*(2097151&h2)+(h1>>>0)).toString(16).padStart(14,'0');
}
const fingerprintOf=v=>`${hash53(canon(v),1)}-${hash53(canon(v),2)}`;
// 行序不敏感（导出排序漂移不误报）、内容敏感；重复 sampleId 保留计数。
const sortedRows=rows=>Array.isArray(rows)
  ?[...rows].sort((a,b)=>String(a?.sampleId)<String(b?.sampleId)?-1:
      String(a?.sampleId)>String(b?.sampleId)?1:
      canon(a)<canon(b)?-1:canon(a)>canon(b)?1:0):null;
export function sampleIdSetFingerprint(rows){
  if(!Array.isArray(rows))return null;
  return fingerprintOf(rows.map(r=>r?.sampleId??null).sort());
}
export function rowsFingerprint(rows){
  const s=sortedRows(rows);return s?fingerprintOf(s):null;
}

// ---- 导出清单核对：分母完整性的可自主一半 ----
// manifest:{rowCount,sampleIdHash,exportRevision?} 由导出方随行给出。
// 两键齐且全等才 verified；任一不符 mismatch（停）；缺失 unverified。
export function verifyExportManifest(input){
  const rows=isObj(input)?input.rows:undefined;
  const m=isObj(input)?input.manifest:undefined;
  const actual={rowCount:Array.isArray(rows)?rows.length:null,
    sampleIdHash:sampleIdSetFingerprint(rows)};
  if(m===undefined||m===null)
    return{state:'unverified',reason:'manifest-missing',actual,
      note:'无导出清单,分母是否全集未验'};
  if(!isObj(m)||payloadRejection(m)||simulatedMarker(m))
    return{state:'mismatch',reason:'manifest-malformed',actual};
  const diffs=[];
  if(m.rowCount!==undefined&&m.rowCount!==actual.rowCount)
    diffs.push(`rowCount:清单${JSON.stringify(m.rowCount)}≠实际${actual.rowCount}`);
  if(m.sampleIdHash!==undefined&&m.sampleIdHash!==actual.sampleIdHash)
    diffs.push('sampleIdHash:清单≠实际样本集指纹(漏行/串样本)');
  if(diffs.length)return{state:'mismatch',reason:'manifest-mismatch',
    differences:diffs,actual};
  const missing=['rowCount','sampleIdHash'].filter(k=>m[k]===undefined);
  if(missing.length)return{state:'unverified',reason:'manifest-incomplete',
    missingFields:missing,actual,note:'清单不全,分母完整性未验'};
  return{state:'verified',actual,
    exportRevision:m.exportRevision??null,
    note:'清单与实际行集一致;清单本身真伪仍靠导出方'};
}

// ---- STR05 共振增益：同一样本单信号 vs 共振配对逐行复算 ----
export function recalcStr05(input={}){
  const base={id:'STR05',kind:'resonance-gain-paired',level:'partial',
    acceptance:'not-formally-accepted',
    conclusionScope:'offline-sample-recalc-only',
    longCycleConclusion:'not-assessed-no-long-cycle-promise',
    externalRemainder:'真实同一样本对照导出/分母清单/正式入口集成/签收'};
  if(!isObj(input)||payloadRejection(input)||simulatedMarker(input))
    return{...base,status:'rejected',violations:['input被拒/模拟标记']};
  if(input.kind!==undefined&&input.kind!==base.kind)
    return{...base,status:'rejected',
      violations:[`类别串项:本条${base.kind},入参${input.kind}`]};
  const ctx=isObj(input.ctx)?input.ctx:{};
  const violations=[],invalid=[];let duplicatesExcluded=0;
  const rows=[];const seen=new Map();
  if(!Array.isArray(input.rows)||!input.rows.length)invalid.push('rows-empty');
  else if(input.rows.length>MAX_ROWS)
    violations.push(`rows超过${MAX_ROWS}须分片`);
  else for(const r of input.rows){
    if(!isObj(r)||payloadRejection(r)||simulatedMarker(r)){
      invalid.push('row-not-object-or-rejected');continue;}
    const miss=['sampleId','source','firstKnownAt','decisionAt']
      .filter(k=>r[k]===undefined||r[k]===null||r[k]==='');
    if(miss.length){invalid.push(`${r.sampleId??'?'}:缺${miss.join('/')}`);continue;}
    if(typeof r.sampleId!=='string'||typeof r.source!=='string'||!r.source.trim()){
      invalid.push(`${r.sampleId}:sampleId/source须非空字符串`);continue;}
    if(!fin(r.firstKnownAt)||!fin(r.decisionAt)){
      invalid.push(`${r.sampleId}:时点须epoch ms`);continue;}
    if(r.firstKnownAt>r.decisionAt)
      violations.push(`${r.sampleId}:首次可知晚于决策(未来函数)`);
    if(ctx.expectedSource!==undefined&&r.source!==ctx.expectedSource)
      violations.push(`${r.sampleId}:来源≠期望${ctx.expectedSource}`);
    // 同一样本对照：两臂必须同行齐备，缺一臂不可比（不许拼两批样本）
    if(typeof r.singleHit!=='boolean'||typeof r.combinedHit!=='boolean')
      violations.push(`${r.sampleId}:singleHit/combinedHit须布尔(同一样本两臂齐备)`);
    const hasS=r.singleReturnPct!==undefined,hasC=r.combinedReturnPct!==undefined;
    if(hasS!==hasC)
      violations.push(`${r.sampleId}:收益对照须两臂全有或全无`);
    for(const[k,has]of[['singleReturnPct',hasS],['combinedReturnPct',hasC]])
      if(has&&(!fin(r[k])||r[k]<-100||r[k]>10000))
        violations.push(`${r.sampleId}:${k}域外`);
    const prev=seen.get(r.sampleId);
    if(prev!==undefined){
      if(prev===canon(r))duplicatesExcluded++;
      else violations.push(`${r.sampleId}:同sampleId内容冲突(重复计数/串样本)`);
      continue;
    }
    seen.set(r.sampleId,canon(r));rows.push(r);
  }
  let computed=null;
  if(rows.length){
    const n=rows.length;
    const singleHits=rows.filter(r=>r.singleHit===true).length;
    const combinedHits=rows.filter(r=>r.combinedHit===true).length;
    const withRet=rows.filter(r=>fin(r.singleReturnPct)&&fin(r.combinedReturnPct));
    const retComplete=withRet.length===n;
    computed={denominator:n,numerator:combinedHits,
      ratePct:rate(combinedHits,n),metrics:{
        singleHits,combinedHits,
        singleRatePct:rate(singleHits,n),combinedRatePct:rate(combinedHits,n),
        gainPct:rate(combinedHits,n)-rate(singleHits,n),
        bothHit:rows.filter(r=>r.singleHit&&r.combinedHit).length,
        singleOnly:rows.filter(r=>r.singleHit&&!r.combinedHit).length,
        combinedOnly:rows.filter(r=>!r.singleHit&&r.combinedHit).length,
        neither:rows.filter(r=>!r.singleHit&&!r.combinedHit).length,
        singleExpectancyPct:retComplete?mean(withRet.map(r=>r.singleReturnPct)):null,
        combinedExpectancyPct:retComplete?mean(withRet.map(r=>r.combinedReturnPct)):null,
        expectancyGainPct:retComplete
          ?mean(withRet.map(r=>r.combinedReturnPct-r.singleReturnPct)):null,
        evidenceTier:retComplete?'paired-claimed-returns':'paired-hits-only'}};
  }
  const mismatches=[],uncompared=[];
  if(computed&&input.claimed!=null){
    if(!isObj(input.claimed))mismatches.push('claimed须对象');
    else for(const[k,val]of Object.entries(input.claimed)){
      const got=k in computed?computed[k]:computed.metrics[k];
      if(got===undefined){uncompared.push(k);continue;}
      const ok=(k==='denominator'||k==='numerator')?val===got:
        fin(val)&&fin(got)?Math.abs(val-got)<=TOL:canon(val)===canon(got);
      if(!ok)mismatches.push(`${k}:声称${JSON.stringify(val)}≠复算${JSON.stringify(got)}`);
    }
  }
  const minSamples=Number.isSafeInteger(ctx.minSamples)&&ctx.minSamples>0
    ?ctx.minSamples:30;
  const status=violations.length?'rejected':
    invalid.length||!computed?'incomplete-denominator':
    mismatches.length?'mismatch':
    computed.denominator<minSamples?'insufficient-samples':
    input.claimed!=null?'ok-recalculated':'recalculated-unclaimed';
  return{...base,status,computed,violations,invalidRows:invalid,
    duplicatesExcluded,mismatches,uncomparedClaimedKeys:uncompared,
    sources:[...new Set(rows.map(r=>r.source))],minSamples,
    note:'增益只对同一样本配对成立;样本完整性/来源真实性/长周期未验,不升级签收'};
}

// ---- 严格 manifest 分母契约（145 之 P1-B9 转完整条件②的内部一半）----
// 旧两键核对（rowCount+sampleIdHash）抓不住同 ID 集换内容、静默
// 排除缩小分母；导出方一旦给出严格字段（buildSampleManifest 签发
// 形态）或集成方 opts.requireStrictManifest=true，即经既有
// verifySampleManifest 三指纹/分母恒等/分层全核，未 verified 一律
// fail-closed 拒绝，不降回旧两键放行。身份钉住 expected、上一版
// previousManifest、新鲜度 maxAgeMs/now 只认集成方 opts 注入
// （可信时钟源），导出载荷自报的同名字段不参与判定，防自证。
// 旧形态清单（仅 rowCount/sampleIdHash/exportRevision）行为不变，
// 仍只报 legacy verified/unverified，不冒充严格分母已验。
const STRICT_MANIFEST_KEYS=['schemaVersion','denominator',
  'denominatorCount','sampleCount','excludedCount','excluded',
  'duplicateCount','duplicates','denominatorIdHash',
  'denominatorHash','contentHash','rowsHash','strata'];
export const hasStrictManifest=m=>isObj(m)&&
  STRICT_MANIFEST_KEYS.some(k=>m[k]!==undefined&&m[k]!==null);
function strictManifestCheck(input,opts){
  const m=isObj(input)?input.manifest:undefined;
  if(opts?.requireStrictManifest!==true&&!hasStrictManifest(m))
    return null;
  const v=verifySampleManifest({rows:isObj(input)?input.rows:undefined,
    manifest:m,expected:opts?.expected,
    previousManifest:opts?.previousManifest,
    maxAgeMs:opts?.maxAgeMs,
    now:typeof opts?.now==='function'?opts.now():opts?.now});
  // 只回摘要：不回显 sampleId/身份原文，分母未验停显（null）。
  return{state:v.state,reason:v.reason??null,
    denominator:v.state==='verified'?v.denominator:null,
    ...(v.state==='verified'
      ?{excludedCount:v.excludedCount,duplicateCount:v.duplicateCount,
        strata:v.strata,freshness:v.freshness,
        exportRevision:v.identity?.exportRevision??null}
      :{...(v.differences?{differences:v.differences}:{}),
        ...(v.missingFields?{missingFields:v.missingFields}:{})}),
    acceptance:'not-formally-accepted'};
}

// ---- 31 条统一派发（供 hub/候选页集成方注入，本层不改共享文件）----
// opts 为集成方可信注入：{requireStrictManifest,expected,
// previousManifest,maxAgeMs,now} 见上严格 manifest 口径；
// opts.thresholdOpts 为阈值配置契约注入（configVersion/values/
// byId，见 muse-p1b-threshold-contract），生效阈值覆盖载荷 ctx
// 自报，缺失/越域/错拼 fail-closed。载荷自带 thresholdOpts/
// expected/now 不参与判定，防导出方自证。
export function dispatchReconHealth(id,input={},opts={}){
  const canonId=normalizeReconHealthId(id);
  if(!canonId)return{wired:false,state:'undecided',id:id??null,
    acceptance:'not-formally-accepted'};
  const safeOpts=isObj(opts)?opts:{};
  const tc=applyThresholdConfig(canonId,input,safeOpts.thresholdOpts);
  const effective=tc.input;
  const r=canonId==='STR05'?recalcStr05(effective)
    :RECON_HEALTH9_IDS.includes(canonId)
      ?recalcReconHealth9(canonId,effective)
    :recalcStudy21(canonId,effective);
  const manifest=verifyExportManifest(isObj(input)?input:{});
  const manifestStrict=strictManifestCheck(input,safeOpts);
  const thresholdConfig=tc.verdict;
  const rejected=(violations)=>({...r,wired:true,
    route:'p1b-recon-health-readback',id:canonId,status:'rejected',
    recalcStatus:r.status,manifest,manifestStrict,thresholdConfig,
    violations:[...(r.violations??[]),...violations]});
  if(safeOpts.thresholdOpts!==undefined&&!thresholdConfig.ok)
    return rejected([`阈值配置未通过:${thresholdConfig.state}`+
      `${thresholdConfig.missingKeys
        ?`缺${thresholdConfig.missingKeys.join('/')}`:''}`+
      `${thresholdConfig.errors
        ?`(${thresholdConfig.errors.join(';')})`:''}`+
      '（阈值不回落载荷自报，不放行）']);
  if(manifest.state==='mismatch')
    return rejected(
        [`导出清单不符:${(manifest.differences??[manifest.reason]).join(';')}`]);
  if(manifestStrict&&manifestStrict.state!=='verified')
    return rejected(
        [`严格manifest未通过:${manifestStrict.state}/`+
        `${manifestStrict.reason??'unknown'}（分母完整性未成立，不放行）`]);
  return{...r,wired:true,route:'p1b-recon-health-readback',id:canonId,
    manifest,manifestStrict,thresholdConfig};
}

// ---- 双读回读：两次导出逐组件指纹比对，漂移停算不合并 ----
const revisionOf=input=>isObj(input)
  ?(input.manifest?.exportRevision??input.exportRevision??input.revision??null)
  :null;
export function verifyReadbackPair(id,first,second,opts={}){
  const canonId=normalizeReconHealthId(id);
  const base={id:canonId??id??null,acceptance:'not-formally-accepted'};
  if(!canonId)return{...base,ok:false,state:'rejected',
    reason:'unknown-recon-health-id'};
  for(const[phase,v]of[['read',first],['readback',second]])
    if(!isObj(v))return{...base,ok:false,state:'unknown',
      reason:'sample-export-missing',phase};
  const parts=v=>({rows:rowsFingerprint(v.rows),
    claimed:fingerprintOf(v.claimed??null),ctx:fingerprintOf(v.ctx??null),
    manifest:fingerprintOf(v.manifest??null),revision:revisionOf(v)});
  const a=parts(first),b=parts(second);
  const differences=Object.keys(a).filter(k=>a[k]!==b[k]);
  if(differences.length)
    return{...base,ok:false,state:'readback-drift',differences,
      firstFingerprint:fingerprintOf(a),secondFingerprint:fingerprintOf(b),
      note:'两次读不一致,停算不合并;待导出方稳定后重读'};
  const r=dispatchReconHealth(canonId,first,opts);
  return{...r,ok:r.status==='ok-recalculated'||
      r.status==='recalculated-unclaimed',
    state:r.status,
    readback:{state:'consistent',reads:2,fingerprint:fingerprintOf(a),
      revision:a.revision}};
}

// 后台只读回读 handler：loadRows(id,query,phase) 由集成方注入真实导出，
// phase='read'|'readback'；本层不造样本、不读生产库、不回显载荷。
// opts.manifestOpts 为集成方可信注入（requireStrictManifest/
// expected/previousManifest/maxAgeMs/now），opts.thresholdOpts 为
// 阈值配置契约注入；两者类型/结构错均构造期抛错（集成方配置
// 错误 fail-fast，不等请求期才 422），逐编号必填缺失请求期拒绝。
export function createReconHealthReadbackHandler(loadRows,opts={}){
  if(typeof loadRows!=='function')
    throw new Error('recon-health-readback: 必须注入 loadRows 真实样本导出函数');
  const manifestOpts=opts?.manifestOpts;
  if(manifestOpts!==undefined&&!isObj(manifestOpts))
    throw new Error('recon-health-readback: manifestOpts 须为对象');
  const thresholdOpts=opts?.thresholdOpts;
  const thresholdErrors=validateThresholdOptsShape(thresholdOpts);
  if(thresholdErrors.length)
    throw new Error('recon-health-readback: thresholdOpts 不合规:'+
      thresholdErrors.join(';'));
  return async({query={}}={})=>{
    const id=normalizeReconHealthId(query.id);
    if(!id)return{ok:false,state:'rejected',
      reason:'unknown-recon-health-id',acceptance:'not-formally-accepted'};
    let first,second;
    try{
      first=await loadRows(id,query,'read');
      if(isObj(first))second=await loadRows(id,query,'readback');
    }catch{
      return{ok:false,state:'unknown',id,reason:'sample-export-error',
        acceptance:'not-formally-accepted'};
    }
    return verifyReadbackPair(id,first,second,
      {...(manifestOpts??{}),thresholdOpts});
  };
}
