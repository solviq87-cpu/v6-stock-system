'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildIntelligenceVisuals}=require('../src/core/intelligence-visuals');
const {marketEvidenceAdverse}=require('../src/core/market-evidence-quality');
const {fundamentalEvidence}=require('../src/core/decision-evidence');
const {parseFinancials}=require('../src/core/public-stock-financials');
const day='2026-11-25',now=Date.parse(day+'T10:00:00+08:00'),code='600000';
const quote=patch=>({code,name:'原始观测',sector:'芯片',price:10,pct:2,mktcap:1000000000,
  quoteAt:now-1000,receivedAt:now-500,quoteSource:'tencent',quoteMode:'public-live-unverified',
  poolDay:day,score:85,baziDims:{trend:0},baziWhy:{trend:'原趋势分为零'},...patch});
const build=(state={},decision={},patch={})=>buildIntelligenceVisuals(state,decision,{day,now,code,...patch});
const axis=(result,id)=>result.radar.axes.find(row=>row.id===id);
const council=(sourceAt,patch={})=>({cards:[{code,day,authority:'fayo-decision-center',calculatedAt:now,
  strategyBasis:{day,quoteAt:now-1000},council:{views:[{id:'fundamental',score:72,missing:[],
    evidence:[{known:true,source:'原公司资料',sourceAt,text:'已留存的基本面评分'}]}]},...patch}]});

test('market heatmap keeps exact original market-cap amounts and excludes incompatible or contradictory observations',()=>{
  const rows=[quote(),quote({code:'600001',mktcap:0}),quote({code:'600002',quoteAt:now+1}),
    quote({code:'600003',receivedAt:now-2000}),quote({code:'600004',quoteAt:Date.parse('2026-11-24T10:00:00+08:00')}),
    quote({code:'600005',synthetic:true}),quote({code:'600006',mktcap:2000000000}),quote({code:'600006',mktcap:3000000000})];
  const state={stocks:rows},before=JSON.stringify(state),result=build(state);
  assert.equal(result.heatmap.observedCount,1);assert.equal(result.heatmap.items[0].marketCapYuan,1000000000);
  assert.equal(result.heatmap.items[0].quoteAt,now-1000);assert.equal(result.heatmap.items[0].knownAt,now-500);
  assert.equal(result.heatmap.excluded,7);assert.equal(result.canTrade,false);assert.equal(JSON.stringify(state),before);
  const identical=build({stocks:[quote(),quote()]});
  assert.equal(identical.heatmap.observedCount,1,'the same original quote is deduplicated, not treated as contradictory');
});

test('radar preserves an observed zero and leaves every missing dimension unknown',()=>{
  const result=build({candidatePool:[quote()]});
  assert.equal(result.radar.axes.length,9);assert.equal(axis(result,'trend').value,0);
  assert.equal(axis(result,'selection').value,85);assert.equal(axis(result,'fundamental').value,null);
  assert.equal(axis(result,'fundamental').knownAt,null);assert.equal(result.radar.known,2);
  assert.equal(build().radar.known,0);
});

test('conflicting strategy dates and simulated candidate flags cannot become a current radar',()=>{
  for(const patch of [{poolDay:'2026-11-24'},{sourceTradeDate:'2026-11-24'},{tradeDate:'2026-11-24'},
    {quoteAt:now+1},{quoteSource:''},{mock:true},{synthetic:true},{fixture:true},{simulated:true},{readOnlyBackup:true}]){
    const result=build({candidatePool:[quote(patch)]});
    assert.equal(result.radar.known,0,JSON.stringify(patch));
    assert.ok(result.radar.axes.every(row=>row.value===null),JSON.stringify(patch));
  }
});

test('council radar retains original evidence time rather than refreshing it to the request calculation time',()=>{
  const original=now-3600000,state={candidatePool:[quote()]},decision=council(original),before=JSON.stringify(decision);
  const result=build(state,decision),fundamental=axis(result,'fundamental');
  assert.equal(fundamental.value,72);assert.equal(fundamental.knownAt,original);
  assert.notEqual(fundamental.knownAt,decision.cards[0].calculatedAt);
  assert.ok(fundamental.sourceTimes.some(row=>row.source==='原公司资料'&&row.sourceAt===original));
  assert.equal(JSON.stringify(decision),before);
});

test('future or unknown council evidence clocks cannot be dated with the server request time',()=>{
  for(const at of [now+1,null,undefined]){
    const result=build({candidatePool:[quote()]},council(at));
    assert.equal(axis(result,'fundamental').value,null,String(at));
    assert.equal(axis(result,'fundamental').knownAt,null,String(at));
  }
});

