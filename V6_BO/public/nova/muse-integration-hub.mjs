// 全系统业务集成hub：统一派发已完成模块，区分接线/实测/签收。
import {dispatchP1bSimple,P1B_SIMPLE56_IDS} from './muse-p1b-handler-complete.mjs';
import {P2B_GUARD_IDS,P2B_CONTRACT_IDS,P2B_BLOCKED_IDS,P2B_CLASSIFICATION,P2B_COUNTS} from './muse-p2b-permission-guard.mjs';
import {dispatchP2b69} from './muse-p2b69-contract-wiring.mjs';
import {p3bcCheck,P3BC_CLASSIFICATION} from './muse-p3bc-closeout.mjs';
import {assembleP3bc36Evidence,verifyP3bc36CounterexampleReplay,p3bc36Summary,P3BC36_EVIDENCE_SPEC,P3BC36_REVIEW_CANDIDATE_IDS,P3BC36_EXTERNAL_BLOCKED_IDS,P3BC36_COUNTEREXAMPLES} from './muse-p3bc36-evidence.mjs';
import {assembleP3bcEvidence,p3bcEvidenceGaps,compareP3bcEvidenceBundles,p3bcEvidenceSummary,P3BC_EV_IDS,P3BC_EV_SPEC,P3BC_EV_SIMPLE13_IDS,P3BC_EV_REVIEW_CANDIDATE_IDS,P3BC_EV_EXTERNAL_BLOCKED_IDS} from './muse-p3bc-ev.mjs';
import {extractField,P2A_FDGET158} from './muse-p2a-fdget158.mjs';
import {consumeP2A52Card,consumeP2A52Cards,consumeP2A52Candidates,P2A52_CANDIDATE_IDS} from './muse-p2a52-card-candidate.mjs';
import {consumeP2AQuote,P2A_QUOTE_IDS} from './muse-p2a-quote.mjs';
import {classifyP3a} from './muse-p3a-write-classify.mjs';
import {P3A_IDEM_IDS,runP3aIdem,runP3aIdemAll} from './muse-p3a-idem.mjs';
import {P3A77_GROUPS,P3A77_IDS,p3a77Tier} from './muse-p3a-write-closeout.mjs';
import {runLockWriteLoop,runQueryRepeatLoop,runPoolContractLoop,runSensitiveRetryLoop,runP3a77WriteLoop} from './muse-p3a77-write-loop.mjs';
import {auditMarketTimeliness,BATCH82_IDS} from './muse-batch82-market-timeliness.mjs';
import {runMarketPoolStockFlow} from './muse-flow-market-pool-stock.mjs';
import {dispatchP1a,dispatchP1a43,p1aCoreChain,p1aRemaining} from './muse-p1a-closeout.mjs';
import {isRejectedOk} from './muse-wiring-state.mjs'; // 判定真源(信封层)
import {RECON_HEALTH9_IDS} from './muse-p1b-recon-health-recalc.mjs';
import {dispatchReconHealth,normalizeReconHealthId,P1B_RECON_HEALTH_IDS,createReconHealthReadbackHandler} from './muse-p1b-recon-health-readback.mjs';
import {verifyLedgerReconReadback,createLedgerReconReadbackHandler,RECON2_ROUTE} from './muse-p1b-recon2.mjs';
export const INTEGRATION_WIRED=Object.freeze({p1a:p1aRemaining().wired,p1aCodeComplete:p1aRemaining().codeCompleteAwaitingIntegration,p1aExtractionRemaining:p1aRemaining().extractionRemaining,p1aBlocked:p1aRemaining().blockedBackendOrExternal,p1aExtractor:p1aRemaining().extractorWired,p1a43:43,p1aComplexExtractionWired:p1aRemaining().complexExtractionWired,p1aSourceOrExternalBlocked:p1aRemaining().sourceOrExternalBlocked,p1b:P1B_SIMPLE56_IDS.length,p2bGuard:P2B_GUARD_IDS.length,p2bContract:P2B_CONTRACT_IDS.length,p2bTotal:Object.keys(P2B_CLASSIFICATION).length,p2bMedium:P2B_COUNTS.medium,p2bComplex:P2B_COUNTS.complex,p2bBlockedRemaining:P2B_BLOCKED_IDS.length,p3bc:Object.keys(P3BC_CLASSIFICATION).length,p3bcEvidence49:P3BC_EV_IDS.length,p3bcEvidenceSimple13:P3BC_EV_SIMPLE13_IDS.length,p3bcEvidenceCandidates:P3BC_EV_REVIEW_CANDIDATE_IDS.length,p3bcEvidenceBlocked:P3BC_EV_EXTERNAL_BLOCKED_IDS.length,p3bc36:Object.keys(P3BC36_EVIDENCE_SPEC).length,p3bc36Candidates:P3BC36_REVIEW_CANDIDATE_IDS.length,p3bc36Blocked:P3BC36_EXTERNAL_BLOCKED_IDS.length,p2a:P2A_FDGET158.length,p2aComplex52:P2A_FDGET158.filter(s=>s.complexity==='complex').length,p2aCandidateFields:P2A52_CANDIDATE_IDS.length,p2aQuote:P2A_QUOTE_IDS.length,market:BATCH82_IDS.length,p1bReconHealth9:RECON_HEALTH9_IDS.length,p1bReconHealth:P1B_RECON_HEALTH_IDS.length,p1bLedgerReconReadback:1,p3aIdem:P3A_IDEM_IDS.length,p3a77:P3A77_IDS.length,p3aWrite:P3A_IDEM_IDS.length+P3A77_IDS.length,p3aLock:P3A77_GROUPS.lockDryRun.length,p3aQuery:P3A77_GROUPS.queryRead.length,p3aPool:P3A77_GROUPS.poolResponse.length,p3aSensitive:P3A77_GROUPS.sensitiveGate.length});
export const P3BC_IDS=Object.freeze(Object.keys(P3BC_CLASSIFICATION));
// 中央集成6：muse-p3bc36-evidence（剩余36证据包）+ muse-p3bc-ev
// （全49证据包，36规格单真源复用）接中央汇总唯一入口。双视图同
// revision 对账：36 视图只喂 36 名册内条目（简单13/未知不污染其
// clean 判定），ready 结论与 49 视图逐项比对，分歧即 consistent=false
// 且中央就绪标志全降 false，禁止两套组装各报 ready。子集齐备只算
// subsetReady、外部阻断15（STATE7+复杂8）恒不解除、永不自签，
// 正式签收新增0；接线不改变 390/1229 分布。
export const P3BC_EVIDENCE_WIRING=Object.freeze({total49:P3BC_EV_IDS.length,simple13:P3BC_EV_SIMPLE13_IDS.length,remaining36:Object.keys(P3BC36_EVIDENCE_SPEC).length,reviewCandidates34:P3BC_EV_REVIEW_CANDIDATE_IDS.length,mediumCandidates21:P3BC36_REVIEW_CANDIDATE_IDS.length,externalBlocked15:P3BC_EV_EXTERNAL_BLOCKED_IDS.length,route:'p3bc-evidence-central',acceptance:'not-formally-accepted',signoffDelta:0});
export function p3bcEvidenceSpecFor(id){
 const raw=typeof id==='string'?id.trim():id;
 const hit=typeof raw==='string'?(Object.hasOwn(P3BC_EV_SPEC,raw)?raw:P3BC_EV_IDS.find(x=>x.toLowerCase()===raw.toLowerCase())):null;
 if(!hit)return null;
 const spec=P3BC_EV_SPEC[hit];
 return{id:hit,bucket:spec.bucket,tier:spec.tier,remaining:spec.remaining,provenance:[...spec.provenance],needs:[...spec.needs],externalBlocker:spec.externalBlocker,inRemaining36:Object.hasOwn(P3BC36_EVIDENCE_SPEC,hit)};}
