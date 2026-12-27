import { retiredOwnerItem, isolatedOwnerPermissions } from './muse-wiring-permissions.mjs';
// 全系统业务集成hub：统一派发已完成模块，区分接线/实测/签收。
import {dispatchP1bSimple,P1B_SIMPLE56_IDS} from './muse-p1b-handler-complete.mjs';
import {P2B_GUARD_IDS,P2B_CONTRACT_IDS,P2B_BLOCKED_IDS,P2B_CLASSIFICATION,P2B_COUNTS} from './muse-p2b-permission-guard.mjs';
import {dispatchP2b69,dispatchP2bEntry,P2B_ENTRY_SPEC_BY_ID} from './muse-p2b69-contract-wiring.mjs';
import {p3bcCheck,P3BC_CLASSIFICATION} from './muse-p3bc-closeout.mjs';
import {assembleP3bc36Evidence,verifyP3bc36CounterexampleReplay,p3bc36Summary,P3BC36_EVIDENCE_SPEC,P3BC36_REVIEW_CANDIDATE_IDS,P3BC36_EXTERNAL_BLOCKED_IDS,P3BC36_COUNTEREXAMPLES} from './muse-p3bc36-evidence.mjs';
import {assembleP3bcEvidence,p3bcEvidenceGaps,compareP3bcEvidenceBundles,p3bcEvidenceSummary,P3BC_EV_IDS,P3BC_EV_SPEC,P3BC_EV_SIMPLE13_IDS,P3BC_EV_REVIEW_CANDIDATE_IDS,P3BC_EV_EXTERNAL_BLOCKED_IDS} from './muse-p3bc-ev.mjs';
import {produceP3bc21Evidence,produceP3bc21Item,p3bc21ProducerStatus,P3BC21_PRODUCER_IDS,P3BC21_LOCAL_COMPUTED_IDS,P3BC21_ARCHIVE_REQUIRED_IDS} from './muse-p3bc21-producer.mjs';
import {extractField,P2A_FDGET158} from './muse-p2a-fdget158.mjs';
import {consumeP2A52Card,consumeP2A52Cards,consumeP2A52Candidates,P2A52_CANDIDATE_IDS,feedP2A52Card,feedP2A52Cards,resolveP2A52Feed} from './muse-p2a52-card-candidate.mjs';
// 中央共享接线（8路成果真接候选系统）：P1-B backend10 owner 登记、
// P3-A69 入口展示派发注入、40卡 card-gap 合并出口。只挂共享
// hub/candidate/dispatch-truth/core-chain，不新增独立模块；
// 全部隔离/离线口径，零真实 POST、signoffDelta 0。
import {P1B_BACKEND10_IDS,P1B_BACKEND10_ROUTES,p1bBackend10Contract,createP1bBackend10,backend10OwnerContext,dispatchBackend10Supply,P1B_BACKEND10_SUPPLY_CONTRACT} from './muse-p1b-backend10-isolation.mjs';
import {P3A69_IDS,P3A69_WIRED19_IDS,P3A69_INTERNAL50_IDS,p3a69Group,runP3a69EntryDisplay,createP3a69DisplayGuard} from './muse-p3a69-entry-display.mjs';
import {createP3a69LocalBackend,P3A69_LOCAL_WIRING} from './muse-p3a69-local-backend.mjs'; // 任务G:P3-A69本地后端写执行+回读+隔离账号权限(零真实POST)
import {cardGapEvidenceSummary,formatCardGapSummary} from './muse-card-gap.mjs';
import {auditAllCards} from './muse-card-evidence.mjs';
import {consumeP2AQuote,P2A_QUOTE_IDS} from './muse-p2a-quote.mjs';
import {classifyP3a} from './muse-p3a-write-classify.mjs';
import {checkP3aClaims,ownClaimValue} from './muse-p3a-role-gate.mjs';
import {P3A_IDEM_IDS,runP3aIdem,runP3aIdemAll} from './muse-p3a-idem.mjs';
import {P3A77_GROUPS,P3A77_IDS,p3a77Tier} from './muse-p3a-write-closeout.mjs';
import {runLockWriteLoop,runQueryRepeatLoop,runPoolContractLoop,runSensitiveRetryLoop,runP3a77WriteLoop} from './muse-p3a77-write-loop.mjs';
import {P3A19_IDS,P3A19_CONTRACT,classifyP3a19,judgeP3a19Ack,runP3a19Isolated,p3a19Summary} from './muse-p3a19-write-contract.mjs';
import {auditMarketTimeliness,BATCH82_IDS} from './muse-batch82-market-timeliness.mjs';
import {runMarketPoolStockFlow} from './muse-flow-market-pool-stock.mjs';
import {dispatchP1a,dispatchP1a43,p1aCoreChain,p1aRemaining} from './muse-p1a-closeout.mjs';
import {isRejectedOk} from './muse-wiring-state.mjs'; // 判定真源(信封层)
import {RECON_HEALTH9_IDS} from './muse-p1b-recon-health-recalc.mjs';
import {dispatchReconHealth,normalizeReconHealthId,P1B_RECON_HEALTH_IDS,createReconHealthReadbackHandler} from './muse-p1b-recon-health-readback.mjs';
import {verifyLedgerReconReadback,createLedgerReconReadbackHandler,RECON2_ROUTE} from './muse-p1b-recon2.mjs';
// 中央集成7：12路落盘模块接 hub（p3a58/p3bc15/p1b82/backend-
// producers/source-bridge）。子集模块（p3a58⊂p3a89、p3bc15⊂
// p3bc49、producers74 已有 owner）只挂证据描述+命名隔离入口，
// 不抢 owner 判定、不重复计数；p1b82 只认领三派发均无 owner
// 的编号进新分支（见 P1B82_HUB_IDS），batch72 已有逐编号适配
// 判定者不降级为契约贴标。全部 acceptance not-formally-
// accepted、signoffDelta 0、零真实 POST/取数。
import {P3A58_IDS,P3A58_SENSITIVE15_IDS,P3A58_EXTERNAL8_IDS,P3A58_FIELD,runSensitive15Isolated,runP3a58ExternalGate,runP3a58Isolated,p3a58Reconcile} from './muse-p3a58-sensitive-isolated.mjs';
import {P3BC15_IDS,P3BC15_STATE_IDS,P3BC15_INTERNAL_IDS,P3BC15_EXTERNAL_IDS,runStateInjection,runUi05Isolated,runP3bc15ExternalGate,runP3bc15Isolated,p3bc15Reconcile} from './muse-p3bc15-isolated.mjs';
import {P1B82_IDS,P1B82_RESEARCH_IDS,P1B82_BACKEND_IDS,p1b82Contract,ingestP1b82Samples,createP1b82IsolatedBackend} from './muse-p1b82-isolation.mjs';
// 任务F：p1b82 真实执行层（本地持久化/回读幂等，复用 handler/
// 账本模块）；hub 不持单例，宿主经 opts.p1b82Execution 注入单
// 实例+opts.p1b82Ctx 可信 ctx+opts.p1b82Req 请求元数据时同步
// 派发真执行，未注入如实贴标不冒充已执行。countsAsReal 恒 false。
import {createP1b82Execution,P1B82_HANDLER16_IDS,P1B82_LEDGER_ROUTE28_IDS,p1b82GroupOf} from './muse-p1b82-execution.mjs';
import {PRODUCER_REGISTRY,producerCoverage,readP2aField,isolatedSample,p1aSample} from './muse-backend-producers.mjs';
import {planParallelDispatch,dispatchFieldParallel,mergeQuoteResults,gateMainForceResults,buildSpeedAnomalyEvidence,runRoutedCoreChain} from './muse-source-core-bridge.mjs';
import {healthySourceIdsFromProbes,ROUTER_FIELDS,ROUTER_SCENARIOS} from './muse-source-field-router.mjs';
import {createMarketSupply,SUPPLY_SOURCES,SUPPLY_FIELD_MATRIX} from './muse-source-supply.mjs';
import {P1A_CLASSIFICATION} from './muse-p1a-closeout.mjs';
import {SEMANTICS_423_IDS} from './muse-semantics-423.mjs';
import {WIRE01_IDS} from './muse-batch72-wire01.mjs';
import {WIRE02_IDS} from './muse-batch72-wire02.mjs';
import {WIRE03_ROUTES,WIRE03_ALIASES} from './muse-batch72-wire03.mjs';
import {WIRE05_IDS} from './muse-batch72-wire05.mjs';
import {WIRE07_IDS} from './muse-batch72-wire07.mjs';
// p1b82 hub 分支认领集：82 中剔除 hub 已有分支、batch72 五路与
// 423 基础层已认领者，余者此前三派发无 owner（live-entry 恒
// undecided），现由 hub 隔离层判定/贴标。名册全取真源不手抄。
const P1B82_CLAIMED_ELSEWHERE=new Set([...Object.keys(P2B_CLASSIFICATION),
 ...P1B_SIMPLE56_IDS,...Object.keys(P3BC_CLASSIFICATION),
 ...P2A_FDGET158.map(x=>x.id),...BATCH82_IDS,...P1B_RECON_HEALTH_IDS,
 ...Object.values(P1A_CLASSIFICATION).flat(),...P3A_IDEM_IDS,...P3A77_IDS,
 ...SEMANTICS_423_IDS,...WIRE01_IDS,...WIRE02_IDS,
 ...Object.keys(WIRE03_ROUTES).filter(id=>!Object.hasOwn(WIRE03_ALIASES,id)),
 ...WIRE05_IDS,...WIRE07_IDS]);
