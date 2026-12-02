'use strict';

// New recovery-candidate test harness. Three original test bodies are retained
// below; the lost original full test file is not claimed to have been recovered.
const test=require('node:test'),assert=require('node:assert/strict');
const SignalEvidence=require('../src/core/signal-evidence-chain');
const {buildAssistantMessage:build,projectAssistantStock:project,classifyAssistantOpportunity:classify,
  MAX_STOCKS,MAX_MESSAGE_CHARS}=require('../src/core/investment-assistant-message');
const now=Date.parse('2026-11-30T10:00:00+08:00');
const live=(patch={})=>({code:'600000',name:'隔离测试股票',price:10,quoteAt:now-1000,receivedAt:now,
  quoteSource:'vendor-original',mode:'public-live-unverified',canNotify:true,volume:10000,amount:100000,...patch});
function withEvidence(patch={},proofPatch={}){
  const row=live(patch);
  const evidence=SignalEvidence.createProductionSignalEvidence({code:row.code,type:'大单快速流入',triggerAt:now,
    strategyVersion:'isolated-rule-v1',recordKind:'trigger',
    strategyDependencies:{status:'complete',files:[{path:'isolated-rule.js',status:'known',sha256:'a'.repeat(64)}],fingerprint:'b'.repeat(64)},
    quote:{price:row.price,quoteAt:row.quoteAt,receivedAt:row.receivedAt,quoteSource:row.quoteSource,canNotify:true},
    conditions:[{id:'flow',label:'原策略资金条件',value:5e7,threshold:3e6,operator:'>',source:'isolated-rule-v1',updatedAt:now}],
    conditionCoverage:{status:'complete',scope:'isolated-single-rule',producers:['original-producer'],covered:['flow'],missing:[]},
    inputs:{bars:[{date:'2026-11-27',close:10}],news:{originalEvidence:[{id:'isolated-announcement'}]},qualityEvidence:{canNotify:true}},
    model:{value:60,kind:'model-estimate',target:'ztToday',rankingValue:70,rankingKind:'ranking-score'},
    supportingReasons:['原条件成立'],opposingReasons:['未认证收益'],risk:{text:'隔离风险条件',stopLoss:'9',invalidWhen:'原条件失效'},...proofPatch});
  return {...row,ts:now,signalId:evidence.signalId,signalEvidence:evidence};
}
function withRisk(row){
  return {...row,riskReview:SignalEvidence.createSignalEvidence({system:'fourteen-stock-pick',symbol:row.code+'.SH',
    signalDate:'2026-11-30',observedThrough:'2026-11-30',generatedAt:new Date(now).toISOString(),
    evaluatorVersion:'isolated-risk-v1',source:row.quoteSource,
    feedGate:{mode:'strict',status:'pass',qualityFingerprint:'isolated-quality-fingerprint'},
    riskCheck:{status:'pass',ruleSetVersion:'isolated-risk-v1',checkedAt:new Date(now).toISOString()},
    signal:{signalId:row.signalId,price:row.price,quoteAt:row.quoteAt,strategyVersion:row.signalEvidence.strategyVersion}})};
}

test('the four opportunity levels depend on actual bound evidence and retain independent execution limits',()=>{
  assert.equal(classify(live({quoteAt:null}),{now}).level,4);
  assert.equal(classify(live(),{now}).level,3);
  assert.equal(classify(withEvidence(),{now}).level,2);
  const top=classify(withRisk(withEvidence()),{now});
  assert.equal(top.level,1);assert.equal(top.disposition,'review-for-timely-push');
  assert.equal(top.authorizesDelivery,false);assert.equal(top.canTrade,false);
});

