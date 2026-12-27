'use strict';
// No runtime files in the candidate. This script only admits its own fresh, private copy.
const fs=require('node:fs'),os=require('node:os'),p=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const [src,work,mode]=process.argv.slice(2).map((v,i)=>i===2?v:p.resolve(v));
assert(['train','read'].includes(mode));
const hash=s=>crypto.createHash('sha256').update(s).digest('hex'),read=x=>fs.readFileSync(x),
 get=x=>JSON.parse(read(p.join(work,x))),target=p.join(work,'source'),report=get('input-result.json');
assert.equal(hash(read(p.join(work,'private.json'))),report.privateInputSHA256);
assert.equal(os.networkInterfaces().lo?.length>0,true);
assert.deepEqual(Object.keys(os.networkInterfaces()),['lo']);
assert(!fs.existsSync(p.join(work,'.git')));
if(mode==='train')fs.mkdirSync(target,{mode:0o700});
const sources={};
for(const name of ['analysis.js','learnall.js']){
 const original=p.join(src,name),copy=p.join(target,name);
 if(mode==='train')fs.copyFileSync(original,copy,fs.constants.COPYFILE_EXCL);
 sources[name]=hash(read(original));assert.equal(hash(read(copy)),sources[name]);
}
const la=require(p.join(target,'learnall.js'));
assert.equal(la.FILE,p.join(target,'learnall.json'));
const input=get('private.json'),N=report.targetsFromOriginalDailyNumbers;
let add,meta;
if(mode==='train'){
 assert.ok(!fs.existsSync(la.FILE));
 add=la.ingestAll(input);
 assert.equal(add.added,N.samples);
 meta={added:add.added,recomputed:add.modelChanged};
}
const before=hash(read(la.FILE)),db=la.load(),again=la.ingestAll(input);
assert.deepEqual([again.added,again.modelChanged,hash(read(la.FILE))],[0,false,before]);
assert.deepEqual([db.n,db.hits,db.hitsZt],[N.samples,N.upByPublishedPct,N.nearIntradayOrClose]);
assert.equal(Object.keys(db.prog).length,report.kept);
assert.deepEqual([...new Set(Object.values(db.prog))],[report.signals[1]]);
const td=Object.keys(db.days).sort();
assert.deepEqual([td.length,td.at(0),td.at(-1),...new Set(Object.values(db.days))],[82,...report.signals,report.kept]);
const checks={};
for(const k of ['up3','zt']){
 const hit=k==='up3'?1:2,denom=hit===1?db.hits:db.hitsZt,rt=db.rules[k];
 assert.equal(rt.base,+(denom/db.n).toFixed(4));
 const ruleKey=(mode,r)=>mode==='single'?'S:'+r.d+':'+r.i:'P:'+r.a+':'+r.ia+':'+r.b+':'+r.ib;
 const a={};
 for(const family of ['single','pair']){
  a[family]=rt[family].map(x=>{
   const key=ruleKey(family,x),cell=db.stat[key];
   assert.equal(x.n,cell[0]);assert.equal(x.hits,cell[hit]);
   assert.equal(x.rate,+(x.hits/x.n*100).toFixed(1));
   assert.equal(x.lift,+(x.hits/x.n/(denom/db.n)).toFixed(2));
   return {key,n:x.n,hits:x.hits,rate:x.rate,lift:x.lift};
  });
 }
 checks[k]=a;
}
const out={sources,node:process.version,mode,meta,samples:db.n,codes:report.kept,dayCount:td.length,dayKeys:[td[0],td.at(-1)],
   currentFingerprint:before,addedOnRepeat:again.added,unchangedAfterReread:true,up3:db.hits,zt:db.hitsZt,
   cells:Object.keys(db.stat).length,dimensions:la.DIMS.length,checks,eligibleForDecision:false};
console.log(JSON.stringify(out,null,2));
