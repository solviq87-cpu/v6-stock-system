'use strict';

// Local integrity is deliberately separate from release approval. A hash
// manifest detects changed bytes; it is not a signature or a CI attestation.
const fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const {spawnSync} = require('node:child_process');
const {Worker,isMainThread,parentPort,workerData} = require('node:worker_threads');
const workerBudget=require('../server/worker-admission-budget');
const SHA = /^[a-f0-9]{40}$/, HASH = /^[a-f0-9]{64}$/;
const hash = bytes => crypto.createHash('sha256').update(bytes).digest('hex');
const mutableSeeds = new Set(['themeMap.json', 'external_data.json', 'pushgov.json', 'changes_state.json']);
const safeRelative = name => typeof name === 'string' && name.length < 500 && !/[\\\x00-\x1f:]/.test(name) &&
  !name.startsWith('/') && name.split('/').every(part => part && part !== '.' && part !== '..');

function regularBytes(file, limit = 8 * 1024 * 1024) {
  let current = path.parse(path.resolve(file)).root;
  for (const part of path.resolve(file).slice(current.length).split(path.sep)) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) throw Error('release-symlink');
  }
  const fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  try {
    const before = fs.fstatSync(fd);
    if (!before.isFile() || before.nlink !== 1 || before.size > limit) throw Error('release-unsafe-file');
    // Read only the admitted byte count plus one, even if the file grows
    // while being read. Revalidate the opened descriptor and named file.
    const data=Buffer.alloc(before.size+1);let n=0,read;
    while(n<data.length&&(read=fs.readSync(fd,data,n,data.length-n,n))>0)n+=read;
    const after=fs.fstatSync(fd),named=fs.lstatSync(file);
    const same=s=>s.isFile()&&s.nlink===1&&['dev','ino','mode','size','mtimeMs','ctimeMs'].every(k=>before[k]===s[k]);
    if(n!==before.size||!same(after)||!same(named))throw Error('release-file-changed');
    return data.subarray(0,n);
  } finally { fs.closeSync(fd); }
}

