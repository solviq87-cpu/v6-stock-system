'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const {buildAssistantMessage}=require('../src/core/investment-assistant-message');
const {buildAssistantCenter,buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const SignalEvidence=require('../src/core/signal-evidence-chain');
const now=Date.parse('2026-11-30T10:00:00+08:00');
const session={day:'2026-11-30',minute:600,openDay:true,calendarKnown:true};
const row=(patch={})=>({code:'600000',name:'原观察股票',price:10,quoteAt:now-1000,receivedAt:now,
  quoteSource:'original-provider',mode:'public-live-unverified',canNotify:true,volume:1000,amount:10000,...patch});
function signal(version,patch={}){
  const value=row(patch),evidence=SignalEvidence.createProductionSignalEvidence({
    code:value.code,type:'原条件观察',triggerAt:now,strategyVersion:version,recordKind:'trigger',
    strategyDependencies:{status:'complete',files:[{path:'original-strategy.js',status:'known',sha256:'a'.repeat(64)}],fingerprint:'b'.repeat(64)},
    quote:{price:value.price,quoteAt:value.quoteAt,receivedAt:value.receivedAt,quoteSource:value.quoteSource,canNotify:true},
    conditions:[{id:'activity',label:'原成交条件',value:1000,threshold:100,operator:'>',source:version,updatedAt:now}],
    conditionCoverage:{status:'complete',scope:version,producers:['original-producer'],covered:['activity'],missing:[]},
    inputs:{bars:[{date:'2026-11-27',close:10}],news:{originalEvidence:[{id:'original-announcement'}]},qualityEvidence:{canNotify:true}},
    supportingReasons:['支持-'+version],opposingReasons:['反面-'+version],
    risk:{text:'风险-'+version,invalidWhen:'失效-'+version},model:{value:60,kind:'model-estimate',target:'ztToday'}
  });
  return {...value,ts:now,signalId:evidence.signalId,signalEvidence:evidence};
}
function reviewed(value){
  return {...value,riskReview:SignalEvidence.createSignalEvidence({system:'fourteen-stock-pick',symbol:value.code+'.SH',
    signalDate:'2026-11-30',observedThrough:'2026-11-30',generatedAt:new Date(now).toISOString(),
    evaluatorVersion:'isolated-risk-v1',source:value.quoteSource,
    feedGate:{mode:'strict',status:'pass',qualityFingerprint:'isolated-quality'},
    riskCheck:{status:'pass',ruleSetVersion:'isolated-risk-v1',checkedAt:new Date(now).toISOString()},
    signal:{signalId:value.signalId,price:value.price,quoteAt:value.quoteAt,strategyVersion:value.signalEvidence.strategyVersion}})};
}
const message=stocks=>buildAssistantMessage({center:'stock',stocks,conclusion:'原候选观察'},{now});
const center=candidates=>buildAssistantCenter({now,session,candidates});
const report=candidates=>buildAssistantScheduledReport({key:'noon',day:session.day,dueAt:now-1000,expiresAt:now+60000},
  {now,session,candidates});

test('same-stock exact-quote candidates use one slot before the three-stock message cap',()=>{
  const a=row(),input=[a,{...a,type:'second'},{...a,type:'third'},row({code:'000001'}),row({code:'600002'})];
  const result=message(input);
  assert.deepEqual(result.stocks.map(item=>item.identity.code),['600000','000001','600002']);
  assert.equal(result.omittedStocks,0);
  assert.equal(result.stocks[0].candidateMerge.status,'merged');
  assert.equal(result.stocks[0].candidateMerge.sourceRows,3);
});

test('merged strategy evidence preserves each original signal, conditions and opposing evidence',()=>{
  const a=reviewed(signal('strategy-a')),b=reviewed(signal('strategy-b'));
  const result=message([a,b]).stocks[0];
  assert.equal(result.candidateMerge.status,'merged');
  assert.equal(result.strategySignals.length,2);
  assert.deepEqual(result.strategySignals.map(item=>item.strategyEvidence.signalId),[a.signalId,b.signalId]);
  assert.ok(result.strategySignals[0].opposingEvidence.includes('反面-strategy-a'));
  assert.ok(result.strategySignals[1].opposingEvidence.includes('反面-strategy-b'));
  assert.ok(result.strategySignals.every(item=>item.participationConditions.length>0));
  assert.equal(result.opportunity.level,1);
  assert.equal(result.probability,null);assert.equal(result.authorizesDelivery,false);assert.equal(result.canTrade,false);
});

test('repeating an ordinary or partially verified candidate cannot upgrade its opportunity level',()=>{
  for(const original of [row(),signal('strategy-a')]){
    const before=message([original]).stocks[0],after=message(Array.from({length:8},()=>({...original}))).stocks;
    assert.equal(after.length,1);assert.equal(after[0].opportunity.level,before.opportunity.level);
    assert.equal(after[0].strategySignals.length,1,'identical projections are not independent strategies');
    assert.deepEqual(after[0].modelValue,before.modelValue);assert.equal(after[0].probability,null);
  }
});

test('a same-quote independent risk veto is retained even after three positive duplicates',()=>{
  const a=reviewed(signal('strategy-a')),b={...reviewed(signal('strategy-b')),riskBlocked:true};
  const result=message([a,a,a,b]);
  assert.equal(result.stocks.length,1);assert.equal(result.stocks[0].opportunity.level,4);
  assert.equal(result.stocks[0].risk.independentReviewRecorded,false);
  assert.ok(result.stocks[0].strategySignals.some(item=>item.opportunity.level===4));
  assert.equal(report([a,a,a,b]).ready,false,'a merged veto cannot re-enter a scheduled opportunity report');
});

test('one fully reviewed signal cannot lend missing risk or strategy evidence to another member',()=>{
  const a=reviewed(signal('strategy-a')),b=signal('strategy-b');
  let result=message([a,b]);assert.equal(result.stocks.length,1);assert.equal(result.stocks[0].opportunity.level,2);
  result=message([a,row()]);assert.equal(result.stocks.length,1);assert.equal(result.stocks[0].opportunity.level,3);
});

test('different prices, providers, original times, receipt times or days never become a combined opportunity',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const patch of [{price:11},{quoteSource:'other-provider'},{quoteAt:now-500},{receivedAt:now-1},
    {quoteAt:now-86400000,receivedAt:now-86400000+1000}]){
    const b=reviewed(signal('strategy-b',patch));
    const result=message([a,b]).stocks;
    assert.equal(result.length,1,JSON.stringify(patch));
    assert.equal(result[0].candidateMerge.status,'quote-conflict',JSON.stringify(patch));
    assert.equal(result[0].opportunity.level,4);assert.equal(result[0].quote.price,null);
    assert.deepEqual(result[0].selectionReasons,[],'cross-time support must stay in each original strategy view');
    assert.deepEqual(result[0].participationConditions,[]);
    assert.deepEqual(result[0].strategySignals.map(item=>item.quote.price),[a.price,b.price]);
    assert.deepEqual(result[0].strategySignals.map(item=>item.quote.quoteAt),[a.quoteAt,b.quoteAt]);
  }
});

