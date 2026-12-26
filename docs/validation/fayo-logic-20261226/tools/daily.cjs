const fs=require('fs'),vm=require('vm'),src=fs.readFileSync('public/nova/tianshu.html','utf8');
const f=vm.runInNewContext('('+src.slice(src.indexOf('function learningNewOutcomeRow('),src.indexOf('/* /E1 通用摘要'))+')');
const now=Date.parse('2026-12-25T09:25:00+08:00');
let misses=0;
for(const [finishedAt,state,newOutcomes,want] of [[now-1000,'success',0,true],[now,'success',2,true],[now-86400000,'success',2,false],[now+1,'success',5,false],[Number.MAX_SAFE_INTEGER,'success',4,false],[now,'running',8,false],[now,'success',null,false]]){
 let value;try{value=f({status:{operation:{finishedAt,state,newOutcomes}}},now)[1]}catch(e){value=e.name}
 const ok=want?value.startsWith(newOutcomes+' 个'):value.startsWith('未判定');
 console.log(JSON.stringify({now,finishedAt,state,newOutcomes,value,ok}));if(!ok)misses++;
}
process.exitCode=Number(misses>0);
