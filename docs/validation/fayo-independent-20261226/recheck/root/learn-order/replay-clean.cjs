'use strict';
// Isolated re-training and *comparison* only. No migrations or writes to the input archive.
const fs=require('node:fs'), path=require('node:path'), os=require('node:os'), assert=require('node:assert/strict');
const {createRequire}=require('node:module'),{census,digest,fingerprint}=require('./audit-db.cjs');
const [root,data,target]=process.argv.slice(2).map(x=>path.resolve(x));
const read=p=>fs.readFileSync(p),json=p=>JSON.parse(read(p)), file=path.join(root,'learnall.js'),
 cache=path.join(data,'private.json'), meta=json(path.join(data,'input-result.json')),
 stored=path.join(data,'source','learnall.json'), startHash=digest(read(stored));
assert.equal(digest(read(cache)),meta.privateInputSHA256);
const load=createRequire(file),boot=new Function('require','module','exports','__dirname','__filename',read(file).toString());
const first=json(stored),input=json(cache),clock=Date.parse('2026-12-26T22:00:00+08:00');
const cal=load('./src/core/research-calendar-source').readResearchCalendar({symbol:'000002',asOf:clock});
assert.equal(cal.status,'available');
const dates=new Set(cal.tradeDates);
assert.equal(Object.keys(input).length,1113);
assert(Object.values(input).every(v=>v.rows.length===84));
const set=(start,end)=>Object.fromEntries(Object.entries(input).map(([code,item])=>[code,{...item,code,rows:item.rows.slice(start,end)}]));
const withoutProof=({learningBoundary,...value})=>value;
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-recompute-'));
function instance(){
 const work=fs.mkdtempSync(path.join(tmp,'fresh-')),m={exports:{}};
 boot(load,m,m.exports,work,path.join(work,'learnall.js'));
 const engine=m.exports;
 assert.equal(engine.FILE,path.join(work,'learnall.json'));
 return engine;
}
const out={node:process.version,firstReceipt:meta.firstReceipt,lastReceipt:meta.lastReceipt,asOf:new Date(clock).toISOString(),
 scope:'Strict equivalence of late historical model and scratch replays. No writes to original archive. Not forward validation.',
 script:digest(read(file)),input:digest(read(cache)),legacy:startHash,prior:census(instance(),first,dates),experiments:{}};
function run(label,windows){
 const L=instance(),history=[];
 for(const [start,end]of windows){
  const x=L.ingestAll(set(start,end),{marketTime:clock});
  history.push({start,end,added:x.added,total:x.total,excluded:x.excluded});
 }
 const before=digest(read(L.FILE)), db=json(L.FILE), trial=L.ingestAll(set(0,84),{marketTime:clock});
 assert.equal(trial.added,0);assert.equal(digest(read(L.FILE)),before);
 out.experiments[label]={steps:history,proofs:Object.keys(db.learningBoundary||{}).length,
   fullDigest:fingerprint(db),proofDigest:fingerprint(db.learningBoundary||{}),
   result:census(L,withoutProof(db),dates,first),noOp:{sameBytes:true,excluded:trial.excluded}};
}
try{
 run('batch',[[0,84]]);
 run('growing',[[0,40],[0,66],[0,84]]);
 run('rolling',[[0,66],[5,80],[19,84]]);
 assert.equal(startHash,digest(read(stored)));
 const exp=Object.values(out.experiments);
 out.sameContent=exp.every(x=>x.result.issues.length===0);
 out.sameProofs=exp.every(x=>x.proofDigest===exp[0].proofDigest);
 out.covered=exp.map(x=>x.proofs);
 fs.writeFileSync(target,JSON.stringify(out,null,1)+'\n',{flag:'wx'});
 console.log(out.sameContent,out.sameProofs,out.covered);
 for (const [k,q]of Object.entries(out.experiments))console.log(k,q.result.issues,q.result.compare);
 if(!out.sameContent||!out.sameProofs||!out.covered.every(x=>x===1113))process.exitCode=1;
} finally {fs.rmSync(tmp,{recursive:true});}
