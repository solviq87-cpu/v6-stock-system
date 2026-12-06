'use strict';
/**
 * Immutable review catalogue of upstream DATA PUBLISHERS and wrapper routes.
 * A SDK route is not an independent vendor, and a registry entry never grants
 * copyright/usage permission, feed freshness, broker execution or live trust.
 */
// Some isolated server fixtures intentionally copy only src/ and no config/.
 // Missing or corrupt registries must NOT crash unrelated account/read-only
 // routes. Every actual lineage comparison still fails closed without them.
function guardedCatalogue(file){
 try{return require(file);}
 catch{return null;}
}
const registry=guardedCatalogue('../../config/data-source-registry-2026.json');
const legacy=guardedCatalogue('../../config/data-source-catalog.json');
const safe=/^[a-z][a-z0-9-]{0,63}$/;
const legalAccess=new Set(['guarded-research','registered-only','permission-review','credentials-required','client-required']);
// Validate once before building the identity map. A syntactically valid JSON
// file can still be corrupt; duplicate keys in the route array must not replace
// canonical upstream identities. Keep unrelated services bootable on failure.
function catalogueIssue(registry,legacy){
 if(!registry||!legacy||!Array.isArray(registry.sources)||!Array.isArray(legacy.sources))return '目录结构无效';
 if(registry.schemaVersion!==1||registry.productionEntitlementGranted!==false||
   registry.autoEnableNewProviders!==false||registry.defaultCanTrade!==false||
   registry.sources.length<14)return '数据源目录必须为不启用新服务、无交易权限的完整登记';
 const ids=new Set(),baseIds=new Set();
 for(const r of registry.sources){
  if(!r||typeof r.id!=='string'||!safe.test(r.id)||typeof r.upstreamGroup!=='string'||
     !(safe.test(r.upstreamGroup)||/^multi:[a-z][a-z0-9-]*$/.test(r.upstreamGroup))||
     !legalAccess.has(r.access)||typeof r.dataClass!=='string'||!safe.test(r.dataClass)||
     !['CN','HK','US','KR','JP','GLOBAL'].includes(r.market)||
     typeof r.evidenceUrl!=='string'||!/^https:\/\//.test(r.evidenceUrl)||typeof r.adapter!=='string'||!r.adapter.trim()||r.adapter!==r.adapter.trim())
   return '数据源目录字段非法';
  if(ids.has(r.id))return '数据源目录包含重复身份';
  ids.add(r.id);
 }
 for(const r of legacy.sources){
  if(!r||typeof r.id!=='string'||!safe.test(r.id)||baseIds.has(r.id))return '原始数据源目录字段或身份非法';
  baseIds.add(r.id);
  if(!ids.has(r.id))return '原始14个数据源不允许删除';
  // Preserve publisher identity as well as the legacy route ID. These three
  // spellings are the already-reviewed canonical historical aliases.
  const canonical=r.upstream==='sina/tencent'?'multi:sina-tencent':
   r.upstream==='provider-dependent'?'multi:vendor':
   r.id==='joinquant'&&r.upstream==='joinquant'?'jqdata':r.upstream;
  if(typeof canonical!=='string'||registry.sources.find(x=>x.id===r.id).upstreamGroup!==canonical)
   return '原始数据源上游身份与历史目录不一致';
 }
 if(baseIds.size<14)return '原始数据源目录不完整';
 const enabled=registry.sources.filter(x=>x.access==='guarded-research').map(x=>x.id).sort();
 if(JSON.stringify(enabled)!==JSON.stringify(['baostock','eastmoney-public-history']))return '新增来源不得擅自启用采集';
 return null;
}
const issue=catalogueIssue(registry,legacy);
function requireCatalogue(){
 if(issue!==null)throw Error('原始行情上游目录缺失或损坏，禁止多源核对放行: '+issue);
}
const routes=new Map(issue===null?registry.sources.map(x=>[x.id,Object.freeze({...x})]):[]);
function sourceLineage(id){
 if(typeof id!=='string'||!/^[A-Za-z][A-Za-z0-9_.:-]{0,127}$/.test(id))return null;
 const r=routes.get(id);
 if(!r)return {id,known:false,upstreamGroup:null,upstreamAmbiguous:true,
  dataClass:null,access:'unreviewed',adapter:'unregistered',active:false,
  verifiedIndependent:false,canTrade:false};
 const ambiguous=r.upstreamGroup.startsWith('multi:');
 return {id:r.id,known:true,upstreamGroup:ambiguous?null:r.upstreamGroup,
  upstreamAmbiguous:ambiguous,dataClass:r.dataClass,market:r.market,
  access:r.access,adapter:r.adapter,active:false,
  verifiedIndependent:false,canTrade:false};
}
function resolveUpstream(id,declaredGroup){
 requireCatalogue();
 const r=sourceLineage(id);
 if(!r)throw Error('数据源标识格式无效');
 if(declaredGroup!==undefined&&(typeof declaredGroup!=='string'||!safe.test(declaredGroup)))
  throw Error('显式上游身份标记无效');
 const canonical=r.upstreamGroup;
 // Registered wrappers cannot disguise a known Eastmoney/Tencent/Sina/TDX
 // parent with a renamed upstream. Legacy native vendor overrides remain
 // research-only and are not elevated into verified identity.
 if(declaredGroup!==undefined&&canonical&&r.adapter!=='public-quote-probe'&&declaredGroup!==canonical)
  throw Error('登记包装源的上游身份与目录不一致: '+id);
 const group=declaredGroup??canonical??(r.known?null:id);
 return {id,group,known:r.known,ambiguous:group===null,
  catalogGroup:canonical,declared:declaredGroup!==undefined,
  verifiedIndependent:false,canTrade:false};
}
function sourceSummary(){
 requireCatalogue();
 const upstreams=new Set();
 // Registry labels are data, not object prototype members.
 const byAccess=new Map(),byClass=new Map();
 for(const s of routes.values()){
  upstreams.add(s.upstreamGroup);
  byAccess.set(s.access,(byAccess.get(s.access)||0)+1);
  byClass.set(s.dataClass,(byClass.get(s.dataClass)||0)+1);
 }
 return {schemaVersion:1,routeCount:routes.size,claimedUpstreamGroups:upstreams.size,
  underlyingProvidersVerified:0,authorizedLiveFeedsVerified:0,
  autoEnableNewProviders:false,canTrade:false,byAccess:Object.fromEntries(byAccess),byClass:Object.fromEntries(byClass)};
}
function validateRegistry(){
 // The same validated immutable snapshot is used for resolution and audit.
 return sourceSummary();
}
// Readiness and lineage must use the same validated snapshot, not a mutable
// require() configuration object. Return detached primitive-only projections.
function registeredSourceRows(){
 requireCatalogue();
 return [...routes.values()].map(({id,upstreamGroup,market,dataClass,access,adapter})=>
  ({id,upstreamGroup,market,dataClass,access,adapter}));
}
// Strict evidence identity is opt-in. Preserve the legacy research API, whose
// declared-group override is not proof of a publisher's independence.
function resolveEvidenceUpstream(id,declaredGroup){
 requireCatalogue();
 const r=sourceLineage(id);
 if(!r?.known||r.upstreamAmbiguous||!r.upstreamGroup)
  return {ok:false,reason:'UNRESOLVED_UPSTREAM',group:null,verifiedIndependent:false,canTrade:false};
 if(declaredGroup!==undefined&&declaredGroup!==r.upstreamGroup)
  return {ok:false,reason:'UPSTREAM_MISMATCH',group:null,verifiedIndependent:false,canTrade:false};
 return {ok:true,group:r.upstreamGroup,market:r.market,dataClass:r.dataClass,
  access:r.access,adapter:r.adapter,verifiedIndependent:false,canTrade:false};
}
module.exports={sourceLineage,resolveUpstream,sourceSummary,validateRegistry,registeredSourceRows,resolveEvidenceUpstream};
