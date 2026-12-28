'use strict';
// Compare two checked-out source trees on the same private read-only archive.
// Export only aggregate costs and digests, never research payloads or paths.
const path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]),day='2026-12-18',now=Number(process.argv[3]);
const stores=[path.resolve(process.argv[4]),path.resolve(__dirname,'..')].map(tree=>({
 store:require(path.join(tree,'src/core/research-workspace-store')),
 review:require(path.join(tree,'src/core/daily-pick-review')).readPickReviewResearch
}));
const output={node:process.version,now,day};
const hash=x=>crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');
for(const mode of ['history','review']){
 const samples=[[],[]];
 let expected;
 for(let round=0;round<8;round++)for(const i of round%2?[1,0]:[0,1]){
  const {store,review}=stores[i],start=performance.now();
  const r=mode==='history'?store.readEventReceipt(path.join(root,day),{asOf:now}):
    review({root,day,now,workspaceRoot:path.join(root,'observations')});
  const ms=performance.now()-start;
  if(mode==='history'){
   assert.equal(r.availability,'verified');
   assert.equal(r.readCost.completeBufferReads,r.records.length);
   assert.equal(r.rows.length,257);
   output.readCost=r.readCost;
  }else{
   assert.equal(r.producerReview.sourceHashes.length,183);
   assert.equal(r.status,'no-freeze');
  }
  const fingerprint=hash(mode==='history'?[r.rows,r.records,r.readCost]:r);
  expected??=fingerprint;
  assert.equal(fingerprint,expected);
  if(round)samples[i].push(Math.round(ms*100)/100);
 }
 const [before,after]=samples.map(ms=>({ms,medianMs:[...ms].sort((a,b)=>a-b)[3]}));
 output[mode]={sha256:expected,before,after};
}
console.log(JSON.stringify(output,null,2));