export const P1B82_HUB_IDS=Object.freeze(P1B82_IDS.filter(id=>!P1B82_CLAIMED_ELSEWHERE.has(id)));
export const INTEGRATION_WIRED=Object.freeze({p1a:p1aRemaining().wired,p1aCodeComplete:p1aRemaining().codeCompleteAwaitingIntegration,p1aExtractionRemaining:p1aRemaining().extractionRemaining,p1aBlocked:p1aRemaining().blockedBackendOrExternal,p1aExtractor:p1aRemaining().extractorWired,p1a43:43,p1aComplexExtractionWired:p1aRemaining().complexExtractionWired,p1aSourceOrExternalBlocked:p1aRemaining().sourceOrExternalBlocked,p1b:P1B_SIMPLE56_IDS.length,p2bGuard:P2B_GUARD_IDS.length,p2bContract:P2B_CONTRACT_IDS.length,p2bTotal:Object.keys(P2B_CLASSIFICATION).length,p2bMedium:P2B_COUNTS.medium,p2bComplex:P2B_COUNTS.complex,p2bBlockedRemaining:P2B_BLOCKED_IDS.length,p3bc:Object.keys(P3BC_CLASSIFICATION).length,p3bcEvidence49:P3BC_EV_IDS.length,p3bcEvidenceSimple13:P3BC_EV_SIMPLE13_IDS.length,p3bcEvidenceCandidates:P3BC_EV_REVIEW_CANDIDATE_IDS.length,p3bcEvidenceBlocked:P3BC_EV_EXTERNAL_BLOCKED_IDS.length,p3bc36:Object.keys(P3BC36_EVIDENCE_SPEC).length,p3bc36Candidates:P3BC36_REVIEW_CANDIDATE_IDS.length,p3bc36Blocked:P3BC36_EXTERNAL_BLOCKED_IDS.length,p2a:P2A_FDGET158.length,p2aComplex52:P2A_FDGET158.filter(s=>s.complexity==='complex').length,p2aCandidateFields:P2A52_CANDIDATE_IDS.length,p2aQuote:P2A_QUOTE_IDS.length,market:BATCH82_IDS.length,p1bReconHealth9:RECON_HEALTH9_IDS.length,p1bReconHealth:P1B_RECON_HEALTH_IDS.length,p1bLedgerReconReadback:1,p3aIdem:P3A_IDEM_IDS.length,p3a77:P3A77_IDS.length,p3aWrite:P3A_IDEM_IDS.length+P3A77_IDS.length,p3aLock:P3A77_GROUPS.lockDryRun.length,p3aQuery:P3A77_GROUPS.queryRead.length,p3aPool:P3A77_GROUPS.poolResponse.length,p3aSensitive:P3A77_GROUPS.sensitiveGate.length,p3a58:P3A58_IDS.length,p3a58Sensitive15:P3A58_SENSITIVE15_IDS.length,p3a58External8:P3A58_EXTERNAL8_IDS.length,p3bc15:P3BC15_IDS.length,p3bc15Internal:P3BC15_INTERNAL_IDS.length,p3bc15External:P3BC15_EXTERNAL_IDS.length,p1b82:P1B82_IDS.length,p1b82Research:P1B82_RESEARCH_IDS.length,p1b82Backend:P1B82_BACKEND_IDS.length,p1b82HubBranch:P1B82_HUB_IDS.length,backendProducers:Object.keys(PRODUCER_REGISTRY).length,sourceBridgeScenarios:Object.keys(ROUTER_SCENARIOS).length,p1bBackend10:P1B_BACKEND10_IDS.length,p3a69:P3A69_IDS.length,p3a69CandidateDisplay:P3A69_IDS.length,cardGapCards:40});
export const P3BC_IDS=Object.freeze(Object.keys(P3BC_CLASSIFICATION));
// 中央集成6：muse-p3bc36-evidence（剩余36证据包）+ muse-p3bc-ev
// （全49证据包，36规格单真源复用）接中央汇总唯一入口。双视图同
// revision 对账：36 视图只喂 36 名册内条目（简单13/未知不污染其
// clean 判定），ready 结论与 49 视图逐项比对，分歧即 consistent=false
// 且中央就绪标志全降 false，禁止两套组装各报 ready。子集齐备只算
// subsetReady、外部阻断15（STATE7+复杂8）恒不解除、永不自签，
// 正式签收新增0；接线不改变 390/1229 分布。
export const P3BC_EVIDENCE_WIRING=Object.freeze({total49:P3BC_EV_IDS.length,simple13:P3BC_EV_SIMPLE13_IDS.length,remaining36:Object.keys(P3BC36_EVIDENCE_SPEC).length,reviewCandidates34:P3BC_EV_REVIEW_CANDIDATE_IDS.length,mediumCandidates21:P3BC36_REVIEW_CANDIDATE_IDS.length,externalBlocked15:P3BC_EV_EXTERNAL_BLOCKED_IDS.length,route:'p3bc-evidence-central',acceptance:'not-formally-accepted',signoffDelta:0});
// 根因B：P3-BC21 证据生产者接 hub。空载荷时 REPORT01/03 由仓内
// 注册表本地计算供数（诚实 unmet），其余19 须 opts.p3bc21Archive
// 注入本地归档原始记录才供数；无归档如实 missing，不造数。
// 中央汇总可传 archive/p3bc21Archive 先生产再组装（显式 items 优先）。
export const P3BC21_PRODUCER_WIRING=Object.freeze({total21:P3BC21_PRODUCER_IDS.length,localComputed:P3BC21_LOCAL_COMPUTED_IDS.length,archiveRequired:P3BC21_ARCHIVE_REQUIRED_IDS.length,route:'p3bc21-producer',acceptance:'not-formally-accepted',signoffDelta:0});
export {produceP3bc21Evidence,produceP3bc21Item,p3bc21ProducerStatus};
export function p3bcEvidenceSpecFor(id){
 const raw=typeof id==='string'?id.trim():id;
 const hit=typeof raw==='string'?(Object.hasOwn(P3BC_EV_SPEC,raw)?raw:P3BC_EV_IDS.find(x=>x.toLowerCase()===raw.toLowerCase())):null;
 if(!hit)return null;
 const spec=P3BC_EV_SPEC[hit];
 return{id:hit,bucket:spec.bucket,tier:spec.tier,remaining:spec.remaining,provenance:[...spec.provenance],needs:[...spec.needs],externalBlocker:spec.externalBlocker,inRemaining36:Object.hasOwn(P3BC36_EVIDENCE_SPEC,hit)};}
