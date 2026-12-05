#!/usr/bin/env node
'use strict';
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {run:skillsRun,assertInventoryData}=require('./skills-manager');
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const ROOT=path.resolve(__dirname,'..');
const allowedTop=new Set(['em.js','server.js','requirements-research-sources.txt','requirements-six-photo-sources.txt']);
const safePath=x=>typeof x==='string'&&(allowedTop.has(x)||/^(src|scripts|config|public|docs|tests|integration)\/[a-zA-Z0-9_./-]+$/.test(x))&&!x.split('/').some(p=>p===''||p==='.'||p==='..');
function buildReport(config,skills,exists){
 assertInventoryData(config);assertInventoryData(skills);
 if(config?.profile!=='zero-cost'||config.autoEnable!==false||config?.schemaVersion!==1||config.maxNewExternalFeeCny!==0||!Array.isArray(config.items)||config.items.length!==50||!Array.isArray(config.health)||config.health.length!==20||!Array.isArray(config.centers)||config.centers.length!==6||skills?.candidateCount!==51||skills.profile!=='zero-cost'||!Array.isArray(skills.candidates)||skills.candidates.length!==51)throw Error('Invalid governance registry');
 const blockedFields=['externalInstallAllowed','externalCallAllowed','productionEnableAllowed','externalCostVerified','upstreamVersionVerified','runtimeVerified','modelWeightsVerified','dataEntitlementVerified','dependencyChainVerified'];
 if(skills.ok!==true||skills.scope!=='offline-inventory-not-runtime-or-license-verification'||skills.maxNewExternalFeeCny!==0||['plannedInstalls','plannedExternalCalls','plannedEnables'].some(k=>!Array.isArray(skills[k])||skills[k].length!==0)||new Set(skills.candidates.map(c=>c.id)).size!==51||skills.candidates.some((c,i)=>c.number!==i+1||blockedFields.some(k=>c[k]!==false)||c.externalProposalDecision?.allowed!==false))throw Error('Invalid read-only skill receipt');
 const checked=new Map();
 const fileRefs=list=>{
  if(!Array.isArray(list)||new Set(list).size!==list.length||list.some(f=>!safePath(f)))throw Error('Invalid evidence paths');
  return list.map(name=>{if(!checked.has(name))checked.set(name,exists(name)===true);return {name,present:checked.get(name)};});
 };
 const items=config.items.map((r,i)=>{
  if(Object.keys(r).some(k=>!['id','title','group','files','acceptance','center'].includes(k))||r.id!==i+1||typeof r.title!=='string'||!r.title.trim()||!Object.hasOwn(skills.groups,r.group)||typeof r.acceptance!=='string'||!r.acceptance.trim()||!r.files?.length)throw Error('Invalid governance item');
  const files=fileRefs(r.files);
  return {...r,files,status:files.every(x=>x.present)?'SOURCE_PRESENT_UNVERIFIED':'SOURCE_GAP_OR_REVIEW_REQUIRED',runtimeVerified:false,productionVerified:false};
 });
 const health=config.health.map((h,i)=>{
  if(Object.keys(h).some(k=>!['id','title','governanceIds','files'].includes(k))||h.id!==i+1||typeof h.title!=='string'||!h.title.trim()||!Array.isArray(h.governanceIds)||!h.governanceIds.length||new Set(h.governanceIds).size!==h.governanceIds.length||h.governanceIds.some(id=>!Number.isInteger(id)||id<1||id>50))throw Error('Invalid health mapping');
  return {...h,files:fileRefs(h.files),status:'RUNTIME_EVIDENCE_NOT_COLLECTED',observedAt:null,reason:'Static inventory only; no live health verdict'};
 });
 if(!Array.isArray(config.baselineMetrics)||config.baselineMetrics.some(x=>typeof x!=='string'||!/^[a-zA-Z][a-zA-Z0-9]*$/.test(x))||new Set(config.baselineMetrics).size!==config.baselineMetrics.length)throw Error('Invalid baseline metrics');
 let v3ScopeMapping=null;
 if(config.v3ScopeMapping!==undefined){
  const mapping=config.v3ScopeMapping;
  if(!mapping||Object.keys(mapping).some(k=>!['schemaVersion','scope','originalManagementDenominatorChanged','effectiveTaskDenominator','modules'].includes(k))||mapping.schemaVersion!==1||mapping.scope!=='requirements-to-existing-governance-not-completion'||mapping.originalManagementDenominatorChanged!==false||mapping.effectiveTaskDenominator!==null||!Array.isArray(mapping.modules)||mapping.modules.length!==32)throw Error('Invalid V3 scope mapping');
  const modules=mapping.modules.map((m,i)=>{
   if(!m||Object.keys(m).some(k=>!['id','title','chapter','governanceIds','linkageIds','requiredEvidence'].includes(k))||m.id!==`V3-M${String(i+1).padStart(2,'0')}`||['title','chapter','requiredEvidence'].some(k=>typeof m[k]!=='string'||!m[k].trim())||!Array.isArray(m.governanceIds)||!m.governanceIds.length||new Set(m.governanceIds).size!==m.governanceIds.length||m.governanceIds.some(id=>!Number.isInteger(id)||id<1||id>50)||!Array.isArray(m.linkageIds)||new Set(m.linkageIds).size!==m.linkageIds.length||m.linkageIds.some(id=>!/^L(?:0[1-9]|[1-3][0-9]|40)$/.test(id)))throw Error('Invalid V3 module reference');
   return {...m,sourceReferences:m.governanceIds.map(id=>({governanceId:id,files:items[id-1].files})),status:'ACCEPTANCE_NOT_ESTABLISHED',developmentComplete:null,productionVerified:false};
  });
  v3ScopeMapping={...mapping,moduleCount:modules.length,modules,completionRate:null,source:'existing-system-governance-registry',note:'32 requirement modules are not 32 independent completed tasks. No completion denominator or production proof is inferred from source references.'};
 }
 const candidates=skills.candidates.map(c=>({...c,externalProposalDecision:assessExternalProposal(c)}));
 return {ok:true,scope:'offline-governance-inventory',v3ScopeMapping,centers:config.centers,maxNewExternalFeeCny:0,candidateCount:skills.candidateCount,governanceCount:items.length,healthCount:health.length,uniquePathsChecked:checked.size,sourceReferencesPresent:items.filter(r=>r.status==='SOURCE_PRESENT_UNVERIFIED').length,runtimeVerifiedCount:0,productionVerifiedCount:0,items,health,skills:{...skills,candidates},externalActions:[],productionWrites:[],baselineMetrics:Object.fromEntries(config.baselineMetrics.map(k=>[k,null]))};
}
function localBaseline(){
 const mem=process.memoryUsage();let disk=null;
 try{const s=fs.statfsSync(ROOT,{bigint:true});disk={totalBytes:String(s.blocks*s.bsize),availableBytes:String(s.bavail*s.bsize)};}catch{}
 let processAvailableBytes=null;try{if(typeof process.availableMemory==='function')processAvailableBytes=process.availableMemory();}catch{}
 return {ok:true,scope:'local-host-and-diagnostic-process-point-sample-not-production-benchmark',observedAt:new Date().toISOString(),nodeVersion:process.version,availableLogicalCpus:os.availableParallelism(),hostMemory:{totalBytes:os.totalmem(),freeBytes:os.freemem(),processAvailableBytes},diagnosticProcess:{rssBytes:mem.rss,heapUsedBytes:mem.heapUsed,cpuUsageMicroseconds:process.cpuUsage()},repositoryFilesystem:disk,serviceMetrics:{cpuUtilization:null,rssBytes:null,pageResponseMs:null,apiP50Ms:null,apiP95Ms:null,startupMs:null,networkRequests:null,taskBacklog:null,taskDurationMs:null,failureRate:null,diskGrowthBytes:null},note:'No service process or private files inspected. Host memory is not container or service memory; same-environment service performance evidence is still required.'};
}
function run(argv=process.argv.slice(2)){
 if(argv.length>1||!['status','baseline'].includes(argv[0]??'status'))throw Error('Usage: system-governance.js [status|baseline]');
 if(argv[0]==='baseline')return localBaseline();
 const config=require('../config/system-governance.json');
 return buildReport(config,skillsRun(['status']),name=>{
  try{let current=ROOT;const parts=name.split('/');for(const [i,p] of parts.entries()){current=path.join(current,p);const s=fs.lstatSync(current);if(s.isSymbolicLink()||(i===parts.length-1?!s.isFile():!s.isDirectory()))return false;}return true;}catch{return false;}
 });
}
if(require.main===module){try{process.stdout.write(JSON.stringify(run(),null,2)+'\n');}catch{console.error('Governance check rejected; no external action performed.');process.exitCode=2;}}
module.exports={buildReport,localBaseline,run};