test('a recent receipt cannot rescue an old, missing, future, conflicting or simulated original quote',()=>{
  for(const patch of [{quoteAt:now-15001},{quoteAt:null},{quoteAt:now+1},{receivedAt:now-2000},
    {quoteSource:''},{mode:'simulated'},{quoteSource:'synthetic-feed'},{canNotify:false},{volume:0}]){
    assert.equal(classify(live(patch),{now}).level,4,JSON.stringify(patch));
  }
  assert.equal(classify(live({quoteAt:now-15000}),{now}).level,3);
  const projected=project(live({quoteAt:null,timestamp:now}),{now});
  assert.equal(projected.quote.quoteAt,null);
});

test('a risk pass bound to a different signal, price or original time cannot promote a candidate',()=>{
  const row=withRisk(withEvidence());
  for(const patch of [{signalId:'c'.repeat(64)},{price:10.01},{quoteAt:now-500},
    {quoteSource:'another-vendor'},{receivedAt:now-1}])assert.equal(classify({...row,...patch},{now}).level,4);
  const other=withRisk(withEvidence({price:11}));
  assert.equal(classify({...row,riskReview:other.riskReview},{now}).level,2);
});

test('displayed scores and caller probability claims never become independently calibrated probabilities',()=>{
  const projected=project(live({score:99,prob:99,probability:.99,calibrationCertified:true,probKind:'model-estimate'}),{now});
  assert.equal(projected.probability,null);
  assert.equal(projected.probabilityStatus,'unknown-until-independent-calibration');
  assert.equal(projected.modelValue.value,99);assert.equal(projected.modelValue.calibrationCertified,false);
  assert.equal(projected.authorizesDelivery,false);assert.equal(projected.canTrade,false);
});

test('projection provides evidence and missing fields without serializing opaque payloads or secret URLs',()=>{
  const row=live({industry:'银行',researchLink:'https://example.test/stock?token=secret',
    secret:'private-opaque-secret',payload:{webhook:'must-not-appear'},opposingEvidence:['原反面证据']});
  const result=project(row,{now});
  assert.equal(result.researchLink,null);assert.equal(result.risk.level,null);
  assert.equal(result.horizon,null);assert.equal(result.positionTrend,null);
  assert.ok(result.opposingEvidence.includes('原反面证据'));
  assert.doesNotMatch(JSON.stringify(result),/private-opaque-secret|must-not-appear/);
  for(const researchLink of ['javascript:alert(1)','//evil.test/path','https://u:p@example.test/',
    '/#/stock?otp=123456','/stock?api_key=x'])assert.equal(project(live({researchLink}),{now}).researchLink,null);
  assert.equal(project(live({researchLink:'#/stock/600000'}),{now}).researchLink,'#/stock/600000');
});

test('messages preserve source order, use four readable sections and enforce a bounded body without inventing new picks',()=>{
  const stocks=Array.from({length:7},(_,i)=>live({code:String(600000+i),name:'隔离股票'+i}));
  const input={center:'stock',kind:'summary',judgedAt:now,sourceAt:now-1000,source:'original-producer',
    conclusion:'仅供观察',basis:['原始依据'],conditions:['等待原条件'],risks:['原判断可失效'],stocks};
  const result=build(input,{now}),again=build(input,{now});
  assert.equal(result.stocks.length,MAX_STOCKS);assert.equal(result.omittedStocks,4);
  assert.deepEqual(result.stocks.map(row=>row.identity.code),['600000','600001','600002']);
  assert.ok(result.text.indexOf('结论：')<result.text.indexOf('依据：'));
  assert.ok(result.text.indexOf('依据：')<result.text.indexOf('条件：'));
  assert.ok(result.text.indexOf('条件：')<result.text.indexOf('风险：'));
  assert.ok([...result.text].length<=MAX_MESSAGE_CHARS);
  for(const section of ['结论','依据','条件','风险'])assert.ok(result.text.includes('\n\n'+section+'：'),'every original Feishu section starts its own paragraph');
  assert.ok(result.text.includes(result.renderedSections.risks));
  assert.equal(result.contentFingerprint,again.contentFingerprint);
  assert.equal(result.authorizesDelivery,false);assert.equal(result.canTrade,false);
  assert.equal(stocks.length,7);
});