export function summarizeP3bcEvidenceCentral(input={}){
 const src=input&&typeof input==='object'&&!Array.isArray(input)?input:{};
 const{revision,subsetIds,options={},counterexampleResults,prevBundle}=src;
 const archive=src.archive??src.p3bc21Archive??options.p3bc21Archive;
 const produced21=archive===undefined?null:produceP3bc21Evidence({archive,revision,options});
 const explicitIds=new Set(Array.isArray(src.items)?src.items.map(x=>x?.id):[]);
 const items=produced21?[...(Array.isArray(src.items)?src.items:[]),...produced21.items.filter(x=>!explicitIds.has(x.id))]:src.items;
 const centralOptions=produced21&&typeof options.artifactResolver!=='function'?{...options,artifactResolver:produced21.artifactResolver}:options;
 const bundle49=assembleP3bcEvidence({items,revision,subsetIds,options:centralOptions});
 const items36=Array.isArray(items)?items.filter(x=>x&&typeof x.id==='string'&&Object.hasOwn(P3BC36_EVIDENCE_SPEC,x.id)):items;
 const bundle36=assembleP3bc36Evidence({items:items36,revision,options:centralOptions});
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
  gaps,bundle49,bundle36,counterexample,regression,producer21:produced21?p3bc21ProducerStatus(produced21):null,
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
export {P3A19_IDS,P3A19_CONTRACT,classifyP3a19,judgeP3a19Ack,runP3a19Isolated,p3a19Summary};
export const P3A19_WIRING=Object.freeze({total:P3A19_IDS.length,lock:4,query:15,proof:'isolated',countsAsReal:false,realPost:false,contractConfirmed:false,acceptance:'not-formally-accepted',signoffDelta:0});
// Historical IDs stay searchable. No injected actor, callback or stored
// verdict may cause a withdrawn sharing action to run or count as complete.
function retiredResult(id,route) {
 const writeTier=p3aWriteTier(id);
 return {id,route:route||(writeTier?'p3a-write-isolated':'retired'),wired:false,tier:'retired',
  ...(writeTier?{writeTier,tier:writeTier}:{}),ok:false,state:'retired',executed:false,
  calls:0,applyCount:0,proof:'isolated',countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted',signoffDelta:0,reason:'旧共享条件已取消，不执行，不计通过'};
}
export function p3aWriteTier(id){const u=typeof id==='string'?id.trim().toUpperCase():id;if(P3A_IDEM_IDS.includes(u))return'simple';return p3a77Tier(u);}
// 红队 P3-A H1/H3 + 串项守卫绕过整改：id/role 声明判定统一走
// muse-p3a-role-gate（深层包装递归/别名键/原型链/访问器/数组·
// 函数型容器全拒，描述符单遍快照不触发 getter、不强转），hub
// 与各隔离环直调入口共用同一口径，不再 hub 一份、子模块无门。
const P3A_SCENARIOS={simple:['ok','replay','unknown-retry','readback-retry','conflict','duplicate','mismatch','missing-readback','view','disabled','bad-key'],lockDryRun:['ok','replay','unknown-retry','readback-retry','conflict','duplicate','mismatch','view','disabled','bad-key'],queryRead:['ok','repeat'],poolResponse:['ok','conflict','stale','missing-readback'],sensitiveGate:['ok','retry-gate']};
// 红队 H1：异步隔离入口须显式 edit 角色（opts.role 或
// opts.session.role，字符串 opts 视为 role），view/未知/缺失/
// 访问器/强转一律零调用拒绝，view 零 done；role 为调用方自报、
// 非服务端会话验证，结果恒标 evidenceIssuer:'self-asserted'。
export async function dispatchP3aWriteIsolated(id,scenario='ok',opts={}){
 const u=typeof id==='string'?id.trim().toUpperCase():id;
 if(retiredOwnerItem(u))return retiredResult(u,'p3a-write-isolated');
 const tier=p3aWriteTier(u);
 if(!tier)return{id:u,ok:false,state:'undecided',wired:false,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'非 P3-A 写链89，未判定'};
 const gate=checkP3aClaims({opts,id:u,requireRole:true});
 if(!gate.ok)return{id:u,tier,ok:false,state:'rejected',role:gate.role,applyCount:0,calls:0,wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,level:'partial',acceptance:'not-formally-accepted',reason:gate.reason};
 if(!P3A_SCENARIOS[tier].includes(scenario))return{id:u,tier,ok:false,state:'unsupported-scenario',wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:`${tier} 不支持场景 ${scenario}，零调用`};
 const r=tier==='simple'?await runP3aIdem(u,scenario,{role:'edit'})
  :tier==='lockDryRun'?await runLockWriteLoop(u,scenario,{role:'edit'})
  :tier==='queryRead'?await runQueryRepeatLoop(u,{role:'edit',scenario})
  :tier==='poolResponse'?runPoolContractLoop(u,scenario,undefined,{role:'edit'})
  :await runSensitiveRetryLoop(u,undefined,{role:'edit'});
 return{...r,id:u,tier,role:'edit',evidenceIssuer:'self-asserted',wired:true,route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,level:'partial',acceptance:'not-formally-accepted'};}
export async function runP3aWriteSummary(opts={}){
 const gate=checkP3aClaims({opts,id:null,requireRole:true});
 if(!gate.ok)return{total:0,unique:0,okCount:0,doneCount:0,queryOkCount:0,
  pendingBackendCount:0,byTier:{},byState:{rejected:1},results:[],
  state:'rejected',ok:false,role:gate.role,proof:'isolated',
  countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',
  formalSignoff:'453/1229',signoffDelta:0,reason:gate.reason};
 const results=[...(await runP3aIdemAll({role:'edit'})),...(await runP3a77WriteLoop({role:'edit'}))];
 const byTier={},byState={};
 for(const r of results){const t=p3aWriteTier(r.id);byTier[t]=(byTier[t]||0)+1;byState[r.state]=(byState[r.state]||0)+1;}
 return{total:results.length,unique:new Set(results.map(r=>r.id)).size,
  okCount:results.filter(r=>r.ok===true).length,
  doneCount:results.filter(r=>r.state==='done').length,
  queryOkCount:results.filter(r=>r.state==='isolated-query-ok').length,
  pendingBackendCount:results.filter(r=>p3aWriteTier(r.id)==='poolResponse'||p3aWriteTier(r.id)==='sensitiveGate').length,
  byTier,byState,results,role:'edit',evidenceIssuer:'self-asserted',proof:'isolated',countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted',formalSignoff:'453/1229',signoffDelta:0,
  note:'仅 12 项简单写和 2 项设备操作可隔离闭环，9 项查询、8 项已撤销、58 项待主工程契约，均不计真实签收'};}
// 中央集成3：P2-A52 复杂52逐卡/候选（muse-p2a52-card-candidate）+
// quote子集3条（muse-p2a-quote）接共享派发与候选页逐卡。此前两模块
// 零页面/hub引用，FD复杂字段在hub恒走fdget158形状判定needs-backend、
// 逐卡区看不到复杂字段落卡与三池quote一致性。叠加口径：复杂52经
// p2a52聚合行判定、quote3条经quote深消费（跨池价差/新鲜度），不与
// fdget158双轨判定同字段；consumed仅离线子键消费，success/
// responseVerified恒false，真实回包/盘中/正式入口未验，签收新增0。
export const P2A52_WIRING=Object.freeze({complex52:P2A_FDGET158.filter(s=>s.complexity==='complex').length,candidateFields:P2A52_CANDIDATE_IDS.length,quoteFields:P2A_QUOTE_IDS.length,acceptance:'not-formally-accepted',signoffDelta:0});
const p2aCtx=opts=>({now:opts?.now,tradeDay:opts?.tradeDay??opts?.day,roster:opts?.roster,totalStocks:opts?.totalStocks});
// 任务D性能：52 条复杂字段逐项派发此前每条全量重算
// consumeP2A52Cards/Candidates/Quote 聚合（326 逐项 14–87 秒
// 主因之一）。按内容指纹缓存聚合：仅纯 JSON 载荷（无访问器/
// 函数/装箱/循环/非有限数，getter 翻转与载荷被改都会使指纹
// 变化或直接不缓存）且 ctx.now 为有限数（无可信时钟不缓存，
// 防新鲜度被冻结）时命中；结果只读消费，缓存有界 8 条整表清。
const _p2aAggCache=new Map();
function plainJsonFingerprint(v){
 const seen=new Set(),stack=[v];let nodes=0;
 while(stack.length){
  const x=stack.pop();
  if(x===null||typeof x==='string'||typeof x==='boolean')continue;
  if(typeof x==='number'){if(!Number.isFinite(x))return null;continue;}
  if(!x||typeof x!=='object')return null;
  if(seen.has(x))return null;seen.add(x);
  if(++nodes>200000)return null;
  const proto=Object.getPrototypeOf(x);
  if(!Array.isArray(x)&&proto!==Object.prototype&&proto!==null)return null;
  for(const k of Object.keys(x)){
   const d=Object.getOwnPropertyDescriptor(x,k);
   if(!d||!('value' in d))return null;
   stack.push(d.value);}}
 try{const s=JSON.stringify(v);
  return s&&s.length<=1048576?s:null;}catch{return null;}}
function p2aAggregate(kind,byRoute,ctx,compute){
 if(!ctx||typeof ctx.now!=='number'||!Number.isFinite(ctx.now))
  return compute();
 const fp=plainJsonFingerprint(byRoute);
 const rosterFp=ctx.roster===undefined?'':plainJsonFingerprint(ctx.roster);
 if(fp===null||rosterFp===null)return compute();
 const sig=[ctx.tradeDay,ctx.day,ctx.totalStocks,ctx.code,ctx.requestCode];
 if(sig.some(x=>x!==undefined&&typeof x!=='string'&&typeof x!=='number'))
  return compute();
 const key=kind+'|'+ctx.now+'|'+sig.join('|')+'|'+rosterFp+'|'+fp;
 if(_p2aAggCache.has(key))return _p2aAggCache.get(key);
 const r=compute();
 if(_p2aAggCache.size>=8)_p2aAggCache.clear();
 _p2aAggCache.set(key,r);
 return r;}
// FD派发入参约定：payload为单路由回包，或以/api/为键的payloadByRoute
// 全量回包表（跨池quote一致性/候选多源须全量表，单路由时其余池
// 如实missing→verdict未判定，不因本字段consumed升级）；opts.payloadByRoute优先。
// 红队 P2-A §4：单路由载荷自报 id 与派发编号不一致（或非字符串/
// 访问器）串项拒绝；载荷同时含 /api/ 路由键与自身字段属入参歧义
// （全量表还是单路由？），显式拒绝不静默二选一——全量表请只给
// /api/ 键或走 opts.payloadByRoute，单路由请去掉路由键。
function p2aPayloadGuard(spec,payload,opts){
 // 串项守卫绕过整改：显式 payloadByRoute 不再整段跳过守卫——
 // payload/opts 的 id/role 声明（深层包装/别名/原型链）与全量表
 // 各路由载荷的顶层 id 声明一律先核，串项拒绝后再谈取表口径；
 // payloadByRoute 只经描述符读，getter 翻转不换表。
 const claim=checkP3aClaims({payload,opts,id:spec.id,requireRole:false,ignoreRole:true});
 if(!claim.ok)return claim.reason;
 const byRouteClaim=ownClaimValue(opts,'payloadByRoute');
 if(byRouteClaim.accessor)return'opts.payloadByRoute 为访问器，拒绝';
 const table=isPlainTable(byRouteClaim.value)?byRouteClaim.value
  :(payload&&typeof payload==='object'&&!Array.isArray(payload)
    &&Object.keys(payload).some(k=>k.startsWith('/api/'))?payload:null);
 if(table){
  for(const [route,row] of Object.entries(table)){
   if(!route.startsWith('/api/'))continue;
   if(row&&typeof row==='object'&&!Array.isArray(row)){
    const rc=checkP3aClaims({payload:row,id:spec.id,requireRole:false,ignoreRole:true});
    if(!rc.ok)return`全量表 ${route} 载荷串项：${rc.reason}`;}}}
 if(byRouteClaim.present&&isPlainTable(byRouteClaim.value))return null;
 if(!payload||typeof payload!=='object'||Array.isArray(payload))return null;
 let keys;try{keys=Object.keys(payload);}catch{return'载荷键枚举失败，拒绝';}
 const apiKeys=keys.filter(k=>k.startsWith('/api/'));
 if(apiKeys.length&&apiKeys.length<keys.length)
  return`载荷同时含 /api/ 路由键与自身字段（${keys.filter(k=>!k.startsWith('/api/')).join('、')}），入参歧义拒绝：全量表只给路由键或 opts.payloadByRoute，单路由去掉路由键`;
 return null;}
function isPlainTable(v){return !!v&&typeof v==='object'&&!Array.isArray(v);}
function p2aByRoute(spec,payload,opts){
 const t=ownClaimValue(opts,'payloadByRoute');
 if(isPlainTable(t.value))return t.value;
 if(payload&&typeof payload==='object'&&!Array.isArray(payload)&&Object.keys(payload).some(k=>k.startsWith('/api/')))return payload;
 return {[spec.route]:payload};}
function dispatchP2a52Field(spec,payload,opts){
 const byRoute=p2aByRoute(spec,payload,opts),ctx=p2aCtx(opts);
 const base={id:spec.id,wired:true,complexity:'complex',fieldRoute:spec.route,path:spec.path,level:'partial',success:false,responseVerified:false,acceptance:'not-formally-accepted'};
 if(P2A_QUOTE_IDS.includes(spec.id)){
  const q=p2aAggregate('quote',byRoute,ctx,()=>consumeP2AQuote(byRoute,ctx)),row=q.rows.find(r=>r.id===spec.id);
  return{...base,state:row.state,route:'p2a-quote',cards:row.cards,
   quote:{total:row.quotes.length,usable:row.quotes.filter(x=>x.usable).length,
    usableCodes:row.quotes.filter(x=>x.usable).map(x=>x.code)},
   verdict:q.verdict,gate:q.gate,divergentCodes:q.divergentCodes,
   undeterminedIds:q.undeterminedIds,issues:row.issues};}
 const all=p2aAggregate('cards',byRoute,ctx,()=>consumeP2A52Cards(byRoute,ctx));
 const cards=all.perCard.filter(c=>c.rows.some(r=>r.id===spec.id)).map(c=>c.cardId);
 const row=all.perCard.flatMap(c=>c.rows).find(r=>r.id===spec.id);
 if(!row)return{...extractField(payload,spec.id),wired:true,id:spec.id};
 const out={...base,state:row.state,route:'p2a52-card-candidate',cards,
  candidateField:P2A52_CANDIDATE_IDS.includes(spec.id),
  evidenceKeys:row.evidence&&typeof row.evidence==='object'?Object.keys(row.evidence).sort():[],
  ...(Array.isArray(row.evidence?.codes)?{codes:row.evidence.codes}:{}),
  issues:row.issues};
 if(out.candidateField){const cand=p2aAggregate('candidates',byRoute,ctx,()=>consumeP2A52Candidates(byRoute,ctx));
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
 const q=p2aAggregate('quote',payloadByRoute,ctx,()=>consumeP2AQuote(payloadByRoute,ctx));
 const quoteRows=q.rows.filter(r=>r.cards.includes(id));
 const quoteUnd=quoteRows.filter(r=>['missing','blocked','ok-empty','undetermined'].includes(r.state)).map(r=>r.id);
 const quoteInv=quoteRows.filter(r=>['invalid','stale'].includes(r.state)).map(r=>r.id);
 const divergent=quoteRows.length?q.divergentCodes:[];
 const quoteVerdict=!quoteRows.length?'no-quote-fields'
  :quoteInv.length||divergent.length?'invalid'
  :quoteUnd.length?'undetermined':'consumed-offline';
 const cand=p2aAggregate('candidates',payloadByRoute,ctx,()=>consumeP2A52Candidates(payloadByRoute,ctx));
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

// ---- 中央共享接线：8路成果真接候选系统 ----
// 1) P2-A52 逐卡喂数：sources 可为 {resolved:liveEntry.resolvePayload
// 结果} 或 {manual,injected,fetched} 三表，注入回包经此真达逐卡
// （此前逐卡只读手动>已取，注入到不了）。feed verdict 已含 stale
// 封顶与 totalStocks 派生；quote 子集同表消费，三路取严不升级。
function quoteViewFor(cardId,q){
 const quoteRows=q.rows.filter(r=>r.cards.includes(cardId));
 const quoteUnd=quoteRows.filter(r=>['missing','blocked','ok-empty','undetermined'].includes(r.state)).map(r=>r.id);
 const quoteInv=quoteRows.filter(r=>['invalid','stale'].includes(r.state)).map(r=>r.id);
 const divergent=quoteRows.length?q.divergentCodes:[];
 const verdict=!quoteRows.length?'no-quote-fields'
  :quoteInv.length||divergent.length?'invalid'
  :quoteUnd.length?'undetermined':'consumed-offline';
 const ages=quoteRows.flatMap(r=>r.quotes).filter(x=>x.usable&&Number.isFinite(x.ageMs)).map(x=>x.ageMs);
 return{fieldIds:quoteRows.map(r=>r.id),
  rows:quoteRows.map(r=>({id:r.id,route:r.route,state:r.state,
   total:r.quotes.length,usable:r.quotes.filter(x=>x.usable).length})),
  verdict,undeterminedIds:quoteUnd,invalidIds:quoteInv,
  divergentCodes:divergent,
  usableQuoteCount:quoteRows.flatMap(r=>r.quotes).filter(x=>x.usable).length,
  maxAgeMs:ages.length?Math.max(...ages):null};}
const feedMetaOf=f=>({sourceKind:f.sourceKind,stale:f.stale===true,
 routes:f.routes??[],missingRoutes:f.missingRoutes??[],
 fedIds:f.fedIds??[],unfedIds:f.unfedIds??[],
 totalStocks:f.totalStocks??null,
 totalStocksSource:f.totalStocksSource??null,
 totalStocksConflict:f.totalStocksConflict===true,
 rosterProvided:f.rosterProvided===true,
 rejectedRoutes:f.rejectedRoutes??[],
 invalidRoutes:f.invalidRoutes??[],ignoredKeys:f.ignoredKeys??[]});
const strictVerdict=(a,b,stale)=>{
 const v=a==='invalid'||b==='invalid'?'invalid'
  :a==='undetermined'||b==='undetermined'?'undetermined':a;
 return stale&&v==='consumed-offline'?'undetermined':v;};
export function p2a52CardFeedView(cardId,sources={},ctx={}){
 const id=typeof cardId==='string'?cardId.trim().toUpperCase():cardId;
 const feedRes=resolveP2A52Feed(sources);
 if(feedRes.error)return{cardId:id,name:null,verdict:'undetermined',
  complex:null,quote:null,candidates:null,feed:feedMetaOf(feedRes),
  error:feedRes.error,success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};
 const feed=feedP2A52Card(id,{resolved:{payload:feedRes.payloadByRoute,
  sourceKind:feedRes.sourceKind,stale:feedRes.stale}},ctx);
 if(feed.verdict==='unknown-card')return{cardId:id,name:null,
  verdict:'unknown-card',complex:null,quote:null,candidates:null,
  feed:feedMetaOf(feed),success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};
 const quote=quoteViewFor(id,consumeP2AQuote(feedRes.payloadByRoute,ctx));
 return{cardId:id,name:feed.name,
  verdict:strictVerdict(feed.verdict,quote.verdict,feedRes.stale),
  complex:{total:feed.complexTotal,byState:feed.byState,
   verdict:feed.verdict,consumedIds:feed.consumedIds,
   undeterminedIds:feed.undeterminedIds,invalidIds:feed.invalidIds},
  quote,
  candidates:{scope:'global',fieldIds:feed.candidates.fieldIds,
   verdict:feed.candidates.verdict,
   candidateCount:feed.candidates.candidateCount,
   undeterminedIds:feed.candidates.undeterminedIds,
   invalidIds:feed.candidates.invalidIds,
   gateUsable:feed.candidates.gateUsable},
  feed:feedMetaOf(feed),success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};}
// 40卡总览喂数：一次解析+一次复杂52消费+一次quote，逐卡结论与
// 喂数清单同源，不再逐卡重复全量消费拼凑。
export function p2a52CardsFeedView(sources={},ctx={}){
 const feedRes=resolveP2A52Feed(sources);
 if(feedRes.error)return{cards:0,perCard:[],verdicts:{},
  globalCandidates:null,feed:feedMetaOf(feedRes),error:feedRes.error,
  success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};
 const feed=feedP2A52Cards({resolved:{payload:feedRes.payloadByRoute,
  sourceKind:feedRes.sourceKind,stale:feedRes.stale}},ctx);
 const q=consumeP2AQuote(feedRes.payloadByRoute,ctx);
 const perCard=feed.perCard.map(c=>{
  const quote=quoteViewFor(c.cardId,q);
  return{cardId:c.cardId,name:c.name,
   verdict:strictVerdict(c.verdict,quote.verdict,feedRes.stale),
   complex:{total:c.complexTotal,byState:c.byState,verdict:c.verdict,
    consumedIds:c.consumedIds,undeterminedIds:c.undeterminedIds,
    invalidIds:c.invalidIds},quote};});
 const verdicts={};
 for(const c of perCard)verdicts[c.verdict]=(verdicts[c.verdict]||0)+1;
 return{cards:perCard.length,perCard,verdicts,
  globalCandidates:{scope:'global',verdict:feed.candidateVerdict,
   candidateCount:feed.candidateCount,
   gateUsable:feed.candidateGateUsable},
  feed:feedMetaOf(feed),success:false,responseVerified:false,
  acceptance:'not-formally-accepted'};}
// 4) card-gap 合并出口接 candidate 证据区：单路由表按每卡路由
// 过滤后喂合并出口（防同表喂全卡的 extra 噪声），gap verdict/
// owner/nextAction 与 evidence/tier 同一份模型，页面不再手写复刻。
export function cardGapCentral(payloadByRoute={},rawCtx={}){
 // batch92:ctx=null 此前深处读 .role 抛错，降为空 ctx 未判定。
 const ctx=rawCtx&&typeof rawCtx==='object'&&!Array.isArray(rawCtx)?rawCtx:{};
 const table=payloadByRoute&&typeof payloadByRoute==='object'
  &&!Array.isArray(payloadByRoute)?payloadByRoute:{};
 const payloadByCard={};
 for(const c of auditAllCards().perCard){
  payloadByCard[c.cardId]={};
  for(const route of c.routes??[])
   if(Object.hasOwn(table,route))payloadByCard[c.cardId][route]=table[route];}
 const s=cardGapEvidenceSummary(payloadByCard,ctx);
 return{...s,wiredToEntry:true,route:'card-gap-evidence-central',
  text:formatCardGapSummary(s),
  note:'gap+evidence+tier 合并模型已接 candidate 40卡证据区；'
   +'真实回包 0/40、签收新增 0，wiredToEntry 只表入口已展示',
  acceptance:'not-formally-accepted',signoffDelta:0};}
export {formatCardGapSummary};
// 3) P1-B backend10 owner 登记+真实调用链（根因 A 批）：owner=
// integrated（dispatch-truth 同批）。宿主供给 opts.backend10
// 单实例+可信 ctx 时同步派发真执行（不再只贴契约）；无供给时
// classified 并明示 supplyMissing。载荷为 /api/ 路由表（宿主
// 注入/页面已取回包）时按已证形状供数翻译：R01 池 quote
// observation seed 原中心后回读、R02 /api/state opportunityRadar
// 事件 seed 后复用读、R03 roster+matches 入队（edit）后状态
// 复算、R19 marketClock.day 作信号日、R13 /api/kline rows 作
// input.bars；其余条目路由表无供数形状，如实 missing/拒绝，
// 不拿快照冒充原后台 handler/策略/日历/套件。手动粘贴路由表
// （opts.supplySource='manual'）不 seed，防自贴自证循环。
// 身份两层级：account（accountId+role，R10 恒须）/session-role
// （宿主服务端 sessionRole，非私密条目）；零真实 POST。
export const P1B_BACKEND10_WIRING=Object.freeze({
 total:P1B_BACKEND10_IDS.length,owner:'integrated',
 ownerRoute:'p1b-backend10-isolation',
 syncDispatch:'execute-when-host-supplied-else-classified',
 isolatedEntry:'dispatchP1bBackend10Isolated',
 supplyRoutes:Object.freeze(Object.entries(P1B_BACKEND10_SUPPLY_CONTRACT).map(([k,v])=>k+':'+v)),
 proof:'isolated',countsAsReal:false,realPost:false,
 acceptance:'not-formally-accepted',signoffDelta:0});
export {P1B_BACKEND10_IDS,P1B_BACKEND10_ROUTES};
export function createP1bBackend10HubBackend(config={}){
 // batch92:config=null 此前深处读 .now 抛错，降为空配置。
 return createP1bBackend10(config&&typeof config==='object'
  &&!Array.isArray(config)?config:{});}
const b10Obj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const b10RouteTable=p=>b10Obj(p)&&Object.keys(p).length>0
 &&Object.keys(p).every(k=>k.startsWith('/api/'));
const b10Code6=v=>typeof v==='string'&&/^\d{6}$/.test(v);
const b10Day=v=>typeof v==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(v)?v:null;
const b10Fin=v=>typeof v==='number'&&Number.isFinite(v);
// 路由表供数翻译：seed 经同一单实例 dispatch（供数 ctx 仅用于
// R01/R02 seed-origin 把服务端回包灌入原中心/原雷达，读回仍用
// 调用方 ctx 与身份层级判定）；返回 {payload,supply}。
export function dispatchP1bBackend10Isolated(id,payload={},opts={}){
 const u=typeof id==='string'?id.trim().toUpperCase():id;
 const base={id:u,wired:true,route:'p1b-backend10-isolation',
  entryRoute:P1B_BACKEND10_ROUTES[u]??null,proof:'isolated',
  countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted',signoffDelta:0};
 if(!P1B_BACKEND10_IDS.includes(u))
  return{...base,ok:false,state:'undecided',wired:false,
   reason:'非 P1-B backend10，未判定'};
 const o=b10Obj(opts)?opts:{};
 const instance=ownClaimValue(o,'backend10').value;
 const ctx=backend10OwnerContext(u,ownClaimValue(o,'ctx').value);
 const accountTier=ctx&&Object.hasOwn(ctx,'accountId');
 if(!ctx||!instance||typeof instance.dispatch!=='function')
  return{...base,ok:false,state:'rejected',executed:false,
   reason:u==='R10'
    ?'宿主须注入单实例与可信 ctx{accountId,role}（R10 私密证据不认 session-role/自报），零执行'
    :'宿主须注入单实例 opts.backend10 与可信 ctx（accountId+role 或服务端 sessionRole），零执行不认载荷自报身份'};
 try{
  const raw=b10Obj(payload)?payload:{};
  // 中央验收C2b：路由表供数统一走owner完整翻译层
  // dispatchBackend10Supply（10/10契约，含R11/R16/R23/SYS50
  // 宿主结构化供数与空供数降missing），hub不再内嵌partial翻译。
  if(b10RouteTable(raw)||(b10Obj(raw)&&Object.keys(raw).every(k=>k==='role'))){
   const r=dispatchBackend10Supply(instance,u,raw,ctx,o);
   return{...r,...base,id:u,state:r.state,executed:r.executed,
    supply:r.supply,supplyContract:P1B_BACKEND10_SUPPLY_CONTRACT[u],
    identityTier:r.identityTier??(accountTier?'account':'session-role'),
    formallyAcceptedNew:0};}
  const r=instance.dispatch(u,raw,ctx,P1B_BACKEND10_ROUTES[u]);
  return{...r,...base,id:u,state:r.state,executed:true,
   supply:{source:'host-payload',supplySource:o.supplySource??'host'},
   identityTier:r.identityTier??(accountTier?'account':'session-role'),
   formallyAcceptedNew:0};
 }catch{
  return{...base,ok:false,state:'rejected',executed:false,
   reason:'隔离后台执行异常，fail-closed 不回显异常信息'};}}
// 2) P3-A69 入口展示：19+内部50 全经候选页异步展示，派发注入
// 本 hub 两隔离环，唯一判定口径由展示适配守（sensitive15 只认
// p3a58 路由）。模块内 candidateAsyncDisplay=19 为接线前快照，
// 中央接线后以本登记与 candidate 实际调用为准（50 不再待接）。
export const P3A69_WIRING=Object.freeze({total:P3A69_IDS.length,
 wired19:P3A69_WIRED19_IDS.length,
 internal50:P3A69_INTERNAL50_IDS.length,
 candidateAsyncDisplay:P3A69_IDS.length,pendingCentralWiring:0,
 proof:'isolated',countsAsReal:false,realPost:false,
 acceptance:'not-formally-accepted',signoffDelta:0});
export {P3A69_IDS,P3A69_WIRED19_IDS,P3A69_INTERNAL50_IDS,
 p3a69Group,createP3a69DisplayGuard,createP3a69LocalBackend,
 P3A69_LOCAL_WIRING};
// 任务G 本地后端入口：宿主须注入隔离后端单实例 opts.backend 与
// 可信 ctx{accountId,role}（同 backend10 口径），缺失/串项零执行；
// 执行真改本地状态并回读核对，零真实 POST、不计签收。结果只出
// 白名单标量（ack/readback 明细不进 hub 结果，防敏感回显）。
export function dispatchP3a69LocalBackend(id,opts={}){
 const u=typeof id==='string'?id.trim().toUpperCase():id;
 if(retiredOwnerItem(u))return retiredResult(u,'p3a69-local-backend');
 const base={id:u,route:'p3a69-local-backend',proof:'isolated',
  countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted',signoffDelta:0};
 if(!P3A69_IDS.includes(u))return{...base,ok:false,
  state:'undecided',wired:false,reason:'非 P3-A69，未判定'};
 const o=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 const backend=ownClaimValue(o,'backend');
 const ctx=ownClaimValue(o,'ctx');
 const body=ownClaimValue(o,'body');
 const key=ownClaimValue(o,'idempotencyKey');
 if(backend.accessor||ctx.accessor||body.accessor||key.accessor
  ||typeof backend.value?.execute!=='function'
  ||!ctx.value||typeof ctx.value!=='object')
  return{...base,ok:false,state:'rejected',wired:true,applyCount:0,
   reason:'宿主须注入隔离后端 opts.backend 与可信 ctx{accountId,role}，零执行不认载荷自报身份'};
 try{
  const r=backend.value.execute(u,body.present?body.value:undefined,
   ctx.value,key.present?{idempotencyKey:key.value}:{});
  return{...base,ok:r.ok===true,state:r.state,wired:true,
   tier:r.tier,field:r.field,fieldValue:r.fieldValue??null,
   applyCount:r.applyCount??0,replayed:r.replayed===true,
   writeState:r.writeState,permission:r.permission??null,
   verification:r.verification??null,
   ...(r.reason?{reason:r.reason}:{})};
 }catch{
  return{...base,ok:false,state:'rejected',wired:true,applyCount:0,
   reason:'本地后端执行异常，fail-closed 不回显异常信息'};}}
export async function dispatchP3a69EntryDisplay(id,opts={}){
 const o=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 const pass={dispatchWrite:dispatchP3aWriteIsolated,
  dispatch58:dispatchP3a58Isolated};
 for(const k of ['role','scenario','guard','token','isStale'])
  if(Object.hasOwn(o,k))pass[k]=o[k];
 return runP3a69EntryDisplay(id,pass);}

// 中央集成7 描述符：子集/生产者证据挂 owner 结果（只读规格，
// 不回显载荷、不改 owner state/计数）。未知编号返回 null。
export function producerFor(id){
 const hit=typeof id==='string'&&Object.hasOwn(PRODUCER_REGISTRY,id)?PRODUCER_REGISTRY[id]:null;
 return hit?{autonomy:hit.autonomy,producer:hit.producer,stillNeeds:hit.stillNeeds}:null;}
export function p3a58For(id){
 if(!P3A58_IDS.includes(id))return null;
 return{tier:P3A58_SENSITIVE15_IDS.includes(id)?'sensitive15'
  :P3A58_EXTERNAL8_IDS.includes(id)?'external8':'pool35',
  field:P3A58_FIELD[id]??null,proof:'isolated',countsAsReal:false,
  realPost:false,acceptance:'not-formally-accepted'};}
export function p3bc15For(id){
 if(!P3BC15_IDS.includes(id))return null;
 return{tier:P3BC15_STATE_IDS.includes(id)?'state7'
  :id==='UI05'?'ui05':'external7',
  proof:'isolated',countsAsReal:false,realPost:false,
  acceptance:'not-formally-accepted'};}
export function p1b82For(id){
 const c=p1b82Contract(id);if(!c)return null;
 return{group:c.group,route:c.route??null,hubBranch:P1B82_HUB_IDS.includes(id),
  isolated:true,countsAsReal:false,acceptance:'not-formally-accepted'};}
const attachCentral7=(r,id)=>{
 if(!r||typeof r!=='object')return r;
 const producer=producerFor(id),p3a58=p3a58For(id),
  p3bc15=p3bc15For(id),p1b82=p1b82For(id);
 return{...r,...(producer?{producer}:{}),...(p3a58?{p3a58}:{}),
  ...(p3bc15?{p3bc15}:{}),...(p1b82?{p1b82}:{})};};
// p1b82 执行注入校验：畸形注入 fail-closed 拒绝，不回落贴标假覆盖。
function runP1b82Execution(id,payload,safeOpts){
 const ex=safeOpts.p1b82Execution;
 if(!ex||typeof ex.dispatch!=='function')
  return{id,ok:false,state:'rejected',wired:true,route:'p1b82-execution',level:'partial',proof:'local-persisted-isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',error:'p1b82-execution-instance-invalid',reason:'opts.p1b82Execution 须为 createP1b82HubExecution 实例，畸形注入零执行'};
 const req=safeOpts.p1b82Req&&typeof safeOpts.p1b82Req==='object'&&!Array.isArray(safeOpts.p1b82Req)?safeOpts.p1b82Req:{};
 const ctx=safeOpts.p1b82Ctx&&typeof safeOpts.p1b82Ctx==='object'&&!Array.isArray(safeOpts.p1b82Ctx)?safeOpts.p1b82Ctx:{};
 const permissions=isolatedOwnerPermissions(ctx);
 if(!permissions.length||['role','sessionRole'].some(k=>k in safeOpts&&safeOpts[k]!=='edit'))
  return{id,ok:false,state:'rejected',executed:false,persisted:false,wired:true,route:'p1b82-execution',level:'partial',proof:'local-persisted-isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',error:'permission-denied'};
 const trusted=safeOpts.p1b82Trusted&&typeof safeOpts.p1b82Trusted==='object'&&!Array.isArray(safeOpts.p1b82Trusted)?safeOpts.p1b82Trusted:undefined;
 const r=ex.dispatch(id,{...req,payload},{...ctx,permissions,...(trusted?{trusted}:{})});
 return{...r,wired:true,route:'p1b82-execution',level:'partial'};}
export function dispatchIntegrated(id,payload={},opts={}){
 // batch84:编号 trim 归一;P2B/FD/batch82 大写口径,15.a/80.i 等
 // 大小写敏感编号仍由各自 find 归一回 canonical,不一刀切大写。
 const rawId=typeof id==='string'?id.trim():id;
 const upperId=typeof rawId==='string'?rawId.toUpperCase():rawId;
 if(retiredOwnerItem(upperId))return retiredResult(upperId);
 const safeOpts=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 if(isRejectedOk(payload))return{id:upperId,ok:false,state:'rejected',level:'partial',wired:true,route:'truth-source-gate',reason:'载荷被判定真源拒绝，统一派发不放行',acceptance:'not-formally-accepted'};
 // batch84:Object.hasOwn 防 __proto__/constructor/toString 原型链误路由
 if(typeof upperId==='string'&&Object.hasOwn(P2B_CLASSIFICATION,upperId)){
  // opts 原样透传加固层：可信时钟只认调用方 opts.now，垃圾 now/
  // 非对象 opts 由该层 fail-closed 拒绝，不经 safeOpts 静默吞掉
  // 后改用系统时钟冒充已校验；route 为 p2b69-*，结果形状
  // （wired/authoritative/p2bClass/acceptance）由该层统一给出，
  // hub 不再二次拼装，避免两处口径漂移。
  // 05闭环：宿主会话供给时走入口组装（身份只认宿主 session、
  // route/method/action 只取真源、业务字段取载荷），此前组装层
  // 零生产调用、入口整表喂逐条契约恒 missing；无宿主会话保持
  // 原始派发 fail-closed，不以载荷自报身份组装。
  if(safeOpts.p2bSession&&typeof safeOpts.p2bSession==='object'
    &&!Array.isArray(safeOpts.p2bSession)
    &&Object.hasOwn(P2B_ENTRY_SPEC_BY_ID,upperId))
   return dispatchP2bEntry(upperId,
    {session:safeOpts.p2bSession,fields:payload},
    {now:opts?.now,method:safeOpts.p2bMethod});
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
 if(p3bcId){
  const emptyPayload=!payload||typeof payload!=='object'||Array.isArray(payload)||Object.keys(payload).every(k=>k==='role');
  const archive=safeOpts.p3bc21Archive;
  // 02闭环A组：正式入口注入整表真实载荷时，本地复算编号
  // (REPORT01/03)载荷内无其字段，此前被整表覆盖成 missing/
  // 信封 rejected，本地真源证据丢失。载荷未带该编号字段且
  // 信封未拒绝时走生产者复算；显式带字段仍按载荷判定，
  // 自报计数不被本地复算掩盖，拒绝信封不绕过。
  const localFields={REPORT01:['modules'],
   REPORT03:['cardsTotal','cardsChecked','unchecked','perCard','cards']}[p3bcId];
  const localNoFields=!!localFields&&payload&&typeof payload==='object'
   &&!Array.isArray(payload)&&!isRejectedOk(payload)
   &&localFields.every(k=>!(k in payload));
  if((emptyPayload||localNoFields)&&P3BC21_PRODUCER_IDS.includes(p3bcId)&&(archive!==undefined||P3BC21_LOCAL_COMPUTED_IDS.includes(p3bcId))){
   const rec=Array.isArray(archive)?archive.find(x=>x?.id===p3bcId):archive&&typeof archive==='object'?archive[p3bcId]?{id:p3bcId,...archive[p3bcId]}:undefined:undefined;
   const prod=produceP3bc21Item(p3bcId,{archiveRecord:rec,revision:safeOpts.revision,nowMs:safeOpts.nowMs,today:safeOpts.today});
   const descriptor={state:prod.state,source:prod.source,provenance:prod.item?.provenance??null,evidenceRef:prod.item?.evidenceRef??null,issues:prod.issues,countsAsReal:false,acceptance:'not-formally-accepted',signoffDelta:0};
   if(prod.state!=='produced')return attachCentral7({id:p3bcId,ok:false,state:'missing',wired:true,route:'p3bc-overlay49',closeoutReady:false,evidence:p3bcEvidenceSpecFor(p3bcId),producerEvidence:descriptor,acceptance:'not-formally-accepted',reason:prod.issues.join('；')||'缺本地归档原始记录，未供数'},p3bcId);
   return attachCentral7({...p3bcCheck(p3bcId,prod.payload,safeOpts),wired:true,route:'p3bc-overlay49',evidence:p3bcEvidenceSpecFor(p3bcId),producerEvidence:descriptor},p3bcId);}
  return attachCentral7({...p3bcCheck(p3bcId,payload,safeOpts),wired:true,route:'p3bc-overlay49',evidence:p3bcEvidenceSpecFor(p3bcId)},p3bcId);}
 const fdSpec=P2A_FDGET158.find(r=>r.id===upperId);
 if(fdSpec){const guardReason=p2aPayloadGuard(fdSpec,payload,safeOpts);
  if(guardReason)return{id:upperId,wired:true,complexity:fdSpec.complexity,
   fieldRoute:fdSpec.route,path:fdSpec.path,level:'partial',ok:false,
   state:'rejected',success:false,responseVerified:false,
   acceptance:'not-formally-accepted',issues:[guardReason],reason:guardReason};
  if(fdSpec.complexity==='complex')return attachCentral7(dispatchP2a52Field(fdSpec,payload,safeOpts),upperId);
  // 红队高1-3：简单/中等同样透传可信 ctx（now/tradeDay/roster），
  // 全量表入参取本路由回包，不再无 ctx 直读把旧日期/999999/count
  // 谎报判 ok。
  const routePayload=p2aByRoute(fdSpec,payload,safeOpts)[fdSpec.route];
  return attachCentral7({...extractField(routePayload??payload,upperId,p2aCtx(safeOpts)),wired:true,id:upperId},upperId);}
 if(BATCH82_IDS.includes(upperId))return attachCentral7({...auditMarketTimeliness(upperId,payload,safeOpts),wired:true,id:upperId},upperId);
 // 中央集成4：P1-B113 对账/策略健康31条（研究21+对账健康9+STR05）
 // 统一经 muse-p1b-recon-health-readback 派发，hub 不再直调 9 条
 // recalc 形成双路判定（同编号只一个入口、一种口径）；payload 须
 // {rows,claimed,ctx,manifest?}，无真实全集行/清单不符如实
 // incomplete/rejected+manifest 状态，不落回聚合自报判定。
 const rhId=normalizeReconHealthId(rawId);
 // 严格 manifest 契约的集成方注入经 opts.manifestOpts 透传
 // （身份/时钟只认调用方，不认载荷自报，见 readback 层口径）；
 // 阈值配置契约经 opts.thresholdOpts 透传（原样传，畸形配置由
 // 契约层 fail-closed 拒绝，不静默吞掉回落载荷自报阈值）。
 if(rhId)return attachCentral7(dispatchReconHealth(rhId,payload,
  {...(safeOpts.manifestOpts&&typeof safeOpts.manifestOpts==='object'
   &&!Array.isArray(safeOpts.manifestOpts)?safeOpts.manifestOpts:{}),
   ...(Object.hasOwn(safeOpts,'thresholdOpts')
     ?{thresholdOpts:safeOpts.thresholdOpts}:{})}),rhId);
 // 中央集成2 P1-A116：dispatchP1a 唯一真源，含 p1a43 复杂22提取
 // （m09x8同源）+中等21+收口10共53提取器；complex22 的
 // externalRemaining 保留不升级。opts 透传(nowAt/day 时点口径)。
 const p1a=dispatchP1a(upperId,payload,safeOpts);if(p1a)return attachCentral7(p1a,upperId);
 const p3a=classifyP3a(upperId);
 if(p3a){const writeTier=p3aWriteTier(upperId);
  const tagged={...p3a,wired:true,id:upperId,writeTier,ok:false,level:'partial',route:'p3a-write-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted'};
  // 写链串项/非 edit 不贴 classified 假覆盖（红队 H3）：数组载荷、
  // 嵌套 result/session/opts 声明、opts 角色、getter 翻转、id/role
  // 强转、已知非 edit（含 null 声明）一律 fail-closed。role 完全
  // 缺失时同步层仅贴标（ok:false 不造证据）并显式标 role:'unknown'
  // 不冒充 edit（候选页注入会话 role，缺会话为 'unknown' 已被拒）；
  // 异步隔离入口则缺失即拒（见 dispatchP3aWriteIsolated）。
  const gate=checkP3aClaims({payload,opts,id:upperId,requireRole:false});
  if(!gate.ok)return attachCentral7({...tagged,state:'rejected',role:gate.role,reason:gate.reason},upperId);
  // 326攻坚D组统一入口：宿主供给隔离后端单实例+可信ctx时，
  // 同步派发真执行+回读（此前dispatchP3a69LocalBackend只有
  // 候选页直调、统一派发恒classified贴标，176隔离无入口可达
  // 执行层）。身份只认opts.ctx（宿主/会话），载荷自报不采；
  // body只认payload.body或载荷本身，幂等键只认opts。执行
  // 结果proof:isolated/countsAsReal:false不变，不冒充真实写。
  if(safeOpts.backend!==undefined&&P3A69_IDS.includes(upperId)){
   const plain=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
   const stripped=plain(payload)?Object.fromEntries(
     Object.entries(payload)
      .filter(([k])=>!['role','id','session','opts'].includes(k))):null;
   const body=plain(payload)&&plain(payload.body)?payload.body
    :stripped&&Object.keys(stripped).length?stripped:undefined;
   const exec=dispatchP3a69LocalBackend(upperId,
    {backend:safeOpts.backend,ctx:safeOpts.ctx,body,
     ...(typeof safeOpts.idempotencyKey==='string'
       ?{idempotencyKey:safeOpts.idempotencyKey}:{})});
   return attachCentral7({...tagged,...exec,state:exec.state,
    role:gate.role,executed:exec.applyCount>0||exec.ok===true,
    note:'宿主供给隔离后端经统一派发真执行+回读;proof:isolated不计真实写'},upperId);}
  return attachCentral7({...tagged,state:'classified',role:gate.role,note:'同步派发仅分类贴标未执行写；隔离闭环/幂等证据经 dispatchP3aWriteIsolated'+(gate.role==='unknown'?'；role 缺失标 unknown，非 edit 不得据此运行隔离环':'')},upperId);}
 // 中央共享接线 backend10 分支（根因 A 批）：owner=integrated
 // 唯一（dispatch-truth 同批）。宿主供给 opts.backend10 单实例
 // 时真执行（ctx/供数翻译见 dispatchP1bBackend10Isolated；
 // 读取、写入和供数均须本人会话）；无供给只贴
 // 隔离契约并明示 supplyMissing。顶层串项 id 拒绝，身份/角色
 // 一致性由隔离层 identityGate 判定。
 const b10Id=typeof rawId==='string'?P1B_BACKEND10_IDS.find(x=>x.toLowerCase()===rawId.toLowerCase()):null;
 if(b10Id){
  const claimId=b10Obj(payload)?(payload.itemId??payload.id):undefined;
  if(claimId!==undefined&&claimId!==b10Id)
   return attachCentral7({id:b10Id,ok:false,state:'rejected',executed:false,wired:true,route:'p1b-backend10-isolation',entryRoute:P1B_BACKEND10_ROUTES[b10Id],level:'partial',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:`编号串项：本条 ${b10Id}，载荷声明 ${claimId}`},b10Id);
  if(ownClaimValue(safeOpts,'backend10').present)
   return attachCentral7({...dispatchP1bBackend10Isolated(b10Id,payload,safeOpts),level:'partial'},b10Id);
  return attachCentral7({id:b10Id,ok:false,state:'classified-isolated-contract',executed:false,wired:true,route:'p1b-backend10-isolation',entryRoute:P1B_BACKEND10_ROUTES[b10Id],level:'partial',contract:p1bBackend10Contract(b10Id),proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0,supplyMissing:['opts.backend10 单实例（宿主持有，状态跨派发保留）','opts.ctx 可信身份（accountId+role 或 sessionRole；R10 恒须 accountId）'],reason:'owner 已登记 integrated/p1b-backend10-isolation；宿主未供给单实例+ctx，本次只贴隔离契约未执行，真实后台/正式入口/签收待主工程'},b10Id);}
 // 中央集成7 p1b82 新分支：仅三派发无 owner 编号（研究样本经
 // ingest 真判定，可信门槛只认 opts.p1b82Trusted 注入不认载荷
 // 自报；后端契约只贴标不执行，隔离执行经
 // createP1b82HubBackend 工厂新实例，hub 不持单例账本）。
 const p1b82Id=typeof rawId==='string'?P1B82_HUB_IDS.find(x=>x.toLowerCase()===rawId.toLowerCase()):null;
 if(p1b82Id){
  if(safeOpts.p1b82Execution!==undefined)
   return attachCentral7(runP1b82Execution(p1b82Id,payload,safeOpts),p1b82Id);
  if(P1B82_RESEARCH_IDS.includes(p1b82Id)){
   const trusted=safeOpts.p1b82Trusted&&typeof safeOpts.p1b82Trusted==='object'&&!Array.isArray(safeOpts.p1b82Trusted)?safeOpts.p1b82Trusted:{};
   return attachCentral7({...ingestP1b82Samples(p1b82Id,payload,trusted),wired:true,route:'p1b82-isolation',level:'partial'},p1b82Id);}
  const contract=p1b82Contract(p1b82Id);
  return attachCentral7({id:p1b82Id,ok:false,state:'classified-isolated-contract',wired:true,route:'p1b82-isolation',level:'partial',contract,proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'后端契约隔离规格已登记；未注入执行实例时同步派发不执行写，宿主注入 opts.p1b82Execution（createP1b82HubExecution）+p1b82Ctx+p1b82Req 后同步真执行+本地持久化+回读，真实后端/签收待主工程'},p1b82Id);}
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

// 中央集成7 命名入口：子集隔离环/生产者/多源桥无独立计数归属，
// 经 hub 统一暴露（同 recon2 口径），不伪造编号、不重复计数。
export const P3A58_WIRING=Object.freeze({total:P3A58_IDS.length,pool35:P3A58_IDS.length-P3A58_SENSITIVE15_IDS.length-P3A58_EXTERNAL8_IDS.length,sensitive15:P3A58_SENSITIVE15_IDS.length,external8:P3A58_EXTERNAL8_IDS.length,route:'p3a58-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0});
export {P3A58_IDS,P3A58_SENSITIVE15_IDS,P3A58_EXTERNAL8_IDS,p3a58Reconcile};
// p3a58 隔离派发：须显式 edit（同 dispatchP3aWriteIsolated 门），
// sensitive15 走新隔离闭环、external8 恒 pending 零调用、pool35
// 复用既有 pool 契约环；view/缺失/串项零调用拒绝。
export async function dispatchP3a58Isolated(id,scenario='ok',opts={}){
 const u=typeof id==='string'?id.trim().toUpperCase():id;
 if(!P3A58_IDS.includes(u))return{id:u,ok:false,state:'undecided',wired:false,route:'p3a58-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'非 P3-A58，未判定'};
 const gate=checkP3aClaims({opts,id:u,requireRole:true});
 if(!gate.ok)return{id:u,ok:false,state:'rejected',role:gate.role,calls:0,wired:true,route:'p3a58-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:gate.reason};
 const r=P3A58_SENSITIVE15_IDS.includes(u)?runSensitive15Isolated(u,scenario,{role:'edit'})
  :P3A58_EXTERNAL8_IDS.includes(u)?runP3a58ExternalGate(u,{role:'edit'})
  :await dispatchP3aWriteIsolated(u,scenario,{role:'edit'});
 return{...r,id:u,role:'edit',evidenceIssuer:'self-asserted',wired:true,route:'p3a58-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0};}
export async function runP3a58Summary(opts={}){
 return{...(await runP3a58Isolated(opts)),wired:true,route:'p3a58-isolated'};}

export const P3BC15_WIRING=Object.freeze({total:P3BC15_IDS.length,state7:P3BC15_STATE_IDS.length,internal:P3BC15_INTERNAL_IDS.length,external7:P3BC15_EXTERNAL_IDS.length,route:'p3bc15-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0});
export {P3BC15_IDS,P3BC15_STATE_IDS,P3BC15_EXTERNAL_IDS,p3bc15Reconcile};
// p3bc15 隔离派发：STATE7 注入 trace、UI05 会话、外部7 恒
// pending（自报载荷交叉复核仍 unmet）；隔离 ok 不冒充生产。
export function dispatchP3bc15Isolated(id,payload,opts={}){
 const raw=typeof id==='string'?id.trim():id;
 const hit=typeof raw==='string'?P3BC15_IDS.find(x=>x.toLowerCase()===raw.toLowerCase()):null;
 if(!hit)return{id:raw,ok:false,state:'undecided',wired:false,route:'p3bc15-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'非 P3-BC15，未判定'};
 const safeOpts=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 const r=P3BC15_STATE_IDS.includes(hit)?runStateInjection(hit,safeOpts)
  :hit==='UI05'?runUi05Isolated(safeOpts.scenario??'ok')
  :runP3bc15ExternalGate(hit,payload,safeOpts);
 return{...r,id:hit,wired:true,route:'p3bc15-isolated',proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0};}
export function runP3bc15Summary(opts={}){
 return{...runP3bc15Isolated(opts),wired:true,route:'p3bc15-isolated'};}

export const P1B82_WIRING=Object.freeze({total:P1B82_IDS.length,research38:P1B82_RESEARCH_IDS.length,handler16:P1B82_HANDLER16_IDS.length,ledgerRoute28:P1B82_LEDGER_ROUTE28_IDS.length,backend44:P1B82_BACKEND_IDS.length,hubBranch:P1B82_HUB_IDS.length,route:'p1b82-isolation',executionRoute:'p1b82-execution',execution:'host-injected-local-persisted',proof:'local-persisted-isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',signoffDelta:0});
export {P1B82_HANDLER16_IDS,P1B82_LEDGER_ROUTE28_IDS,p1b82GroupOf};
export {P1B82_IDS,P1B82_RESEARCH_IDS,P1B82_BACKEND_IDS,p1b82Contract};
// p1b82 全82 命名派发（补充证据，不抢 owner）：研究38 真判定、
// 后端44 契约贴标；隔离执行须调用方自建工厂实例（账本隔离、
// 权限只认 ctx.permissions），hub 不持单例。
export function dispatchP1b82Isolated(id,payload={},opts={}){
 const raw=typeof id==='string'?id.trim():id;
 const hit=typeof raw==='string'?P1B82_IDS.find(x=>x.toLowerCase()===raw.toLowerCase()):null;
 if(!hit)return{id:raw,ok:false,state:'undecided',wired:false,route:'p1b82-isolation',proof:'isolated',countsAsReal:false,acceptance:'not-formally-accepted',reason:'非 P1-B82，未判定'};
 const safeOpts=opts&&typeof opts==='object'&&!Array.isArray(opts)?opts:{};
 if(safeOpts.p1b82Execution!==undefined)
  return attachCentral7(runP1b82Execution(hit,payload,safeOpts),hit);
 if(P1B82_RESEARCH_IDS.includes(hit)){
  const trusted=safeOpts.p1b82Trusted&&typeof safeOpts.p1b82Trusted==='object'&&!Array.isArray(safeOpts.p1b82Trusted)?safeOpts.p1b82Trusted:{};
  return attachCentral7({...ingestP1b82Samples(hit,payload,trusted),wired:true,route:'p1b82-isolation',level:'partial'},hit);}
 return attachCentral7({id:hit,ok:false,state:'classified-isolated-contract',wired:true,route:'p1b82-isolation',level:'partial',contract:p1b82Contract(hit),proof:'isolated',countsAsReal:false,realPost:false,acceptance:'not-formally-accepted',reason:'后端契约隔离规格已登记；未注入执行实例时命名派发不执行写，注入 opts.p1b82Execution+p1b82Ctx+p1b82Req 后同步真执行'},hit);}
export function createP1b82HubBackend(){return createP1b82IsolatedBackend();}
// 任务F 执行工厂：宿主注入 storage 适配器得跨重启持久化，未注入
// 明示 memory-only；实例由宿主持有单例，hub 不持账本。
export function createP1b82HubExecution(opts={}){return createP1b82Execution(opts);}

export const PRODUCER_WIRING=Object.freeze({total:Object.keys(PRODUCER_REGISTRY).length,route:'backend-producers',countsAsReal:false,acceptance:'not-formally-accepted',signoffDelta:0});
export {PRODUCER_REGISTRY,producerCoverage,readP2aField,isolatedSample,p1aSample};

// 多源桥命名入口：分字段分场景并行计划/分发/报价合并/主力门/
// 自算涨速证据/路由核心链。取数器由调用方注入，hub 不取数、
// 不联网、不保存 Key；pending 源不分发不冒充接通。
export const SOURCE_BRIDGE_WIRING=Object.freeze({scenarios:Object.keys(ROUTER_SCENARIOS).length,fields:Object.keys(ROUTER_FIELDS).length,route:'source-core-bridge',candidateRoutedCoreChain:true,candidateQuoteFetchers:Object.freeze(['tencent','sina']),multiTimeframeInCoreChain:true,acceptance:'not-formally-accepted',signoffDelta:0});
export {planParallelDispatch,dispatchFieldParallel,mergeQuoteResults,
 gateMainForceResults,buildSpeedAnomalyEvidence,runRoutedCoreChain,
 healthySourceIdsFromProbes};
// A股统一供数层：六源(腾讯/新浪/东财/ashareapi/EasyTick/连板网)
// 复用已有适配器产出 fetchersByField；EasyTick/连板网只收行不抓取，
// hub 本身不取数，宿主注入 fetch 后才真取数，未正式验收不计签收。
export const MARKET_SUPPLY_WIRING=Object.freeze({sources:SUPPLY_SOURCES.map(s=>s.id),
 fields:Object.keys(SUPPLY_FIELD_MATRIX),route:'source-supply',
 routedCoreChainDriver:true,pageSupplyFetchers:true,
 acceptance:'not-formally-accepted',signoffDelta:0});
export {createMarketSupply,SUPPLY_SOURCES,SUPPLY_FIELD_MATRIX};
// 326模块12: 统一供数真驱动路由核心链(此前 hub 只转出口、页面只手
// 工注入 quote 两源,mainForce/stockAnomaly/orderBook5/focus 无取数器)。
// 宿主注入 fetchImpl(或既有 supply 单例保健康/限频状态);pending 源
// 仍由桥计划拦截不分发,失败单源隔离,结果附供数健康快照。
export async function runMarketSupplyCoreChain({supply=null,supplyOpts={},
  code,codes=null,market='sh',scenario='focus-5-10s',symbolCount=1,targetDay,now,
  fields,seriesPoints=null,thresholds,timeoutMs,coreArgs={},
  runCoreChainImpl,healthySourceIds=null}={}){
 const s=supply??createMarketSupply(supplyOpts);
 // 06接线:未显式传健康清单时用供数可分发源(熔断源路由跳过,
 // 未探针首探放行),不再坏源每轮重打;本地自算桥内豁免。
 healthySourceIds??=s.dispatchableSourceIds();
 const ctx={code,codes,market,targetDay,scenario};
 const routed=await runRoutedCoreChain({code,market,scenario,symbolCount,
  targetDay,now,fields,seriesPoints,thresholds,timeoutMs,coreArgs,
  healthySourceIds,fetchersByField:s.fetchersByField(ctx),
  ...(runCoreChainImpl?{runCoreChainImpl}:{})});
 return {...routed,supplyHealth:s.healthSnapshot(),
  supplyHealthySourceIds:s.healthySourceIds(),
  supplyDispatchableSourceIds:s.dispatchableSourceIds()};
}

// 蒸馏模块 hub 注册(04中央接线准备,2026-12-19):distill-core/13/14/
// 15/16(storage-snapshot)此前仅测试引用、hub/正式入口零注册。现以
// 命名空间 DISTILL_MODULES 注册进 hub 供中央/宿主统一调用;不进
// INTEGRATION_WIRED 计数(防不可加总污染)、不认领 dispatchIntegrated
// 编号、不改 326 台账,countsAsReal 恒 false、signoffDelta 0。
// 正式入口(muse-live.html/live-entry)接线、与既有模块的功能重叠
// 裁决(core.preTradeCheck vs 15.preTradeRiskCheck、core.rollingOos
// vs 14.walkForward、core 缓存 vs 16.MaterializedCache、13 漏斗 vs
// 22池/扫描)留中央串行清单,见
// docs/validation/fayo-distill-hub-registration-20261219.md。
import * as distillCore from './muse-distill-core.mjs';
import * as distill13Screening from './muse-distill13-screening.mjs';
import * as distill14StrategyCalc from './muse-distill14-strategy-calc.mjs';
import * as distill15BacktestRisk from './muse-distill15-backtest-risk.mjs';
import * as distill16StorageSnapshot from './muse-storage-snapshot.mjs';
// 04再下一波(2026-12-19):补注册已完成的 13-supply-scan(供数扫描
// 全链,已有 market-scheduling/source-supply 消费)与 14-feishu-cards
// (五类飞书卡载荷构建,恒 not_sent)。追加式注册:不进计数、不认领
// 编号、countsAsReal 恒 false;五处功能重叠裁决建议见
// docs/validation/fayo-distill-overlap-adjudication-20261219.md。
import * as distill13SupplyScan from './muse-distill13-supply-scan.mjs';
import * as distill14FeishuCards from './muse-distill14-feishu-cards.mjs';
// 14再下一波(2026-12-19):补注册飞书通知链 notify(入队/派发
// 尝试/回执预埋/队列持久化,恒 not_sent)与 reconcile(12-18
// 真实证据五卡对账)。命名消费面见文件尾 FEISHU_NOTIFY_WIRING
// /createFeishuNotifyHubChain,正式入口经 muse-live-entry
// mount.feishuNotify* 注入 localStorage 挂载。
import * as distill14FeishuNotify from './muse-distill14-feishu-notify.mjs';
import * as distill14FeishuReconcile
  from './muse-distill14-feishu-reconcile.mjs';
export const DISTILL_MODULES=Object.freeze({
 core:distillCore,screening13:distill13Screening,
 strategy14:distill14StrategyCalc,backtest15:distill15BacktestRisk,
 storage16:distill16StorageSnapshot,
 supplyScan13:distill13SupplyScan,feishuCards14:distill14FeishuCards,
 feishuNotify14:distill14FeishuNotify,
 feishuReconcile14:distill14FeishuReconcile});
export const DISTILL_WIRING=Object.freeze({
 modules:Object.freeze(['muse-distill-core','muse-distill13-screening',
  'muse-distill14-strategy-calc','muse-distill15-backtest-risk',
  'muse-storage-snapshot','muse-distill13-supply-scan',
  'muse-distill14-feishu-cards','muse-distill14-feishu-notify',
  'muse-distill14-feishu-reconcile']),
 route:'distill-namespace',hubRegistered:true,formalEntryWired:false,
 dispatchIntegratedClaim:false,countsAsReal:false,realPost:false,
 acceptance:'not-formally-accepted',signoffDelta:0});

// 15再下一波(2026-12-19):模拟回放 replayPaperHistory 命名消费面。
// 此前只有 DISTILL_MODULES.backtest15 命名空间注册,hub 无命名
// 入口、正式入口(muse-live-entry mount)零消费,调用方须直摸
// 命名空间且真实账户/countsAsReal/persisted 等声明字段被静默
// 忽略。现定版唯一 hub 消费口 runPaperReplayIsolated:入参白
// 名单克隆(访问器/不可克隆 fail-closed,防 getter 翻转)、真实
// 账户类声明出现即拒绝不静默跑、结果恒隔离标注(countsAsReal/
// persisted/realAccount 恒 false,success/responseVerified 恒
// false 不冒充真实回包/签收),不进 INTEGRATION_WIRED 计数、
// 不认领 dispatchIntegrated 编号、signoffDelta 0。正式入口经
// muse-live-entry mount.paperReplay 消费本口;页面 UI 区已接
// muse-live secCoreChain 模拟区(15再下一波,假设账标注恒显),
// 独立模拟盘页/真实双账注入仍未接,不冒充。
export const PAPER_REPLAY_WIRING=Object.freeze({
 route:'paper-replay-isolated',hubRegistered:true,
 formalEntry:'live-entry.paperReplay',formalEntryWired:true,
 pageUiWired:true,pageUi:'muse-live.secCoreChain.paperReplay',
 dispatchIntegratedClaim:false,
 countsAsReal:false,persisted:false,realAccount:false,realPost:false,
 acceptance:'not-formally-accepted',signoffDelta:0});
const PAPER_REPLAY_FIELDS=Object.freeze(['code','bars','intents',
 'initialCash','initialHoldings','initialSellable','limits','rates',
 'slippageBps','barsSource']);
// 真实账户/真实执行类声明:出现即拒绝(值不回显),不静默忽略
// 后照跑隔离回放冒充已核。accountId 等身份字段同拒:回放是
// 隔离假设账,不得挂真实账户身份。
const PAPER_REPLAY_CLAIMS=Object.freeze(['countsAsReal','persisted',
 'realAccount','isRealAccount','accountId','realTrade','liveTrade',
 'execution','formallyAccepted','signoff','responseVerified']);
export function runPaperReplayIsolated(input={}){
 const base={route:'paper-replay-isolated',wired:true,
  hubRegistered:true,formalEntry:'live-entry.paperReplay',
  execution:'none-evidence-only',countsAsReal:false,persisted:false,
  realAccount:false,success:false,responseVerified:false,
  acceptance:'not-formally-accepted',signoffDelta:0,entries:[]};
 if(!input||typeof input!=='object'||Array.isArray(input))
  return{...base,ok:false,verdict:'undetermined',
   reason:'replay-input-not-object'};
 for(const k of PAPER_REPLAY_CLAIMS){
  const c=ownClaimValue(input,k);
  if(c.present)return{...base,ok:false,verdict:'rejected',
   reason:`replay-real-claim-not-allowed:${k}`};}
 const picked={};
 for(const k of PAPER_REPLAY_FIELDS){
  const c=ownClaimValue(input,k);
  if(c.accessor)return{...base,ok:false,verdict:'rejected',
   reason:`replay-input-accessor:${k}`};
  if(c.present)picked[k]=c.value;}
 let cloned;
 try{cloned=structuredClone(picked);}
 catch{return{...base,ok:false,verdict:'rejected',
  reason:'replay-input-not-cloneable'};}
 const barsSource=typeof cloned.barsSource==='string'
  &&cloned.barsSource.trim()
  ?cloned.barsSource.trim().slice(0,120):'未申报';
 delete cloned.barsSource;
 let r;
 try{r=distill15BacktestRisk.replayPaperHistory(cloned);}
 catch{return{...base,ok:false,verdict:'undetermined',
  reason:'replay-execution-error'};}
 return{...r,...base,ok:r.ok===true,verdict:r.verdict,
  ...(r.reason?{reason:r.reason}:{}),
  entries:Array.isArray(r.entries)?r.entries:[],
  ...(r.finalProjection?{finalProjection:r.finalProjection}:{}),
  barsSource,
  isolation:Object.freeze({kind:'isolated-paper-replay',
   account:'隔离模拟假设账,非真实账户',persisted:false,
   countsAsReal:false,note:'回放投影未落账、非成交回执、'
    +'不证明真实双账/真实账户,不计签收'})};}

// 14再下一波(2026-12-19):飞书通知链 hub 命名消费面。此前
// notify/reconcile 仅测试引用、hub/正式入口零注册,队列持久化
// (storage 注入)无正式挂载点。现定版唯一 hub 消费口
// createFeishuNotifyHubChain:入参白名单(storage/storageKey/
// maxEntries/preferences/nowFn),sender/webhook/密钥/自报通道
// 等真实发送类声明出现即抛错拒绝(值不回显),preferences 只认
// mutedCardTypes/minSeverity 例外管理;产出品牌化实例
// (isFeishuNotifyHubChain 验真,伪造链不得经正式入口冒充),
// enqueue/attemptDispatch/list/status/channelStatus 全部结果
// 恒 not_sent 标注(countsAsReal/realPost 恒 false、sent 恒 0、
// 回执真实发送字段恒 null/false/0),不进 INTEGRATION_WIRED
// 计数、不认领 dispatchIntegrated 编号、signoffDelta 0。
// 正式入口经 muse-live-entry mount.feishuNotify* 注入页面
// localStorage 挂载(入队写面 edit 会话门);页面 UI 区未接、
// 真实通道待本人服务端配置,不冒充已实发/已送达。
export const FEISHU_NOTIFY_WIRING=Object.freeze({
 route:'feishu-notify-not-sent',hubRegistered:true,
 formalEntry:'live-entry.feishuNotify',formalEntryWired:true,
 pageUiWired:true,pageUi:'secFeishu',autoEnqueueCaller:true,
 closureIds:Object.freeze(['R21','REPORT04','EV07','FLOW07','FLOW08','C25','SYS14','SYS23']),
 storage:'host-injected-localstorage',
 dispatchIntegratedClaim:false,countsAsReal:false,realPost:false,
 deliveryState:'not_sent',sent:0,
 acceptance:'not-formally-accepted',signoffDelta:0});
const FEISHU_NOTIFY_CLAIMS=Object.freeze(['sender','webhook','secret',
 'token','password','apiKey','api_key','channel','configured',
 'receipt','sentAt','receiptAt','messageId','gatewayAccepted',
 'deviceConfirmed','countsAsReal','realPost','formallyAccepted',
 'signoff','responseVerified']);
const FEISHU_NOTIFY_BRAND=Symbol('fayo-feishu-notify-hub-chain');
export function isFeishuNotifyHubChain(v){
 return Boolean(v&&typeof v==='object'&&v[FEISHU_NOTIFY_BRAND]===true
  &&typeof v.enqueue==='function'
  &&typeof v.attemptDispatch==='function'
  &&typeof v.list==='function'&&typeof v.status==='function'
  &&typeof v.channelStatus==='function');}
const feishuAnnotate=(r)=>Object.freeze({...r,
 route:'feishu-notify-not-sent',hubRegistered:true,
 delivery:Object.freeze({state:'not_sent'}),
 ...(r&&typeof r==='object'&&r.receipt&&typeof r.receipt==='object'
  ?{receipt:Object.freeze({...r.receipt,state:'not_sent',
     at:null,sentAt:null,receiptAt:null,messageId:null,
     gatewayCode:null,gatewayAccepted:false,deviceConfirmed:false,
     attempts:0,networkAttempts:0,countsAsReal:false})}:{}),
 countsAsReal:false,realPost:false,signoffDelta:0});
export function createFeishuNotifyHubChain(opts={}){
 if(!opts||typeof opts!=='object'||Array.isArray(opts))
  throw new Error('feishu-notify-opts-not-object');
 for(const k of FEISHU_NOTIFY_CLAIMS)
  if(ownClaimValue(opts,k).present)
   throw new Error(`feishu-notify-real-claim-not-allowed:${k}`);
 const picked={};
 for(const k of ['storage','storageKey','maxEntries','nowFn']){
  const c=ownClaimValue(opts,k);
  if(c.accessor)throw new Error(`feishu-notify-opts-accessor:${k}`);
  if(c.present)picked[k]=c.value;}
 const prefClaim=ownClaimValue(opts,'preferences');
 if(prefClaim.accessor)
  throw new Error('feishu-notify-opts-accessor:preferences');
 if(prefClaim.present){
  const p=prefClaim.value;
  if(!p||typeof p!=='object'||Array.isArray(p))
   throw new Error('feishu-notify-preferences-not-object');
  for(const k of Object.keys(p))
   if(k!=='mutedCardTypes'&&k!=='minSeverity')
    throw new Error(`feishu-notify-preference-not-allowed:${k}`);
  const muted=ownClaimValue(p,'mutedCardTypes');
  const floor=ownClaimValue(p,'minSeverity');
  if(muted.accessor||floor.accessor)
   throw new Error('feishu-notify-preference-accessor');
  picked.preferences={
   ...(muted.present?{mutedCardTypes:Array.isArray(muted.value)
     ?muted.value.filter((x)=>typeof x==='string'):[]}:{}),
   ...(floor.present&&['info','warning','high'].includes(floor.value)
     ?{minSeverity:floor.value}:{})};}
 const chain=distill14FeishuNotify.createFeishuNotifyChain(picked);
 const out={
  enqueue:(input)=>feishuAnnotate(chain.enqueue(input)),
  attemptDispatch:(o)=>Object.freeze({...chain.attemptDispatch(o),
   route:'feishu-notify-not-sent',hubRegistered:true,
   state:'not_sent',sent:0,networkAttempts:0,countsAsReal:false,
   realPost:false,signoffDelta:0}),
  list:()=>Object.freeze(chain.list().map(feishuAnnotate)),
  status:()=>Object.freeze({...chain.status(),
   route:'feishu-notify-not-sent',hubRegistered:true,sent:0,
   countsAsReal:false,realPost:false,signoffDelta:0}),
  channelStatus:(config)=>Object.freeze({
   ...chain.channelStatus(config),configured:false,
   state:'pending-owner-configuration',countsAsReal:false,
   realPost:false,signoffDelta:0})};
 Object.defineProperty(out,FEISHU_NOTIFY_BRAND,{value:true});
 return Object.freeze(out);}