export function summarizeP3bcEvidenceCentral(input={}){
 const src=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const{items,revision,subsetIds,options={},counterexampleResults,prevBundle}=src;
 const bundle49=assembleP3bcEvidence({items,revision,subsetIds,options});
 const items36=Array.isArray(items)?items.filter(x=>x&&typeof x.id==='string'&&Object.hasOwn(P3BC36_EVIDENCE_SPEC,x.id)):items;
 const bundle36=assembleP3bc36Evidence({items:items36,revision,options});
 const gaps=p3bcEvidenceGaps(bundle49);
 // 双视图 ready 对账：36 候选21 的 ready 集合须与 49 视图一致。
 const ready49=new Set(bundle49.checks.filter(c=>c.ready).map(c=>c.id));
 const ready36=new Set(bundle36.readyIds??[]);
 const divergentIds=P3BC36_REVIEW_CANDIDATE_IDS.filter(id=>ready49.has(id)!==ready36.has(id));
 const consistent=divergentIds.length===0;
 const counterexample=counterexampleResults===undefined?null
  :verifyP3bc36CounterexampleReplay({results:counterexampleResults,revision});
 const regression=prevBundle===undefined?null:compareP3bcEvidenceBundles(prevBundle,bundle49);
 // 中央就绪门：双视图一致 + 49 包无污染（未知/重复/串证/范围外）+
 // 若提交反例复跑则须全过；任一不满足，中央标志降 false 不冒充。
 const polluted=!!(bundle49.duplicates?.length||bundle49.unknown?.length||bundle49.outOfScope?.length||bundle49.hashReuse?.length||bundle49.refReuse?.length);
 const gateOpen=consistent&&!polluted&&(!counterexample||counterexample.replayComplete===true);
 const reviewSubsetReady=gateOpen&&bundle49.reviewSubsetReady===true;
 const subsetReady=gateOpen&&bundle49.subsetReady===true;
 const mediumSubsetReady=gateOpen&&bundle36.mediumSubsetReady===true;
 return{ok:false,wired:true,route:'p3bc-evidence-central',revision:revision??null,
  scope:bundle49.scope,scopeReady:reviewSubsetReady||subsetReady,
  reviewSubsetReady,subsetReady,mediumSubsetReady,readyForMainReview:false,
  consistent,divergentIds,polluted,
  counts:{total49:P3BC_EV_IDS.length,simple13:P3BC_EV_SIMPLE13_IDS.length,remaining36:Object.keys(P3BC36_EVIDENCE_SPEC).length,reviewCandidates34:P3BC_EV_REVIEW_CANDIDATE_IDS.length,mediumCandidates21:P3BC36_REVIEW_CANDIDATE_IDS.length,externalBlocked15:P3BC_EV_EXTERNAL_BLOCKED_IDS.length,readyForReview:bundle49.counts?.readyForReview??0,readyMedium21:ready36.size,missing:bundle49.missing?.length??0,notReady:bundle49.notReady?.length??0},
  summary49:p3bcEvidenceSummary(bundle49),summary36:p3bc36Summary(bundle36),
  gaps,bundle49,bundle36,counterexample,regression,
  signoffAllowed:false,formalSignoffDelta:0,acceptance:'not-formally-accepted',
  reason:!consistent?`双视图 ready 分歧（${divergentIds.join('、')}），中央汇总 fail-closed 不送审`
   :polluted?'证据包含未知/重复/串证/范围外条目，中央汇总不送审'
   :counterexample&&!counterexample.replayComplete?'原反例复跑未齐，中央汇总不送审'
   :reviewSubsetReady?'可复核候选34证据齐备可交主工程复核；外部阻断15未解除，全49不就绪、不签收'
   :subsetReady?'子集证据齐备可交主工程复核（非全49，不签收）'
   :bundle49.reason};}
