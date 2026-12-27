'use strict';
// Compare the original and combined offline copies against the same archived FN093 input. No model or runtime writes.
const a=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const [before,after,audit,data]=process.argv.slice(2).map(x=>path.resolve(x));
const hash=b=>crypto.createHash('sha256').update(b).digest('hex'),sha=x=>hash(fs.readFileSync(x));
const at=(k)=>JSON.parse(fs.readFileSync(path.join(audit,'strategy','fn093-'+k+'.json')));
a.equal(sha(data),at('data').privateFileSha256);
a.deepEqual(Object.keys(require('node:os').networkInterfaces()),['lo']);
const payload=JSON.parse(fs.readFileSync(data));
const keys=['priceAdjustment','volumeAdjustment','volumeUnit','adjustmentAsOf','amountUnit','amountBasis'];
const r={privateInputDigest:sha(data),original:'649386b78cd12f41f0698da6368d01a2973d6f23',node:process.version};
for(const [src,key] of [[before,'http'],[after,'isolated']]){
 const local=path.join(src,'V6_BO');
 const file='src/strategy/public-factor-features.js', direct='src/server/public-factor-job.js';
 const {analyzePublicFactors:run}=require(path.join(local,direct)),record=at(key);
 a.equal(sha(path.join(local,file)),record.sourceHashes[file]);
 const evaluate=p=>run(p).observations[1],ref=evaluate(structuredClone(payload));
 a.equal(ref.status,'available');
 const data={source:sha(path.join(local,file)),job:sha(path.join(local,direct)),base:ref.values,controls:{}};
 for(const [label,change] of Object.entries({
   declaredSame:s=>Object.assign(s,Object.fromEntries(keys.map(k=>[k,s.factorMetadata[k]]))),
   mixedCNY:s=>{s.amountUnit='wan';for(const b of s.bars)b.amount=+(b.amount/10000).toFixed(2);},
   mixedShares:s=>{s.volumeUnit='lots';for(const b of s.bars)b.volume=Math.round(b.volume/100);},
   mixedQFQ:s=>{s.priceAdjustment='unadjusted';for(const b of s.bars)if(b.date<'2026-12-18')for(const k of ['open','close','low','high'])b[k]=+(b[k]+25.60).toFixed(2);},
   missing:s=>{delete s.bars.at(-1).amount;},
 })){
  const input=structuredClone(payload); change(input.stocks[1]);
  const val=evaluate(input);
  if(label==='declaredSame'){a.deepEqual(val,ref);}
  else if(label==='missing'){a.equal(val.status,'partial');a.equal(val.values.amihud_illiq20_rmb,null);}
  else {
    a.equal(val.status,record.controls[label].status);
    a.deepEqual(val.values,record.controls[label].values);
  }
  data.controls[label]={status:val.status,kept:Object.values(val.values).filter(Number.isFinite).length,
    amountRatio:Number.isFinite(val.values.amihud_illiq20_rmb)?val.values.amihud_illiq20_rmb/ref.values.amihud_illiq20_rmb:null};
 }
 r[key]=data;
}
a.deepEqual(r.http.base,r.isolated.base);
a.equal(r.http.controls.mixedCNY.amountRatio,10000);
a.deepEqual(Object.values(r.isolated.controls).map(q=>q.kept),[4,3,0,0,3]);
console.log(JSON.stringify(r,null,2));
