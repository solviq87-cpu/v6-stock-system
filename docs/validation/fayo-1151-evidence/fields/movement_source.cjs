#!/usr/bin/env node
'use strict';
// #168 C38 POOL08. Isolated quote, three previous daily observations,
// original scanner and two public views. No transport or notifications.
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const script=path.resolve('tests/fayo-1151-movement-publication.test.js'),src=fs.readFileSync(script,'utf8'),end=src.indexOf("\ntest('");
assert.ok(end>0);
const {fixture,now,publishedAt,days}=Function('require',src.slice(0,end)+'\nreturn {fixture,now,publishedAt,days}')(require('node:module').createRequire(script));
function variants(cutoff){
 return {asOf:{asOf:cutoff+1},feedRisk:{feed:{quality:{revoked:true}}},receiptRisk:{sourceReceipt:{withdrawn:true}},
  receiptQuality:{sourceReceipt:{quality:{sourceConflict:true}}},receiptDay:{sourceReceipt:{knownAt:cutoff+1}},
  receiptDeadline:{sourceReceipt:{validUntil:now-1}},feedDelay:{feed:{quality:{expiresAt:now-1}}},
  feedTime:{feed:{quality:{firstKnownAt:cutoff+1}}}};
}
(async()=>{
 const load=p=>import(require('node:url').pathToFileURL(path.resolve('public/nova',p)));
 const {poolStateResult,POOLS}=await load('market.js'),{poolBoard}=await load('muse-wiring-shell.mjs');
 const pool=POOLS.find(p=>p[0]==='movement');
 const base=JSON.parse(JSON.stringify(await fixture().read())),hits={};
 const view=(record)=>{
  const state={snapshotDay:days[3],stocksAt:publishedAt,stocksVersion:'a'.repeat(64),abMove:record};
  return [poolStateResult(pool,state,now).items.length,poolBoard({'/api/state':state},'edit',{now}).find(p=>p.id==='movement').state];
 };
 assert.deepEqual(view(base),[1,'ready']);
 let controls=1,negative=0;
 for(const layer of ['quote','history','bar','visible','visibleHistory']){
  const history=layer==='history'||layer==='bar'||layer==='visibleHistory';
  const cutoff=history?fixture().k.receivedAt:publishedAt;
  const edits={normal:{feed:{quality:{knownAt:cutoff}},sourceReceipt:{quality:{withdrawn:false},validUntil:now}},...variants(cutoff)};
  hits[layer]=[];
  for(const [key,patch]of Object.entries(edits)){
   let exposed;
   if(layer.startsWith('visible')){
    const record=JSON.parse(JSON.stringify(base)),row=record.items[0];
    Object.assign(history?row.historyEvidence:row,patch);
    const [count,status]=view(record);
    if(key==='normal')assert.deepEqual([count,status],[1,'ready']);
    exposed=count>0||status==='ready';
   }else{
    const f=fixture();
    Object.assign(layer==='quote'?f.q:layer==='history'?f.k:f.k.rows[1],patch);
    const record=await f.read();
    exposed=record.items.length>0||record.total>0;
   }
   if(key==='normal'){assert.ok(exposed,layer);controls++;}
   else {negative++;if(exposed)hits[layer].push(key);}
  }
 }
 console.log(JSON.stringify({isolated:true,controls,negative,hits}));
 assert.equal(Object.values(hits).flat().length,0);
})().catch(e=>{console.error(e.message);process.exitCode=1;});
