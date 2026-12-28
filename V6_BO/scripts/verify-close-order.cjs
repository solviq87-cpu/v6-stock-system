'use strict';
// Run against the retained 21 December close. Do not start a provider.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {buildCloseScan,reportedHistory}=require('../src/core/close-market-scan');
const root=process.env.FAYO_DATA_ROOT,tx=path.join(root,'tx'),ths=path.join(root,'ths-close');
const day='2026-12-21',now=Date.now();
const scan=dirs=>buildCloseScan(path.join(root,'fayo-history'),dirs,day,now,null,'2026-12-18');
const dirs=[tx,ths],other=[ths,tx],a=scan(dirs),b=scan(other);
for(const key of ['counts','sources','items','candidates','ruleCoverage','totalSignals','learning','explanations','trendBoards'])
 assert.deepEqual(a[key],b[key],key);
assert.deepEqual([...a.reportedBars.keys()],[...b.reportedBars.keys()]);
const recovered=[];
for(const [code,ref] of a.reportedBars){
 const {history,quote}=reportedHistory(a,dirs,code);
 assert.deepEqual(history,reportedHistory(b,other,code).history);
 const file=path.join(tx,code+'.json');
 if(!fs.existsSync(file))continue;
 const estimate=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.equal(estimate.amountMethod,'close-times-volume-estimate');
 assert.equal(history.amountMethod,'reported');
 assert.equal(history.src,'ths');
 assert.equal(ref.index,1);
 const last=history.rows.at(-1);
 assert.equal(last.date,day);
 assert.equal(last.close,quote.price);
 assert.equal(Math.round(last.amount/10000)*10000,quote.amount);
 recovered.push({code,hash:ref.hash,amount:last.amount,estimate:estimate.rows.at(-1).amount,shares:last.reportedVolumeShares});
}
assert.equal(recovered.length,5);
const alone=scan([tx]);
assert.equal(alone.reportedBars.size,0);
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'close-order-'));
try{
 const code='600276',file=code+'.json',bad=JSON.parse(fs.readFileSync(path.join(ths,file)));
 bad.rows.at(-1).amount+=100000;
 fs.writeFileSync(path.join(tmp,file),JSON.stringify(bad),{mode:0o600});
 assert.throws(()=>reportedHistory(a,[tx,tmp],code));
 for(const order of [[tx,tmp],[tmp,tx]]){
  const failed=scan(order);
  assert(!failed.reportedBars.has(code));
  assert(![...failed.items,...failed.candidates].some(x=>x.code===code));
  assert.equal(failed.counts.evaluated,alone.counts.evaluated-1);
 }
}finally{fs.rmSync(tmp,{recursive:true,force:true});}
console.log(JSON.stringify({day,snapshot:a.snapshotId,reversed:b.snapshotId,counts:a.counts,sources:a.sources,
 chartable:a.reportedBars.size,recovered,orderAgrees:true,changedRejected:true,conflictIsolated:true,historicalOnly:true},null,2));