export {assembleP3bcEvidence,assembleP3bc36Evidence,p3bcEvidenceGaps,compareP3bcEvidenceBundles,verifyP3bc36CounterexampleReplay,P3BC36_COUNTEREXAMPLES};

// P2-B134 接共享派发：65 简单项守卫 + 51 中等契约权威判定（合法最高 partial，后端未验）；T类3+预认证7+复杂8=18 fail-closed 阻断（字母定义/预认证承接/RT095裁决待主工程），不落回 dispatch423 假通过、不批量放行、不扩白名单。接线覆盖134/134，正式签收新增0。
// 中央集成1：P2-B 分支统一经 muse-p2b69-contract-wiring 加固层
// （身份变体/可信时钟/口令变体键/nonce 单次使用/快照），hub 不再
// 直调守卫/契约判定真源，防双路绕过加固层；用其缺省单例派发，
// nonce 账本与直调该层共用一份，不另建实例形成第二账本。
export const P2B_IDS=Object.freeze(Object.keys(P2B_CLASSIFICATION));
export const P2B_WIRING=Object.freeze({total:P2B_COUNTS.total,guard:P2B_GUARD_IDS.length,contract:P2B_CONTRACT_IDS.length,medium:P2B_COUNTS.medium,complex:P2B_COUNTS.complex,blockedRemaining:P2B_BLOCKED_IDS.length,acceptance:'not-formally-accepted'});
// 中央集成5 P3-A 写链89接汇总层：simple12(muse-p3a-idem)+77(muse-p3a77-write-loop
// lock4/query15/pool35/sensitive23)，与 classifyP3a 三档对账 12+19+58=89、零重叠。
// 同步 dispatchIntegrated 只贴标不执行写；隔离环经 dispatchP3aWriteIsolated /
// runP3aWriteSummary 异步跑，全内存 mock，零真实 POST、countsAsReal:false、
// 正式签收新增0。pool/sensitive 的 ok 仅表隔离契约/门禁证据，永不报写 done。
export const P3A_WRITE_IDS=Object.freeze([...P3A_IDEM_IDS,...P3A77_IDS]);
export const P3A_WRITE_WIRING=Object.freeze({total:P3A_WRITE_IDS.length,simple:P3A_IDEM_IDS.length,lockDryRun:P3A77_GROUPS.lockDryRun.length,queryRead:P3A77_GROUPS.queryRead.length,poolResponse:P3A77_GROUPS.poolResponse.length,sensitiveGate:P3A77_GROUPS.sensitiveGate.length,proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0});
export function p3aWriteTier(id){const u=typeof id==='string'?id.trim().toUpperCase():id;if(P3A_IDEM_IDS.includes(u))return'simple';return p3a77Tier(u);}
// 红队 P3-A H1/H3 + P2-A §4 hub 守卫：id/role 声明只经自有属性
// 描述符单遍快照读取，永不触发 getter（防翻转 TOCTOU）、永不
// String() 强转（数组/{toString} 冒充编号一律拒）；访问器、
// 非字符串、与派发编号不符、非 edit、缺失 role 均 fail-closed。
function ownClaim(obj,key){
 if(!obj||typeof obj!=='object')return{present:false};
 let d;try{d=Object.getOwnPropertyDescriptor(obj,key);}
 catch{return{present:true,accessor:true};}
 if(!d)return{present:false};
 if(!('value'in d))return{present:true,accessor:true};
 return{present:true,value:d.value};}
