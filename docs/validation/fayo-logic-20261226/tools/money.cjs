const req=require('node:module').createRequire(process.cwd()+'/server.js');
const T=req('./src/core/trading-fees');
let checks=0,count=0,sample=[],badFee=0;
for(const minFee of [0,5])for(let i=200;i<=5000;i++){
 const policy={minFee,version:'audit',feeBps:minFee?2.5:0,sellTaxBps:5,transferBps:0};
 for(const lots of [1,3])for(const delta of [-.01,0,.01]){
  const budget=i*lots+minFee+delta;
  const actual=T.maxAffordableQuantity({budget,price:i/100,tradeDate:'2026-12-25',policy});
  const want=100*(lots-Number(delta<0));checks++;
  if(actual!==want){count++;if(sample.length<5)sample.push({minFee,price:i/100,budget,actual,want})}
 }
 const y=T.tradingFees({side:'sell',price:i/100,quantity:100,tradeDate:'2026-12-25',policy:{...policy,feeBps:2.5,minFee:5,transferBps:0.1}});
 if(Math.floor((500000+i*51+500)/1000)!==Math.round(100*y.total))badFee++;
}
console.log(JSON.stringify({checks,count,sample,badFee}));process.exitCode=Number(count+badFee>0)