test('a different stock or decision day cannot supply the selected radar council',()=>{
  for(const patch of [{code:'600001'},{day:'2026-11-24'}]){
    const result=build({candidatePool:[quote()]},council(now-3600000,patch));
    assert.equal(axis(result,'fundamental').value,null,JSON.stringify(patch));
  }
});

test('factor-score source times cannot smuggle future, undated or unattributed clocks into an observed radar axis',()=>{
 const fact={code,day,knownAt:now-3600000,source:'原财务回执',value:70,reason:'原始财报评分',
  sourceTimes:[{source:'未来伪造来源',sourceAt:now+86400000},{source:'',sourceAt:now-3600000},
   {source:'无时点来源',sourceAt:null},{source:'原财务回执',sourceAt:now-3600000,knownAt:now-3600000}]};
 const result=build({candidatePool:[quote({factorScores:{fundamental:fact}})]}),fundamental=axis(result,'fundamental');
 assert.equal(fundamental.value,70);
 assert.equal(fundamental.knownAt,now-3600000);
 assert.deepEqual(fundamental.sourceTimes,[{source:'原财务回执',sourceAt:now-3600000,knownAt:now-3600000}]);
 const forgedFact={...fact,sourceTimes:[{source:'未来伪造来源',sourceAt:now+86400000}]};
 const forged=build({candidatePool:[quote({factorScores:{fundamental:forgedFact}})]});
 assert.deepEqual(axis(forged,'fundamental').sourceTimes,[{source:'原财务回执',sourceAt:now-3600000}]);
});

test('emotion stages and money flows only appear with actual attributed evidence; net sector amounts do not create links',()=>{
  const empty=build({sectors:[{name:'芯片',mainInflow:1000000}],marketRecovery:{}});
  assert.equal(empty.emotion.phase,null);assert.equal(empty.sankey.status,'missing-data');assert.deepEqual(empty.sankey.links,[]);
  const state={marketRecovery:{emotion:{date:day,value:'修复',knownAt:now-10000,source:'原多日情绪引擎'}},
    fundFlowLinks:{day,unit:'CNY',kind:'observed-transfer',source:'原来源去向明细',knownAt:now-2000,
      links:[{from:'来源甲',to:'去向乙',amount:100000},{from:'甲',to:'甲',amount:5},{from:'甲',to:'乙',amount:0}]}};
  const result=build(state);assert.equal(result.emotion.phase,'回暖');assert.equal(result.emotion.originalPhase,'修复');
  assert.equal(result.emotion.knownAt,now-10000);assert.equal(result.sankey.links.length,1);
  assert.equal(result.sankey.links[0].amount,100000);assert.equal(result.sankey.links[0].knownAt,now-2000);
  for(const patch of [{day:'2026-11-24'},{knownAt:now+1},{unit:'USD'},{kind:'sector-net'},{synthetic:true},{source:'mock demo'}])
    assert.equal(build({...state,fundFlowLinks:{...state.fundFlowLinks,...patch}}).sankey.links.length,0);
  assert.equal(build({...state,marketRecovery:{emotion:{...state.marketRecovery.emotion,synthetic:true}}}).emotion.phase,null);
  assert.equal(build({...state,fundFlowLinks:{...state.fundFlowLinks,links:[{from:'来源甲',to:'去向乙',amount:100000,fixture:true}]}}).sankey.links.length,0);
});
test('attributed sector net observations are shown separately without inventing transfers or a source trading day',()=>{
  const state={sectorsInd:[{name:'芯片',mainInflow:0,source:'eastmoney',unit:'CNY',retrievedAt:now-1000,sourceTimestamp:null,tradeDate:null},
    {name:'材料',mainInflow:1e8,source:'eastmoney',unit:'CNY',retrievedAt:now-1000,tradeDate:day},
    {name:'错误单位',mainInflow:2e8,source:'eastmoney',unit:'USD',retrievedAt:now-1000,tradeDate:day},
    {name:'旧日',mainInflow:3e8,source:'eastmoney',unit:'CNY',retrievedAt:now-1000,tradeDate:'2026-11-24'}]};
  const result=build(state);assert.deepEqual(result.sankey.links,[]);assert.equal(result.sankey.netObservations.length,2);
  const zero=result.sankey.netObservations.find(r=>r.name==='芯片');assert.equal(zero.value,0);assert.equal(zero.day,null);
  assert.equal(zero.sourceAt,null);assert.equal(zero.dateStatus,'missing-source-day');assert.equal(zero.knownAt,now-1000);
});

