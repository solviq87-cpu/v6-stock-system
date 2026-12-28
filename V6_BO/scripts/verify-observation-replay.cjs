'use strict';
// Replay a locally retained response in a private temporary store. Keep the
// source receipt clock, and allow the store to stamp its actual new write.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const assert=require('node:assert/strict'),crypto=require('node:crypto');
const {retainStockObservation,readObservedStock}=require('../src/core/stock-observation-store');
const {publishObservation}=require('../src/core/observation-publication');
const [source,output]=process.argv.slice(2);
const bytes=fs.readFileSync(source),record=JSON.parse(bytes);
const {rawStock:stock,observedAt,context,observationHash}=record;
const {symbol,provider,priceBasis}=stock;
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-replay-'));
try{
 const write=()=>retainStockObservation(root,{stock,observedAt,context});
 const read=(asOf,untilHash)=>readObservedStock(root,symbol,{provider,priceBasis,asOf,untilHash});
 const first=write();
 assert.equal(first.changed,true);
 assert.deepEqual(first.stock,record.stock);
 const file=path.join(root,fs.readdirSync(root,{recursive:true}).find(f=>f.endsWith('000001.json')));
 const original=fs.readFileSync(file),entry=JSON.parse(original);
 assert.equal(read(entry.recordedAt-1).stock,null);
 assert.throws(()=>read(entry.recordedAt-1,entry.observationHash),/截点/);
 assert.deepEqual(read(entry.recordedAt,entry.observationHash).stock,record.stock);
 const repeat=write();
 assert.equal(repeat.changed,false);
 assert.equal(repeat.observationHash,entry.observationHash);
 assert.equal(publishObservation(file,bytes.toString()),false);
 assert.deepEqual(fs.readFileSync(file),original);
 assert.deepEqual(fs.readFileSync(source),bytes);
 const after=read(Date.now());
 assert.equal(after.observationCount,1);
 assert.deepEqual(after.stock,record.stock);
 fs.writeFileSync(output,JSON.stringify({scope:'isolated immutable re-publication of retained stock, actual new write time',
  symbol,provider,priceBasis,sourceHash:hash(bytes),observationHash,observedAt,recordedAt:entry.recordedAt,
  replayHash:entry.observationHash,unchangedSha256:hash(original),allBarsIdentical:stock.bars.length,
  beforeWriteInvisible:true,atWriteMatches:true,duplicateAdded:0,overwriteRefused:true,sourceUnchanged:true},null,2)+'\n',{flag:'wx'});
}finally{fs.rmSync(root,{recursive:true,force:true});}