test('missing or contradictory quote provenance is preserved instead of borrowing another member source',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const patch of [{quoteSource:null},{quoteAt:null},{receivedAt:null},{sourceConflict:true},
    {tradeDate:'2026-11-27'},{sourceAt:now-500},{quoteSource:'original-provider'+' '.repeat(100)+'other'}]){
    const result=message([a,row(patch)]).stocks;
    assert.equal(result.length,1,JSON.stringify(patch));
    assert.equal(result[0].candidateMerge.status,'quote-incomplete',JSON.stringify(patch));
    assert.equal(result[0].opportunity.level,4);assert.equal(result[0].quote.source,null);
  }
});

test('merged projections retain every member evidence while excluding raw secrets and never mutate input',()=>{
  const a=signal('strategy-a',{secret:'never-export-this',payload:{webhook:'never-export-hook'}}),b=signal('strategy-b');
  const source=[a,b],before=JSON.stringify(source),result=message(source);
  assert.equal(JSON.stringify(source),before);
  assert.equal(result.stocks.length,1);assert.equal(result.stocks[0].strategySignals.length,2);
  assert.doesNotMatch(JSON.stringify(result),/never-export-this|never-export-hook/);
  assert.equal(result.contentFingerprint,message(source).contentFingerprint);
});

test('the six-center projection counts unique stocks before its own three-candidate cap',()=>{
  const a=row(),result=center([a,{...a,type:'second'},{...a,type:'third'},row({code:'000001'}),row({code:'600002'})]);
  assert.deepEqual(result.candidates.map(item=>item.identity.code),['600000','000001','600002']);
  assert.deepEqual(result.messages.stock.stocks.map(item=>item.identity.code),['600000','000001','600002']);
  assert.equal(result.sourceQuality.stock.sources,3);
});

