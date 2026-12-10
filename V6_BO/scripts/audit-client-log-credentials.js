#!/usr/bin/env node
'use strict';
// Offline evidence only: never print a line, matched credential, file path or
// credential-derived hash, and never mutate logs or rotate credentials.
const crypto=require('node:crypto');
const {readBoundedEvidenceBytes}=require('../src/core/bounded-evidence-json');
function auditLog(file){
 const {raw}=readBoundedEvidenceBytes(file,{maxBytes:16*1024*1024,minBytes:0});
 const text=raw.toString('utf8').replace(/https?:\/\/[^\s"'<>]+/gi,url=>{
  for(let i=0;i<2;i++){try{url=decodeURIComponent(url);}catch{break;}}
  return url;
 });
 const patterns={
  webhookPath:/https?:\/\/[^\s"'<>]+\/(?:hook|webhooks?)\/[^\s"'<>]+/gi,
  slackCapability:/https?:\/\/(?:hooks\.)?slack\.com\/services\/[^\s"'<>]+/gi,
  authorization:/\b(?:Bearer|Basic)\s+[A-Za-z0-9._~+/=-]+/gi,
  serializedCredential:/(?:token|password|passwd|pwd|secret|sharecode|api[_-]?key)["']?\s*[:=：]\s*["']?(?!\[REDACTED\])[^\s,"';&}\]]+/gi,
  recoveryCode:/\bFYR1-[A-Za-z0-9_-]{43}\b/g
 };
 // The input cap does not cap the number of matches. Count incrementally so
 // a dense log cannot allocate an array of credential-bearing match objects.
 const counts=Object.fromEntries(Object.entries(patterns).map(([name,pattern])=>{
  let count=0;while(pattern.exec(text)!==null)count++;
  return [name,count];
 }));
 return {schemaVersion:1,bytes:raw.length,fileSha256:crypto.createHash('sha256').update(raw).digest('hex'),counts,
  status:Object.values(counts).some(Boolean)?'potential-credentials':'no-pattern-found',
  completeDisclosureAudit:false,modified:false};
}
if(require.main===module){try{
 const files=process.argv.slice(2);if(!files.length)throw Error();
 console.log(JSON.stringify({results:files.map(auditLog)}));
}catch{console.error('LOG_AUDIT_UNAVAILABLE: explicit bounded regular log files required');process.exitCode=1;}}
module.exports={auditLog};
