#!/usr/bin/env node
'use strict';
// Phase 1: offline inventory only. Never loads or executes a candidate skill.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const MODES = new Set(['status', 'plan', 'verify', 'all']);
const {assessExternalProposal}=require('../src/core/skill-zero-cost-gate');
const POLICIES = new Set(['reference', 'reuse-candidate', 'local-workflow', 'source-pending']);
const {isProxy}=require('node:util').types;
const own=(x,k)=>Object.hasOwn(x,k);
const dense=x=>Array.isArray(x)&&!isProxy(x)&&Object.getOwnPropertyNames(x).length===x.length+1&&Array.from({length:x.length},(_,i)=>own(x,i)).every(Boolean);
const plain=x=>!!x&&typeof x==='object'&&!isProxy(x)&&!Array.isArray(x)&&[Object.prototype,null].includes(Object.getPrototypeOf(x));
const candidateFields=new Set(['number','id','name','aliases','policy','group','routeIds','upstreamHint','upstreamVersion','licenseAtPinnedVersion','integritySha256','upstreamAudit','externalServicePolicy','publicUpstreamObservation','resourceIndex','localReferenceReview','localWorkflowReview']);
const servicePolicies=new Set(['DENY_UNREVIEWED_EXTERNAL_USE','EXCLUDE_PAID_POINTS_AND_UNVERIFIED_ROUTES','EXCLUDE_PAID_EXTERNAL_USE_LOCAL_WORKFLOW','PERSONAL_RESEARCH_ONLY_PENDING_DATA_TERMS']);
// Validate bounded inert data before reading metadata. Inventory remains a
// read-only candidate registry; executable objects are not inventory evidence.
function assertInventoryData(value){
 let nodes=0;const ancestors=new WeakSet();
 function visit(v,depth){
  if(++nodes>30000||depth>12)throw Error('Inventory evidence exceeds budget');
  if(v===null||typeof v==='boolean'||typeof v==='number'&&Number.isFinite(v))return;
  if(typeof v==='string'&&v.length<=8192)return;
  if(!v||typeof v!=='object'||isProxy(v)||ancestors.has(v)||Object.getOwnPropertySymbols(v).length)throw Error('Invalid inert inventory data');
  const a=Array.isArray(v);
  if(a? v.length>4096||!dense(v):!plain(v))throw Error('Invalid inert inventory structure');
  ancestors.add(v);
  for(const [key,d] of Object.entries(Object.getOwnPropertyDescriptors(v))){
   if(a&&key==='length')continue;
   if(['__proto__','prototype','constructor'].includes(key)||!own(d,'value')||!d.enumerable)throw Error('Invalid inert inventory field');
   visit(d.value,depth+1);
  }
  ancestors.delete(v);
 }
 visit(value,0);
}
const uniqueList=x=>dense(x)&&new Set(x).size===x.length;
const exactKeys=(x,keys)=>plain(x)&&Object.keys(x).length===keys.length&&keys.every(k=>own(x,k));
const normalize = value => value.toLowerCase().replace(/[^a-z0-9]/g, '');
const validId = value => typeof value === 'string' && /^[a-z][a-z0-9-]*$/.test(value);
// These are fixed documentation observations, never an approved dependency or data entitlement.
const gitSha = value => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
const repoUrl = value => typeof value === 'string' && /^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(value) && value.split('/').slice(-2).every(x => x !== '.' && x !== '..');
// Compare repository roots without interpreting their URL form as permission.
// Documentation fragments, a trailing slash and clone transports do not make
// another project. Pinned observations still use the stricter HTTPS rule above.
function repositoryIdentity(value){
 if(typeof value!=='string')return null;
 try{
  const clone=/^git@github\.com:([^\s?#]+)$/i.exec(value);
  const url=new URL(clone?'https://github.com/'+clone[1]:value);
  if(!['https:','http:','ssh:','git:'].includes(url.protocol)||url.hostname.toLowerCase()!=='github.com')return null;
  const match=/^\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/?$/.exec(decodeURIComponent(url.pathname));
  if(!match)return null;
  const owner=match[1].toLowerCase(),repo=match[2].toLowerCase().replace(/\.git$/,'');
  if([owner,repo].some(part=>!part||part==='.'||part==='..'))return null;
  return owner+'/'+repo;
 }catch{return null;}
}
const rootEvidence = (value, pattern) => exactKeys(value,['path','blobSha']) && typeof value.path === 'string' && pattern.test(value.path) && gitSha(value.blobSha);
function pinnedObservation(candidate) {
  const o = candidate.publicUpstreamObservation;
  if (o === undefined) return false;
  if (!exactKeys(o,['date','observedCommit','readmeEvidence','license','licenseEvidence','scope'])) throw Error('Invalid upstream observation');
  if (!repoUrl(candidate.upstreamHint) || !gitSha(o.observedCommit) || typeof o.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.date) || !Number.isFinite(Date.parse(o.date)) || new Date(o.date).toISOString().slice(0,10) !== o.date || !rootEvidence(o.readmeEvidence, /^README(?:\.[A-Za-z0-9]+)?$/i) || typeof o.scope !== 'string' || !o.scope.trim()) throw Error('Invalid pinned upstream observation');
  if (o.licenseEvidence === null) {
    if (o.license !== null) throw Error('License label lacks observed file');
  } else if (!rootEvidence(o.licenseEvidence, /^(?:LICENSE|LICENCE|COPYING)(?:\.[A-Za-z0-9]+)?$/i) || typeof o.license !== 'string' || !o.license.trim()) throw Error('Invalid pinned license observation');
  return true;
}
// A fixed native receipt documents existing FAYO code, not an installed or
// approved external dependency. Hash matches never grant execution rights.
const referenceFilePath = value => typeof value === 'string' && value.length <= 180 &&
  /^(?:src\/(?:core|server|strategy|research)|scripts|public\/nova|tests)\/[a-zA-Z0-9_./-]+\.(?:js|mjs|cjs)$/.test(value) &&
  value.split('/').every(part => part && part !== '.' && part !== '..' && !part.startsWith('.'));
// Evidence records do not confer execution or production approval.
function validateLocalReview(candidate,kind) {
  const workflow=kind==='workflow',label='Invalid local '+kind;
  const r=candidate[workflow?'localWorkflowReview':'localReferenceReview'];
  if(r===undefined)return null;
  const allowed=workflow?candidate.policy==='local-workflow':
    candidate.policy==='reference'&&pinnedObservation(candidate)&&candidate.publicUpstreamObservation.licenseEvidence!==null;
  const keys=['schemaVersion','sourceCommit','ciHead','workflowRunId','jobId','scope','files','checks'];
  if(workflow)keys.push('remaining');
  if(!allowed||!exactKeys(r,keys)||r.schemaVersion!==1||!gitSha(r.sourceCommit)||!gitSha(r.ciHead)||
      ![r.workflowRunId,r.jobId].every(x=>Number.isSafeInteger(x)&&x>0)||
      typeof r.scope!=='string'||!r.scope.trim()||r.scope.length>1000||
      workflow&&(typeof r.remaining!=='string'||!r.remaining.trim()||r.remaining.length>1500)||
      !Array.isArray(r.files)||!r.files.length||r.files.length>32||
      !Array.isArray(r.checks)||!r.checks.length||r.checks.length>40)throw Error(label+' review');
  const paths=new Set(),numbers=new Set();
  for(const f of r.files){
    if(!exactKeys(f,['path','blobSha'])||!referenceFilePath(f.path)||!gitSha(f.blobSha)||paths.has(f.path))
      throw Error(label+' file identity');
    paths.add(f.path);
  }
  if(!r.files.some(f=>!f.path.startsWith('tests/')))throw Error('Missing local implementation evidence');
  for(const c of r.checks){
    if(!exactKeys(c,['testPath','number','title'])||!paths.has(c.testPath)||!c.testPath.startsWith('tests/')||
        !Number.isSafeInteger(c.number)||c.number<1||numbers.has(c.number)||
        typeof c.title!=='string'||!c.title.trim()||c.title.length>400||/#\s*(?:SKIP|TODO)\b/i.test(c.title))
      throw Error(label+' test receipt');
    numbers.add(c.number);
  }
  return r;
}
function validateLocalReferenceReview(candidate){return validateLocalReview(candidate,'reference');}
function validateLocalWorkflowReview(candidate){return validateLocalReview(candidate,'workflow');}
function localReviewView(candidate,readEvidenceBlob,kind){
  const workflow=kind==='workflow',r=validateLocalReview(candidate,kind);
  const boundary=workflow?{complete:false,productionVerified:false,remaining:r?.remaining??null}:{};
  if(!r)return {status:'not-recorded',sourceCommit:null,fileCount:0,matchingFiles:0,nativeChecksRecorded:0,currentTreeTested:false,externalApproved:false,...boundary};
  let matchingFiles=0;
  if(typeof readEvidenceBlob==='function')for(const f of r.files){
    try{if(readEvidenceBlob(f.path)===f.blobSha)matchingFiles++;}catch{/* missing or changed */}
  }
  return {
    status:typeof readEvidenceBlob!=='function'?'recorded-not-checked':matchingFiles===r.files.length?kind+'-files-match':kind+'-files-changed-or-unavailable',
    sourceCommit:r.sourceCommit,ciHead:r.ciHead,workflowRunId:r.workflowRunId,jobId:r.jobId,
    scope:r.scope,fileCount:r.files.length,matchingFiles,nativeChecksRecorded:r.checks.length,
    currentTreeTested:false,externalApproved:false,...boundary,
    note:workflow?'Scoped local workflow evidence only; incomplete gates remain explicit. Matching selected files cannot certify current production, data rights, full task acceptance or execution authority.':
      'Local reference evidence only; matching selected files is not a fresh whole-tree test, license or data authorization.'
  };
}
function localReferenceReviewView(candidate,readEvidenceBlob){return localReviewView(candidate,readEvidenceBlob,'reference');}
function localWorkflowReviewView(candidate,readEvidenceBlob){return localReviewView(candidate,readEvidenceBlob,'workflow');}
// Check a bounded, ordinary repository file; never read a symlink or a path
// outside the declared source/test roots, and do not expose the file contents.
function readReferenceBlob(root,name) {
  if (!referenceFilePath(name)) return null;
  let fd;
  try {
    const base=fs.realpathSync(root);
    let full=base;
    for (const segment of name.split('/')) {
      full=path.join(full,segment);
      const stat=fs.lstatSync(full);
      if (stat.isSymbolicLink()) return null;
    }
    const st=fs.lstatSync(full),max=4*1024*1024;
    if (!st.isFile()||st.size<0||st.size>max) return null;
    fd=fs.openSync(full,fs.constants.O_RDONLY|(fs.constants.O_NOFOLLOW||0));
    const opened=fs.fstatSync(fd);
    if (!opened.isFile()||opened.dev!==st.dev||opened.ino!==st.ino||opened.size!==st.size) return null;
    const bytes=Buffer.alloc(opened.size+1);let n=0;
    while(n<bytes.length){const count=fs.readSync(fd,bytes,n,bytes.length-n,null);if(count===0)break;n+=count;}
    const after=fs.fstatSync(fd),named=fs.lstatSync(full);
    if(n!==opened.size||after.size!==opened.size||after.mtimeMs!==opened.mtimeMs||after.ctimeMs!==opened.ctimeMs||
       named.isSymbolicLink()||named.dev!==opened.dev||named.ino!==opened.ino||named.mtimeMs!==after.mtimeMs||named.ctimeMs!==after.ctimeMs||
       fs.realpathSync(full)!==full)return null;
    return crypto.createHash('sha1').update('blob '+n+'\0').update(bytes.subarray(0,n)).digest('hex');
  } catch { return null; } finally { if(fd!==undefined)try{fs.closeSync(fd);}catch{} }
}
function validateReferenceIndex(candidates) {
  const byId = new Map(candidates.map(c => [c.id,c]));
  for (const c of candidates) {
    if (c.resourceIndex === undefined) continue;
    if (c.id !== 'awesome-quant' || !pinnedObservation(c) || !Array.isArray(c.resourceIndex) || c.resourceIndex.length > 30) throw Error('Invalid resource index');
    const ids = new Set(), repos = new Set();
    for (const item of c.resourceIndex) {
      const target = byId.get(item?.candidateId);
      if (!target || target === c || !pinnedObservation(target) || target.publicUpstreamObservation.licenseEvidence === null || !repoUrl(item.url) || item.url.toLowerCase() !== target.upstreamHint.toLowerCase() || typeof item.purpose !== 'string' || !item.purpose.trim() || item.purpose.length > 300 || item.referenceOnly !== true || ids.has(target.id) || repos.has(item.url.toLowerCase())) throw Error('Invalid or duplicate resource reference');
      ids.add(target.id); repos.add(item.url.toLowerCase());
    }
  }
}
function validateInventory(config, routes) {
  assertInventoryData(config);assertInventoryData(routes);
  if (config?.schemaVersion !== 1 || config.profile !== 'zero-cost' || config.maxNewExternalFeeCny !== 0 || config.autoEnable !== false || config.candidates?.length !== 51 || !Array.isArray(config.candidates) || !Array.isArray(routes)) throw Error('Invalid zero-cost inventory');
  const groups = config.groups;
  if (!groups || typeof groups !== 'object' || Array.isArray(groups)) throw Error('Invalid reuse groups');
  const routeIds = new Set(routes.map(r => r.id));
  if(routeIds.size!==routes.length||routes.some(r=>!plain(r)||typeof r.id!=='string'||!r.id.trim()||typeof r.upstreamGroup!=='string'||!r.upstreamGroup.trim()||typeof r.access!=='string'||!r.access.trim()))throw Error('Invalid or duplicate source route');
  const aliases = new Map(), repositories=new Set();
  const ids = new Set();
  for (const [i, c] of config.candidates.entries()) {
    if (!c || c.number !== i + 1 || !validId(c.id) || ids.has(c.id) || typeof c.name !== 'string' || !c.name.trim() || !POLICIES.has(c.policy) || !Object.hasOwn(groups, c.group) || !Array.isArray(c.aliases) || !Array.isArray(c.routeIds) || c.routeIds.some(r => !routeIds.has(r))) throw Error('Invalid candidate or route at ' + (i + 1));
    if(Object.keys(c).some(k=>!candidateFields.has(k))||['upstreamVersion','licenseAtPinnedVersion','integritySha256'].some(k=>own(c,k)&&c[k]!==null)||own(c,'upstreamAudit')&&c.upstreamAudit!=='pending'||own(c,'externalServicePolicy')&&!servicePolicies.has(c.externalServicePolicy)||!uniqueList(c.aliases)||!uniqueList(c.routeIds))throw Error('Invalid candidate authorization or duplicate references');
    const canonical=repositoryIdentity(c.upstreamHint);
    if(canonical){
      if(repositories.has(canonical))throw Error('Duplicate candidate repository');
      repositories.add(canonical);
    }
    pinnedObservation(c);
    validateLocalReferenceReview(c);
    validateLocalWorkflowReview(c);
    ids.add(c.id);
    for (const name of [c.id, c.name, ...c.aliases]) {
      if (typeof name !== 'string' || !normalize(name)) throw Error('Invalid candidate alias');
      const key = normalize(name);
      if (aliases.has(key) && aliases.get(key) !== c.id) throw Error('Duplicate candidate identity: ' + key);
      aliases.set(key, c.id);
    }
  }
  const usedGroups=new Set(config.candidates.map(c=>c.group));
  for (const [id, group] of Object.entries(groups)) {
    if(!usedGroups.has(id))throw Error('Unused local evidence group: '+id);
    if (!validId(id) || !exactKeys(group,['scripts','files']) || !uniqueList(group.scripts) || !uniqueList(group.files) || group.scripts.some(x => typeof x !== 'string' || !/^[a-z0-9:-]+$/.test(x)) || group.files.some(x => typeof x !== 'string' || !/^(src|scripts|config|public|docs)\/[a-zA-Z0-9_./-]+$/.test(x) || x.split('/').some(p => p === '..' || p === '.' || p === ''))) throw Error('Invalid local evidence group');
  }
  validateReferenceIndex(config.candidates);
  return aliases;
}
function inventoryReport(config, routes, scripts, hasFile, mode = 'plan', readEvidenceBlob) {
  if (!MODES.has(mode)) throw Error('Only read-only status, plan, verify and all preview are implemented');
  const aliases = validateInventory(config, routes);
  // Candidate/group aliases consume one observation per original path in this
  // report. A changing or unavailable file cannot become conflicting evidence
  // merely because another candidate references it later in the same read.
  const presence=new Map(),blobs=new Map();
  const present=name=>{if(!presence.has(name))presence.set(name,hasFile(name)===true);return presence.get(name);};
  const readBlob=typeof readEvidenceBlob==='function'?name=>{
    if(!blobs.has(name)){try{blobs.set(name,readEvidenceBlob(name));}catch{blobs.set(name,null);}}
    return blobs.get(name);
  }:undefined;
  const byRoute = new Map(routes.map(r => [r.id, r]));
  const refs=new Map();
  for(const c of config.candidates)for(const id of c.routeIds){if(!refs.has(id))refs.set(id,[]);refs.get(id).push(c.id);}
  // One registration per exact route, even if multiple candidate skills refer
  // to it. The declaration cannot authenticate the publisher, feed or rights.
  const routeView=id=>{const r=byRoute.get(id),users=refs.get(id);return {id,upstreamGroup:r.upstreamGroup,access:r.access,
    market:r.market??null,dataClass:r.dataClass??null,adapter:r.adapter??null,candidateIds:[...users],sharedAcrossCandidates:users.length>1,
    upstreamResolved:!r.upstreamGroup.startsWith('multi:'),exactRouteAuthorization:'not-verified',feeVerified:false,actualCallVerified:false,productionEnableAllowed:false,canTrade:false};};
  const routeReview=[...refs.keys()].sort().map(routeView);
  const sourceRouteReview={scope:'static-exact-route-reuse-only',candidateRouteReferences:[...refs.values()].reduce((n,x)=>n+x.length,0),uniqueReferencedRoutes:routeReview.length,
    sharedRoutes:routeReview.filter(x=>x.sharedAcrossCandidates).length,declaredPublisherGroups:new Set(routeReview.filter(x=>x.upstreamResolved).map(x=>x.upstreamGroup)).size,
    independentPublishersVerified:0,authorizationVerifiedCount:0,feeVerifiedCount:0,actualCallsVerified:0,routes:routeReview,externalDispatchAllowed:false};
  const groups = Object.fromEntries(Object.entries(config.groups).map(([id, g]) => [id, {
    scriptDeclarations: g.scripts.map(name => ({ name, present: Object.hasOwn(scripts, name) && typeof scripts[name] === 'string' })),
    sourceFiles: g.files.map(name => ({ name, present: present(name) })),
    runtimeVerified: false,
  }]));
  const candidates = config.candidates.map(c => ({
    ...c,
    status: c.policy === 'reference' ? 'REFERENCE_ONLY' : c.policy === 'source-pending' ? 'LICENSE_OR_ACCESS_PENDING' : 'REUSE_OR_LOCAL_REVIEW_PENDING',
    sourceRoutes: c.routeIds.map(routeView),
    localReferenceEvidence: localReferenceReviewView(c,readBlob),
    localWorkflowEvidence: localWorkflowReviewView(c,readBlob),
    exactRouteReview:{status:c.routeIds.length?'registered-routes-rights-pending':'no-exact-route-declared',
      marketCoverageVerified:false,sourceAvailabilityVerified:false,localWorkflowReviewOnly:c.policy==='local-workflow',
      uniqueRouteCount:c.routeIds.length,sharedRouteCount:c.routeIds.filter(id=>refs.get(id).length>1).length,
      declaredDataClasses:[...new Set(c.routeIds.map(id=>byRoute.get(id).dataClass).filter(x=>typeof x==='string'))].sort(),
      independentlyAuthenticatedPublishers:0,actualDispatchAllowed:false},
    externalProposalDecision: assessExternalProposal(c),
    paidComponentsExcluded: true,
    externalInstallAllowed: false,
    externalCallAllowed: false,
    productionEnableAllowed: false,
    externalCostVerified: false,
    upstreamReferenceObserved: pinnedObservation(c),
    upstreamLicenseFileObserved: pinnedObservation(c) && c.publicUpstreamObservation.licenseEvidence !== null,
    upstreamVersionVerified: false,
    modelWeightsVerified: false,
    dataEntitlementVerified: false,
    dependencyChainVerified: false,
    runtimeVerified: false,
  }));
  return { ok: true, mode, profile: 'zero-cost', scope: 'offline-inventory-not-runtime-or-license-verification', candidateCount: candidates.length, aliasCount: aliases.size, reuseGroupCount: Object.keys(groups).length, pinnedReferenceCount: candidates.filter(c => c.upstreamReferenceObserved).length, observedLicenseFileCount: candidates.filter(c => c.upstreamLicenseFileObserved).length, resourceReferenceCount: candidates.reduce((n,c) => n + (c.resourceIndex?.length ?? 0),0), referenceReviewRecordedCount: candidates.filter(c=>c.localReferenceEvidence.status!=='not-recorded').length, referenceReviewFileMatchCount: candidates.filter(c=>c.localReferenceEvidence.status==='reference-files-match').length, localWorkflowReviewRecordedCount: candidates.filter(c=>c.localWorkflowEvidence.status!=='not-recorded').length, localWorkflowReviewFileMatchCount: candidates.filter(c=>c.localWorkflowEvidence.status==='workflow-files-match').length, maxNewExternalFeeCny: 0, sourceRouteReview, plannedInstalls: [], plannedExternalCalls: [], plannedEnables: [], next: 'Review existing code and exact-route entitlement with data:sources:readiness; a separate approved security/cost gate is required before any installation or enablement.', groups, candidates };
}
function run(argv = process.argv.slice(2)) {
  if (argv.length > 1 || !MODES.has(argv[0] ?? 'status')) throw Error('Usage: skills-manager.js [status|plan|verify|all] (read-only; all is preview only)');
  const root = path.resolve(__dirname, '..');
  const config = require('../config/intelligence-skills.json');
  const { registeredSourceRows } = require('../src/core/data-source-lineage');
  const scripts = require('../package.json').scripts;
  const hasFile = name => {
    try { return fs.lstatSync(path.join(root, name)).isFile(); } catch { return false; }
  };
  return inventoryReport(config, registeredSourceRows(), scripts, hasFile, argv[0] ?? 'status', name=>readReferenceBlob(root,name));
}
if (require.main === module) {
  try { process.stdout.write(JSON.stringify(run(), null, 2) + '\n'); }
  catch { console.error('Skill inventory check rejected; no external action performed.'); process.exitCode = 2; }
}
module.exports = { validateInventory, inventoryReport, assertInventoryData, validateLocalReferenceReview, localReferenceReviewView, validateLocalWorkflowReview, localWorkflowReviewView, readReferenceBlob, run };