test('the center keeps a source-invalid duplicate visible as a blocker instead of filtering it before merging',()=>{
  const a=reviewed(signal('strategy-a')),invalid={...a,sourceAt:now-500,opposingEvidence:['重复行原时间矛盾']};
  const result=center([a,invalid]);
  assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].opportunity.level,4);
  assert.equal(result.candidates[0].candidateMerge.status,'quote-incomplete');
  assert.equal(report([a,invalid]).ready,false);
});

test('scheduled reports preserve all selected original strategies and unique symbol/source associations',()=>{
  const a=signal('strategy-a'),b=signal('strategy-b'),c=signal('strategy-c',{code:'000001'});
  const result=report([a,b,a,c]);
  assert.equal(result.ready,true);assert.equal(result.message.stocks.length,2);
  assert.deepEqual(result.event.codes,['600000','000001']);
  assert.equal(result.message.stocks[0].strategySignals.length,2);
  assert.equal(result.event.sourceRefs.length,2);
  assert.ok(result.event.sourceRefs.every(ref=>ref.sourceAt===now-1000&&ref.receivedAt===now));
});

test('conflicting model research values stay separate and are never averaged into a new score or probability',()=>{
  const a=signal('strategy-a',{score:90}),b=signal('strategy-b',{score:20});
  const result=message([a,b]).stocks[0];
  assert.equal(result.candidateMerge.status,'merged');assert.equal(result.modelValue.value,null);
  assert.deepEqual(result.strategySignals.map(item=>item.modelValue.value),[90,20]);
  assert.equal(result.probability,null);assert.equal(result.opportunity.level,2);
});

test('a same-stock veto beyond the projection budget cannot disappear from a bounded message',()=>{
  const a=reviewed(signal('strategy-a')),veto={...reviewed(signal('strategy-b')),riskBlocked:true};
  const result=message([...Array(32).fill(a),veto]),stock=result.stocks[0];
  assert.equal(result.unprocessedCandidateRows,1);
  assert.equal(stock.opportunity.level,4);
  assert.equal(stock.candidateMerge.scopeComplete,false);
  assert.equal(stock.quote.price,a.price,'the original read-only observation remains visible');
  assert.equal(stock.risk.independentReviewRecorded,false);
  assert.equal(result.stocks.length,1);
});

test('the center and its message share truncated same-stock scope without clearing original observations',()=>{
  const a=reviewed(signal('strategy-a')),veto={...reviewed(signal('strategy-b')),riskBlocked:true};
  const candidates=[...Array(32).fill(a),veto],result=center(candidates);
  assert.equal(result.candidates.length,1);
  assert.equal(result.candidates[0].opportunity.level,4);
  assert.equal(result.messages.stock.stocks[0].opportunity.level,4);
  assert.equal(result.messages.stock.unprocessedCandidateRows,1);
  assert.equal(result.cards.find(item=>item.id==='stock').ready,true,'read-only stock data are retained');
  assert.equal(result.messages.stock.stocks[0].quote.price,a.price);
  assert.notEqual(result.messages.stock.contentFingerprint,buildAssistantCenter(productionSnapshot(Array(32).fill(a))).messages.stock.contentFingerprint);
  assert.equal(result.messages.stock.contentFingerprint,buildAssistantCenter(productionSnapshot(candidates)).messages.stock.contentFingerprint);
  assert.equal(report(candidates).ready,false,'unreviewed same-stock records cannot enter an opportunity report');
});

test('the full supported 32-row boundary retains the existing order, risk grade and original probability limits',()=>{
  const a=reviewed(signal('strategy-a')),result=center(Array(32).fill(a));
  assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].opportunity.level,1);
  assert.equal(result.candidates[0].strategySignals.length,1);
  assert.equal(result.candidates[0].probability,null);
  assert.equal(result.messages.stock.unprocessedCandidateRows,0);
  assert.equal(report(Array(32).fill(a)).ready,true);
});

