'use strict';
// One semantic input and signal identifier for the dated producer row.
// The journal and the private paper receipt must use precisely the same
// original projection. A later quote, position or trade never enters it.
const store=require('./research-workspace-store');
const {aShareCalendarDate,isAShareCalendarDate}=require('./a-share-calendar');
const clock=x=>Number.isSafeInteger(x)&&x>0&&x<=8e15;

function semanticRow(raw){
 const row=store.canonical(raw);
 // These two clocks identify a repeat calculation, not a new source input.
 // Preserve them in raw; remove no source quote/receipt/availability clocks.
 if(row&&Array.isArray(row.conditionEvidence))row.conditionEvidence=row.conditionEvidence.map(value=>{if(!value||typeof value!=='object'||Array.isArray(value))return value;const {updatedAt,...condition}=value;return condition;});
 if(row&&Array.isArray(row.conditionInputs))row.conditionInputs=row.conditionInputs.map(value=>{if(!value||typeof value!=='object'||Array.isArray(value))return value;const {evaluatedAt,...condition}=value;return condition;});
 return row;
}
function originalRowDay(raw){
 const value=raw&&typeof raw==='object'&&Object.hasOwn(raw,'researchEvidence')?raw.researchEvidence?.tradeDate:
  raw?.tradeDate??raw?.sourceTradeDate??(clock(raw?.quoteAt)?aShareCalendarDate(raw.quoteAt):null);
 return isAShareCalendarDate(value)?value:null;
}
function producerSignalId(producer,sourceDay,code,strategyVersion,inputHash){
 return store.digest([producer,sourceDay,code,strategyVersion,inputHash]);
}
function producerSignalIdentity(producer,sourceDay,raw,strategyVersion){
 const inputHash=store.digest(semanticRow(raw));
 return {inputHash,signalId:producerSignalId(producer,sourceDay,raw?.code??null,strategyVersion,inputHash)};
}
module.exports={semanticRow,originalRowDay,producerSignalId,producerSignalIdentity};
