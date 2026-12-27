'use strict';
const path=require('node:path'),fs=require('node:fs'), crypto=require('node:crypto');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const input=process.argv.slice(2);
if (input.length!==2) throw new Error('base and comparison root required');
function get(home){
 const root=path.resolve(home,'V6_BO'),core=path.join(root,'src/core');
 const source=fs.readFileSync(path.join(core,'factor-candidate-prereg.js'),'utf8');
 const part=source.split('const policyFiles=[')[1].split('];')[0];
 const files=[...part.matchAll(/'([^']+)'/g)].map(m=>m[1]);
 const policy=files.map(f=>[f,sha(fs.readFileSync(path.resolve(core,f)))]);
 const check=require(path.join(core,'factor-candidate-prereg')).currentResearchCodeFingerprint();
 if(policy.length!==16||sha(JSON.stringify(policy))!==check)throw Error('policy manifest not reproducible');
 const d=require(path.join(core,'evolution-diagnostic-version')).diagnosticImplementationManifest({root});
 return {policy,diagnostic:d.files,policyHash:check,diagnosticHash:d.fingerprint||d.implementationFingerprint||sha(JSON.stringify(d.files))};
}
const [a,b]=input.map(get);
function delta(name,key){
 const byName=x=>new Map(x[name].map(t=>[t[key],JSON.stringify(t)])),l=byName(a),r=byName(b);
 if(l.size!==a[name].length||r.size!==b[name].length)throw new Error('duplicate');
 return {baseCount:l.size,candidateCount:r.size,base:a[name+'Hash'],candidate:b[name+'Hash'],changed:[...new Set([...l.keys(),...r.keys()])].filter(k=>l.get(k)!==r.get(k))};
}
console.log(JSON.stringify({policy:delta('policy',0),diagnostic:delta('diagnostic','path')},null,2));
