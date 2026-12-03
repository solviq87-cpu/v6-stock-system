'use strict';
// Synthetic transport bytes, real original center/receipt journal/output files.
// This never contacts a provider, account, production service or notification.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketDataCenter}=require('../src/core/market-data-center');
const archive=require('../src/core/market-data-evidence');
const dates=[];for(let t=Date.UTC(2025,0,1);dates.length<32;t+=86400000)if(![0,6].includes(new Date(t).getUTCDay()))dates.push(new Date(t).toISOString().slice(0,10));
const now=Date.parse(dates.at(-1)+'T15:10:00+08:00');
function feed(provider){return {source:'imported',provider,datasetId:'quant-history-import',asOf:dates.at(-1),observedAt:now,volumeUnit:'shares',amountUnit:'CNY',amountBasis:'actual-unadjusted-turnover',priceAdjustment:{mode:'unadjusted',provider},stocks:[{symbol:'600000',market:'main',bars:dates.map(date=>({date,open:10,high:10.2,low:9.8,close:10,volume:10000,amount:100000,suspended:false,complete:true}))}]};}
function fixture(t,{secondary=true}={}){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-quant-history-import-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const primary=feed('eastmoney-public-history'),reference=feed('baostock'),outputFile=path.join(dir,'history.json'),secondaryFile=path.join(dir,'reference.json'),evidenceRoot=path.join(dir,'evidence');
 let clock=now;
 const center=createMarketDataCenter({url:'https://data.example.org/history',provider:primary.provider,datasetId:primary.datasetId,outputFile,evidenceRoot,
  ...(secondary?{secondaryFile}:{}),clock:()=>clock,fetchImpl:async()=>new Response(JSON.stringify(primary),{status:200,headers:{'content-type':'application/json'}})});
 const sync=async()=>{fs.writeFileSync(secondaryFile,JSON.stringify(reference));return center.sync();};
 return {primary,reference,center,sync,outputFile,evidenceRoot,advance:value=>{clock=value;}};
}
function quarantined(f,result){
 assert.equal(result.updated,false,JSON.stringify(result));assert.equal(result.evidence?.status,'quarantined',JSON.stringify(result));
 assert.equal(fs.existsSync(f.outputFile),false,'invalid complete-history handoff must not publish a file');
 const records=archive.readReceipts(f.evidenceRoot,{provider:f.primary.provider,datasetId:f.primary.datasetId,verifyRaw:true});
 assert.equal(records.length,1);assert.equal(records[0].data.status,'quarantined');
 assert.equal(archive.readRaw(f.evidenceRoot,records[0].data.rawEvidence).toString('utf8'),JSON.stringify(f.primary));
}
for(const flag of ['complete','closed','isClosed','final'])test('actual historical import quarantines explicitly incomplete '+flag,async t=>{
 const f=fixture(t);f.primary.stocks[0].bars.at(-1)[flag]=false;quarantined(f,await f.sync());
});
for(const [level,field]of [['dataset','knownAt'],['stock','recordedAt'],['bar','knownAt'],['bar','firstKnownAt'],['bar','availableAt'],['bar','receivedAt'],['bar','recordedAt'],['bar','retrievedAt'],['bar','sourceTimestamp'],['bar','quoteAt']])test('actual historical import quarantines future '+level+'.'+field,async t=>{
 const f=fixture(t),row=level==='dataset'?f.primary:level==='stock'?f.primary.stocks[0]:f.primary.stocks[0].bars.at(-1);row[field]=now+1;quarantined(f,await f.sync());
});
test('history clock aliases cannot hide invalid civil dates, 24:00, or unknown declared knowledge',async t=>{
 for(const bad of ['2025-02-30T15:10:00+08:00','2025-02-13T24:00:00+08:00',null]){
  const f=fixture(t);f.primary.stocks[0].bars.at(-1).knownAt=bad;quarantined(f,await f.sync());
 }
});
test('existing secondary source pre-close gate already protects the real receipt append',async t=>{
 const f=fixture(t);f.reference.observedAt=now-60000;const r=await f.sync();quarantined(f,r);assert.match(r.error,/15:10|完成日线/);
});
test('valid legacy and explicit daily receipts remain accepted, and a later incomplete response preserves the prior output',async t=>{
 const f=fixture(t);for(const stock of f.primary.stocks)for(const b of stock.bars){b.knownAt=Date.parse(b.date+'T15:10:00+08:00');b.sourceTimestamp=null;b.quoteAt=null;}
 const accepted=await f.sync();assert.equal(accepted.updated,true,JSON.stringify(accepted));assert.equal(accepted.evidence.status,'admitted');
 const before=fs.readFileSync(f.outputFile);f.primary.stocks[0].bars.at(-1).complete=false;
 const later=await f.sync();assert.equal(later.updated,false);assert.equal(later.evidence.status,'quarantined');assert.deepEqual(fs.readFileSync(f.outputFile),before);
 assert.equal(f.center.status().canTrade,false);
});
for(const kind of ['unfinished','late-knowledge'])test('original immutable-raw replay cannot cure '+kind+' by waiting',async t=>{
 const f=fixture(t),bar=f.primary.stocks[0].bars.at(-1);
 if(kind==='unfinished')bar.complete=false;else bar.knownAt=now+1;
 const first=await f.sync();quarantined(f,first);f.advance(now+86400000);
 const later=await f.center.replay({quarantineId:first.evidence.id,reviewerId:'isolated-quant-reviewer',reason:'isolated original-byte replay after one day',requestId:'quant_original_replay_'+kind.replaceAll('-','_')});
 assert.equal(later.updated,false);assert.equal(later.evidence.status,'quarantined');assert.equal(fs.existsSync(f.outputFile),false);
 const events=archive.readReceipts(f.evidenceRoot,{provider:f.primary.provider,datasetId:f.primary.datasetId,verifyRaw:true});assert.equal(events.length,2);
 assert.ok(events.every(e=>e.data.status==='quarantined'));assert.equal(events[1].data.replayOf,first.evidence.id);assert.equal(events[1].data.receivedAt,events[0].data.receivedAt);
 assert.deepEqual(archive.readRaw(f.evidenceRoot,events[1].data.rawEvidence),archive.readRaw(f.evidenceRoot,events[0].data.rawEvidence));
});
