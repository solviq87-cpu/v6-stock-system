'use strict';
const path=require('node:path'),fs=require('node:fs'),os=require('node:os');
const {createPaperApplicationService}=require(path.resolve('src/core/paper-application-service'));
const day='2026-11-05',next='2026-11-06',at=(d,t='10:00:00')=>Date.parse(d+'T'+t+'+08:00');
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'paper-expiry-'));
try{for (const [i,timeInForce]of [['DAY'],{value:'DAY'},null,42,'DAY ','DAY','GTC',undefined].entries()){
 const file=path.join(tmp,i+'.json');
 const get=now=>createPaperApplicationService({file,clock:()=>now,calendar:{isOpen:d=>[day,next].includes(d)}});
 const init=get(at(day)), after=get(at(next));
 init.initialize(2005);
 const order={orderId:'buy',tradeDate:day,symbol:'600000',side:'buy',quantity:100,limitPrice:10,...(timeInForce===undefined?{}:{timeInForce})};
 const quote={symbol:order.symbol,tradeDate:next,timestamp:at(next),source:'simulated',suspended:false,tradable:true,volumeUnit:'shares',volume:10000,lowerLimit:9,upperLimit:11,price:10};
 const record={timeInForce};
 try{
  init.submit(order);record.submit=true;
  record.closeReserved=get(at(day,'15:00:00')).reconcile().reservedCash;
  after.fill('buy','id',quote);record.nextDayFill=true;
 }catch(e){record.rejected=e.message;}
 const result=after.read();record.cash=result.account.cash;record.events=result.account.events.length;
 console.log(JSON.stringify(record));
}}finally{fs.rmSync(tmp,{recursive:true,force:true});}
