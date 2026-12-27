'use strict';
const fs=require('fs'),path=require('path'),a=require('node:assert/strict'),lines=require('node:readline'),crypto=require('crypto');
const root=path.resolve(process.argv[2],'V6_BO');
const {classifyObservedMarket}=require(root+'/src/core/observed-market-regime');
const digest=x=>crypto.createHash('sha256').update(x).digest('hex');
const sources=Object.fromEntries(['server.js','src/core/observed-market-regime.js','src/core/market-breadth.js','src/core/return-distribution.js'].map(f=>[f,digest(fs.readFileSync(root+'/'+f))]));
const io=lines.createInterface({input:process.stdin});
io.on('line',s=>{
 const snapshot=JSON.parse(s);
 a.equal(snapshot.historicalOnly,true);
 const r=classifyObservedMarket(snapshot,{asOf:Date.parse(snapshot.retrievedAt)});
 a.equal(r.usable,false);a.equal(r.breadth.decisionUsable,false);a.equal(r.weights,null);a.equal(r.regime,null);
 console.log(JSON.stringify({sha:digest(s),result:r,sources}));
});
