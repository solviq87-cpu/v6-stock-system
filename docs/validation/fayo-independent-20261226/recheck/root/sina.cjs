'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),z=require('node:zlib'),req=require('node:module').createRequire(require('node:path').resolve('server.js'));
const [, ,source,root,symbol]=process.argv;
const row=JSON.parse(z.gunzipSync(fs.readFileSync(source))).find(x=>x.meta.symbol===symbol);
const {fetchSinaHistory}=req('./src/research/public-history-fallback');
const {archiveRawEvidence}=req('./src/core/stock-observation-research');
const {retainStockObservation}=req('./src/core/stock-observation-store');
(async()=>{
 const fresh=await fetchSinaHistory({symbol,historyDays:180},{clock:()=>row.meta.retrievedAt,request:async url=>{assert.equal(url,row.meta.requestUrl);return {raw:Buffer.from(row.raw),status:Number(row.meta.http)}}});
 assert.equal(fresh.rawHash,row.meta.rawHash);
 const context={sourceEvidence:fresh.provenance,units:fresh.units,rawEvidence:archiveRawEvidence(root,fresh.rawEvidence)};
 const result=retainStockObservation(root,{stock:fresh.stock,observedAt:fresh.retrievedAt,context});
 console.log(JSON.stringify({hash:result.observationHash,raw:fresh.rawHash,at:fresh.retrievedAt}));
})().catch(e=>{console.error(e);process.exitCode=1});
