'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

function load(directory,day){
 if(!directory)return null;
 try{
  const data=JSON.parse(fs.readFileSync(path.join(directory,day+'.cutoff.json'),'utf8'));
  const at=Date.parse(day+'T09:25:00+08:00');
  if(data.schema!==1||data.day!==day||data.cutoffAt!==at||!Number.isSafeInteger(data.recordedAt)||data.recordedAt<at||
   !Array.isArray(data.indicative)||!Array.isArray(data.finalEvidence)||
   ![...data.indicative,...data.finalEvidence].every(row=>row.day===day&&Number.isSafeInteger(row.quoteAt)&&Number.isSafeInteger(row.knownAt)&&row.quoteAt<=row.knownAt&&row.knownAt<=at))return null;
  return data;
 }catch{return null;}
}

function freeze(directory,snapshot){
 const {day}=snapshot,file=path.join(directory,day+'.cutoff.json'),temp=file+'.'+randomUUID()+'.tmp';
 fs.mkdirSync(directory,{recursive:true,mode:0o700});
 try{
  fs.writeFileSync(temp,JSON.stringify(snapshot),{flag:'wx',mode:0o600});
  try{fs.linkSync(temp,file);}catch(error){if(error.code!=='EEXIST')throw error;}
  return load(directory,day);
 }finally{try{fs.unlinkSync(temp);}catch{}}
}

function cutoffSummary(record){
 if(!record)return null;
 return {day:record.day,cutoffAt:record.cutoffAt,recordedAt:record.recordedAt,expectedListed:record.listing?.listed??null,
  indicativeRecords:record.indicative.length,finalEvidenceCount:record.finalEvidence.length,firstObservedAt:record.firstObservedAt,
  scope:'observed-securities-only',qualifiedCandidates:null};
}
module.exports={load,freeze,cutoffSummary};