function sourceVersions(appRoot) {
  const text = file => { try { return regularBytes(path.join(appRoot, file), 4 * 1024 * 1024).toString('utf8'); } catch { return ''; } };
  const server = text('server.js'), sw = text('public/sw.js');
  const entryMatch = /if\s*\(fayoEntries\.has\(p\)\)\s*p\s*=\s*['"](\/nova\/(?:index|tianshu)\.html)['"]/.exec(server);
  const page = text('public' + (entryMatch?.[1] || '/nova/index.html'));
  const appVersion = /\bconst\s+APP_VER\s*=\s*['"]([A-Za-z0-9._-]+)['"]/.exec(server)?.[1] || null;
  const frontendVersion = /<meta\s+name=["']application-version["']\s+content=["']([A-Za-z0-9._-]+)["']/.exec(page)?.[1] || null;
  const frontendRevision = /<meta\s+name=["']frontend-revision["']\s+content=["']([A-Za-z0-9._-]+)["']/.exec(page)?.[1] || null;
  const serviceWorkerVersion = /\bconst\s+APP_VER\s*=\s*['"]([A-Za-z0-9._-]+)['"]/.exec(sw)?.[1] || null;
  const sharedEntry = !!entryMatch;
  return {appVersion, frontendVersion, frontendRevision, serviceWorkerVersion,
    desktopAndMobileShareEntry: sharedEntry,
    compatible: !!(appVersion && frontendRevision && appVersion === frontendVersion && appVersion === serviceWorkerVersion && sharedEntry),
    browserCacheObserved: false, browserPermissionsObserved: false};
}

function sbomSummary(manifest, appRoot) {
  const bom = manifest?.sbom, locked = manifest?.provenance?.dependencyLockSha256;
  if (!bom || bom.bomFormat !== 'CycloneDX' || bom.specVersion !== '1.5' || !Array.isArray(bom.components))
    return {status: 'missing', componentCount: null, lockMatches: null, installedDependenciesVerified: false};
  let lockMatches = false, dependencyVersions = {status:'unavailable',checked:0,missingOptional:0,mismatches:0};
  try {
    const lockBytes=regularBytes(path.join(appRoot, 'package-lock.json'));
    lockMatches = HASH.test(locked || '') && hash(lockBytes) === locked;
    if(lockMatches){
      const lock=JSON.parse(lockBytes),entries=Object.entries(lock.packages||{}).filter(([name])=>name),known=new Set(entries.map(([name])=>name));
      dependencyVersions={status:'matched',checked:0,missingOptional:0,mismatches:0};
      for(const [name,item]of entries){
        if(!safeRelative(name)||!name.startsWith('node_modules/')){dependencyVersions.mismatches++;continue;}
        try{const installed=JSON.parse(regularBytes(path.join(appRoot,name,'package.json'),512*1024));
          if(installed.version!==item.version)dependencyVersions.mismatches++;else dependencyVersions.checked++;
        }catch(error){if(error.code==='ENOENT'&&(item.optional||item.dev))dependencyVersions.missingOptional++;else dependencyVersions.mismatches++;}
      }
      const modules=path.join(appRoot,'node_modules');
      if(fs.existsSync(modules))for(const item of fs.readdirSync(modules,{withFileTypes:true})){
        if(item.name.startsWith('.'))continue;
        if(item.name.startsWith('@')&&item.isDirectory())for(const child of fs.readdirSync(path.join(modules,item.name)))
          {if(!known.has('node_modules/'+item.name+'/'+child))dependencyVersions.mismatches++;}
        else if(!known.has('node_modules/'+item.name))dependencyVersions.mismatches++;
      }
      if(dependencyVersions.mismatches)dependencyVersions.status='mismatch';
    }
  } catch {}
  return {status: lockMatches ? 'lock-inventory-verified' : 'lock-mismatch', componentCount: bom.components.length,
    lockMatches, installedDependenciesVerified: false,
    scope: 'declared-lockfile-components',dependencyVersions,optionalPythonEnvironmentVerified: false};
}

function unexpectedExecutables(appRoot,names){
  let visited=0;
  const executable=/\.(?:js|mjs|cjs|html|css|wasm|node|py|sh|ps1)$/i;
  function walk(dir,prefix){
    if(!fs.existsSync(dir))return false;
    const directory=fs.lstatSync(dir);
    if(directory.isSymbolicLink())throw Error('release-symlink');
    if(!directory.isDirectory())throw Error('release-unsafe-source-directory');
    for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
      if(++visited>30000)throw Error('release-source-scan-limit');
      const relative=prefix+'/'+entry.name,full=path.join(dir,entry.name);
      if(entry.isSymbolicLink())throw Error('release-symlink');
      if(entry.isDirectory()){if(walk(full,relative))return true;}
      // Versioned JSON in config/ can change source and strategy behavior.
      // Private root config.json remains outside this static-source scan.
      else if((executable.test(relative)||((prefix==='config'||prefix.startsWith('config/'))&&/\.json$/i.test(entry.name)))&&!names.has(relative))return true;
    }
    return false;
  }
  // Original bundle includes top-level modules and config/ executable
  // sources. Exclude neither from exact installed-file inventory checks.
  for(const entry of fs.readdirSync(appRoot,{withFileTypes:true})){
    if(++visited>30000)throw Error('release-source-scan-limit');
    if(!executable.test(entry.name))continue;
    if(entry.isSymbolicLink())throw Error('release-symlink');
    if(!entry.isFile()||!names.has(entry.name))return true;
  }
  return ['src','public','scripts','strategies','tools','third_party','config'].some(dir=>walk(path.join(appRoot,dir),dir));
}

function captureRunningRelease({appRoot = path.resolve(__dirname, '../..'),appVersion}={}) {
  const captured={schemaVersion:1,capturedAt:Date.now(),processId:process.pid,
    appVersion:typeof appVersion==='string'&&/^[A-Za-z0-9._-]{1,100}$/.test(appVersion)?appVersion:null,
    sourceSha:null,serverSha256:null,manifestSha256:null,status:'unbound-source',signatureVerified:false};
  if(typeof appRoot!=='string'||!path.isAbsolute(appRoot))return Object.freeze(captured);
  try {
    captured.serverSha256=hash(regularBytes(path.join(appRoot,'server.js'),4*1024*1024));
    if(path.basename(appRoot)==='app'){
      const parent=path.dirname(appRoot),raw=regularBytes(path.join(parent,'source-manifest.json')),
        manifest=JSON.parse(raw),installation=JSON.parse(regularBytes(path.join(parent,'installation.json'),16384));
      const source=manifest.files?.find(f=>f.path==='server.js');
      if(installation.schemaVersion===1&&installation.ready===true&&SHA.test(installation.sourceSha||'')&&
        installation.sourceSha===manifest.sourceSha&&installation.manifestHash===hash(raw)&&source?.sha256===captured.serverSha256){
        captured.sourceSha=manifest.sourceSha;captured.manifestSha256=hash(raw);captured.status='captured-installed-source';
      }
    }
  } catch {captured.status='unreadable-source';}
  return Object.freeze(captured);
}

function inspectReleaseProvenance({appRoot = path.resolve(__dirname, '../..'), now = Date.now(),running=null} = {}) {
  const checkedAt = Number.isSafeInteger(now)&&now>0&&now<=8e15 ? new Date(now).toISOString() : null;
  const safeRoot = typeof appRoot === 'string' && path.isAbsolute(appRoot);
  const versions = safeRoot ? sourceVersions(appRoot) : {compatible:false};
  const base = {schemaVersion: 1, task: 77, checkedAt, sourceSha: null, status: 'unverified', verifiedInstalled: false,
    versions, signatureVerified: false, ciVerified: false, businessRecordsRestored: false,
    rollbackPolicy: 'preserve-current-business-records-and-revert-program-only'};
  if (!safeRoot) return {...base, reason: 'release-absolute-root-required'};
  if(!checkedAt)return {...base,reason:'release-clock-unverified'};
  const installRoot = path.dirname(appRoot);
  const manifestFile = path.join(installRoot, 'source-manifest.json'), installFile = path.join(installRoot, 'installation.json');
  if (path.basename(appRoot) === 'app' && (fs.existsSync(manifestFile) || fs.existsSync(installFile))) {
    try {
      const raw = regularBytes(manifestFile), manifest = JSON.parse(raw), installation = JSON.parse(regularBytes(installFile, 16384));
      if (installation?.schemaVersion !== 1 || installation.ready !== true || !SHA.test(installation.sourceSha || '') ||
          installation.sourceSha !== manifest.sourceSha || installation.manifestHash !== hash(raw) || manifest.schemaVersion !== 1 ||
          !Array.isArray(manifest.files) || !manifest.files.length || manifest.files.length > 20000) throw Error('release-manifest-invalid');
      const names = new Set(); let checkedFiles = 0;
      for (const item of manifest.files) {
        if (!safeRelative(item?.path) || !HASH.test(item.sha256 || '') || names.has(item.path)) throw Error('release-manifest-invalid');
        names.add(item.path);
        if (mutableSeeds.has(item.path)) continue;
        if (hash(regularBytes(path.join(appRoot, item.path), 64 * 1024 * 1024)) !== item.sha256) throw Error('release-code-mismatch');
        checkedFiles++;
      }
      for (const required of ['server.js', 'package.json', 'package-lock.json', 'public/nova/index.html', 'public/sw.js'])
        if (!names.has(required)) throw Error('release-required-source-missing');
      if(unexpectedExecutables(appRoot,names))throw Error('release-unmanifested-executable');
      const sbom = sbomSummary(manifest, appRoot), provenance = manifest.provenance;
      const provenanceMatches = provenance?.schemaVersion === 1 && provenance.sourceSha === manifest.sourceSha &&
        HASH.test(provenance.builderSha256 || '') && SHA.test(provenance.sourceTree || '');
      const runningMatches=running?.schemaVersion===1&&running.status==='captured-installed-source'&&running.processId===process.pid&&
        Number.isSafeInteger(running.capturedAt)&&running.capturedAt<=now&&running.sourceSha===manifest.sourceSha&&
        running.appVersion===versions.appVersion&&running.serverSha256===manifest.files.find(f=>f.path==='server.js')?.sha256&&
        running.manifestSha256===hash(raw);
      const verifiedInstalled = versions.compatible && sbom.lockMatches === true && provenanceMatches && sbom.dependencyVersions?.status==='matched'&&runningMatches;
      return {...base, sourceSha: manifest.sourceSha, status: verifiedInstalled ? 'verified-local-manifest' : 'incomplete-release-evidence',
        verifiedInstalled, manifestSha256: hash(raw), checkedFiles, sbom,runningMatches,
        running:{appVersion:running?.appVersion||null,sourceSha:SHA.test(running?.sourceSha||'')?running.sourceSha:null,
          capturedAt:Number.isSafeInteger(running?.capturedAt)?running.capturedAt:null,
          manifestSha256:HASH.test(running?.manifestSha256||'')?running.manifestSha256:null},
        sourceCommittedAt: provenance?.sourceCommittedAt || null,
        buildTime: null, buildTimeBasis: 'external-build-receipt',
        reason: verifiedInstalled ? null : !versions.compatible ? 'release-version-mismatch' : !runningMatches ? 'running-source-binding-mismatch-or-missing' : 'release-inventory-or-provenance-missing',
        approval: 'CI-and-release-approval-require-external-receipts'};
    } catch (error) {
      return {...base, status: 'integrity-failed', reason: /^release-/.test(error.message) ? error.message : 'release-evidence-unreadable'};
    }
  }
  // Development checkouts remain useful evidence but never count as deployed
  // and verified installations for the long-running acceptance counter.
  const command = args => spawnSync('git', ['-C', appRoot, ...args], {encoding: 'utf8', timeout: 3000,
    maxBuffer: 64 * 1024, env: {PATH: process.env.PATH, LANG: 'C.UTF-8', GIT_TERMINAL_PROMPT: '0'}});
  try {
    const head = command(['rev-parse', '--verify', 'HEAD']), status = command(['status', '--porcelain', '--untracked-files=normal']);
    const sha = head.stdout?.trim();
    if (head.status === 0 && status.status === 0 && SHA.test(sha)) return {...base, sourceSha: sha,
      status: status.stdout ? 'development-modified' : 'development-source-only',
      reason: 'installed-release-receipt-required', sbom: {status: 'not-built', installedDependenciesVerified: false}};
  } catch {}
  return {...base, reason: 'installed-release-receipt-required'};
}

function inspectReleaseProvenanceAsync({appRoot = path.resolve(__dirname, '../..'), now = Date.now(),running=null} = {}) {
  return new Promise(resolve => {
    const lease=workerBudget.tryAcquire('release-provenance');
    let worker, timer, done = false;
    const finish = async value => { if(done)return;done=true;clearTimeout(timer);if(lease)await lease.stop();resolve(value); };
    const unavailable = () => finish({schemaVersion:1,task:77,status:'verification-unavailable',verifiedInstalled:false,sourceSha:null,
      checkedAt:Number.isSafeInteger(now)&&now>0&&now<=8e15?new Date(now).toISOString():null,signatureVerified:false,ciVerified:false,reason:'release-worker-unavailable-or-deadline'});
    if(!lease){void unavailable();return;}
    try {
      const options=lease.options({job:'inspect-release-provenance',appRoot,now,running});
      worker = lease.watch(new Worker(__filename,{...options,resourceLimits:{...options.resourceLimits,maxYoungGenerationSizeMb:16,stackSizeMb:4}}));
      timer=setTimeout(unavailable,8000);timer.unref();
      worker.once('message',finish);worker.once('error',unavailable);worker.once('exit',()=>{if(!done)unavailable();});
    } catch { unavailable(); }
  });
}
if(!isMainThread&&workerData?.job==='inspect-release-provenance')parentPort.postMessage(inspectReleaseProvenance(workerData));

// Capture only the declared source and contract files at process startup. This
// is deliberately independent of current git HEAD and of private user config.
// Business parameters below come from the rules actually frozen in a signal.
const VERSION_CONTRACT_FILES=Object.freeze(['src/core/quote-observation-view.js','src/core/probability-contract.js','config/data-source-registry-2026.json']);
const jsonHash=value=>hash(JSON.stringify(value));
function freezeIdentity(value){if(value&&typeof value==='object'){for(const child of Object.values(value))freezeIdentity(child);Object.freeze(value);}return value;}
function captureSignalVersionContext({appRoot=path.resolve(__dirname,'../..'),running=null,sourceManifest=null}={}){
 const validRoot=typeof appRoot==='string'&&path.isAbsolute(appRoot);
 const declared=sourceManifest?.status==='complete'&&HASH.test(sourceManifest.fingerprint||'')&&Array.isArray(sourceManifest.files)&&sourceManifest.files.length>0&&sourceManifest.files.length<=128&&sourceManifest.files.every(f=>safeRelative(f?.path)&&f.status==='known'&&HASH.test(f.sha256||''))&&
  jsonHash({schemaVersion:1,status:'complete',files:sourceManifest.files})===sourceManifest.fingerprint&&sourceManifest.files.find(f=>f.path==='server.js')?.sha256===running?.serverSha256;
 const contracts=VERSION_CONTRACT_FILES.map(name=>{try{if(!validRoot)throw Error('root');return {path:name,status:'captured-file',sha256:hash(regularBytes(path.join(appRoot,name),1024*1024))};}catch{return {path:name,status:'unknown',sha256:null};}});
 const source={basis:'original-process-start-source-inventory',appVersion:typeof running?.appVersion==='string'?running.appVersion:null,
  processId:running?.processId===process.pid?process.pid:null,capturedAt:Number.isSafeInteger(running?.capturedAt)?running.capturedAt:null,
  serverSha256:HASH.test(running?.serverSha256||'')?running.serverSha256:null,
  sourceSha:running?.status==='captured-installed-source'&&running.processId===process.pid&&SHA.test(running.sourceSha||'')?running.sourceSha:null,
  declaredSourceFingerprint:declared?sourceManifest.fingerprint:null,
  declaredFiles:declared?sourceManifest.files.map(f=>({path:f.path,sha256:f.sha256})):[]};
 const value={schemaVersion:1,scope:'signal-version-context',source,contracts,signatureVerified:false,ciVerified:false,providerEntitlementVerified:false,canTrade:false};
 return freezeIdentity({...value,fingerprint:jsonHash(value)});
}
function businessRuleIdentity(input){
 // Only already archived business thresholds and producer names. Credentials,
 // accounts, complete user config objects and mutable model databases are absent.
 return {strategyVersion:input.strategyVersion,conditions:(input.conditions||[]).map(c=>({id:c.id,threshold:c.threshold,operator:c.operator,source:c.source})),
  conditionScope:input.conditionCoverage?.scope||'unknown',producers:input.conditionCoverage?.producers||[]};
}
function validVersionContext(context){
 if(!context||context.schemaVersion!==1||context.scope!=='signal-version-context'||!HASH.test(context.fingerprint||'')||
  context.canTrade!==false||context.signatureVerified!==false||context.ciVerified!==false||context.providerEntitlementVerified!==false||
  !Array.isArray(context.contracts)||context.contracts.length!==VERSION_CONTRACT_FILES.length||!context.source)return false;
 const {fingerprint,...payload}=context;
 const source=context.source;
 const sourceValid=(source.declaredSourceFingerprint===null&&Array.isArray(source.declaredFiles)&&source.declaredFiles.length===0)||
  HASH.test(source.declaredSourceFingerprint||'')&&Array.isArray(source.declaredFiles)&&source.declaredFiles.length>0&&source.declaredFiles.length<=128&&
  source.declaredFiles.every(f=>safeRelative(f?.path)&&HASH.test(f.sha256||''))&&new Set(source.declaredFiles.map(f=>f.path)).size===source.declaredFiles.length&&
  jsonHash({schemaVersion:1,status:'complete',files:source.declaredFiles.map(f=>({path:f.path,status:'known',sha256:f.sha256}))})===source.declaredSourceFingerprint;
 return sourceValid&&jsonHash(payload)===fingerprint&&context.contracts.every((c,i)=>c?.path===VERSION_CONTRACT_FILES[i]&&
   (c.status==='captured-file'&&HASH.test(c.sha256||'')||c.status==='unknown'&&c.sha256===null));
}
function bindSignalVersionIdentity({context,input,strategyConfigHash=null,learnedModelIdentity=null}={}){
 if(!validVersionContext(context)||!input||input.schemaVersion!==2)throw Error('signal-version-context-unavailable');
 if(!Number.isSafeInteger(context.source.capturedAt)||context.source.capturedAt<=0||context.source.capturedAt>(input.capturedAt||input.triggerAt))throw Error('signal-version-context-clock-unavailable');
 const declared=context.source.declaredSourceFingerprint;
 if(declared!==null&&declared!==input.strategyDependencies?.fingerprint)throw Error('signal-source-version-mismatch');
 const probabilityContract=require('./probability-contract'),eventTarget=probabilityContract.targetFor(input.type,input.model?.target);
 const expectedModelTarget=eventTarget===input.model?.target?probabilityContract.shapeTarget(eventTarget):null;
 const knownModel=learnedModelIdentity?.status==='used'&&learnedModelIdentity.source==='learnall-predictML'&&
  HASH.test(learnedModelIdentity.modelFingerprint||'')&&HASH.test(learnedModelIdentity.inputFingerprint||'')&&
  jsonHash(input.inputs?.bars)===learnedModelIdentity.inputFingerprint&&
  learnedModelIdentity.code===input.code&&expectedModelTarget!==null&&learnedModelIdentity.target===expectedModelTarget&&
  Number.isSafeInteger(learnedModelIdentity.evaluatedAt)&&learnedModelIdentity.evaluatedAt>0&&learnedModelIdentity.evaluatedAt<=(input.capturedAt||input.triggerAt);
 const learned=knownModel?{source:'learnall-predictML',status:'used',modelFingerprint:learnedModelIdentity.modelFingerprint,
   inputFingerprint:learnedModelIdentity.inputFingerprint,code:learnedModelIdentity.code,target:learnedModelIdentity.target,evaluatedAt:learnedModelIdentity.evaluatedAt}:
  {source:'learnall-predictML',status:learnedModelIdentity?.status==='not-used'?'not-used':'unknown',modelFingerprint:null,inputFingerprint:null};
 const rules=businessRuleIdentity(input),configHash=HASH.test(strategyConfigHash||'')?strategyConfigHash:null;
 const value={schemaVersion:1,scope:'original-signal-version-binding',
  signal:{code:input.code,type:input.type,triggerAt:input.triggerAt,strategyVersion:input.strategyVersion},context,
  configuration:{scope:'frozen-applied-business-rules',rulesFingerprint:jsonHash(rules),ruleCount:rules.conditions.length,
   strategyConfigHash:configHash,status:rules.conditions.length||configHash?'captured-business-parameters':'unknown'},
  model:{evaluatorVersion:input.strategyVersion,evaluatorSourceFingerprint:declared,learned,
   primaryArtifactFingerprint:null,primaryArtifactStatus:'unknown',calibrationCertified:false},
  dataContract:{scope:'original-quote-and-inputs-with-startup-contract-files',contractFingerprint:jsonHash(context.contracts),
   originalInputsFingerprint:jsonHash({quote:input.quote,inputs:input.inputs}),providerEntitlementVerified:false},
  status:'bound-with-explicit-unknowns',signatureVerified:false,ciVerified:false,canTrade:false};
 return freezeIdentity({...value,fingerprint:jsonHash(value)});
}
function validateSignalVersionIdentity(value,input){
 try{
  if(!value||Buffer.byteLength(JSON.stringify(value))>64*1024||!HASH.test(value.fingerprint||''))return false;
  const rebuilt=bindSignalVersionIdentity({context:value.context,input,strategyConfigHash:value.configuration?.strategyConfigHash,learnedModelIdentity:value.model?.learned});
  return rebuilt.fingerprint===value.fingerprint&&jsonHash(Object.fromEntries(Object.entries(value).filter(([k])=>k!=='fingerprint')))===value.fingerprint;
 }catch{return false;}
}
module.exports = {captureRunningRelease,inspectReleaseProvenance, inspectReleaseProvenanceAsync, sourceVersions,
 captureSignalVersionContext,bindSignalVersionIdentity,validateSignalVersionIdentity};
