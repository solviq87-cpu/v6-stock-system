'use strict';
// EV15. These are the four held exchange disclosures and the original unit
// page. They do not attest a vendor estimate or all-market fund coverage.
const test=require('node:test'),assert=require('node:assert/strict');
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),crypto=require('node:crypto');
const {bseTradingDisclosures}=require('../src/core/official-security-observations');
const directory=path.resolve(__dirname,'../../docs/validation/fayo-data-capability-20261211/real-intake-20261212');
const manifest='disclosures.json',meta='sources/bse-seat-detail.meta.json',units='sources/bse-seat-detail-page.meta.json';
const {knownAt,documents}=JSON.parse(fs.readFileSync(path.join(directory,manifest)));
const files=[manifest,...[...documents.map(x=>x.label),'bse-seat-detail-page'].flatMap(label=>
 ['.meta.json','.raw.gz'].map(ext=>'sources/'+label+ext))];
function fingerprint(root){
 const h=crypto.createHash('sha256');
 for(const file of files)h.update(fs.readFileSync(path.join(root,file)));
 return h.digest('hex');
}
function local(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'bse-date-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 fs.mkdirSync(path.join(root,'sources'));
 for(const file of files)fs.copyFileSync(path.join(directory,file),path.join(root,file));
 return (file,change)=>{
  const v=JSON.parse(fs.readFileSync(path.join(directory,file)));change(v);
  fs.writeFileSync(path.join(root,file),JSON.stringify(v));
  try{return bseTradingDisclosures({directory:root,asOf:knownAt});}
  finally{fs.copyFileSync(path.join(directory,file),path.join(root,file));}
 };
}
test('before the real first-known instant no issuer, digest, count or seat amount is exposed',()=>{
 const bytes=fingerprint(directory);
 for(const asOf of [knownAt-1,Date.parse('2026-12-11T15:10:00+08:00')]){
  const r=bseTradingDisclosures({directory,asOf});assert.equal(r.status,'not-known-at-cutoff');
  for(const k of ['rows','summaries','refs'])assert.deepEqual(r[k],[]);
  assert.equal(r.rawSeatRecords,null);assert.equal(r.generation,null);
  for(const doc of documents){
   assert.equal(JSON.stringify(r).includes(doc.symbol),false);
   assert.equal(JSON.stringify(r).includes(doc.sha256),false);
  }
 }
 const original=bseTradingDisclosures({directory,asOf:knownAt});
 assert.equal(original.rows.length,4);assert.equal(original.rawSeatRecords,40);assert.equal(original.refs.length,4);
 assert.deepEqual(original.refs.map(x=>x.rawHash),documents.map(x=>x.sha256));
 assert.equal(original.rows.find(x=>x.symbol==='920092').selectedSeatNetCents,18786914);
 assert.equal(original.rows.filter(x=>x.selectedSeatNetCents===null).length,3);
 assert.equal(original.allMarketNetInflow,null);assert.equal(original.supplierFundsEstimate,null);
 assert.equal(original.canTrade,false);assert.equal(original.canNotify,false);
 assert.equal(fingerprint(directory),bytes);
});
test('archive, unit page and each source require a real clock and cannot hide withdrawal or incomplete coverage',t=>{
 const check=local(t);
 for(const [file,change] of [[manifest,m=>m.documents.pop()],[manifest,m=>m.firstKnownAt=knownAt+1],
   [manifest,m=>m.documents[0].receivedAt=knownAt+1],[manifest,m=>m.documents[1].revoked=true],
   [manifest,m=>m.quality={withdrawn:true}],[meta,m=>m.complete='false'],[meta,m=>m.firstKnownAt=knownAt+1],
   [meta,m=>m.observedAt='2026-12-12T09:00:00'],[meta,m=>m.observedAt='2026-02-30T09:00:00Z'],
   [meta,m=>m.observedAt='2026-12-12T09:07:16.974001Z'],[meta,m=>m.sourceReceipt={status:'withdrawn'}],
   [units,m=>m.method='POST'],[units,m=>m.url='https://example.test/units'],[units,m=>m.revisedAt=knownAt+1]]){
  assert.throws(()=>check(file,change),undefined,String(change));
 }
 const positive=check(meta,m=>{m.observedAt='2026-12-12T17:05:00.459990+08:00';m.withdrawn=false;});
 assert.equal(positive.rows.length,4);assert.equal(positive.knownAt,knownAt);
});