test('retracted or explicitly conflicting duplicate source rows cannot borrow the valid member source',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const patch of [{retracted:true},{quoteStatus:'conflicting'},{evidenceStatus:'conflicting'},{mode:'demo'}]){
    const candidates=[a,{...reviewed(signal('strategy-b')),...patch}],result=center(candidates);
    assert.equal(result.candidates[0].opportunity.level,4,JSON.stringify(patch));
    assert.equal(result.messages.stock.stocks[0].opportunity.level,4,JSON.stringify(patch));
    assert.equal(report(candidates).ready,false,JSON.stringify(patch));
  }
});

test('a single incomplete source binding has the same restriction as its repeated copies',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const patch of [{sourceAt:now-500},{source:'another-source'},{snapshotDay:'2026-11-27'},{retracted:true}]){
    const value={...a,...patch},single=message([value]).stocks[0],repeated=message([value,value]).stocks[0];
    assert.equal(single.opportunity.level,4,JSON.stringify(patch));
    assert.equal(single.opportunity.level,repeated.opportunity.level,JSON.stringify(patch));
    assert.equal(single.risk.independentReviewRecorded,false);
  }
});

test('explicit failure statuses and input order cannot hide an independent risk veto',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const riskReview of [{status:'fail'},{riskCheck:{status:'failed'}}]){
    const b={...reviewed(signal('strategy-b')),riskReview};
    for(const candidates of [[a,b],[b,a]]){
      const result=message(candidates).stocks[0];
      assert.equal(result.opportunity.level,4,JSON.stringify(riskReview));
      assert.equal(result.risk.independentReviewRecorded,false);
      assert.equal(result.strategySignals.length,2);
      assert.equal(result.probability,null);
      assert.equal(report(candidates).ready,false);
    }
  }
});

// Run the actual bounded production snapshot function, with its existing
// state dependencies isolated. No backend, live data, webhook or sender starts.
function productionSnapshot(candidates){
  const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module');
  const server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
  const start=source.indexOf('function investmentAssistantSnapshot('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start);
  const context=vm.createContext({require:createRequire(server),Date,
    S:{candidatePool:candidates,sectors:[],news:{},auction:null},HD:{raw:{items:[]}},
    fastStockWatch:{read:()=>[]},taskState:()=>({}),newsDecisionAllowsItem:()=>false,
    investmentAssistantSession:()=>session});
  vm.runInContext(source.slice(start,end),context);
  const preferences=require('../src/core/investment-assistant-preferences').readAssistantPreferences({enabled:true});
  return context.investmentAssistantSnapshot(now,preferences).input;
}

test('the actual production snapshot retains omitted same-stock scope through its existing 32-row cap',()=>{
  const a=reviewed(signal('strategy-a')),veto={...reviewed(signal('strategy-b')),riskBlocked:true};
  const input=productionSnapshot([...Array(32).fill(a),veto]),result=buildAssistantCenter(input);
  assert.equal(input.candidates.length,32,'original snapshot work budget stays bounded');
  assert.equal(result.candidates[0].opportunity.level,4);
  assert.equal(result.messages.stock.stocks[0].opportunity.level,4);
  assert.equal(result.messages.stock.unprocessedCandidateRows,1);
  assert.equal(result.messages.stock.stocks[0].quote.price,a.price);
  assert.equal(buildAssistantScheduledReport({key:'noon',day:session.day,dueAt:now-1000,expiresAt:now+60000},input).ready,false);
});

test('a normal 50-stock production pool keeps the original first three valid observations and grades',()=>{
  const candidates=Array.from({length:50},(_,index)=>reviewed(signal('strategy-'+index,{code:String(600000+index)})));
  const input=productionSnapshot(candidates),result=buildAssistantCenter(input);
  assert.equal(input.candidates.length,32);
  assert.equal(input.candidateScope.omittedRows,18);
  assert.equal(input.candidateScope.omittedCodes.length,0,'unrelated omitted securities are not copied into the metadata');
  assert.deepEqual(result.candidates.map(item=>item.identity.code),['600000','600001','600002']);
  assert.ok(result.candidates.every(item=>item.opportunity.level===1));
  assert.ok(result.candidates.every(item=>item.candidateMerge.scopeComplete===true));
  assert.equal(result.messages.stock.unprocessedCandidateRows,18);
  assert.equal(result.cards.find(item=>item.id==='stock').ready,true);
  assert.ok(result.messages.stock.stocks.every(item=>item.probability===null));
});

