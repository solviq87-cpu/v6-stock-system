'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createAutomaticResearch,causalHistory}=require('../src/research/automatic-research');
const {fetchResearchHistory}=require('../src/research/public-history-fallback');
const {fetchCloseFlow,fetchCloseFlags}=require('../src/research/close-stock-details');
const {createCloseReviewReader}=require('../src/core/close-review-evidence');
const {validateUpload}=require('../src/strategy/research-upload-validator');

const symbol='600001',friday='2026-11-20',monday='2026-11-23';
const close=day=>Date.parse(day+'T15:30:00+08:00');
const calendar=[];
for(let t=Date.parse('2026-09-01T00:00Z');t<=close(monday);t+=86400000){
 const d=new Date(t);if(d.getUTCDay()%6!==0)calendar.push(d.toISOString().slice(0,10));
}
const bar=(date,knownAt=close(date))=>({date,knownAt,open:11,high:12,low:10,close:11,volume:100000});
const readerPaths=t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'automatic-evidence-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 return Object.fromEntries(['observationRoot','evidenceRoot','workspaceRoot','reportDirectory'].map(k=>[k,path.join(dir,k)]));
};

test('automatic research coalesces reads, follows the next session and never re-dates late history',async t=>{
 const paths=readerPaths(t);let day=friday,fetches=0,publicRecord=null;
 t.mock.method(Date,'now',()=>close(day));
 const run=createAutomaticResearch({paths:()=>paths,getDay:()=>day,clock:()=>close(day),defaultSymbol:()=>symbol,
  calendar:()=>({tradeDates:calendar}),publicReview:(_code,date)=>publicRecord?.day===date?publicRecord:null,
  closeMember:()=>({name:'测试标的',knownAt:close(day),level:2,breakCount:0}),
  fetchHistory:async()=>{
   fetches++;const bars=calendar.filter(d=>d<=day).map(d=>bar(d,close(day)));
   return {status:'observed-unverified',priceBasis:'unadjusted',units:{volume:'shares'},retrievedAt:close(day),
    stock:{symbol,name:null,source:'sina',provider:'sina',priceBasis:'unadjusted',bars},provenance:{source:'sina'}};
  }});
 const [first,again]=await Promise.all([run(),run(symbol)]);assert.equal(first,again);assert.equal(fetches,1);
 assert.equal(first.name,'测试标的');assert.equal(first.tradeDate,friday);assert.equal(first.systems.length,4);
 assert.equal(first.patternReadout.symbol,symbol);assert.equal(first.patternReadout.tradeDate,friday);assert.equal(first.patternReadout.provider,'sina');
 assert.equal(first.patternReadout.verifiedLive,false);assert.equal(first.patternReadout.rankingModified,false);
 assert.equal(first.patternReadout.patternEvidence.patterns.length,4);assert.equal(first.patternReadout.technicalPatternEvidence.researchPatterns.candidates.length,3);
 assert.equal(first.patternReadout.technicalPatternEvidence.inputEndDate,friday);
 assert.equal(first.research36.evaluations.length,36);assert.equal(first.research36.pipeline.barsUsed,first.stock.bars.length);
 assert.equal(first.history,null);assert.equal(first.canTrade,false);
 publicRecord={day:friday,facts:{status:'封住'}};
 const {closeMeasurements}=require('../src/research/automatic-research');
 const measurement=closeMeasurements(first,symbol,friday);
 assert.equal(measurement.observations[0].value,first.stock.bars.at(-1).close);
 assert.equal(Object.values(measurement.byRule).flat().length,36);
 assert.equal(closeMeasurements(first,symbol,monday),null);
 assert.equal(closeMeasurements({...first,stock:{...first.stock,observedAt:close(monday)}},symbol,friday),null);
 assert.equal(closeMeasurements({...first,research36:{...first.research36,canTrade:true}},symbol,friday),null);
 const supplemented=await run(symbol);assert.deepEqual(supplemented.publicReview,publicRecord);
 assert.notEqual(supplemented.publicReview,publicRecord);assert.ok(Object.isFrozen(supplemented));
 assert.throws(()=>{supplemented.publicReview.facts.status='mutated';},TypeError);
 assert.equal(publicRecord.facts.status,'封住');
 assert.equal(supplemented.research36,first.research36);assert.equal(fetches,1);
 day=monday;const next=await run();assert.equal(next.tradeDate,monday);assert.equal(fetches,2);assert.equal(next.history,null);
 assert.equal(next.publicReview,null);
 assert.equal(next.stock.bars.find(b=>b.date===friday).knownAt,close(friday));
 await assert.rejects(run('../600001'),/代码/);
});
test('replay observes field-level receipt times, preserves true zero and rejects a calendar gap',()=>{
 const dates=calendar.slice(-40),bars=dates.map(d=>({...bar(d),amount:0,amountKnownAt:close(d),tradable:false,statusKnownAt:close(monday)+86400000}));
 const stock={symbol,name:'样本',provider:'eastmoney',bars};
 const history=causalHistory(stock,dates);assert.equal(history.source,'imported');assert.equal(history.stocks[0].bars[0].amount,0);
 assert.equal(history.stocks[0].bars[0].tradable,undefined);assert.equal(validateUpload(history,{now:close(monday)}),null);
 assert.equal(causalHistory({...stock,bars:bars.filter((_,i)=>i!==20)},dates),null);
});
test('first receipt audit distinguishes price from later amount and rejects invalid status clocks',()=>{
 const dates=calendar.slice(-40),bars=dates.map(d=>({...bar(d),statusKnownAt:-1,tradable:true}));
 const audit={},stock={symbol,provider:'sina',bars},b=bars[2],price=b.knownAt;
 Object.assign(b,{priceKnownAt:price,firstObservedAt:price+86400000,knownAt:price+86400000,amount:5,amountKnownAt:price+86400000});
 const replay=causalHistory(stock,dates,audit).stocks[0].bars;
 assert.equal(replay[2].amount,undefined);assert.equal(replay[2].tradable,undefined);
 assert.deepEqual(audit,{total:40,onTime:40,late:0,unverified:0,replay:40});
 delete b.priceKnownAt;
 bars[3].firstObservedAt=0;
 causalHistory(stock,dates,audit);
 assert.deepEqual(audit,{total:40,onTime:38,late:1,unverified:1,replay:36});
});
test('replay withholds late limit details and keeps the opening evidence gap explicit',()=>{
 const dates=calendar.slice(-40),bars=dates.map(d=>bar(d));
 const open=Date.parse(dates[2]+'T09:30:00+08:00');
 Object.assign(bars[2],{limitReferencePrice:10,limitUpPrice:11,limitKnownAt:open});
 Object.assign(bars[3],{limitUpPrice:12,limitKnownAt:close(dates[4])});
 const projected=causalHistory({symbol,provider:'sina',bars},dates).stocks[0].bars;
 assert.equal(projected[2].limitKnownAt,open);
 assert.equal(projected[2].limitReferencePrice,10);
 assert.equal(projected[3].limitUpPrice,undefined);
 assert.equal(projected[3].limitKnownAt,null);
 assert.equal(projected[4].limitKnownAt,undefined);
});
test('public daily backup handles a failed primary and excludes the unfinished daily candle',async()=>{
 const at=Date.parse(monday+'T10:30:00+08:00'),bars=[friday,monday].map(day=>({day,open:'10',high:'11',low:'9',close:'10',volume:'30000'}));
 const response=await fetchResearchHistory({symbol,historyDays:30,provider:'auto'},{clock:()=>at,primary:async()=>{throw Error('offline');},
  request:async()=>({raw:Buffer.from(JSON.stringify({result:{status:{code:0},data:bars}}))})});
 assert.deepEqual(response.stock.bars.map(b=>[b.date,b.knownAt,b.volume]),[[friday,at,30000]]);
});
test('net flow joins require the requested security and day, keep zero and signed amounts under their own vendor',async()=>{
 const east=(code,day,value)=>({rc:0,data:{code,market:1,klines:[[day,value,...Array(13).fill(0)].join(',')]}});
 const query=(a,b)=>fetchCloseFlow(symbol,friday,{clock:()=>close(friday),request:async url=>({raw:Buffer.from(JSON.stringify(url.includes('eastmoney')?a:b))})});
 assert.equal((await query(east(symbol,friday,0),[])).mainInflow,0);
 const fallback=await query(east('600002',friday,150),[{opendate:friday,daima:'sh'+symbol,r0_net:'-123.40'}]);
 assert.equal(fallback.mainInflow,-123.4);assert.match(fallback.flowSource,/新浪/);
 assert.equal(await query(east(symbol,monday,33),[{opendate:friday,daima:'sh600003',r0_net:45}]),null);
});
test('daily review uses the signal close for its five-day mean and preceding twenty-bar high',async()=>{
 const make=(date,index)=>({...bar(date),high:index===calendar.length-2?22:12,close:index===calendar.length-2?20:11});
 const bars=calendar.map(make);bars.at(-1).high=500;bars.at(-1).close=490;
 const capture={status:'observed-unverified',priceBasis:'unadjusted',retrievedAt:close(monday),stock:{symbol,provider:'sina',bars}};
 const result=await fetchCloseFlags(symbol,friday,{history:async()=>capture,clock:()=>close(monday)});
 assert.equal(result.day,friday);assert.equal(result.aboveMa5,true);assert.equal(result.breakHigh,true);
 assert.equal(result.barKnownAt,close(monday));assert.equal(await fetchCloseFlags('600002',friday,{history:async()=>capture,clock:()=>close(monday)}),null);
});
test('two dated provider reports preserve different reasons for the same stock across a restart',async t=>{
 const {reportDirectory}=readerPaths(t);let day=friday;
 const opts={reportDirectory,clock:()=>close(day),market:{
  fetchZtReason:async d=>new Map([[symbol,{reason:'来源批次 '+d,reasonTradeDate:d}]]),
  fetchDTCount:async()=>({qdate:day.replaceAll('-',''),tc:0}),fetchIdxRt:async()=>[],get:async()=>null},
  fetchPool:async(d,type)=>({tradeDate:d,complete:true,totalCount:type==='sealed'?1:0,records:type==='sealed'?[{symbol,name:'样本',consecutiveLimits:1}]:[]})};
 const read=createCloseReviewReader(opts);
 for(day of [friday,monday]){const r=await read(day,null,{seatsReady:false});assert.equal(r.reasons[0].text,'来源批次 '+day);}
 const restart=createCloseReviewReader(opts);assert.equal(restart.retained(friday).reasons[0].text,'来源批次 '+friday);
 assert.equal(restart.retained(monday).reasons[0].text,'来源批次 '+monday);assert.equal(restart.retained('2026-11-24'),null);assert.equal(restart.retained('../'),null);
});
test('shortlist ranks only same-date evidenced observations, keeps both selection and risk distinct from the full universe',async()=>{
 const {selectResearchPicks,projectClosingWorkspace}=await import('../public/nova/market.js');
 const rows=Array.from({length:7},(_,i)=>({code:String(600001+i),name:i===6?'*ST测试':'样本'+i,level:i===6?9:2+i%2,breakCount:i,firstSeal:'09:36:00',
  detailSource:'测试行情源',sealAmount:i===0?0:i*120000,turnover:9.3,mainInflow:-8000,
  reasonRaw:'同期公告与复盘 '+i,reasonDateStatus:'matched',reasonTradeDate:i===5?'2026-11-19':friday,reasonSource:'同花顺涨停聚焦'}));
 const state={closeSession:{day:friday},marketRecovery:{closeWatch:{complete:true,day:friday,knownAt:close(friday),source:'测试行情源',items:rows}}};
 const picked=selectResearchPicks(state,{now:close(friday)});assert.deepEqual(picked.items.map(x=>x.code),['600002','600004','600001']);
 assert.ok(picked.items.every(x=>x.selectionWhy.includes('首封')&&x.selectionRisk&&x.reasonRaw));
 const joined=projectClosingWorkspace({...state,review:{date:friday,items:[{code:symbol,turnover:null,sealAmount:null,mainInflow:null}]}},close(friday));
 assert.deepEqual(['turnover','sealAmount','mainInflow'].map(k=>joined.review.items.find(r=>r.code===symbol)[k]),[9.3,0,-8000]);
 assert.deepEqual(selectResearchPicks({...state,closeSession:{day:monday}},{now:close(monday)}).items,[]);
});

