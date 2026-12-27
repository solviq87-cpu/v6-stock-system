'use strict';
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(process.argv[2],'V6_BO'),local=path.resolve(process.argv[3]);
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
const {quoteMeasureFields}=require(root+'/src/core/quote-observation-view');
const {exchangeTurnover}=require(root+'/src/server/exchange-roster');
const script=fs.readFileSync(root+'/src/server/exchange-roster.js','utf8');
const start=script.indexOf('function compareShares('),end=script.indexOf('\n}',start);
assert(start>0&&end>start);
const fragment=script.slice(start,end+2);
const compare=vm.runInNewContext('('+fragment+')',{});
const map=JSON.parse(fs.readFileSync(local+'/paired-quote.json')),rows=JSON.parse(fs.readFileSync(local+'/native-comparisons.json'));
const summary={fragmentSha:sha(fragment),rosterSourceSha:sha(script),measureSourceSha:sha(fs.readFileSync(root+'/src/core/quote-observation-view.js')),
 checked:Object.keys(map).length,units:{},star:{},turnover:rows.length,consistent:0,different:[],ineligibleLate:0};
for(const [c,x] of Object.entries(map)){
 const r=quoteMeasureFields({volume:Number(x.volume),volumeUnit:x.unit});
 assert.equal(r.volumeShares,Number(x.volume)*(x.unit==='lots'?100:1));
 summary.units[x.unit]=(summary.units[x.unit]||0)+1;
 if(c.startsWith('688'))summary.star[c]=r.volumeShares;
}
for(const row of rows){
 const value=compare({floatShares:row.floatShares,receivedAt:row.rosterReceivedAt},row.volumeShares,row.turnover,row.quoteReceivedAt);
 assert.equal(value.recomputedTurnover,row.recomputed);
 assert(!value.canTrade&&!value.canTrain&&!value.canNotify);
 if(value.comparison==='different')summary.different.push(row.code);else summary.consistent++;
 const m={code:row.code,tradeDate:'2026-12-25',source:'tencent',scope:'market-close',retrospective:true,canTrade:false,canTrain:false,canNotify:false,
   volumeShares:row.volumeShares,turnoverUnit:'percent',turnover:row.turnover,checkedAt:row.quoteReceivedAt,availableAt:row.quoteReceivedAt};
 // Negative control. Never insert a later, unsigned workbook into the runtime WeakMap.
 if(exchangeTurnover(m,{day:'2026-12-26',receivedAt:row.rosterReceivedAt})===null)summary.ineligibleLate++;
}
assert.equal(summary.ineligibleLate,summary.turnover);
summary.scope='Arithmetic only, original pure comparator. A later operator workbook is not an authenticated same-day receipt.';
console.log(JSON.stringify(summary,null,2));