test('unknown omitted stock identity restricts current opportunities while keeping visible observations',()=>{
  const a=reviewed(signal('strategy-a'));
  for(const tail of [null,row({code:'unknown'})]){
    const input=productionSnapshot([...Array(32).fill(a),tail]),result=buildAssistantCenter(input);
    assert.equal(result.candidates.length,1);assert.equal(result.candidates[0].opportunity.level,4);
    assert.equal(result.candidates[0].quote.price,a.price);
    assert.equal(result.candidates[0].candidateMerge.scopeComplete,false);
    assert.equal(result.messages.stock.unprocessedCandidateRows,1);
  }
});

test('contradictory or malformed inherited candidate scope cannot authorize a partial group',()=>{
  const a=reviewed(signal('strategy-a'));
  const scope={omittedRows:1,omittedCodes:[a.code],unknownCodes:false};
  const input={now,session,candidates:[a],candidateScope:scope};
  assert.equal(buildAssistantCenter(input).candidates[0].opportunity.level,4);
  for(const bad of [null,[],{...scope,omittedRows:0},{...scope,omittedRows:'1'},
    {...scope,omittedRows:-1},{...scope,omittedRows:Number.MAX_SAFE_INTEGER+1},
    {...scope,omittedCodes:['000001']},{...scope,omittedCodes:[a.code,a.code]},
    {...scope,omittedCodes:['invalid']},{...scope,unknownCodes:'false'},
    {...scope,overrideComplete:true},{omittedRows:0,omittedCodes:[],unknownCodes:true}]){
    assert.throws(()=>buildAssistantCenter({...input,candidateScope:bad}),/候选范围/,JSON.stringify(bad));
  }
});

test('the actual scheduled summary adapter excludes stock scope with its deliberately excluded candidates',()=>{
  const fs=require('node:fs'),vm=require('node:vm');
  const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
  const start=source.indexOf('function investmentAssistantRuntime('),end=source.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start);
  const a=reviewed(signal('strategy-a')),veto={...reviewed(signal('strategy-b')),riskBlocked:true};
  const plan={key:'noon',day:session.day,dueAt:now-1000,expiresAt:now+60000};
  for(const tail of [veto,null]){
    const input=productionSnapshot([...Array(32).fill(a),tail]);
    input.news={good:[{title:'原始已发布公告',source:'original-announcement',publishedAt:now-1000,
      receivedAt:now,evidenceId:'c'.repeat(64),codes:[],sectors:[]}]};
    const before=JSON.stringify(input);
    const preferences=require('../src/core/investment-assistant-preferences').readAssistantPreferences({enabled:true});
    const context=vm.createContext({_investmentAssistantRuntime:null,
      createInvestmentAssistantRuntime:deps=>deps,investmentAssistantPreferences:()=>preferences,
      investmentAssistantSession:()=>session,buildAssistantScheduledReport,
      investmentAssistantSnapshot:()=>({input,holdings:[],watchlist:[],newsEvidenceRows:[],
        authorization:{authorized:true,allowHoldings:true,allowWatchlist:true}}),
      reviewInvestmentAssistantEvent:()=>null,readAssistantDispatchLog:()=>[],appendInvestmentAssistantLog:()=>false,
      // This fixture only extracts report construction; it must not prepare
      // or write a real production delivery archive.
      prepareInvestmentAssistantRuleHistory:()=>assert.fail('building a report must not prepare delivery history')});
    vm.runInContext(source.slice(start,end),context);
    const adapter=context.investmentAssistantRuntime(),built=adapter.buildReport(plan,now);
    assert.equal(built.ready,true,'unrelated verified news must survive the stock-only exclusion');
    assert.equal(built.message.stocks.length,0,'the original adapter still prohibits current stock recommendations');
    assert.equal(built.event.codes.length,0,'omitted stock identities cannot leak into the summary scope');
    assert.equal(built.message.unprocessedCandidateRows,0,'excluded stock scope does not describe this news report');
    assert.match(built.text,/原始已发布公告/);
    assert.equal(JSON.stringify(input),before,'the shared snapshot remains unchanged');
    assert.equal(buildAssistantCenter(input).candidates[0].opportunity.level,4,'the original stock view remains restricted');
    input.news={};
    assert.equal(adapter.buildReport(plan,now).ready,false,'stock-only evidence must not rescue a source-empty summary');
  }
});