// 声明容器：顶层 + result/session/opts 嵌套 + 调用方 opts/session。
// 容器本身是访问器或数组（可藏声明）即标 invalid，不静默忽略。
function claimContainers(payload,opts){
 const out=[],bad=[];
 const push=(obj,where)=>{if(obj&&typeof obj==='object'&&!Array.isArray(obj))out.push([obj,where]);};
 push(payload,'payload');push(opts,'opts');
 for(const[base,where]of[[payload,'payload'],[opts,'opts']]){
  if(!base||typeof base!=='object'||Array.isArray(base))continue;
  for(const k of['result','session','opts']){
   const c=ownClaim(base,k);if(!c.present)continue;
   if(c.accessor||Array.isArray(c.value))bad.push(`${where}.${k}`);
   else push(c.value,`${where}.${k}`);}}
 return{containers:out,bad};}
// 校验全部 id/role 声明；requireRole 时无任一 edit 声明即拒。
// 返回 {ok,reason,role}，role 为已见 edit 或 'unknown'。
function checkIdRoleClaims(payload,opts,upperId,requireRole){
 if(typeof opts==='string')opts={role:opts};
 if(Array.isArray(payload))return{ok:false,role:'unknown',
  reason:'数组载荷不进守卫判定，串项/角色无法核验，拒绝'};
 const{containers,bad}=claimContainers(payload,opts);
 if(bad.length)return{ok:false,role:'unknown',
  reason:`声明容器 ${bad.join('、')} 为访问器/数组，拒绝`};
 let sawEdit=false;
 for(const[obj,where]of containers){
  const idc=ownClaim(obj,'id');
  if(idc.present&&(idc.accessor||typeof idc.value!=='string'
   ||idc.value.trim().toUpperCase()!==upperId))
   return{ok:false,role:sawEdit?'edit':'unknown',
    reason:`${where}.id 与派发编号不一致或非字符串/访问器，串项拒绝`};
  const rc=ownClaim(obj,'role');
  if(rc.present){
   if(rc.accessor||typeof rc.value!=='string'||rc.value!=='edit')
    return{ok:false,role:'unknown',
     reason:`${where}.role 非 edit（或非字符串/访问器），零调用拒绝`};
   sawEdit=true;}}
 if(requireRole&&!sawEdit)return{ok:false,role:'unknown',
  reason:'缺失 edit 角色声明，fail-closed 零调用拒绝'};
 return{ok:true,role:sawEdit?'edit':'unknown'};}
const P3A_SCENARIOS={simple:['ok','replay','unknown-retry','readback-retry','conflict','duplicate','mismatch','missing-readback','view','disabled','bad-key'],lockDryRun:['ok','replay','unknown-retry','readback-retry','conflict','duplicate','mismatch','view','disabled','bad-key'],queryRead:['ok','repeat'],poolResponse:['ok','conflict','stale','missing-readback'],sensitiveGate:['ok','retry-gate']};
// 红队 H1：异步隔离入口须显式 edit 角色（opts.role 或
// opts.session.role，字符串 opts 视为 role），view/未知/缺失/
// 访问器/强转一律零调用拒绝，view 零 done；role 为调用方自报、
// 非服务端会话验证，结果恒标 evidenceIssuer:'self-asserted'。
export async function dispatchP3aWriteIsolated(id,scenario='ok',opts={}){
 const u=typeof id==='string'?id.trim().toUpperCase():id;
 const tier=p3aWriteTier(u);
 if(!tier)return{id:u,ok:false,state:'undecided',wired:false,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'非 P3-A 写链89，未判定'};
 const gate=checkIdRoleClaims(null,typeof opts==='string'?{role:opts}:opts,u,true);
 if(!gate.ok)return{id:u,tier,ok:false,state:'rejected',role:gate.role,applyCount:0,calls:0,wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,level:'partial',acceptance:'not-formally-accepted',reason:gate.reason};
 if(!P3A_SCENARIOS[tier].includes(scenario))return{id:u,tier,ok:false,state:'unsupported-scenario',wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:`${tier} 不支持场景 ${scenario}，零调用`};
 const r=tier==='simple'?await runP3aIdem(u,scenario)
  :tier==='lockDryRun'?await runLockWriteLoop(u,scenario)
  :tier==='queryRead'?await runQueryRepeatLoop(u)
  :tier==='poolResponse'?runPoolContractLoop(u,scenario)
  :await runSensitiveRetryLoop(u);
 return{...r,id:u,tier,role:'edit',evidenceIssuer:'self-asserted',wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,level:'partial',acceptance:'not-formally-accepted'};}
