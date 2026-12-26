'use strict';
const count=v=>Number.isSafeInteger(v)&&v>=0,hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const statuses=new Set(['selected','rejected','pending']);
function empty(status,conflicts=[]){
 return {kind:'fayo-complete-decision-ledger-v1',status,denominator:null,selected:null,rejected:null,pending:null,
  qualified:null,blockedBeforeRanking:null,entryStatusCounts:null,controlSampleCount:null,identityCoverage:null,
  blockedKindCounts:null,conflicts,scope:'one-entry-per-examined-code-at-decision-time',
  pendingBasis:'decision-time-unassessed-not-later-review'};
}
function validateDecisionLedger(board){
 if(!Array.isArray(board?.decisionEntries))return empty('missing');
 const entries=board.decisionEntries,scan=board.scan||{},conflicts=[],seen=new Set();
 for(const key of ['examined','selected','unassessed','qualified','blockedBeforeRanking'])if(!count(scan[key]))conflicts.push('scan.'+key);
 const entryStatusCounts={selected:0,rejected:0,pending:0},blockedKindCounts={};let qualified=0,identified=0,pendingWithoutIdentity=0;
 for(const row of entries){
  if(!row||typeof row!=='object'||Array.isArray(row)||!/^\d{6}$/.test(row.code||'')||seen.has(row.code)){
   conflicts.push('entry-code-invalid-or-duplicate');continue;
  }
  seen.add(row.code);
  if(!statuses.has(row.status)){conflicts.push('entry-status');continue;}
  entryStatusCounts[row.status]++;
  if(typeof row.qualified!=='boolean')conflicts.push('entry-qualified');else if(row.qualified)qualified++;
  if(row.exclusionKind!=null){
   if(typeof row.exclusionKind!=='string'||!row.exclusionKind)conflicts.push('entry-exclusion-kind');
   else blockedKindCounts[row.exclusionKind]=(blockedKindCounts[row.exclusionKind]||0)+1;
  }
  if(row.status==='pending'){
   pendingWithoutIdentity++;
   if(row.decisionId!==null||row.identityStatus!=='insufficient-evidence')conflicts.push('pending-identity');
  }else if(!hash(row.decisionId)||row.identityStatus!=='stable')conflicts.push('decided-identity');
  else identified++;
 }
 const controls=Array.isArray(board.reviewControls)?board.reviewControls:board.controls;
 if(!Array.isArray(controls))conflicts.push('control-samples');
 const declared=board.blockedKindCounts;
 if(!declared||typeof declared!=='object'||Array.isArray(declared))conflicts.push('blocked-kind-counts');
 else{
  for(const key of new Set([...Object.keys(declared),...Object.keys(blockedKindCounts)])){
   if(!count(declared[key])||declared[key]!==blockedKindCounts[key])conflicts.push('blocked-kind:'+key);
  }
 }
 if(entries.length!==scan.examined)conflicts.push('examined-entries');
 if(scan.selected!==entryStatusCounts.selected)conflicts.push('selected-entries');
 if(scan.unassessed!==entryStatusCounts.pending)conflicts.push('pending-entries');
 if(scan.qualified!==qualified)conflicts.push('qualified-entries');
 if(scan.blockedBeforeRanking!==entries.filter(row=>row?.qualified===false).length)conflicts.push('blocked-before-ranking');
 const rejected=count(scan.examined)&&count(scan.selected)&&count(scan.unassessed)?scan.examined-scan.selected-scan.unassessed:null;
 if(rejected===null||rejected<0||rejected!==entryStatusCounts.rejected)conflicts.push('rejected-denominator');
 if(scan.selected>scan.qualified||scan.qualified>scan.examined||scan.blockedBeforeRanking+scan.qualified!==scan.examined)conflicts.push('scan-crossfield');
 if(conflicts.length)return empty('conflict',[...new Set(conflicts)]);
 return {kind:'fayo-complete-decision-ledger-v1',status:'ready',denominator:scan.examined,selected:scan.selected,rejected,
  pending:scan.unassessed,qualified:scan.qualified,blockedBeforeRanking:scan.blockedBeforeRanking,entryStatusCounts,
  controlSampleCount:controls.length,identityCoverage:{identified,pendingWithoutIdentity},blockedKindCounts,
  conflicts:[],scope:'one-entry-per-examined-code-at-decision-time',pendingBasis:'decision-time-unassessed-not-later-review'};
}
module.exports={validateDecisionLedger};
