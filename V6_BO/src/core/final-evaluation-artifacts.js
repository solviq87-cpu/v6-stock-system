'use strict';
// DTL 80.j server-side artifact verification. The allowlist below is fixed in
// source: callers cannot register new artifacts by self-reporting a
// {path,sha256,scope} reference. Every allowlisted file is actually read,
// its SHA-256 recomputed and compared with the pinned value, and the
// ablation summary is extracted from the parsed content. A supplied
// reference that is not allowlisted, or whose sha256/scope disagrees with
// the allowlist, is rejected and the whole 80.j projection stays unknown.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const REPO_ROOT=path.resolve(__dirname,'../../..');
const ALLOWLIST=[
  {id:'ablation500',scope:'single-security-500-bars-ablation-archive',
   path:'V6_BO/docs/validation/digital-twin-20261211/ablation500-20261212.json',
   sha256:'6a86d5eb1611849366bcf48494462b2f211b4dccb3823a9f2aca2666198efce8',
   summarize:d=>({bars:d.bars??null,securities:d.securities??null,from:d.from??null,to:d.to??null,
     summaryCount:Array.isArray(d.summaries)?d.summaries.length:null,
     variantIds:Array.isArray(d.summaries)?d.summaries.map(s=>s&&s.id).filter(Boolean):[],
     causalGainVerified:d.causalGainVerified===true,pointInTimeCertified:d.pointInTimeCertified===true})},
  {id:'ablation500-independent',scope:'single-security-500-bars-ablation-independent-verification',
   path:'V6_BO/docs/validation/digital-twin-20261211/ablation500-20261212-independent.json',
   sha256:'3e23badddf57afd9d4695c00367d42a0397a3cc9d818464a50f6d3b8a38ddfec',
   summarize:d=>({predicateRows:d.predicateRows??null,groups:d.groups??null,
     comparisons:d.comparisons??null,differences:d.differences??null})},
  {id:'native-subcondition-ablation-baseline',scope:'single-security-120-bars-subcondition-ablation-archive',
   path:'V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation-baseline-result.json',
   sha256:'40b50ae407bcd6b9b371528b0587862f132f128a738ad44bc0a7bd32c8d2c22a',
   summarize:d=>({methodId:(d.actual&&d.actual.methodId)||null,
     bars:(d.actual&&d.actual.input&&d.actual.input.bars)??null,
     securities:(d.actual&&d.actual.input&&d.actual.input.securities)??null,
     from:(d.actual&&d.actual.input&&d.actual.input.from)??null,
     through:(d.actual&&d.actual.input&&d.actual.input.through)??null})},
  {id:'native-subcondition-ablation-independent',scope:'single-security-120-bars-subcondition-ablation-independent-verification',
   path:'V6_BO/docs/validation/digital-twin-20261211/native-subcondition-ablation-baseline-independent.json',
   sha256:'a2a79602d4500c701f827600e9477e05a691fc3119bc5f089de39aab2e6f8971',
   summarize:d=>({state:d.state??null,variantStateComparisons:d.variantStateComparisons??null,
     descriptiveGroupsCompared:d.descriptiveGroupsCompared??null,
     differences:Array.isArray(d.differences)?d.differences.length:null})},
];
const DATA_KINDS=['49.a行情','49.b资金','49.c板块','49.d新闻','49.e基本面','49.f技术形态','49.g历史经验']
  .map(kind=>({kind,independentContribution:'unknown-not-proved'}));
function verifyArtifact(entry,rootDir){
  const abs=path.join(rootDir,entry.path);
  let stat;try{stat=fs.statSync(abs);}catch{return{...entry,verified:false,reason:'artifact-file-missing'};}
  let out;
  try{
    const bytes=require('./bounded-evidence-json').readBoundedEvidenceBytes(abs,{maxBytes:8*1024*1024}).raw;
    const sha256=crypto.createHash('sha256').update(bytes).digest('hex');
    if(sha256!==entry.sha256)out={...entry,verified:false,reason:'artifact-sha256-mismatch',actualSha256:sha256};
    else out={...entry,verified:true,bytes:bytes.length,summary:entry.summarize(JSON.parse(bytes.toString('utf8')))};
  }catch(e){out={...entry,verified:false,reason:'artifact-unreadable-or-invalid-json'};}
  return out;
}
function loadDataFactorIncrement80j(suppliedRefs,{rootDir=REPO_ROOT}={}){
  const rejected=[];
  if(suppliedRefs!==undefined){
    if(!Array.isArray(suppliedRefs))rejected.push({reason:'artifact-references-not-array'});
    else if(suppliedRefs.length>32)rejected.push({reason:'artifact-references-over-budget'});
    else for(const ref of suppliedRefs.slice(0,32)){
      if(!ref||typeof ref!=='object'||Array.isArray(ref)){rejected.push({reason:'artifact-reference-not-object'});continue;}
      const entry=ALLOWLIST.find(a=>a.path===ref.path);
      if(!entry){rejected.push({path:typeof ref.path==='string'?ref.path:null,reason:'artifact-not-allowlisted'});continue;}
      if(ref.sha256!==entry.sha256){rejected.push({path:entry.path,reason:'artifact-sha256-mismatch'});continue;}
      if(ref.scope!==entry.scope){rejected.push({path:entry.path,reason:'artifact-scope-mismatch'});continue;}
    }
  }
  const artifacts=ALLOWLIST.map(e=>verifyArtifact(e,rootDir))
    .map(({summarize,...rest})=>rest);
  const verified=artifacts.filter(a=>a.verified);
  const formed=!rejected.length&&verified.length===ALLOWLIST.length;
  return {status:formed?'formed-with-gaps':'unknown',
    reason:rejected.length?'artifact-reference-rejected'
      :formed?'allowlisted-artifacts-read-and-sha256-verified-independent-contribution-not-proved'
      :'allowlisted-artifact-missing-or-sha256-mismatch',
    artifacts,rejectedRefs:rejected,dataKinds:DATA_KINDS,
    ablationSummary:formed?Object.fromEntries(verified.map(a=>[a.id,a.summary])):null,
    contributionVerified:false,independentContribution:'unknown-not-proved',
    nextAction:'supply-paired-originals-and-qs-design'};
}
module.exports={loadDataFactorIncrement80j,FINAL_EVALUATION_ARTIFACT_ALLOWLIST:ALLOWLIST.map(({summarize,...r})=>r)};