export async function runP3aWriteSummary(opts={}){
 const gate=checkIdRoleClaims(null,typeof opts==='string'?{role:opts}:opts,null,true);
 if(!gate.ok)return{total:0,unique:0,okCount:0,doneCount:0,queryOkCount:0,
  pendingBackendCount:0,byTier:{},byState:{rejected:1},results:[],
  state:'rejected',ok:false,role:gate.role,proof:'isolated',
  countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',
  formalSignoff:'453/1229',signoffDelta:0,reason:gate.reason};
 const results=[...(await runP3aIdemAll()),...(await runP3a77WriteLoop())];
 const byTier={},byState={};
 for(const r of results){const t=p3aWriteTier(r.id);byTier[t]=(byTier[t]||0)+1;byState[r.state]=(byState[r.state]||0)+1;}
 return{total:results.length,unique:new Set(results.map(r=>r.id)).size,
  okCount:results.filter(r=>r.ok===true).length,
  doneCount:results.filter(r=>r.state==='done').length,
  queryOkCount:results.filter(r=>r.state==='isolated-query-ok').length,
  pendingBackendCount:results.filter(r=>p3aWriteTier(r.id)==='poolResponse'||p3aWriteTier(r.id)==='sensitiveGate').length,
  byTier,byState,results,role:'edit',evidenceIssuer:'self-asserted',proof:'isolated',countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted',formalSignoff:'453/1229',signoffDelta:0,
  note:'done 仅 simple12+lock4 隔离闭环；query15 只读、pool35/sensitive23 待主工程契约，均不计真实/签收'};}
// 中央集成3：P2-A52 复杂52逐卡/候选（muse-p2a52-card-candidate）+
// quote子集3条（muse-p2a-quote）接共享派发与候选页逐卡。此前两模块
// 零页面/hub引用，FD复杂字段在hub恒走fdget158形状判定needs-backend、
// 逐卡区看不到复杂字段落卡与三池quote一致性。叠加口径：复杂52经
// p2a52聚合行判定、quote3条经quote深消费（跨池价差/新鲜度），不与
// fdget158双轨判定同字段；consumed仅离线子键消费，success/
// responseVerified恒false，真实回包/盘中/正式入口未验，签收新增0。
export const P2A52_WIRING=Object.freeze({complex52:P2A_FDGET158.filter(s=>s.complexity==='complex').length,candidateFields:P2A52_CANDIDATE_IDS.length,quoteFields:P2A_QUOTE_IDS.length,acceptance:'not-formally-accepted',signoffDelta:0});
const p2aCtx=opts=>({now:opts?.now,tradeDay:opts?.tradeDay??opts?.day,roster:opts?.roster});
// FD派发入参约定：payload为单路由回包，或以/api/为键的payloadByRoute
// 全量回包表（跨池quote一致性/候选多源须全量表，单路由时其余池
// 如实missing→verdict未判定，不因本字段consumed升级）；opts.payloadByRoute优先。
// 红队 P2-A §4：单路由载荷自报 id 与派发编号不一致（或非字符串/
// 访问器）串项拒绝；载荷同时含 /api/ 路由键与自身字段属入参歧义
// （全量表还是单路由？），显式拒绝不静默二选一——全量表请只给
// /api/ 键或走 opts.payloadByRoute，单路由请去掉路由键。
function p2aPayloadGuard(spec,payload,opts){
 if(opts?.payloadByRoute&&typeof opts.payloadByRoute==='object'
  &&!Array.isArray(opts.payloadByRoute))return null; // 显式全量表优先，口径明确
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return null;
 let keys;try{keys=Object.keys(payload);}catch{return'载荷键枚举失败，拒绝';}
 const apiKeys=keys.filter(k=>k.startsWith('/api/'));
 if(apiKeys.length&&apiKeys.length<keys.length)
  return`载荷同时含 /api/ 路由键与自身字段（${keys.filter(k=>!k.startsWith('/api/')).join('、')}），入参歧义拒绝：全量表只给路由键或 opts.payloadByRoute，单路由去掉路由键`;
 if(apiKeys.length)return null; // 纯全量表
 const idc=ownClaim(payload,'id');
 if(idc.present&&(idc.accessor||typeof idc.value!=='string'
  ||idc.value.trim().toUpperCase()!==spec.id))
  return'载荷 id 与派发编号不一致或非字符串/访问器，串项拒绝';
 return null;}
