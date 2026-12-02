const {quoteUseEligibility}=require(process.argv[2]+'/src/core/quote-observation-view');
const begin=Date.parse('2026-12-02T10:20:00+08:00');
const rows=Array.from({length:3000},(_,n)=>({code:String(600000+n),price:10,quoteSource:'eastmoney',quoteMode:'live',canNotify:true,canTrade:true,quoteAt:begin-(n%1000),receivedAt:begin-0}));
function run(){
 let accepted=0,checksum=0;const start=process.cpuUsage(),p=performance.now();
 for(let i=0;i<20;i++)for(const q of rows){const v=quoteUseEligibility(q,begin+i);accepted+=Number(v.canNotify);checksum+=v.quoteAgeMs;}
 return {cpuMs:Object.values(process.cpuUsage(start)).reduce((a,b)=>a+b)/1000,wallMs:performance.now()-p,accepted,checksum};
}
run();console.log(JSON.stringify(Array.from({length:3},run)));
