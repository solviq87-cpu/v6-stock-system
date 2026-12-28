// Presentation boundary for already published, immutable research. No research
// computation, signal generation, provider authentication or trading authority.
export const RESEARCH_FIELD_STATES=Object.freeze({observed:'原观察或计算值',zero:'原口径零值',missing:'缺失',
 'insufficient-samples':'样本不足','sample-insufficient':'样本不足',immature:'未成熟','not-run':'未运行',unrun:'未运行',failed:'失败','not-applicable':'不适用'});
const hash=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
const time=s=>typeof s==='string'&&Number.isFinite(Date.parse(s));
const path=s=>typeof s==='string'&&s.length<250&&!s.includes('..')&&/^(?:V6_BO\/)?docs\/[a-zA-Z0-9_./-]+$/.test(s);
const fail=()=>{throw Error('原研究正文、回执或展示合同无法核对，未展示研究数值。');};
export async function researchDigest(text){
 if(typeof text!=='string'||!globalThis.crypto?.subtle)throw Error('当前环境不能核对研究完整性，未展示研究数值。');
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text)))].map(v=>v.toString(16).padStart(2,'0')).join('');
}
export async function readPublishedResearch(entry){
 if(!entry||!['QS','DTL'].includes(entry.producer)||typeof entry.id!=='string'||
  !/^[a-f0-9]{40}$/.test(entry.sourceCommit)||!path(entry.sourcePath)||!path(entry.receiptPath)||
  !time(entry.publishedAt)||!time(entry.observedAt)||!hash(entry.sha256)||!hash(entry.receiptSha256)||
  typeof entry.body!=='string'||typeof entry.receipt!=='string'||entry.body.length>131072||entry.receipt.length>16384||
  new TextEncoder().encode(entry.body).length!==entry.bytes)fail();
 entry=structuredClone(entry);
 if(await researchDigest(entry.body)!==entry.sha256||await researchDigest(entry.receipt)!==entry.receiptSha256)fail();
 let result,receipt;try{result=JSON.parse(entry.body);receipt=JSON.parse(entry.receipt);}catch{fail();}
 if(result.researchId!==entry.id||receipt.resultSha256!==entry.sha256||
  receipt.resultBytes!==undefined&&receipt.resultBytes!==entry.bytes||
  result.source?.status!=='observed-unverified'||result.source.supplierFinalityConfirmed!==false||
  ['canTrade','canNotify','canTrain','rankingAuthorized','executionCertified','verifiedLive','productionWeightsChanged'].some(k=>result[k]!==undefined&&result[k]!==false))fail();
 if(!/^\d{6}$/.test(result.source.symbol||''))fail();
 const contract=entry.producer==='QS'?result.resultContract:result.displayContract;
 if(contract?.version!=='qs-research-result-contract-v1'||!Array.isArray(contract.fields)||contract.fields.length!==30)fail();
 if(entry.producer==='QS'&&(contract.researchId!==entry.id||receipt.researchId!==entry.id||
  receipt.status!=='arithmetic-reproduced-on-supplied-archive'||receipt.sourceIndependentlyAuthenticated!==false||receipt.causalEffectVerified!==false))fail();
 if(entry.producer==='DTL'&&(receipt.status!=='matched'||receipt.resultFingerprint!==result.resultFingerprint||
  receipt.sourceAuthentication!==false||receipt.executionCertified!==false||receipt.canTrade!==false||receipt.canNotify!==false))fail();
 const fields=contract.fields.map(f=>({id:entry.producer==='QS'?f.id:String(f.field),label:f.label||f.name,state:f.state,value:f.value,unit:f.unit||null,reason:f.reason||null}));
 if(new Set(fields.map(f=>f.id)).size!==30||fields.some(f=>typeof f.id!=='string'||typeof f.label!=='string'||!f.label.trim()||
  !Object.hasOwn(RESEARCH_FIELD_STATES,f.state)||f.value===undefined))fail();
 return {entry,result,receipt,fields,symbol:result.source.symbol,
  // Git commit dates are declared metadata. The later actual intake clock is
  // also required: a retrospective publication cannot become old evidence.
  knownAt:Math.max(Date.parse(entry.publishedAt),Date.parse(entry.observedAt))};
}
export function publicationScope(record,{symbol='',asOf=Date.now(),allSymbols=false}={}){
 if(!Number.isSafeInteger(asOf)||asOf<=0||asOf>Date.now())return 'invalid-cutoff';
 if(record.knownAt>asOf)return 'later-publication';
 if(!allSymbols&&symbol&&symbol!==record.symbol)return 'different-security';
 return 'visible';
}

// Scope to one editor workspace. Compare the complete input, not just the
// claimed digest: altered bytes under an old publication id must be rechecked.
export function createPublicationReader(){
 let previous=null;
 return async function verify(entries){
  if(!Array.isArray(entries)||entries.length>20)return null;
  const batch=structuredClone(entries);
  const key=JSON.stringify(batch);
  if(previous?.key!==key){
   const job=Promise.allSettled(batch.map(readPublishedResearch)).then(results=>{
    if(results.some(r=>r.status!=='fulfilled'))return null;
    const rows=results.map(r=>r.value);
    return new Set(rows.map(r=>r.entry.sourceCommit+':'+r.entry.sha256)).size===rows.length?rows:null;
   });
   previous={key,job};
  }
  const pending=previous;
  const rows=await pending.job;
  if(!rows&&previous===pending)previous=null;
  return rows;
 };
}