function p2aByRoute(spec,payload,opts){
 if(opts?.payloadByRoute&&typeof opts.payloadByRoute==='object'&&!Array.isArray(opts.payloadByRoute))return opts.payloadByRoute;
 if(payload&&typeof payload==='object'&&!Array.isArray(payload)&&Object.keys(payload).some(k=>k.startsWith('/api/')))return payload;
 return {[spec.route]:payload};}
function dispatchP2a52Field(spec,payload,opts){
 const byRoute=p2aByRoute(spec,payload,opts),ctx=p2aCtx(opts);
 const base={id:spec.id,wired:true,complexity:'complex',fieldRoute:spec.route,path:spec.path,level:'partial',success:false,responseVerified:false,acceptance:'not-formally-accepted'};
 if(P2A_QUOTE_IDS.includes(spec.id)){
  const q=consumeP2AQuote(byRoute,ctx),row=q.rows.find(r=>r.id===spec.id);
  return{...base,state:row.state,route:'p2a-quote',cards:row.cards,
   quote:{total:row.quotes.length,usable:row.quotes.filter(x=>x.usable).length,
    usableCodes:row.quotes.filter(x=>x.usable).map(x=>x.code)},
   verdict:q.verdict,gate:q.gate,divergentCodes:q.divergentCodes,
   undeterminedIds:q.undeterminedIds,issues:row.issues};}
 const all=consumeP2A52Cards(byRoute,ctx);
 const cards=all.perCard.filter(c=>c.rows.some(r=>r.id===spec.id)).map(c=>c.cardId);
 const row=all.perCard.flatMap(c=>c.rows).find(r=>r.id===spec.id);
 if(!row)return{...extractField(payload,spec.id),wired:true,id:spec.id};
 const out={...base,state:row.state,route:'p2a52-card-candidate',cards,
  candidateField:P2A52_CANDIDATE_IDS.includes(spec.id),
  evidenceKeys:row.evidence&&typeof row.evidence==='object'?Object.keys(row.evidence).sort():[],
  ...(Array.isArray(row.evidence?.codes)?{codes:row.evidence.codes}:{}),
  issues:row.issues};
 if(out.candidateField){const cand=consumeP2A52Candidates(byRoute,ctx);
  out.candidateVerdict=cand.verdict;out.candidateUndetermined=cand.undeterminedIds;
  out.candidateCount=cand.candidateCount;}
 return out;}
// 候选页逐卡合并视图：本卡复杂字段落卡判定 + 本卡quote子集 +
// 候选证据全域汇总（明确标注全域，不冒充本卡结论）。三路取严：
// invalid/价差分歧 > undetermined > consumed-offline；无复杂字段
// 的卡如实no-complex-fields，不冒充通过。
export function p2a52CardView(cardId,payloadByRoute={},ctx={}){
 const id=typeof cardId==='string'?cardId.trim().toUpperCase():cardId;
 const card=consumeP2A52Card(id,payloadByRoute,ctx);
 if(card.verdict==='unknown-card')return{cardId:id,name:null,verdict:'unknown-card',
  complex:null,quote:null,candidates:null,success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};
 const q=consumeP2AQuote(payloadByRoute,ctx);
 const quoteRows=q.rows.filter(r=>r.cards.includes(id));
 const quoteUnd=quoteRows.filter(r=>['missing','blocked'].includes(r.state)).map(r=>r.id);
 const quoteInv=quoteRows.filter(r=>['invalid','stale'].includes(r.state)).map(r=>r.id);
 const divergent=quoteRows.length?q.divergentCodes:[];
 const quoteVerdict=!quoteRows.length?'no-quote-fields'
  :quoteInv.length||divergent.length?'invalid'
  :quoteUnd.length?'undetermined':'consumed-offline';
 const cand=consumeP2A52Candidates(payloadByRoute,ctx);
 const verdict=card.verdict==='invalid'||quoteVerdict==='invalid'?'invalid'
  :card.verdict==='undetermined'||quoteVerdict==='undetermined'?'undetermined'
  :card.verdict;
 const ages=quoteRows.flatMap(r=>r.quotes).filter(x=>x.usable&&Number.isFinite(x.ageMs)).map(x=>x.ageMs);
 return{cardId:id,name:card.name,verdict,
  complex:{total:card.complexTotal,byState:card.byState,verdict:card.verdict,
   consumedIds:card.consumedIds,undeterminedIds:card.undeterminedIds,invalidIds:card.invalidIds},
  quote:{fieldIds:quoteRows.map(r=>r.id),
   rows:quoteRows.map(r=>({id:r.id,route:r.route,state:r.state,
    total:r.quotes.length,usable:r.quotes.filter(x=>x.usable).length})),
   verdict:quoteVerdict,undeterminedIds:quoteUnd,invalidIds:quoteInv,
   divergentCodes:divergent,
   usableQuoteCount:quoteRows.flatMap(r=>r.quotes).filter(x=>x.usable).length,
   maxAgeMs:ages.length?Math.max(...ages):null},
  candidates:{scope:'global',fieldIds:[...P2A52_CANDIDATE_IDS],verdict:cand.verdict,
   candidateCount:cand.candidateCount,undeterminedIds:cand.undeterminedIds,
   invalidIds:cand.invalidIds,gateUsable:cand.gate.usable},
  success:false,responseVerified:false,acceptance:'not-formally-accepted'};}
