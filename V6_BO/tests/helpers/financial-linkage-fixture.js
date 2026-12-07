'use strict';
// Isolated byte/archive fixtures, never a production source or source attestation.
const path=require('node:path'),crypto=require('node:crypto');
const {parseFinancials}=require('../../src/core/public-stock-financials');
const {archiveRawEvidence}=require('../../src/core/stock-observation-research');
const {freezeResearchEvidenceBundle}=require('../../src/core/research-evidence-bundle');
function financialFixtureRoots(root){return {evidenceRoot:path.join(root,'data','stock-research-evidence'),observationRoot:path.join(root,'data','stock-observations')};}
function archiveFinancialRevision(roots,{code='600000',reportDate='2026-09-30',roe=12,receivedAt=Date.now()-1,
 updatedDate,extra={},fields={},provider='eastmoney'}={}){
 const publicationDate=reportDate.endsWith('06-30')?'2026-08-30':'2026-10-30';
 const priorDate=String(Number(reportDate.slice(0,4))-1)+reportDate.slice(4);
 const row=(date,value)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
  NOTICE_DATE:date===priorDate?String(Number(publicationDate.slice(0,4))-1)+publicationDate.slice(4):publicationDate,
  UPDATE_DATE:date===priorDate?String(Number(publicationDate.slice(0,4))-1)+publicationDate.slice(4):updatedDate||publicationDate,
  ROEJQ:value,ZCFZL:40,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10,...fields});
 const rows=[row(priorDate,10),row(reportDate,roe)],datasets={},sourceRefs=[];
 for(const kind of ['period','quarter']){
  const raw=Buffer.from(JSON.stringify({success:true,result:{data:kind==='period'?rows:[rows[1]]}}));
  datasets[kind]=parseFinancials(raw,{symbol:code,kind,receivedAt,period:datasets.period});
  const reference=archiveRawEvidence(roots.observationRoot,{encoding:'base64',data:raw.toString('base64'),sha256:crypto.createHash('sha256').update(raw).digest('hex'),byteLength:raw.length});
  sourceRefs.push({...reference,source:'eastmoney-financials',url:null,receivedAt});
 }
 const financials={symbol:code,source:'eastmoney-financials',datasets,...extra};
 const bundle=freezeResearchEvidenceBundle(roots.evidenceRoot,{symbol:code,provider,priceBasis:'unadjusted',decisionAt:Date.now(),
  observationHash:'c'.repeat(64),history:null,marketContext:{financials},stockStatus:null,sectorContext:null,sourceRefs,
  trigger:'isolated-original-L17-financial-linkage'});
 return {financials,bundle};
}
module.exports={financialFixtureRoots,archiveFinancialRevision};
