'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const sha=x=>require('node:crypto').createHash('sha256').update(x).digest('hex');
const manifest=fs.readFileSync(__dirname+'/../dabanke-existing-originals-readout.json');
assert.equal(sha(manifest),'da490e208e7c5c74fa36c7b573ea24750dcf6e4e17edc383ffd7f786a988d063');
const revisions=JSON.parse(manifest).map(({path,sha256})=>{
 const raw=fs.readFileSync(path);assert.equal(sha(raw),sha256);
 const r=JSON.parse(raw);
 const revision=sha(JSON.stringify([r.day,r.mode,r.index,r.pocket,r.disclosures],(k,v)=>k==='knownAt'?undefined:v)).slice(0,16);
 assert.equal(revision,r.revision);
 return {day:r.day,sha256,revision};
});
console.log(JSON.stringify(revisions,null,2));