export function formatP2a52CardView(v){
 if(!v||v.verdict==='unknown-card')return 'P2-A52复杂字段：未知卡，未核验';
 const c=v.complex,qt=v.quote,cand=v.candidates;
 const quoteText=qt.fieldIds.length
  ?`quote ${qt.rows.map(r=>`${r.id}=${r.state}`).join('/')} 可用报价${qt.usableQuoteCount}条`
   +(qt.maxAgeMs!=null?` 最大age ${qt.maxAgeMs}ms`:'')
   +(qt.divergentCodes.length?` 三池价差分歧:${qt.divergentCodes.join(',')}`:'')
  :'本卡无quote子集字段';
 return `P2-A52复杂字段 ${v.verdict}（本卡${c.total}条 consumed ${c.consumedIds.length}`
  +`/未判定 ${c.undeterminedIds.length}${c.undeterminedIds.length?':'+c.undeterminedIds.join(','):''}`
  +`/无效 ${c.invalidIds.length}${c.invalidIds.length?':'+c.invalidIds.join(','):''}）；`
  +`${quoteText}；候选证据(全域${cand.fieldIds.length}字段) ${cand.verdict} 候选代码${cand.candidateCount}个`
  +(cand.undeterminedIds.length?` 未判定:${cand.undeterminedIds.join(',')}`:'')
  +'；success=false/responseVerified=false（离线消费，不计签收）';}