// An earlier trading day's source clock is neither future nor undated, but it
// still cannot be attributed as evidence for the current decision day.
const earlierTradingDay=Date.parse('2026-11-20T10:00:00+08:00');
test('an earlier-trading-day factor-score source time cannot be attributed to the current radar day',()=>{
 const fact={code,day,knownAt:now-3600000,source:'原财务回执',value:70,reason:'原始财报评分',
  sourceTimes:[{source:'伪造跨日来源',sourceAt:earlierTradingDay}]};
 const result=build({candidatePool:[quote({factorScores:{fundamental:fact}})]}),fundamental=axis(result,'fundamental');
 assert.equal(fundamental.value,70);assert.equal(fundamental.knownAt,now-3600000);
 assert.deepEqual(fundamental.sourceTimes,[{source:'原财务回执',sourceAt:now-3600000}]);
});

test('mixed factor-score source times keep only the same-day attributed clock',()=>{
 const fact={code,day,knownAt:now-3600000,source:'原财务回执',value:70,reason:'原始财报评分',
  sourceTimes:[{source:'伪造跨日来源',sourceAt:earlierTradingDay},{source:'同日合法来源',sourceAt:now-3600000}]};
 const result=build({candidatePool:[quote({factorScores:{fundamental:fact}})]}),fundamental=axis(result,'fundamental');
 assert.equal(fundamental.value,70);
 assert.deepEqual(fundamental.sourceTimes,[{source:'同日合法来源',sourceAt:now-3600000}]);
});

test('an earlier-trading-day council evidence clock cannot supply the observed radar axis',()=>{
 const result=build({candidatePool:[quote()]},council(earlierTradingDay)),fundamental=axis(result,'fundamental');
 assert.equal(fundamental.value,null);assert.equal(fundamental.knownAt,null);
 assert.deepEqual(fundamental.sourceTimes,[]);
});

const chinaDayOf=t=>new Date(t+28800000).toISOString().slice(0,10);
// WB-20261224-60: the shared adverse-provenance gate is reused by the radar
// fact branch. Both supply paths (original factorScores and decision-center
// evidenceByCode) are covered; no second engine, threshold or enum is added.
const cleanFact=()=>({code,day,knownAt:now-3600000,source:'原财务回执',value:70,
 sourceTimes:[{source:'原财务回执',sourceAt:now-3600000}]});
const adverseFactPatches=[{retractedAt:now-1},{superseded:true},{evidenceStatus:'conflict'},
 {sourceConflict:true},{quoteSourceConflict:true},{expiredAt:now-1},{withdrawn:true}];
const factPaths=fact=>[
 {label:'original-factorScores',state:{candidatePool:[quote({factorScores:{fundamental:fact}})]},decision:{}},
 {label:'evidenceByCode',state:{candidatePool:[quote()]},decision:{evidenceByCode:{[code]:{code,day,factorScores:{fundamental:fact}}}}}
];
// The original decision-center financial receipt chain: parseFinancials ->
// fundamentalEvidence, whose knownAt/sourceAt/sourceTimes all come from the
// earlier-day report reception clock (receivedAt+1000).
function realFundamentalEvidence(){
 const receivedAt=Date.parse('2026-11-20T10:00:00+08:00');
 const record=(date,roe)=>({SECURITY_CODE:code,SECUCODE:code+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
  NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,ZCFZL:40,
  PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10});
 const rows=[record('2025-09-30',10),record('2026-09-30',12)];
 const period=parseFinancials(Buffer.from(JSON.stringify({success:true,result:{data:rows}})),{symbol:code,kind:'period',receivedAt});
 const quarter=parseFinancials(Buffer.from(JSON.stringify({success:true,result:{data:[rows[1]]}})),
  {symbol:code,kind:'quarter',receivedAt:receivedAt+1000,period});
 return fundamentalEvidence({symbol:code,source:'eastmoney-financials',datasets:{period,quarter}},{code,day,now});
}

test('withdrawn, conflicting, expired or superseded factor-score receipts cannot become an observed radar axis',()=>{
 for(const patch of adverseFactPatches){
  const fact={...cleanFact(),...patch},before=JSON.stringify(fact);
  assert.equal(marketEvidenceAdverse(fact),true,JSON.stringify(patch));
  for(const path of factPaths(fact)){
   const label=JSON.stringify(patch)+' / '+path.label,beforeState=JSON.stringify(path.state),beforeDecision=JSON.stringify(path.decision);
   const result=build(path.state,path.decision),fundamental=axis(result,'fundamental');
   assert.equal(result.radar.axes.length,9,label);
   assert.equal(fundamental.value,null,label);assert.equal(fundamental.source,null,label);
   assert.equal(fundamental.knownAt,null,label);assert.deepEqual(fundamental.sourceTimes,[],label);
   assert.equal(fundamental.formula,null,label);assert.equal(fundamental.inputs,null,label);
   assert.equal(fundamental.reason,'缺少同日、带来源的基本面评分',label);
   assert.equal(JSON.stringify(path.state),beforeState,label+' read-only state');
   assert.equal(JSON.stringify(path.decision),beforeDecision,label+' read-only decision');
  }
  assert.equal(JSON.stringify(fact),before,JSON.stringify(patch)+' read-only fact');
 }
});

