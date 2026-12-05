'use strict';
// Static inventory is deliberately separate from the original runtime health receipts.
// Never execute a listed task, open a private archive, or infer production health.
const CENTERS=Object.freeze(['data','skills','research','verification','business','operations']);
const validPath=p=>typeof p==='string'&&/^(src|scripts|config|public|docs|tests|integration)\/[A-Za-z0-9_./-]+$/.test(p)&&p.split('/').every(x=>x!=='.'&&x!=='..'&&x!=='');
const nonempty=x=>typeof x==='string'&&x.trim().length>0;
function validateGovernance(config){
 if(config?.schemaVersion!==1||config.profile!=='zero-cost'||config.maxNewExternalFeeCny!==0||config.autoEnable!==false||!Array.isArray(config.centers)||config.centers.length!==CENTERS.length||!CENTERS.every(id=>config.centers.includes(id))||!Array.isArray(config.items)||config.items.length!==50||!Array.isArray(config.healthChecks)||config.healthChecks.length!==20)throw Error('Invalid Governance 1.3 inventory');
 for(const [i,item] of config.items.entries()){
  if(item?.number!==i+1||item.group!=='ABCDE'[Math.floor(i/10)]||!CENTERS.includes(item.center)||!nonempty(item.requirement)||!nonempty(item.acceptance)||!Array.isArray(item.evidencePaths)||!item.evidencePaths.length||item.evidencePaths.length>12||new Set(item.evidencePaths).size!==item.evidencePaths.length||!item.evidencePaths.every(validPath))throw Error('Invalid governance item '+(i+1));
 }
 for(const [i,check] of config.healthChecks.entries()){
  if(check?.number!==i+1||!nonempty(check.name)||!Array.isArray(check.items)||!check.items.length||new Set(check.items).size!==check.items.length||check.items.some(n=>!Number.isInteger(n)||n<1||n>50))throw Error('Invalid health reference '+(i+1));
 }
}
function governanceReport(config,hasFile){
 validateGovernance(config);
 const seen=new Map();const evidence=name=>{if(!seen.has(name))seen.set(name,hasFile(name)===true);return {path:name,present:seen.get(name)};};
 const items=config.items.map(item=>{
  const references=item.evidencePaths.map(evidence);
  return {number:item.number,group:item.group,center:item.center,requirement:item.requirement,acceptance:item.acceptance,sourceReferences:references,status:references.every(r=>r.present)?'SOURCE_REFERENCES_PRESENT':'SOURCE_REVIEW_PENDING',runtimeVerified:false,productionVerified:false};
 });
 const healthChecks=config.healthChecks.map(check=>({number:check.number,name:check.name,items:check.items.slice(),status:'RUNTIME_EVIDENCE_PENDING',sourceReferencesPresent:check.items.every(n=>items[n-1].status==='SOURCE_REFERENCES_PRESENT'),productionVerified:false}));
 return {version:'1.3',scope:'static-governance-inventory-not-runtime-health',profile:'zero-cost',maxNewExternalFeeCny:0,autoEnable:false,centers:CENTERS.slice(),itemCount:items.length,healthCheckCount:healthChecks.length,uniquePathsChecked:seen.size,sourceReferencesPresent:items.filter(x=>x.status==='SOURCE_REFERENCES_PRESENT').length,acceptedItems:0,productionVerified:false,items,healthChecks};
}
module.exports={validateGovernance,governanceReport};