test('optional native-pattern readout preserves the exact original decision and same closed-bar receipts',()=>{
 const {buildWorkspaceDecision}=require('../src/core/research-workspace-decision');
 const {projectNativeTechnicalPatterns}=require('../src/core/native-technical-pattern-evidence');
 const bars=calendar.filter(d=>d<=friday).map(d=>bar(d));
 const stock={symbol,name:'研究样本',provider:'sina',source:'sina',priceBasis:'unadjusted',observedAt:close(friday),bars};
 const input={stock,asOf:close(friday)};
 const legacy=buildWorkspaceDecision(input,{}, {publicHistory:true});
 const {patternReadout,...candidate}=buildWorkspaceDecision(input,{}, {publicHistory:true,includePatternReadout:true});
 assert.equal(legacy.patternReadout,undefined);assert.deepEqual(candidate,legacy);
 assert.equal(patternReadout.scope,'original-workspace-native-pattern-readout');
 assert.equal(patternReadout.asOf,input.asOf);assert.equal(patternReadout.symbol,symbol);
 assert.equal(patternReadout.tradeDate,friday);assert.equal(patternReadout.priceBasis,'unadjusted');
 const nativeRows=bars.map((b,i)=>({...b,pct:i?100*(b.close/bars[i-1].close-1):null}));
 assert.deepEqual(patternReadout.technicalPatternEvidence,projectNativeTechnicalPatterns({stock:{code:symbol,name:stock.name,price:bars.at(-1).close},rows:nativeRows}));
 assert.equal(patternReadout.patternEvidence.inputEndDate,friday);
 assert.equal(patternReadout.canTrade,false);assert.equal(patternReadout.rankingModified,false);
});

