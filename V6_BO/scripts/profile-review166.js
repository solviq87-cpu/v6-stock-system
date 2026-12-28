'use strict';
// Run on a private copy. The records are never exported.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const store=require('../src/core/research-workspace-store');
const {readPickReviewResearch}=require('../src/core/daily-pick-review');
const root=path.resolve(process.argv[2]),day='2026-12-18',workspaceRoot=path.join(root,'observations');
const now=Number(process.argv[3]),read=store.readEvents;
const samples=[];
let calls;
store.readEvents=function(file,options){
 const rows=read(file,options);
 if(rows.length)calls.push([path.basename(file),rows.length]);
 return rows;
};
for(let i=0;i<5;i++){
 calls=[];
 const start=performance.now(),result=readPickReviewResearch({day,root,now,workspaceRoot});
 const ms=performance.now()-start;
 if(result.producerReview.sourceHashes.length!==183||result.status!=='no-freeze')throw Error('unexpected input');
 samples.push({ms:Math.round(ms*100)/100,calls,sha256:crypto.createHash('sha256').update(JSON.stringify(result)).digest('hex')});
}
console.log(JSON.stringify({now,node:process.version,samples}));
