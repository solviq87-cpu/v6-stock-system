#!/usr/bin/env node
'use strict';
// #168 FN103/104/106/109 STR08. Reuse the old matrix setup ONLY.
// A declared receipt for a different exchange, symbol or adjustment
// must not certify the stock on the enclosing daily bar.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const req=require('node:module').createRequire(path.resolve('server.js'));
const base=path.resolve('../docs/validation/fayo-1151-evidence/fields');
function setup(file,stop,names){
 const source=fs.readFileSync(path.join(base,file),'utf8');
 const cut=source.indexOf(stop);assert.ok(cut>0);
 return Function('require',source.slice(source.indexOf("'use strict';"),cut)+'\nreturn {'+names+'}')(req);
}
const {history}=setup('historical_upload.cjs','const {createFixture}','history');
const {payload,trial}=setup('historical_cache.cjs','const metrics=','payload,trial');
const {validateUpload,validateLedgerUpload}=req('./src/strategy/research-upload-validator');
const report={isolated:true,external:false,controls:0,adverse:0,hits:{},missed:[]};
const groups=['sourceReceipt','quality','feed','feed.quality','sourceReceipt.quality'];
const variants={
 same:bar=>({symbol:'600519.SH',exchange:'SSE',priceBasis:'unadjusted',statusKnownAt:bar.statusKnownAt,tradeDate:bar.date}),
 prefix:()=>({symbol:'SH600519',exchange:'SH'}),
 wrongSymbol:()=>({symbol:'000001'}),
 wrongCode:()=>({code:'000001'}),
 wrongExchange:()=>({exchange:'SZSE'}),
 adjusted:()=>({priceBasis:'qfq'}),
 futureStatus:()=>({statusKnownAt:Date.now()+86400000}),
 futureDay:()=>({tradeDate:'2099-12-30'})
};
for(const level of groups)for(const [key,patch]of Object.entries(variants)){
 const b=history(),p=payload();
 b.strictLedgerEvidence=true;
 for(const bar of [b.stocks[0].bars[26],p.rows[26]]){
  let part=bar;
  for(const field of level.split('.'))part=part[field]??={};
  Object.assign(part,patch(bar));
 }
 const status={validationScan:validateUpload(b)===null,validationLedger:validateLedgerUpload(b)===null,...trial(p)};
 const id=level+'.'+key;
 if(key==='same'||key==='prefix'){
  report.controls++;
  if(!Object.values(status).every(Boolean))report.missed.push({id,status});
 }else{
  report.adverse++;
  for(const [k,allowed]of Object.entries(status))if(allowed)(report.hits[k]??=[]).push(id);
 }
}
console.log(JSON.stringify(report));
assert.deepEqual(report.missed,[]);assert.deepEqual(report.hits,{});