test('selection does not inherit a different close receipt, timestamp or measurements from watch enrichment',async()=>{
 const {selectResearchPicks}=await import('../public/nova/market.js');
 const now=Date.parse('2026-12-17T16:20:00+08:00'),day='2026-12-17',code='000586';
 const observation={code,price:22,pct:2,level:2,turnover:9,volume:1200,amount:14000,quoteRecordId:'f'.repeat(64),currentCardObservation:{publishedAt:now},at:now-1000,firstSeal:'09:40:00',breakCount:0};
 const state={closeSession:{day},marketRecovery:{closeWatch:{day,knownAt:now-500,complete:true,source:'archive',items:[observation]}}};
 const row={code,score:81,poolDay:day,signals:['condition'],price:20};
 const picked=selectResearchPicks(state,{native:{items:[row],snapshotDay:day},now}).items[0];
 assert.equal(picked.price,20);assert.equal(picked.level,2);
 for(const key of ['pct','turnover','volume','amount','quoteRecordId','currentCardObservation','at'])assert.equal(picked[key],undefined,key);
 assert.equal(picked.closeObservation.quoteRecordId,observation.quoteRecordId);
 assert.equal(picked.closeObservation.turnover,9);
});

test('closing measurements retain non-tradable candidate statuses separately from matches',()=>{
 const day='2026-12-18',symbol='002077',at=Date.parse(day+'T16:00:00+08:00');
 const bars=Array.from({length:20},(_,i)=>{
  const t=at-(19-i)*86400000;
  return {date:new Date(t).toISOString().slice(0,10),knownAt:t,close:10,volume:100,provider:'tencent',priceBasis:'unadjusted'};
 });
 const stock={symbol,code:symbol,provider:'tencent',observedAt:at,priceBasis:'unadjusted',bars};
 const evaluations=Array.from({length:36},(_,i)=>({id:'r'+i,productionEnabled:false,canTrade:false,status:i===0?'research_candidate':'insufficient_data'}));
 const data={stock,symbol,provider:'tencent',asOf:at,canTrade:false,tradeDate:day,requestedDay:day,
  research36:{code:symbol,asOf:at,researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false,
    evaluations,inputHash:'a'.repeat(64),configHash:'b'.repeat(64)}};
 const {closeMeasurements}=require('../src/research/automatic-research');
 const read=()=>closeMeasurements(data,symbol,day,at);
 assert.deepEqual(read().byRule.research_candidate,['r0']);
 assert.deepEqual(read().byRule.matched,[]);
 evaluations[0].canTrade=true;
 assert.equal(read(),null);
});

