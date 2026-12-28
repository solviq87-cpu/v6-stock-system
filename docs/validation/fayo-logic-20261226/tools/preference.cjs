const req=require('node:module').createRequire(process.cwd()+'/server.js');
const {verifyMainScreenUniverse:screen}=req('./src/core/wb129-strategy-pools.cjs');
const t=Date.parse('2026-12-25T10:00:00+08:00'),r={code:'600000',capSource:'fixture-for-contract-only',capKnownAt:t,trendScore:70,trendSource:'fixture',pctChange:2,distanceToHigh60Pct:8,priceSource:'fixture',avgTurnover:5e8,riskScore:20,finalScore:90};
let fail=0;
for(const yi of [10,29,30,39,49.99,50,100,150,150.01,200,299.99,300,300.01,500,2000,null]){
 const row={...r,totalMarketCapCny:yi===null?null:yi*1e8};
 const v=screen([row],{asOf:t}),bucket=['admitted','unknown','rejected'].find(k=>v[k].length),a=v[bucket][0];
 const ok=yi===null?bucket==='unknown':bucket==='admitted'&&a.score===90&&a.preferredTotalCap===(yi>=50&&yi<=300);
 console.log(JSON.stringify({yi,bucket,preferred:a.preferredTotalCap??null,score:a.score,ok}));if(!ok)fail++;
}
for(const [extra,want] of [[{riskScore:99},'rejected'],[{isST:true},'rejected'],[{code:'300750'},'rejected'],[{pctChange:9},'rejected'],[{capKnownAt:t+1},'unknown'],[{capSource:''},'unknown'],[{capUnit:'亿元'},'unknown'],[{capConflict:true},'unknown'],[{totalMarketCapCny:null,floatCap:1e10},'unknown']]){
 const v=screen([{...r,totalMarketCapCny:200e8,...extra}],{asOf:t}),got=['admitted','unknown','rejected'].find(k=>v[k].length);console.log(JSON.stringify({extra,want,got,ok:want===got}));if(want!==got)fail++;
}
process.exitCode=Number(fail>0)
