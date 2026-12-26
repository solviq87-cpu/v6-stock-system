'use strict';
const {createRequire}=require('node:module'),read=createRequire(process.cwd()+'/V6_BO/server.js');
const {auctionSourceRows}=read('./src/core/auction-source-rows');
const doc=read('../docs/validation/fayo-1149-opening180.json');
const t=doc.liveCutoff.indicative.find(q=>q.code==='002617'),now=t.knownAt,day=t.day;
const valid={code:t.code,price:t.price,preClose:t.preClose,tradeDate:day,priceBasis:'unadjusted',
 quoteAt:now-15001,receivedAt:now-10000,sector:'隔离对照',listedDate:'20110905',floatCap:35e8,mktcap:350e8};
const cases={
 valid:{}, old:{tradeDate:'2026-12-18',quoteAt:Date.parse('2026-12-18T14:59:00+08:00')},
 futureReport:{receivedAt:now+1},futureSource:{sourceAt:now+1},futureKnown:{knownAt:now+1},
 validBase:{quoteFreshness:'stale',quoteMissingReason:'stale',canNotify:false,baseAnalysisAllowed:true},
 withdrawn:{withdrawn:true},conflict:{preClose:t.preClose+0.01},priorSession:{quoteAt:Date.parse(day+'T09:14:59+08:00')},
 wrongCode:{code:'600000'},misordered:{receivedAt:now-15002},unknown:{floatCap:null},hugeTotal:{mktcap:360e8},
 smallTotal:{mktcap:40e8},conflictingIdentity:{symbol:'600000'},badFloat:{floatCap:-1}};
const result=[];
for(const quoteSource of ['eastmoney','tencent'])for(const [label,patch] of Object.entries(cases)){
 const input=Object.freeze({...valid,quoteSource,...patch});
 const x=auctionSourceRows([input],2,now,{day,indicativeObserved:[Object.freeze(t)]});
 const r=x[0];const expected=['valid','validBase','hugeTotal','smallTotal'].includes(label)?valid.floatCap:null;
 const ok=x.length===1&&r?.floatCap===expected&&r.price===t.price&&r.quoteAt===t.quoteAt&&r.receivedAt===t.receivedAt&&r.canNotify===false&&r.canTrade===false;
 result.push({label,quoteSource,expected,actual:r?.floatCap,ok});
}
console.log(JSON.stringify({moduleSHA256:require('node:crypto').createHash('sha256').update(require('node:fs').readFileSync(read.resolve('./src/core/auction-source-rows'))).digest('hex'),revision:require('node:fs').existsSync('.git')&&require('node:child_process').execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),t,valid,cases,result},null,2));
if(!result.every(x=>x.ok))process.exitCode=1;
