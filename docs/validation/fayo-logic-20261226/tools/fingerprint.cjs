'use strict';
const path=require('node:path'),cp=require('node:child_process');
const [base,...roots]=process.argv.slice(2).map(p=>path.resolve(p));
function load(root){
 const req=require('module').createRequire(path.resolve(root,'server.js'));
 const head=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root}).toString().trim();
 const diagnostic=req('./src/core/evolution-diagnostic-version').diagnosticImplementationManifest({root});
 const signal=req('./src/core/signal-rule-manifest').buildSignalRuleSourceManifest(root);
 return {head,diagnostic,signal};
}
const before=load(base),runs=[];
for(const root of roots){
 const after=load(root),o={reference:before.head,compared:after.head};
 for(const key of ['diagnostic','signal']){
  const a=before[key],b=after[key],by=x=>new Map(x.files.map(v=>[v.path,v.sha256]));
  const m=by(a),n=by(b),paths=new Set([...m.keys(),...n.keys()]);
  o[key]={before:a.fingerprint,after:b.fingerprint,counts:[m.size,n.size],changes:[...paths].filter(k=>m.get(k)!==n.get(k)).map(k=>({path:k,previous:m.get(k),current:n.get(k)}))};
 }
 runs.push(o);
}
console.log(JSON.stringify({node:process.version,at:new Date(),runs},null,1));