export function dispatchIntegrated(id,payload={},opts={}){
 // batch84:编号 trim 归一;P2B/FD/batch82 大写口径,15.a/80.i 等
 // 大小写敏感编号仍由各自 find 归一回 canonical,不一刀切大写。
 const rawId=typeof id==='string'?id.trim():id;
 const upperId=typeof rawId==='string'?rawId.toUpperCase():rawId;
 const safeOpts=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 if(isRejectedOk(payload))return{id:upperId,ok:false,state:'rejected',level:'partial',wired:true,route:'truth-source-gate',reason:'载荷被判定真源拒绝，统一派发不放行',acceptance:'not-formally-accepted'};
 // batch84:Object.hasOwn 防 __proto__/constructor/toString 原型链误路由
 if(typeof upperId==='string'&&Object.hasOwn(P2B_CLASSIFICATION,upperId)){
  // opts 原样透传加固层：可信时钟只认调用方 opts.now，垃圾 now/
  // 非对象 opts 由该层 fail-closed 拒绝，不经 safeOpts 静默吞掉
  // 后改用系统时钟冒充已校验；route 为 p2b69-*，结果形状
  // （wired/authoritative/p2bClass/acceptance）由该层统一给出，
  // hub 不再二次拼装，避免两处口径漂移。
  return dispatchP2b69(upperId,payload,opts);}
 // P1-B169 简单56：候选页编号大写化后 15.A/18.A 须归一回 15.a/18.a 再派发
 const p1bId=typeof rawId==='string'?(P1B_SIMPLE56_IDS.includes(rawId)?rawId:P1B_SIMPLE56_IDS.find(x=>x.toLowerCase()===rawId.toLowerCase())):null;
 if(p1bId){const r={...dispatchP1bSimple(p1bId,payload),wired:true,route:'p1b-handler169'};
  // batch84:MD01/02/03/11/13/27 与 batch82 市场时效重叠,双核取严,
  // batch82 拒绝/缺失不得被 p1b 判定掩盖(空载荷仍 unknown/rejected)
  if(BATCH82_IDS.includes(p1bId)){const m=auditMarketTimeliness(p1bId,payload,safeOpts);
   r.dualCheck={p1bState:r.state,batch82State:m.state};
   if(['rejected','unknown','missing'].includes(r.state)&&'codeComplete' in r)r.codeComplete=false;
   if(m.state==='rejected'&&r.state!=='rejected'){r.state='rejected';r.ok=false;if('codeComplete' in r)r.codeComplete=false;r.reason='batch82市场时效复核拒绝,双核取严不放行';}
   else if(m.state==='missing'&&!['unknown','rejected','missing'].includes(r.state)){r.state='unknown';r.ok=false;if('codeComplete' in r)r.codeComplete=false;r.reason='batch82市场时效入参缺失,双核未判定不冒充完整';}}
  return r;}
 // P3-BC49 overlay：候选页大写化后 80.I/80.P 须归一回 80.i/80.p；opts 透传
 const p3bcId=typeof rawId==='string'?(Object.hasOwn(P3BC_CLASSIFICATION,rawId)?rawId:P3BC_IDS.find(x=>x.toLowerCase()===rawId.toLowerCase())):null;
 if(p3bcId)return{...p3bcCheck(p3bcId,payload,safeOpts),wired:true,route:'p3bc-overlay49',evidence:p3bcEvidenceSpecFor(p3bcId)};
 const fdSpec=P2A_FDGET158.find(r=>r.id===upperId);
 if(fdSpec){const guardReason=p2aPayloadGuard(fdSpec,payload,safeOpts);
  if(guardReason)return{id:upperId,wired:true,complexity:fdSpec.complexity,
   fieldRoute:fdSpec.route,path:fdSpec.path,level:'partial',ok:false,
   state:'rejected',success:false,responseVerified:false,
   acceptance:'not-formally-accepted',issues:[guardReason],reason:guardReason};
  if(fdSpec.complexity==='complex')return dispatchP2a52Field(fdSpec,payload,safeOpts);
  return{...extractField(payload,upperId),wired:true,id:upperId};}
 if(BATCH82_IDS.includes(upperId))return{...auditMarketTimeliness(upperId,payload,safeOpts),wired:true,id:upperId};
 // 中央集成4：P1-B113 对账/策略健康31条（研究21+对账健康9+STR05）
 // 统一经 muse-p1b-recon-health-readback 派发，hub 不再直调 9 条
 // recalc 形成双路判定（同编号只一个入口、一种口径）；payload 须
 // {rows,claimed,ctx,manifest?}，无真实全集行/清单不符如实
 // incomplete/rejected+manifest 状态，不落回聚合自报判定。
 const rhId=normalizeReconHealthId(rawId);
 if(rhId)return dispatchReconHealth(rhId,payload);
 // 中央集成2 P1-A116：dispatchP1a 唯一真源，含 p1a43 复杂22提取
 // （m09x8同源）+中等21+收口10共53提取器；complex22 的
 // externalRemaining 保留不升级。opts 透传(nowAt/day 时点口径)。
 const p1a=dispatchP1a(upperId,payload,safeOpts);if(p1a)return p1a;
 const p3a=classifyP3a(upperId);
 if(p3a){const writeTier=p3aWriteTier(upperId);
  const tagged={...p3a,wired:true,id:upperId,writeTier,ok:false,level:'partial',route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted'};
  // 写链串项/非 edit 不贴 classified 假覆盖（红队 H3）：数组载荷、
  // 嵌套 result/session/opts 声明、opts 角色、getter 翻转、id/role
  // 强转、已知非 edit（含 null 声明）一律 fail-closed。role 完全
  // 缺失时同步层仅贴标（ok:false 不造证据）并显式标 role:'unknown'
  // 不冒充 edit（候选页注入会话 role，缺会话为 'unknown' 已被拒）；
  // 异步隔离入口则缺失即拒（见 dispatchP3aWriteIsolated）。
  const gate=checkIdRoleClaims(payload,opts,upperId,false);
  if(!gate.ok)return{...tagged,state:'rejected',role:gate.role,reason:gate.reason};
  return{...tagged,state:'classified',role:gate.role,note:'同步派发仅分类贴标未执行写；隔离闭环/幂等证据经 dispatchP3aWriteIsolated'+(gate.role==='unknown'?'；role 缺失标 unknown，非 edit 不得据此运行隔离环':'')};}
 return{id:rawId,state:'undecided',wired:false,reason:'未接线或编号未知，未判定',acceptance:'not-formally-accepted'};}
// 中央集成4 recon2：双账首读+回读闭环无 1229 编号，不伪造编号进
// dispatchIntegrated；hub 以命名入口暴露（同 runMarketPoolStockFlow
// 口径），server 注入点经 createReconReadHandlers 注册只读路由。
// 金额仅 balanced-readback 呈现，漂移/冲突/过期停显，签收新增0。
export function ledgerReconReadback(input={}){
 return{...verifyLedgerReconReadback(input),wired:true};}
export const P1B_RECON_WIRING=Object.freeze({reconHealth:P1B_RECON_HEALTH_IDS.length,reconHealth9:RECON_HEALTH9_IDS.length,ledgerReconRoute:RECON2_ROUTE,acceptance:'not-formally-accepted',signoffDelta:0});
export {runMarketPoolStockFlow,p1aCoreChain,p1aRemaining,dispatchP1a,dispatchP1a43,
 P1B_RECON_HEALTH_IDS,dispatchReconHealth,createReconHealthReadbackHandler,
 createLedgerReconReadbackHandler,RECON2_ROUTE};
