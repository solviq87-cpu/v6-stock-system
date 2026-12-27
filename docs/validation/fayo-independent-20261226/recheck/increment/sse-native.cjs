'use strict';
// Run detached arithmetic only. No candidate data store, no notifications.
const fs=require('fs'),vm=require('vm'),os=require('os'),path=require('path'),A=require('assert/strict'),C=require('crypto');
A(Object.keys(os.networkInterfaces()).every(x=>x==='lo'));
const root=path.resolve(process.argv[2],'V6_BO');
const sha=x=>C.createHash('sha256').update(x).digest('hex');
const files=['em.js','src/core/public-market.js','src/core/quote-observation-view.js','src/core/stock-measurements.js','src/server/exchange-roster.js'];
const [pub,view,measure,exchange]=files.slice(1).map(f=>require(path.join(root,f)));
const script=fs.readFileSync(path.join(root,files[4]),'utf8');
const a=script.indexOf('function compareShares('),b=script.indexOf('\n}',a);
A(a>0&&b>a);
const fragment=script.slice(a,b+2);
const compare=vm.runInNewContext('('+fragment+')',{});
const input=JSON.parse(fs.readFileSync(process.argv[3]));
const results=[];
for(const row of input){
 const f=row.fields,c=row.code;
 const wire='v_sh'+c+'="'+f.join('~')+'";';
 const quote=pub.parse('tencent',wire,c);
 A.equal(quote.exchange,'SH');A.equal(quote.volume,row.shares);
 A.throws(()=>pub.parse('tencent',wire,'600000'));
 const input={code:c,volume:+f[6],volumeUnit:pub.tencentVolumeUnit(c),turnover:+f[38],floatCap:Math.round(+f[44]*1e8),mktcap:Math.round(+f[45]*1e8),
 price:+f[3],preClose:+f[4],open:+f[5],high:+f[33],low:+f[34],priceBasis:'unadjusted',amount:+f[37]*1e4,amountMethod:'reported',amountUnit:'CNY'};
 const m=measure.quoteNumbers(input),mv=view.quoteMeasureFields(input);
 A.equal(m.volumeShares,row.shares);A.equal(m.volumeShares,mv.volumeShares);A.equal(m.turnover,row.r2);
 A.equal(m.price,quote.price);A(quote.timestamp<row.receivedAt&&row.receivedAt<row.rosterReceivedAt);
 const run=den=>compare({floatShares:den,receivedAt:row.rosterReceivedAt},m.volumeShares,m.turnover,row.receivedAt);
 const paired=run(row.denominator),issue=run(row.issue);
 A.equal(paired.recomputedTurnover,row.r2);A.equal(paired.comparison,'consistent');
 A.equal(paired.availableAt,row.rosterReceivedAt);A.equal(issue.recomputedTurnover,row.wrongD);
 A(!paired.canNotify&&!paired.canTrade&&!paired.canTrain);
 const sample={source:'tencent',scope:'market-close',retrospective:true,canTrade:false,canNotify:false,canTrain:false,code:c,tradeDate:'2026-12-25',turnoverUnit:'percent',turnover:m.turnover,volumeShares:m.volumeShares,checkedAt:row.rosterReceivedAt,availableAt:row.receivedAt};
 // The later public ranking is not a verified roster. Never insert it in the private identity registry.
 const rejected=exchange.exchangeTurnover(sample,{day:'2026-12-27',receivedAt:row.rosterReceivedAt})===null;
 A(rejected);
 results.push({code:c,sourceAt:quote.timestamp,receivedAt:row.receivedAt,pairedAvailableAt:paired.availableAt,computedPct:paired.recomputedTurnover,wrongIssuePct:issue.recomputedTurnover,excludedFromRealTime:rejected,identityConflictRejected:true});
}
A.equal(results.length,3);
console.log(JSON.stringify({node:process.version,sha256:Object.fromEntries(files.map(f=>[f,sha(fs.readFileSync(path.join(root,f)))])),comparatorSha:sha(fragment),results,scope:'Actual held Tencent qt array re-encoded for the quote parser, not a direct transport capture. Pure native comparator and real late, unregistered roster rejection. No Shanghai capital integration is implied.'},null,2));
