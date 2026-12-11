'use strict';
// Two original pure APIs once each. No strategy scan, account file or network.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const ROOT=path.resolve(__dirname,'../../../..'),sha=b=>crypto.createHash('sha256').update(b).digest('hex');
assert.equal(process.env.V6_OPTIONAL_RESEARCH_FILE,undefined);
const native=require(path.join(ROOT,'V6_BO/src/core/strategy-portfolio-lab'));
const {ledgerBacktest}=require(path.join(ROOT,'V6_BO/src/strategy/position-ledger-backtest'));
const {validateFeeSchedules}=require(path.join(ROOT,'V6_BO/src/core/trading-fees'));
const calendarPath=path.join(ROOT,'V6_BO/config/research-calendar-2026.json'),calendar=JSON.parse(fs.readFileSync(calendarPath));
const dates=calendar.sessions.filter(x=>x.open).slice(0,44).map(x=>x.date);assert.equal(dates.length,44);
const stock={symbol:'600001',market:'main',priceBasis:'unadjusted',volumeUnit:'shares',bars:dates.map(date=>({date,open:10,high:10.1,low:9.9,close:10,volume:1000000,volumeUnit:'shares',priceBasis:'unadjusted',upperLimit:11,lowerLimit:9,isST:false,suspended:false,tradable:true}))};
const history={source:'simulated',priceBasis:'unadjusted',asOf:dates.at(-1),stocks:[stock]};
const feeSchedules=[{version:'synthetic-extraordinary-minimum-v1',effectiveFrom:dates[0],feeBps:0,minFee:2000,sellTaxBps:0,transferBps:0}];
const signals=[{system:'fourteen',symbol:'600001',date:dates[31],observedThrough:dates[31],verdict:'pass',provenance:'simulated-engine-entry-intent-not-strategy-match',evaluatorVersion:'synthetic-fixture-no-strategy-v1'}];
const config={initialCash:3000,maxPositions:1,allocationPct:1,startDay:31,lotSize:100,feeBps:0,sellTaxBps:0,slippageBps:0,feeSchedules};
const before=JSON.stringify({history,signals,config}),admission={},cases=[],calls={native:0,positionLedger:0};
try{validateFeeSchedules(feeSchedules);admission.feeSchedules={accepted:true};}catch(e){admission.feeSchedules={accepted:false,error:e.message};}
try{const c=native.checkConfig(config);admission.nativeConfig={accepted:true,allocationPct:c.allocationPct,minCommission:c.minCommission,feeScheduleMinimum:c.feeSchedules[0].minFee};}catch(e){admission.nativeConfig={accepted:false,error:e.message};}
if(admission.feeSchedules.accepted&&admission.nativeConfig.accepted){
 try{calls.native++;const full=native.replayStrategyPortfolios(structuredClone(history),structuredClone(signals),{config:structuredClone(config)});cases.push({id:'native',returned:true,full});}catch(e){cases.push({id:'native',returned:false,error:{name:e.name,message:e.message}});}
}
if(admission.feeSchedules.accepted){
 try{calls.positionLedger++;const full=ledgerBacktest({stocks:structuredClone(history.stocks),source:'simulated',priceBasis:'unadjusted',start:31,end:43,initialCash:3000,topN:1,holdDays:1,lotSize:100,feeBps:0,sellTaxBps:0,slippageBps:0,feeSchedules:structuredClone(feeSchedules),selectCandidates:(_,day)=>day===31?['600001']:[]});cases.push({id:'position-ledger',returned:true,full});}catch(e){cases.push({id:'position-ledger',returned:false,error:{name:e.name,message:e.message}});}
}
assert.equal(JSON.stringify({history,signals,config}),before);
console.log(JSON.stringify({schemaVersion:1,classification:'pure-simulated-extraordinary-admitted-fee-cash-boundary-not-market-return',calls,admission,
 input:{symbol:'600001',bars:44,dates,source:'simulated',allStatusAndOHLCVConstructed:true,calendarSha256:sha(fs.readFileSync(calendarPath)),calendarFirstObservedAt:calendar.firstObservedAt,calendarAuthenticated:calendar.sourceAuthenticated,historySha256:sha(JSON.stringify(history)),signalsSha256:sha(JSON.stringify(signals)),configSha256:sha(JSON.stringify(config)),feeSchedules},
 mapping:{commonInitialCash:3000,commonPrice:10,commonLotSize:100,commonIntentDay:dates[31],expectedBuyDay:dates[32],firstExitDay:dates[33],native:'fourteen synthetic pass at index31; allocationPct=1 is fraction of prior equity; all other families no signal',positionLedger:'selector only index31; one slot divides all cash, holdDays1; explicit end43',differentModelDefaults:'native maxDrawdownPct20/stopLossPct.08 retained; ledger risk defaults null; no later buy intent, neither can make a sell bypass fee check'},
 cases,inputUnchanged:true,loadedSources:Object.keys(require.cache).filter(p=>p.startsWith(ROOT+path.sep)&&p!==__filename).sort().map(p=>({path:path.relative(ROOT,p),sha256:sha(fs.readFileSync(p)),bytes:fs.statSync(p).size})),canTrade:false,canNotify:false,realMarketOrRateCertified:false}));
