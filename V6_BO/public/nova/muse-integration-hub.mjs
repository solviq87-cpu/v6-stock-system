// 全系统业务集成hub：统一派发已完成模块，区分接线/实测/签收。
import {dispatchP1bSimple,P1B_SIMPLE56_IDS} from './muse-p1b-handler-complete.mjs';
import {p2bGuard,P2B_GUARD_IDS,P2B_CLASSIFICATION,P2B_COUNTS} from './muse-p2b-permission-guard.mjs';
import {p3bcCheck,P3BC_CLASSIFICATION} from './muse-p3bc-closeout.mjs';
import {extractField,P2A_FDGET158} from './muse-p2a-fdget158.mjs';
import {classifyP3a} from './muse-p3a-write-classify.mjs';
import {auditMarketTimeliness,BATCH82_IDS} from './muse-batch82-market-timeliness.mjs';
import {runMarketPoolStockFlow} from './muse-flow-market-pool-stock.mjs';
import {dispatchP1a,p1aCoreChain,p1aRemaining} from './muse-p1a-closeout.mjs';
import {payloadRejection} from './muse-wiring-state.mjs'; // 判定真源
export const INTEGRATION_WIRED=Object.freeze({p1a:p1aRemaining().wired,p1aCodeComplete:p1aRemaining().codeCompleteAwaitingIntegration,p1aExtractionRemaining:p1aRemaining().extractionRemaining,p1aBlocked:p1aRemaining().blockedBackendOrExternal,p1b:P1B_SIMPLE56_IDS.length,p2bGuard:P2B_GUARD_IDS.length,p2bTotal:Object.keys(P2B_CLASSIFICATION).length,p2bMedium:P2B_COUNTS.medium,p2bComplex:P2B_COUNTS.complex,p2bBlockedRemaining:P2B_COUNTS.medium+P2B_COUNTS.complex,p3bc:Object.keys(P3BC_CLASSIFICATION).length,p2a:P2A_FDGET158.length,market:BATCH82_IDS.length});
export const P3BC_IDS=Object.freeze(Object.keys(P3BC_CLASSIFICATION));
// P2-B134 接共享派发：65 简单项守卫权威判定；61 中等+8 复杂=69 在共享派发内 fail-closed 阻断（待契约/白名单逐条裁决或主工程/后端承接），不落回 dispatch423 假通过、不批量放行。接线覆盖134/134，守卫判定65，剩余69，正式签收新增0。
export const P2B_IDS=Object.freeze(Object.keys(P2B_CLASSIFICATION));
export const P2B_WIRING=Object.freeze({total:P2B_COUNTS.total,guard:P2B_GUARD_IDS.length,medium:P2B_COUNTS.medium,complex:P2B_COUNTS.complex,blockedRemaining:P2B_COUNTS.medium+P2B_COUNTS.complex,acceptance:'not-formally-accepted'});
export function dispatchIntegrated(id,payload={},opts={}){
 if(payloadRejection(payload))return{id,ok:false,state:'rejected',level:'partial',wired:true,route:'truth-source-gate',reason:'载荷被判定真源拒绝，统一派发不放行',acceptance:'not-formally-accepted'};
 if(typeof id==='string'&&id in P2B_CLASSIFICATION){const p2bClass=P2B_CLASSIFICATION[id];
  if(P2B_GUARD_IDS.includes(id)){const g=p2bGuard(id,payload);return{...g,wired:true,route:'p2b-guard',p2bClass,authoritative:true,acceptance:'not-formally-accepted'};}
  return{id,ok:false,state:'rejected',level:'partial',wired:true,route:'p2b-guard-blocked',p2bClass,authoritative:true,reason:p2bClass==='medium'?'P2-B中等项：待共享契约/白名单逐条裁决，共享派发 fail-closed，不批量放行、不冒充通过':'P2-B复杂项：待主工程裁决/真实后端预认证承接，共享派发 fail-closed，不放行、不冒充通过',acceptance:'not-formally-accepted'};}
 // P1-B169 简单56：候选页编号大写化后 15.A/18.A 须归一回 15.a/18.a 再派发
 const p1bId=typeof id==='string'?(P1B_SIMPLE56_IDS.includes(id)?id:P1B_SIMPLE56_IDS.find(x=>x.toLowerCase()===id.toLowerCase())):null;
 if(p1bId)return{...dispatchP1bSimple(p1bId,payload),wired:true,route:'p1b-handler169'};
 // P3-BC49 overlay：候选页大写化后 80.I/80.P 须归一回 80.i/80.p；opts 透传
 // nowMs/today/expectedModules/expectedCards（权威分母/时点），缺失时 overlay
 // 按未达标标注、不自报通过；结果封顶 partial，永不自签。
 const p3bcId=typeof id==='string'?(id in P3BC_CLASSIFICATION?id:P3BC_IDS.find(x=>x.toLowerCase()===id.toLowerCase())):null;
 if(p3bcId)return{...p3bcCheck(p3bcId,payload,opts&&typeof opts==='object'?opts:{}),wired:true,route:'p3bc-overlay49'};
 if(P2A_FDGET158.some(r=>r.id===id))return{...extractField(payload,id),wired:true,id};
 if(BATCH82_IDS.includes(id))return{...auditMarketTimeliness(id,payload),wired:true,id};
 // P1-A116 closeout：10条真提取+63等真实回包+21提取未补+22后端/外部阻断
 const p1a=dispatchP1a(id,payload);if(p1a)return p1a;
 const p3a=classifyP3a(id);if(p3a)return{...p3a,wired:true,id,state:'classified'};
 return{id,state:'undecided',wired:false,reason:'未接线或编号未知，未判定',acceptance:'not-formally-accepted'};}
export {runMarketPoolStockFlow,p1aCoreChain,p1aRemaining,dispatchP1a};
