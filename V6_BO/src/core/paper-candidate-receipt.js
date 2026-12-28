'use strict';
// Private, one-way references from an automatic fill to its original pool
// decision. Neither a wire field nor a copied public row can supply this link.
const {aShareCalendarDate}=require('./a-share-calendar');
const {immutableSnapshot}=require('./signal-evidence-chain');
const {originalRowDay,producerSignalId,producerSignalIdentity}=require('./pick-producer-identity');
const candidates=new WeakMap(),quotes=new WeakMap();
const producer='candidate-pool';
const hash=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const clock=v=>Number.isSafeInteger(v)&&v>0&&v<=8e15;
const fields=['producer','sourceDay','code','strategyVersion','ruleFingerprint','inputHash','signalId','quoteAt','receivedAt',
 'publicationKey','ordinal','capturedAt','freezeHash','verifiedAt'];

function validateCandidateReceipt(r,{executionKind,executionAt,symbol,tradeDate},side){
 if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).length!==fields.length||!fields.every(k=>Object.hasOwn(r,k))||
    executionKind!=='automatic-paper'||side!=null&&side!=='buy'||!clock(executionAt)||r.producer!==producer||r.sourceDay!==tradeDate||
    typeof r.code!=='string'||!/^\d{6}$/.test(r.code)||r.code!==symbol||!clock(r.quoteAt)||aShareCalendarDate(r.quoteAt)!==tradeDate||!clock(r.receivedAt)||
    r.receivedAt<r.quoteAt||r.receivedAt>executionAt||
    r.strategyVersion!==null&&(typeof r.strategyVersion!=='string'||!r.strategyVersion.trim()||r.strategyVersion.length>160)||
    r.ruleFingerprint!==null&&!hash(r.ruleFingerprint)||!hash(r.inputHash)||
    r.signalId!==producerSignalId(producer,tradeDate,symbol,r.strategyVersion,r.inputHash))
  throw Error('模拟成交与原候选依据不一致');
 if(r.publicationKey===null
    ?[r.ordinal,r.capturedAt,r.freezeHash,r.verifiedAt].some(v=>v!==null)
    :!hash(r.publicationKey)||!Number.isInteger(r.ordinal)||r.ordinal<0||r.ordinal>=200||!clock(r.capturedAt)||
     r.capturedAt<r.receivedAt||r.capturedAt>executionAt||
     (r.freezeHash===null?r.verifiedAt!==null:!hash(r.freezeHash)||!clock(r.verifiedAt)||r.verifiedAt<r.capturedAt||r.verifiedAt>executionAt))
  throw Error('模拟成交与原候选发布回执不一致');
 return r;
}

function prepareCandidate(row,origin){
 const denied=()=>Object.freeze({code:row?.code,automaticSelection:true,automaticEntryBlocked:true});
 try{return captureCandidate(row,origin)??denied();}
 catch{return denied();} // A malformed row cannot suppress independent siblings.
}
function captureCandidate(row,{rows,publication,sourceDay,strategyVersion,ruleFingerprint,now}){
 // Capture before adding any paper-only markers. Use the same bounded JSON
 // projection as the publication and learning journal, never an account view.
 const raw=immutableSnapshot(row),{code,quoteAt,receivedAt}=raw;
 const ordinal=rows.indexOf(row);
 if(ordinal<0||originalRowDay(raw)!==sourceDay||rows.some((other,i)=>i!==ordinal&&other?.code===code))return null;
 const identity=producerSignalIdentity(producer,sourceDay,raw,strategyVersion);
 if(publication){
  const frozen=publication.rows[ordinal];
  if(publication.sourceDay!==sourceDay||publication.strategyVersion!==strategyVersion||publication.ruleFingerprint!==ruleFingerprint||
     frozen?.code!==code||originalRowDay(frozen)!==sourceDay||publication.rows.length!==rows.length||
     producerSignalIdentity(producer,sourceDay,frozen,strategyVersion).signalId!==identity.signalId)return null;
 }
 const receipt=Object.freeze({producer,sourceDay,code,strategyVersion,ruleFingerprint,...identity,quoteAt,receivedAt,
  publicationKey:publication?.key??null,ordinal:publication?ordinal:null,capturedAt:publication?.capturedAt??null,
  freezeHash:publication?.freezeHash??null,verifiedAt:publication?.verifiedAt??null});
 validateCandidateReceipt(receipt,{executionKind:'automatic-paper',executionAt:now,symbol:code,tradeDate:sourceDay},'buy');
 // Preserve even explicit undefined aliases for the existing final risk
 // checks. Recheck the source digest when transferring to the execution row.
 const candidate=Object.freeze({...row,automaticSelection:true});
 candidates.set(candidate,{row,receipt});
 return candidate;
}

function bindCandidateQuote(candidate,quote){
 const binding=candidates.get(candidate);
 if(!binding)return null;
 const {row,receipt}=binding;
 try{
  const current=producerSignalIdentity(producer,receipt.sourceDay,immutableSnapshot(row),receipt.strategyVersion);
  if(current.signalId!==receipt.signalId)return null;
 }catch{return null;}
 // The execution quote retains its independent price, source and clock.
 const execution={...quote};
 quotes.set(execution,receipt);
 return execution;
}
const candidateReceiptOf=quote=>quotes.get(quote)??null;
module.exports={prepareCandidate,bindCandidateQuote,candidateReceiptOf,validateCandidateReceipt};