test('a vendor flow cannot attach to a conflicting close or rely on the URL alone',async()=>{
 const row={opendate:friday,r0_net:'22254416.5000',trade:'9.85'};
 const read=(expectedClose,rows=[row])=>fetchCloseFlow(symbol,friday,{expectedClose,clock:()=>close(friday),
  request:async url=>({status:200,raw:Buffer.from(JSON.stringify(url.includes('eastmoney')?
   {rc:0,data:{code:symbol,market:1,klines:[[friday,99,...Array(9).fill(0),9.86,0,0,0].join(',')]}}:rows))})});
 assert.equal(await read(9.84),null);
 assert.equal(await read(9.85,[row,row]),null);
 assert.equal(await read(9.85,[{...row,revoked:true}]),null);
 assert.equal((await read(9.85)).flowClose,9.85);
 assert.equal((await read(9.86)).mainInflow,99);
 assert.equal(await fetchCloseFlow(symbol,friday,{clock:()=>close(friday),
  request:async()=>({raw:Buffer.from(JSON.stringify([row]))})}),null);
});

test('memory history is bounded to the warm research scope and does not fetch on miss',async t=>{
 const paths=readerPaths(t);
 let time=close(friday),options=paths,requests=0;
 t.mock.method(Date,'now',()=>time);
 const run=createAutomaticResearch({paths:()=>options,getDay:()=>friday,clock:()=>time,
  calendar:()=>({tradeDates:calendar}),fetchHistory:async()=>{
   requests++;
   return {status:'observed-unverified',priceBasis:'unadjusted',units:{volume:'shares'},retrievedAt:time,
    stock:{symbol,source:'sina',provider:'sina',priceBasis:'unadjusted',bars:calendar.filter(d=>d<=friday).map(d=>bar(d,time))},
    provenance:{source:'sina'}};
  }});
 assert.equal(run.cachedDaily(symbol),null);
 await run(symbol);
 assert.equal(run.cachedDaily(symbol).src,'sina');
 assert.equal(run.cachedDaily('600002'),null);
 options=readerPaths(t);
 assert.equal(run.cachedDaily(symbol),null);
 options=paths;
 time+=300000;
 assert.equal(run.cachedDaily(symbol),null);
 assert.equal(requests,1);
});
