'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const {createFixture}=require(process.cwd()+'/tests/helpers/v6-studio-fixture');
const seed=[
 {code:'600000',mktcap:28e8},{code:'600001',mktcap:390e8},
 {code:'600002',mktcap:120,mktcapUnit:'亿元'},
 {code:'600003',mktcap:100e8,retracted:true},
 {code:'600004',mktcap:130e8,exchange:'SZSE'},
 {code:'600005',mktcap:100e8,floatCap:150e8}];
async function run(){
 const original=fs.readFileSync('server.js','utf8'),anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 assert.equal(original.split(anchor).length,2);
 const serverSource=original.replace(anchor,()=>anchor+'\nS.stocks='+JSON.stringify(seed)+'.map((x,i)=>({price:10,pct:0,quoteSource:"tencent",quoteAt:Date.now()-20000,receivedAt:Date.now()-18000,name:"隔离"+i,...x}));S.stocksAt=Date.now();\n');
 const systemNow=Date.now,offset=Date.parse('2026-12-28T10:30:00+08:00')-systemNow();
 let f;
 try{Date.now=()=>systemNow()+offset;f=await createFixture({count:0,clockOffsetMs:offset,serverSource})}finally{Date.now=systemNow}
 const route='/api/decision-center/visuals',proof={seed,route,sha:require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),calls:[]};
 try{
  for(const role of ['view','edit']){
   const r=await fetch('http://127.0.0.1:'+f.port+route,{headers:{Authorization:'Bearer '+(role==='edit'?f.token:f.viewerToken)},signal:AbortSignal.timeout(60000),redirect:'error'}),j=await r.json();
   proof.calls.push({role,status:r.status,day:j.day,ok:j.ok,locked:j.locked,heatmap:j.heatmap,canTrade:j.canTrade});
  }
  console.log(JSON.stringify(proof,null,2));
  for(const r of proof.calls){
   assert.equal(r.status,200);assert.equal(r.ok,true);assert.equal(r.canTrade,false);assert.equal(r.heatmap.inputCount,6);
   assert.deepEqual(r.heatmap.items.map(x=>[x.code,x.marketCapYuan]),[['600001',390e8],['600000',28e8]]);
  }
 }finally{await f.close()}
}
run().catch(e=>{console.error(e.message.slice(0,180));process.exitCode=1});
