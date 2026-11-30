'use strict';
// Verify the exact delivered source and evidence; never repair or rewrite it.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..');
const sha=data=>crypto.createHash('sha256').update(data).digest('hex');
const checks=[];
for(const name of ['SOURCE_MANIFEST.json','EVIDENCE_MANIFEST.json']){
 const manifest=JSON.parse(fs.readFileSync(path.join(__dirname,name),'utf8'));
 if(!Array.isArray(manifest.files)||!manifest.files.length)throw Error(name+': empty file list');
 const seen=new Set();
 for(const row of manifest.files){
  if(typeof row.path!=='string'||path.isAbsolute(row.path)||row.path.split(/[\\/]/).includes('..')||seen.has(row.path))
   throw Error(name+': invalid or repeated relative path');
  seen.add(row.path);
  const file=path.join(root,row.path),bytes=fs.readFileSync(file);
  if(bytes.length!==row.bytes||sha(bytes)!==row.sha256)throw Error(name+': content mismatch: '+row.path);
 }
 checks.push({manifest:name,files:manifest.files.length,status:'passed'});
}
for(const file of ['README.md','VALIDATION.md','INTERFACES.md','NATURAL_OBSERVATION.md']){
 const body=fs.readFileSync(path.join(__dirname,file),'utf8');
 for(const match of body.matchAll(/\[[^\]]+\]\(([^\s)]+)\)/g)){
  const target=match[1];if(/^[a-z][a-z0-9+.-]*:/i.test(target)||target.startsWith('#'))continue;
  if(!fs.existsSync(path.resolve(__dirname,target.split('#')[0])))throw Error(file+': broken link: '+target);
 }
}
console.log(JSON.stringify({status:'passed',checks,links:'passed',readOnly:true},null,2));