test('a real earlier-day financial receipt and a clean factor score still reach the fundamental radar axis',()=>{
 const fact=realFundamentalEvidence();
 assert.equal(marketEvidenceAdverse(fact),false);
 assert.equal(marketEvidenceAdverse(fact,{historical:true}),false);
 assert.equal(fact.value,100);assert.ok(fact.knownAt<now,'the report receipt predates the decision day');
 assert.equal(chinaDayOf(fact.knownAt),'2026-11-20');
 const result=build({candidatePool:[quote({factorScores:{fundamental:fact}})]}),fundamental=axis(result,'fundamental');
 assert.equal(result.radar.axes.length,9);assert.equal(fundamental.value,100);
 assert.equal(fundamental.source,'eastmoney-financials');assert.equal(fundamental.knownAt,fact.knownAt);
 // factTimes are filtered out by the unchanged attributedTimes contract, so
 // the existing fallback to the fact's own source/knownAt remains intact.
 assert.deepEqual(fundamental.sourceTimes,[{source:'eastmoney-financials',sourceAt:fact.knownAt}]);
 assert.match(fundamental.formula,/四项财务规则/);
 const clean=build({candidatePool:[quote({factorScores:{fundamental:cleanFact()}})]});
 assert.equal(clean.radar.axes.length,9);assert.equal(axis(clean,'fundamental').value,70);
 assert.equal(axis(clean,'fundamental').source,'原财务回执');
 assert.deepEqual(axis(clean,'fundamental').sourceTimes,[{source:'原财务回执',sourceAt:now-3600000}]);
});

test('heatmap keeps same-day total CNY with no personal size exclusion, suppresses mismatched or revoked values',()=>{
 for(const mktcap of [28e8,50e8,150e8,300e8,390e8]){
  const active=quote({mktcap,floatCap:22e8,mktcapUnit:'CNY',quoteAt:now-1200000});
  const value=build({stocks:[active]}).heatmap.items[0];
  assert.equal(value.marketCapYuan,mktcap);assert.equal(value.quoteAt,now-1200000);
 }
 for(const patch of [{mktcap:null,floatCap:60e8},{mktcap:120,mktcapUnit:'亿元'},{mktcapConflict:true},
  {floatCap:90e8},{totalCap:30e8},{sourceConflict:true},{withdrawnAt:now-10},{retracted:true},
  {knownAt:now+1},{sourceAt:now+1},{quoteSource:'other'},{exchange:'SZSE'},{symbol:'600001'},{eastmoneyMarketId:0}]){
  const raw=quote(patch),before=structuredClone(raw);
  assert.equal(build({stocks:[raw]}).heatmap.observedCount,0,JSON.stringify(patch));
  assert.deepEqual(raw,before);
 }
 const expired=quote({quoteAt:now-2000,withdrawn:true});
 for(const stocks of [[quote(),expired],[expired,quote()]]){
  assert.equal(build({stocks}).heatmap.observedCount,1);
 }
 for(const stocks of [[quote(),quote({withdrawn:true})],[quote({withdrawn:true}),quote()]]){
  assert.equal(build({stocks}).heatmap.observedCount,0);
 }
});

test('a later unambiguous heatmap observation supersedes old conflicts independent of order and keeps its true known time',()=>{
 const first=quote({quoteAt:now-3000,receivedAt:now-2500,price:9});
 const second={...first,price:11};
 const latest=quote({knownAt:now-100});
 for(const stocks of [[first,second,latest],[latest,first,second],[first,latest,second]]){
  const h=build({stocks}).heatmap;
  assert.equal(h.observedCount,1);
  assert.equal(h.items[0].price,10);
  assert.equal(h.items[0].knownAt,now-100);
 }
 const wrong=quote({knownAt:now+1});
 assert.equal(build({stocks:[wrong]}).heatmap.observedCount,0);
 assert.equal(build({stocks:[latest,quote({price:12})]}).heatmap.observedCount,0);
});
