'use strict';
// Package already public, frozen results. Never run a study or change its receipt.
const fs=require('node:fs'),path=require('node:path'),{execFileSync}=require('node:child_process'),{createHash}=require('node:crypto');
const root=path.resolve(__dirname,'../..'),commit='b69d00802ce7bd4252337aaf272c0163e774e1da';
const observedAt='2026-12-11T14:25:35Z';
const studies=[['distribution','qs-price-distribution'],['volume','qs-price-volume'],['sources','qs-price-source-comparison']];
function build(){
 const publishedAt=execFileSync('git',['show','-s','--format=%cI',commit],{cwd:root,encoding:'utf8'}).trim();
 const entries=studies.map(([kind,folder])=>{
  const sourcePath='docs/research/'+folder+'-20261211/result.json',receiptPath=sourcePath.replace('result.json','independent.json');
  const read=p=>execFileSync('git',['show',commit+':'+p],{cwd:root,encoding:'utf8',maxBuffer:1024*1024});
  const body=read(sourcePath),receipt=read(receiptPath),value=JSON.parse(body),proof=JSON.parse(receipt);
  const sha256=createHash('sha256').update(body).digest('hex');
  if(proof.resultSha256!==sha256||proof.resultBytes!==Buffer.byteLength(body)||proof.researchId!==value.researchId)throw Error('Original sealed result and receipt do not match');
  return {id:value.researchId,kind,sourceCommit:commit,sourcePath,receiptPath,publishedAt,observedAt,bytes:Buffer.byteLength(body),sha256,
   receiptSha256:createHash('sha256').update(receipt).digest('hex'),body,receipt};
 });
 return '// Original public descriptive studies and receipts, byte-for-byte; no new calculation.\nexport const SEALED_RESEARCH=Object.freeze('+JSON.stringify(entries,null,2)+'.map(Object.freeze));\n';
}
if(require.main===module){const file=path.join(root,'V6_BO/public/nova/sealed-research-data.mjs'),text=build();
 if(process.argv.includes('--write'))fs.writeFileSync(file,text);
 else if(fs.readFileSync(file,'utf8')!==text)throw Error('Sealed catalogue differs from original Git objects');
 console.log('Three original research publications and complete receipts match frozen Git objects');
}
module.exports={build};
