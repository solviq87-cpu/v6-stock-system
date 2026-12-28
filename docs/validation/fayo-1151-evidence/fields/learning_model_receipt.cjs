#!/usr/bin/env node
'use strict';
// #168 EV09 FN099. Restart from each engine's own exact bytes, then
// independently test model-clock and withdrawal metadata. Synthetic only.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const fixture=fs.readFileSync(path.resolve('../docs/validation/fayo-1151-evidence/fields/learning_labels.cjs'),'utf8');
const end=fixture.indexOf('const invalid=');assert.ok(end>0);
const {rows,fresh,root,entry,code}=Function('require',fixture.slice(0,end)+'\nreturn {rows,fresh,root,entry,code}')(req);
const probes={},hits={},positive={};
const layers=['','quality','feed','feed.quality','sourceReceipt','sourceReceipt.quality','provenance','provenance.quality'];
try{
 for(const name of ['ztpre','learnall']){
  const {file,api}=fresh(name),packet=arr=>name==='ztpre'?{[code]:arr}:entry(arr);
  const full=packet(rows),prior=packet(rows.slice(0,-1));
  assert.ok(api.ingestAll(prior).added>0);
  const before=fs.readFileSync(file),original=JSON.parse(before);
  const reopen=()=>{const f=file.replace(/\.json$/,'.js');delete require.cache[f];return require(f);};
  positive[name]=0;probes[name]=0;hits[name]={};
  for(const layer of layers){
   function put(field,value){
    const model=JSON.parse(before);
    const x=layer?layer.split('.').reduce((r,k)=>r[k]??={},model):model;
    x[field]=value;
    const bytes=Buffer.from(JSON.stringify(model));fs.writeFileSync(file,bytes);
    return bytes;
   }
   for(const field of ['firstKnownAt','publishedAt']){
    const bytes=put(field,original.updatedAt);
    const read=reopen().load({persisted:true});assert.equal(read.n,original.n);
    assert.ok(fs.readFileSync(file).equals(bytes));positive[name]++;
   }
   for(const [field,value] of Object.entries({knownAt:original.updatedAt+1,firstKnownAt:original.updatedAt+1,
    publishedAt:original.updatedAt+1,withdrawn:true,revoked:true,conflict:true})){
    const bytes=put(field,value),tag=[layer,field].filter(Boolean).join('.');
    const trial=reopen();
    let accepted=false,wrote=false;
    try{accepted=trial.load({persisted:true})?.n===original.n;}catch{}
    try{wrote=trial.ingestAll(full)?.added>0;}catch{}
    const unchanged=fs.readFileSync(file).equals(bytes);
    probes[name]++;
    if(accepted||wrote||!unchanged)hits[name][tag]=[accepted,wrote,unchanged];
   }
  }
  fs.writeFileSync(file,before);
  const trial=reopen();assert.equal(trial.load({persisted:true}).n,original.n);
  assert.equal(trial.ingestAll(full).added,1);const final=fs.readFileSync(file);
  assert.equal(trial.ingestAll(full).added,0);assert.ok(fs.readFileSync(file).equals(final));
 }
}finally{fs.rmSync(root,{recursive:true,force:true});}
console.log(JSON.stringify({isolated:true,positive,probes,hits:Object.fromEntries(Object.entries(hits).map(([n,m])=>[n,Object.keys(m).length]))}));
if(Object.values(hits).some(m=>Object.keys(m).length)){
 console.log(JSON.stringify(hits));process.exitCode=1;
}
