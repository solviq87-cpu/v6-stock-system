'use strict';
// A projection for the existing offline study consumer, not a new research engine.
const fields=require('./result-contract-fields.json');
function buildResultContract(data){
 const provenance={sourceRunId:data.source.runId,archiveSha256:data.source.archiveSha256,
  knownAt:data.source.receivedAt,asOf:data.clocks.originalResearchCutoff,
  methodVersion:data.method.formulaVersion,implementationSha256:data.method.implementationSha256};
 return {version:'qs-research-result-contract-v1',researchId:data.researchId,
  provenance,fields:fields.map(spec=>{
   const value=Object.hasOwn(spec,'literal')?structuredClone(spec.literal):spec.path.split('.').reduce((v,k)=>v[k],data);
   return {id:spec.id,label:spec.label,state:spec.state||(typeof value==='number'&&value===0?'zero':'observed'),
    value:structuredClone(value),unit:spec.unit||null,reason:spec.reason||null,provenanceRef:'original-archive-and-program'};
  })};
}
module.exports={buildResultContract};
