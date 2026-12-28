import {pathToFileURL} from 'node:url';
const c=await import(pathToFileURL(process.cwd()+'/public/nova/close-review.js'));
let fails=0;
for(const [code,yi,want] of [['600000',29,false],['000001',49.999,false],['003025',50,true],['600000',150.01,true],['600000',200,true],['600000',300,true],['600000',300.01,false],['600000',500,false],['600000',null,null],['000001','100',null],['000001',0,null],['300750',100,null]]){
 const row={code,totalCap:typeof yi==='number'?yi*1e8:yi,floatCap:100e8};
 const facts=c.capPreferenceFacts?.(row),result=facts?.length?facts[0][1].startsWith('在偏好'):null;
 console.log(JSON.stringify({code,yi,want,result,ok:result===want}));if(result!==want)fails++;
}
process.exitCode=Number(fails>0)
