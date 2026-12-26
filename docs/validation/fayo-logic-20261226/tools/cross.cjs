const req=require('module').createRequire(process.cwd()+'/server.js'),fs=require('fs'),vm=require('vm');
const Y=req('./src/core/trend-pool-order'),M=req('./myrules'),A=req('./analysis');
const src=fs.readFileSync('server.js','utf8'),small=vm.runInNewContext('('+src.match(/function capTooSmall\(s\).*$/m)[0]+')');
const universe=req('./src/core/wb129-strategy-pools.cjs').verifyMainScreenUniverse;
const t=Date.parse('2026-12-25T10:00:00+08:00'),sample={code:'600000',capSource:'fixture',capKnownAt:t,trendScore:70,trendSource:'fixture',pctChange:2,distanceToHigh60Pct:8,priceSource:'fixture',avgTurnover:5e8,riskScore:20,finalScore:90};
const rows=Array.from({length:30},()=>({close:10,high:10.1,low:9.9,pct:0}));
for(const [total,float] of [[35,30],[100,39],[150,49.96],[150.01,80],[200,39],[200,40],[200,49.96],[200,80],[200,180],[300,300],[500,120],[500,null],[null,80]]){
 const stock={...sample,price:10,floatCap:float==null?null:float*1e8,totalMarketCapCny:total==null?null:total*1e8};
 const m=universe([stock],{asOf:t}),h=A.trendHygiene(rows,10,stock.floatCap),y=Y.smallYangBoard([h]);
 const first=M.evaluateOne({stock,rows}).items[0];
 console.log(JSON.stringify({total,float,screen:['admitted','unknown','rejected'].find(k=>m[k].length),preferred:m.admitted[0]?.preferredTotalCap??null,sharedExcluded:small(stock),trendCapOk:h.capOk,smallYangRemoved:y.rejected.capital===1,firstRule:first.unknown?null:first.ok}));
}
