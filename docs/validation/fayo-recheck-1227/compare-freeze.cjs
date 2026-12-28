'use strict';
// argv[2] and argv[3] are clean checkout roots. Only load the candidate's inventory readers.
const path=require('node:path');
const [prior, current]=process.argv.slice(2).map(dir=>path.resolve(dir,'V6_BO'));
const {diagnosticImplementationManifest}=require(path.join(current,'src/core/evolution-diagnostic-version.js'));
const {buildSignalRuleSourceManifest}=require(path.join(current,'src/core/signal-rule-manifest.js'));
for(const [name,read] of Object.entries({diagnostic:root=>diagnosticImplementationManifest({root}),signal:buildSignalRuleSourceManifest})){
 const a=read(prior),b=read(current);
 console.log(name,a.files.length,a.fingerprint,'=>',b.files.length,b.fingerprint);
 const before=new Map(a.files.map(f=>[f.path,f.sha256])),after=new Map(b.files.map(f=>[f.path,f.sha256]));
 for(const key of [...new Set([...before.keys(),...after.keys()])].sort())
  if(before.get(key)!==after.get(key))console.log(key,before.get(key)??'absent','=>',after.get(key)??'absent');
}
