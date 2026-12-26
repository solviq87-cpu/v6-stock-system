const fs=require('fs'),vm=require('vm'),req=require('module').createRequire(process.cwd()+'/server.js');
const S=req('./src/core/wb129-strategy-pools.cjs'),A=req('./analysis'),Y=req('./src/core/trend-pool-order'),M=req('./myrules');
const txt=fs.readFileSync('server.js','utf8'),small=vm.runInNewContext('('+txt.match(/function capTooSmall\(s\).*$/m)[0]+')');
const now=Date.parse('2026-12-25T12:00:00+08:00'),base={code:'600000',capSource:'tencent',capKnownAt:now,trendScore:70,trendSource:'ths',pctChange:2,distanceToHigh60Pct:8,priceSource:'tencent',avgTurnover:5e8,riskScore:20,finalScore:90};
const run=(n,extra={})=>{const r=S.verifyMainScreenUniverse([{...base,totalMarketCapCny:n==null?null:n*1e8,...extra}],{asOf:now});
return {bucket:['admitted','unknown','rejected'].find(k=>r[k].length),preferred:r.admitted[0]?.preferredTotalCap??null,reasons:r.rejected[0]?.reasons||r.unknown[0]?.unknown}};
let fails=[];
for(const n of [10,29,30,39,49.99,50,100,150,150.01,200,299.99,300,300.01,500,2000,null]){
 const r=run(n);console.log(JSON.stringify({totalYi:n,...r}));if(n==null?r.bucket!=='unknown':r.bucket!=='admitted'||r.preferred!==(n>=50&&n<=300))fails.push(n);
}
for(const [extra,expect] of [[{isST:true},'rejected'],[{riskScore:99},'rejected'],[{code:'300750'},'rejected'],[{pctChange:9},'rejected'],[{capKnownAt:now+1},'unknown'],[{capKnownAt:0},'unknown'],[{capSource:''},'unknown']]){
 const r=run(200,extra);console.log(JSON.stringify({extra,...r}));if(r.bucket!==expect)fails.push(extra)
}
const rows=Array.from({length:30},()=>({close:10,high:10.1,low:9.9,pct:0}));
for(const f of [null,29,35,39.999,40,49.949,49.96,50,99.99,100,100.01,150,200,300,301,501]){
 const floatCap=f===null?null:f*1e8,hg=A.trendHygiene(rows,10,floatCap),stock={code:base.code,floatCap,price:10};
 const first=M.evaluateOne({stock,rows}).items[0];
 if(f!=null&&hg.capOk!==(f>=50))fails.push(f);
 console.log(JSON.stringify({floatYi:f,trend:hg.capOk,display:hg.capYi,sharedExcluded:small(stock),smallYang:Y.smallYangBoard([{capYi:hg.capYi,capOk:hg.capOk}]).items.length,firstRule:first.unknown?null:first.ok}));
}
const empty=S.verifySameStockSourceConsistency();console.log(JSON.stringify({empty:empty.consistent,counts:empty.gate.counts}));if(empty.consistent)fails.push('empty');
if(fails.length)process.exitCode=1;
