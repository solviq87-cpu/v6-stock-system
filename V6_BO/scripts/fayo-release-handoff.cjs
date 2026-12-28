'use strict';
// Release review, not release approval. No production paths, credentials,
// runtime environment values, deployments, writes or network probes.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),{execFileSync}=require('node:child_process');
const ROOT=path.resolve(__dirname,'../..');
const SHA=/^[a-f0-9]{40}$/,HASH=/^[a-f0-9]{64}$/;
const digest=b=>crypto.createHash('sha256').update(b).digest('hex');
const fixed=['V6_BO/server.js','V6_BO/public/nova/index.html','V6_BO/public/sw.js','V6_BO/public/nova/app.js','V6_BO/public/nova/client.js','V6_BO/package.json','V6_BO/package-lock.json','V6_WEB/package.json','V6_WEB/package-lock.json','V6_BO/scripts/build-fayo-static.js','V6_BO/scripts/build-workbuddy-static.js'];
const git=args=>execFileSync('git',['-C',ROOT,...args],{maxBuffer:16*1024*1024,timeout:20000});
function exactFile(commit,relative){
 const resolved=path.resolve(ROOT,relative);
 if(!resolved.startsWith(ROOT+path.sep)||fs.realpathSync(resolved)!==resolved)throw Error('unsafe-source-path');
 const stat=fs.statSync(resolved);if(!stat.isFile()||stat.size>8*1024*1024)throw Error('invalid-source-file');
 const raw=git(['show',commit+':'+relative]);if(!raw.equals(fs.readFileSync(resolved)))throw Error('source-bytes-mismatch');
 return {path:relative,sha256:digest(raw),bytes:raw.length};
}
const sourceRelative=name=>{
 if(name==='../assets/model-library-catalog.json')return 'V6_BO/public/assets/model-library-catalog.json';
 if(typeof name!=='string'||name.length>400||!/^[A-Za-z0-9_.\-/]+$/.test(name)||name.split('/').some(x=>!x||x==='.'||x==='..'))throw Error('invalid-build-source');
 return 'V6_BO/public/nova/'+name;
};
// Supplement the original static review with committed root modules and
// versioned configuration. Never enumerate private runtime files on disk.
function runtimeRootConfigPaths(raw){
 const result=new Set(),privateParts=new Set(['data','durable','node_modules','.git','__pycache__','.kline_cache','.workbuddy','.fayo-owner-recovery']),
 privateNames=new Set(['config.json','access.json','holdings.json','paper.json','pushlog.json','stats.json','changes_state.json','.holdings_ops.json']);
 for(const row of raw.toString('utf8').split('\0').filter(Boolean)){
  const tab=row.indexOf('\t'),name=row.slice(tab+1);
  if(tab<0||!name.startsWith('V6_BO/'))throw Error('invalid-runtime-tree-entry');
  const relative=name.slice(6),parts=relative.split('/'),last=parts[parts.length-1].toLowerCase();
  if(parts.some(p=>!p||p==='.'||p==='..'))throw Error('invalid-runtime-source-entry');
  if(parts.some(p=>privateParts.has(p.toLowerCase())||p.startsWith('.'))||privateNames.has(last))continue;
  const selected=parts.length===1&&/\.js$/i.test(relative)||parts.length>1&&parts[0]==='config'&&/\.json$/i.test(last);
  if(!selected)continue;
  if(!/^[A-Za-z0-9_.\/-]+$/.test(relative)||
    !/^100(?:644|755) blob [a-f0-9]{40}$/.test(row.slice(0,tab))||result.has(name))throw Error('invalid-runtime-source-entry');
  result.add(name);
 }
 return [...result].sort();
}
async function capture(){
 const sourceSha=git(['rev-parse','--verify','HEAD']).toString().trim(),treeSha=git(['rev-parse','HEAD^{tree}']).toString().trim();
 if(!SHA.test(sourceSha)||!SHA.test(treeSha))throw Error('invalid-source-identity');
 const runtimePaths=runtimeRootConfigPaths(git(['ls-tree','-r','-z','--full-tree',sourceSha,'--','V6_BO']));
 // The recovery UI has its own immutable approval, independent of Nova.
 // Check the original test against committed bytes before building the handoff.
 // Keep old receipts comparable without making the old format claim this check.
 const parity='V6_BO/tests/research-cache-version-parity.test.js';
 const recovery=['V6_BO/public/index.html','V6_BO/public/mobile.html','V6_BO/public/assets/app.js',
  parity,'V6_BO/tests/fixtures/ui-homepage-approved-baseline-20261115.json'];
 const files=[...new Set([...fixed,...recovery,...runtimePaths])].map(name=>exactFile(sourceSha,name));
 const env={...process.env};delete env.NODE_TEST_CONTEXT;
 execFileSync(process.execPath,['--test',parity],{cwd:ROOT,env,timeout:30000,stdio:'pipe'});
 const {sourceVersions}=require('../src/core/release-provenance');
 const versions=sourceVersions(path.join(ROOT,'V6_BO'));
 if(!versions.compatible)throw Error('original-version-contract-failed');
 const {buildFayoStatic}=require('./build-fayo-static');
 const {MAX_BYTES}=require('./build-workbuddy-static');
 const built=await buildFayoStatic(),headroom=MAX_BYTES-built.sizeBytes;
 if(built.sizeBytes!==Buffer.byteLength(built.html)||built.artifactSha256!==digest(built.html)||headroom<1024)throw Error('original-build-binding-failed');
 const seen=new Set(),sources=built.sources.map(row=>{
  const relative=sourceRelative(row.file);if(seen.has(relative))throw Error('duplicate-build-source');seen.add(relative);
  const current=exactFile(sourceSha,relative);if(current.sha256!==row.sha256)throw Error('build-source-hash-mismatch');return current;
 }).sort((a,b)=>a.path.localeCompare(b.path));
 if(!seen.has('V6_BO/public/nova/app.js')||!seen.has('V6_BO/public/nova/index.html'))throw Error('build-source-incomplete');
 // Recheck fixed files after build so a mixed checkout is never signed off.
 for(const row of files)if(exactFile(sourceSha,row.path).sha256!==row.sha256)throw Error('source-bytes-changed');
 if(git(['rev-parse','--verify','HEAD']).toString().trim()!==sourceSha)throw Error('source-head-changed');
 return {schemaVersion:1,scope:'exact-committed-source-review',sourceSha,treeSha,versions,
  files,sources,runtimeReviewScope:'tracked-root-js-and-versioned-config-json',artifact:{scope:built.scope,sha256:built.artifactSha256,sizeBytes:built.sizeBytes,maxBytes:MAX_BYTES,
   remainingBytes:headroom,requiredReleaseHeadroomBytes:1024,esbuildVersion:built.esbuildVersion,catalogCount:built.embeddedCatalogCount},
  sourceVerified:true,releaseApproved:false,deployed:false,productionCertified:false,configurationMigrationCertified:false,browserCacheCertified:false,
  limitations:['metadata only; no deployment or runtime state inspected','root modules and versioned config are supplemental; not a complete running module graph or production manifest','build uses original publisher limits','a version label match does not certify loaded browser assets or data compatibility']};
}
function compare(before,after){
 function check(r){
  if(r?.schemaVersion!==1||r.scope!=='exact-committed-source-review'||r.sourceVerified!==true||!SHA.test(r.sourceSha||'')||!SHA.test(r.treeSha||'')||
   !r.versions?.compatible||!Array.isArray(r.files)||!Array.isArray(r.sources)||!r.sources.length||!HASH.test(r.artifact?.sha256||'')||
   !Number.isSafeInteger(r.artifact?.sizeBytes)||!Number.isSafeInteger(r.artifact?.maxBytes)||r.artifact.sizeBytes<=0||
   r.artifact.maxBytes-r.artifact.sizeBytes!==r.artifact.remainingBytes||r.artifact.requiredReleaseHeadroomBytes!==1024||r.artifact.remainingBytes<1024)throw Error('invalid-release-review');
  const map=new Map();
  for(const row of [...r.files,...r.sources]){
   if(typeof row?.path!=='string'||!/^V6_(?:BO|WEB)\/[A-Za-z0-9_.\/-]+$/.test(row.path)||row.path.split('/').some(p=>p==='..'||p==='.'||!p)||
    !HASH.test(row.sha256||'')||!Number.isSafeInteger(row.bytes)||row.bytes<0||
    (map.has(row.path)&&JSON.stringify(map.get(row.path))!==JSON.stringify(row)))throw Error('invalid-source-review');
   map.set(row.path,{path:row.path,sha256:row.sha256,bytes:row.bytes});
  }
  if(fixed.some(name=>!map.has(name)))throw Error('incomplete-fixed-sources');
  return map;
 }
 const a=check(before),b=check(after);
 const changes=[];
 for(const name of [...new Set([...a.keys(),...b.keys()])].sort()){
  const x=a.get(name)||null,y=b.get(name)||null;
  if(x?.sha256!==y?.sha256||x?.bytes!==y?.bytes)changes.push({path:name,kind:!x?'added':!y?'removed':'modified',before:x,after:y});
 }
 const changed=changes.map(x=>x.path);
 const sourceTreeChanged=before.treeSha!==after.treeSha;
 const runtimeReviewScopeComparable=before.runtimeReviewScope==='tracked-root-js-and-versioned-config-json'&&after.runtimeReviewScope===before.runtimeReviewScope;
 const labels=['appVersion','frontendVersion','frontendRevision','serviceWorkerVersion'];
 const changedLabels=labels.filter(k=>before.versions[k]!==after.versions[k]);
 const locksChanged=changed.filter(x=>x.endsWith('package-lock.json'));
 return {schemaVersion:1,scope:'release-review-delta',beforeSha:before.sourceSha,afterSha:after.sourceSha,changes,changedLabels,locksChanged,
  artifactSizeDelta:after.artifact.sizeBytes-before.artifact.sizeBytes,
  artifactHashChanged:before.artifact.sha256!==after.artifact.sha256,remainingBytes:after.artifact.remainingBytes,
  sourceTreeChanged,runtimeReviewScopeComparable,treeChangeOutsideObservedFiles:sourceTreeChanged&&changes.length===0,
  sourceChangedWithoutLabelChange:(sourceTreeChanged||changes.length>0)&&!changedLabels.length,
  reviewRequired:sourceTreeChanged||changes.length>0||before.artifact.sha256!==after.artifact.sha256,
  runtimeCompatibilityCertified:false,rollbackCertified:false,releaseApproved:false,deployed:false};
}
function read(file){
 const st=fs.statSync(file);if(!st.isFile()||st.size>32*1024*1024)throw Error('review-input-invalid');return JSON.parse(fs.readFileSync(file,'utf8'));
}
if(require.main===module){
 const args=process.argv.slice(2);
 Promise.resolve().then(()=>args.length===0?capture():args.length===3&&args[0]==='--compare'?compare(read(args[1]),read(args[2])):Promise.reject(Error('invalid-arguments')))
  .then(r=>console.log(JSON.stringify(r,null,2))).catch(()=>{console.error('release handoff review failed');process.exitCode=1;});
}
module.exports={capture,compare,fixed,runtimeRootConfigPaths};