test('truncated evidence never displays a partial title as a fully attributed source',()=>{
  const basis=['保留的完整标题','很长的标题'.repeat(60),'后面的短标题'];
  const result=build({center:'research',basis,conclusion:'观察',conditions:['等待'],risks:['风险']},{now,maxChars:400});
  assert.match(result.renderedSections.basis,/保留的完整标题/);
  assert.doesNotMatch(result.renderedSections.basis,/很长的标题|后面的短标题/);
  assert.ok([...result.text].length<=400);
});

test('unknown inputs remain unknown and invalid message clocks, centers, titles and length budgets are rejected',()=>{
  const result=build({center:'market'},{now});
  assert.equal(result.evidenceStatus,'unknown');assert.equal(result.sourceAt,null);
  assert.match(result.text,/依据未知|证据不足/);
  for(const clock of [0,-1,NaN,Infinity])assert.throws(()=>build({center:'market'},{now:clock}));
  assert.throws(()=>build({center:'invented'},{now}));
  assert.throws(()=>build({center:'market',reportTitle:'未经授权的标题'},{now}));
  for(const maxChars of [399,1801,500.5])assert.throws(()=>build({center:'market'},{now,maxChars}));
});

// Retained verbatim test bodies from the original assistant_content readback.
test('rewriting a partial envelope status and recomputing its hash cannot hide missing original inputs',()=>{
  const row=withEvidence({}, {inputs:{qualityEvidence:{canNotify:true}}});
  const {signalId,evidenceFingerprint,...body}=row.signalEvidence;
  body.status='recorded';body.missingReasons=[];
  const forgedHash=require('node:crypto').createHash('sha256').update(JSON.stringify(body)).digest('hex');
  const forged={...body,signalId:forgedHash,evidenceFingerprint:forgedHash};
  assert.equal(SignalEvidence.validateProductionSignalEvidence(forged).ok,true);
  assert.equal(classify({...row,signalId:forgedHash,signalEvidence:forged},{now}).level,4);
});

test('explicit risk veto or invalidation dominates a previously valid high quality opportunity',()=>{
  const row=withRisk(withEvidence());
  for(const patch of [{invalidated:true},{riskBlocked:true},{blocked:true},{riskReview:{status:'blocked'}}])
    assert.equal(classify({...row,...patch},{now}).level,4);
});

test('funds retain actual zero with original provenance and distinguish estimates from turnover proxy',()=>{
  const row=live({mainInflow:0,fundsSource:'vendor-original',fundsSourceTimestamp:now-1000,
    fundsRetrievedAt:now,fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate'});
  const result=project(row,{now}).fundsActivity;
  assert.equal(result.value,0);assert.equal(result.currentValue,0);
  assert.equal(result.kind,'source-reported-estimate');
  assert.match(result.label,/估算/);assert.equal(result.activity.kind,'turnover-proxy');
  assert.equal(project({...row,fundsSourceTimestamp:now-20000},{now}).fundsActivity.currentValue,null);
  assert.equal(project({...row,fundsSourceTimestamp:now-20000},{now}).fundsActivity.value,0);
  assert.equal(project({...row,fundsMethod:undefined},{now}).fundsActivity.kind,'unknown');
  assert.equal(project(live({mainPct:7,amount:900000}),{now}).fundsActivity.value,null);
  for(const patch of [{fundsSourceTimestamp:null},{fundsRetrievedAt:null},{fundsSourceTimestamp:now+1},
    {fundsSourceConflict:true},{fundsUnit:'USD'},{fundsSource:'synthetic-feed'},
    {fundsSource:'synthetic-feed',fundsSourceTimestamp:now-20000},{fundsSynthetic:true}]) {
    const unknown=project({...row,...patch},{now}).fundsActivity;
    assert.equal(unknown.kind,'unknown',JSON.stringify(patch));
    assert.equal(unknown.value,null);assert.equal(unknown.currentValue,null);
  }
});
