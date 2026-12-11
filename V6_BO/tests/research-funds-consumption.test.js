'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../server.js'),'utf8');
const realRequire=require('node:module').createRequire(require.resolve('../server.js'));
const NOW=Date.parse('2026-12-11T16:00:00+08:00');
function fn(name){const i=source.indexOf('function '+name+'('),j=source.indexOf('\n}\n',i);assert.ok(i>=0&&j>i,name);return source.slice(i,j+3);}
function setup(flow={},snapshot=true){
 class Clock extends Date{static now(){return NOW;}}
 const pool=[1,2,3,7].map((level,i)=>({code:'60000'+i,name:'隔离资金样本'+i,sector:'合成板块',limitUpCount:level,
  price:10,pct:10,amount:1e9,sealAmount:2e8,floatCap:1e10,turnover:5,breakCount:0}));
 const stocks=snapshot?pool.map(z=>({...z,...(typeof flow==='function'?flow(z):flow)})):[];
 const c=vm.createContext({Date:Clock,Buffer,require:realRequire,S:{ztDay:'20261211',ztPool:pool,ztBySector:{合成板块:pool},stocks,klines:new Map(),news:{}},
  A:realRequire('./analysis'),SignalEvidence:realRequire('./src/core/signal-evidence-chain'),
  todayBeta:()=>0,classifySectorRoles:()=>({map:new Map(pool.map(z=>[z.code,'leader']))}),
  themeStrengthOf:()=>({theme:'合成板块',score:50,grade:'中',inflowSum:0,sectorZT:4,maxLb:7,roleScore:20}),
  isMainlineStock:()=>({ok:true,reason:'synthetic'}),krowsOf:()=>[],ZT_INFER_PUSH_PROB:18,
  todayStr:()=> '20261211',empTable:()=>({}),HIT_THR:3,fuseLine:()=>'',
  fusedProb:(_c,_n,_b,_t,prob)=>({prob,model:prob,delta:0,src:'synthetic-only',target:'ztNext',valueKind:'ranking-score'})});
 for(const name of ['fundsNumber','researchFundsFields','researchFundsMessage','signalCondition','annotateSignalConditions','scanYiEr','scanLianbanRelay','buildYiErMessage','buildLianbanRelayMessage']){
  if(source.includes('function '+name+'('))vm.runInContext(fn(name),c);
 }
 const first=c.scanYiEr(),relay=c.scanLianbanRelay();
 assert.equal(first.length,1);assert.equal(relay.length,2);
 return {c,first,relay,rows:first.concat(relay),messages:()=>[c.buildYiErMessage(first),c.buildLianbanRelayMessage(relay)]};
}
const evidence={fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',fundsUnit:'CNY',
 fundsRetrievedAt:NOW-1000,fundsSourceTimestamp:null};
for(const [label,extra]of [['percentage',{mainPct:-3}],['security',{code:'600999'}]]){
 test(`nested ${label} conflict cannot earn funds points or appear as a normal amount`,()=>{
  const valid={...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,mainPct:3};
  const h=setup({...valid,fundsEvidence:{...valid,...extra}});
  for(const row of h.rows){assert.equal(row.fundsScoreEligible,false);assert.equal(row.fundsConflict,true);
   assert.doesNotMatch(row.why,/资金占比正向/);assert.equal(row.fundsEvidence[Object.keys(extra)[0]],Object.values(extra)[0]);}
  for(const message of h.messages())assert.match(message,/资金净额 不可用/);
 });
}
test('matching nested stock identities and percentages retain the original qualified bonus',()=>{
 const valid={...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,mainPct:3};
 const h=setup(z=>({...valid,fundsEvidence:{...valid,code:z.code,symbol:z.code}}));
 for(const row of h.rows){assert.equal(row.fundsScoreEligible,true);assert.match(row.why,/资金占比正向/);}
});
for(const [label,flow,snapshot] of [['missing',{},true],['null',{mainInflow:null,mainPct:null},true],['no snapshot',{},false]]){
 test(`both producers and messages preserve unknown funds: ${label}`,()=>{
  const h=setup(flow,snapshot);
  for(const row of h.rows){assert.equal(row.mainInflow,null);assert.equal(row.mainPct,null);
   assert.equal(row.conditionInputs[0].values.mainFlowInput.mainInflow,null);}
  for(const message of h.messages()){assert.match(message,/资金.*未取得/);assert.doesNotMatch(message,/主力净流入 0万|供应商资金净额 0万/);}
 });
}
for(const amount of [0,1e8,-1e8]){
 test(`actual producers freeze original funds value and provenance: ${amount}`,()=>{
  const h=setup({...evidence,mainInflow:amount,mainPct:0,quoteAt:NOW,quoteSource:'tencent'});
  for(const row of h.rows){assert.equal(row.mainInflow,amount);for(const [key,value]of Object.entries(evidence)){
   assert.equal(row[key],value,key);assert.equal(row.conditionInputs[0].values.mainFlowInput[key],value,'frozen '+key);}
   assert.equal(row.fundsSourceTimestamp,null,'fresh price cannot invent funds time');}
  for(const message of h.messages()){assert.match(message,/供应商资金净额/);assert.match(message,/eastmoney/);assert.match(message,/原时点未知/);
   assert.match(message,amount===0?/0万/:amount>0?/1\.0亿/:/-1\.0亿/);}
 });
}
for(const [label,extra]of [['conflict',{fundsConflict:true}],['withdrawn',{fundsWithdrawn:true}],['future',{fundsSourceTimestamp:NOW+1e4,fundsRetrievedAt:NOW+2e4}]]){
 test(`invalid funds declarations survive producers and are not normal amounts: ${label}`,()=>{
  const h=setup({...evidence,...extra,mainInflow:1e8,mainPct:0});
  for(const row of h.rows)for(const [key,value]of Object.entries(extra))assert.equal(row[key],value);
  for(const message of h.messages()){assert.match(message,/资金.*不可用/);assert.doesNotMatch(message,/供应商资金净额 1\.0亿/);}
 });
}
test('unknown units are never silently formatted as CNY',()=>{
 const h=setup({...evidence,fundsUnit:null,mainInflow:100000000,mainPct:0});
 for(const message of h.messages()){assert.match(message,/单位未确认/);assert.doesNotMatch(message,/供应商资金净额 1\.0亿/);}
});
test('old funds keep both original times and remain historical research, not current certification',()=>{
 const at=NOW-86400000,h=setup({...evidence,mainInflow:1e8,mainPct:0,fundsSourceTimestamp:at,fundsRetrievedAt:at+1000});
 for(const row of h.rows){assert.equal(row.fundsSourceTimestamp,at);assert.equal(row.conditionInputs[0].values.mainFlowInput.fundsRetrievedAt,at+1000);}
 for(const message of h.messages()){assert.match(message,/历史供应商资金净额/);assert.match(message,/2026-12-10/);assert.match(message,/盘后研究观察/);assert.doesNotMatch(message,/实时资金已验证/);}
});
test('unknown funds do not change original score thresholds or add a global dependency',()=>{
 const unknown=setup(),zero=setup({...evidence,mainInflow:0,mainPct:0});
 assert.deepEqual(Array.from(unknown.rows,x=>[x.code,x.prob,x.fused]),Array.from(zero.rows,x=>[x.code,x.prob,x.fused]));
 assert.ok(unknown.rows.every(x=>x.fused>=18));
});
for(const [label,extra]of [['synthetic',{synthetic:true}],['unit alias',{unit:'USD'}],['source alias',{upstream:'sina'}],
 ['original time alias',{sourceTimestamp:NOW-3000}],['receipt alias',{retrievedAt:NOW-3000}]]){
 test(`original funds veto survives projection, freeze and message: ${label}`,()=>{
  const h=setup({...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,mainPct:0,...extra});
  for(const row of h.rows){
   for(const [key,value]of Object.entries(extra))assert.equal(row.conditionInputs[0].values.mainFlowInput.fundsEvidence[key],value);
   const view=realRequire('./src/core/quote-observation-view').fundsObservationView(row,NOW);
   assert.equal(view.analysisEligible,false);assert.equal(view.reportedEstimateEligible,false);
  }
  for(const message of h.messages())assert.doesNotMatch(message,/供应商资金净额 1\.0亿/);
 });
}
test('normal independent quote source stays separate; quoteAt cannot supply funds time',()=>{
 const h=setup({...evidence,mainInflow:1e8,mainPct:0,source:'tencent',quoteSource:'tencent',quoteAt:NOW-500});
 for(const row of h.rows){assert.equal(row.fundsSourceTimestamp,null);assert.notEqual(row.fundsConflict,true);}
 for(const message of h.messages()){assert.match(message,/原时点未知/);assert.doesNotMatch(message,/资金净额 不可用/);}
});
for(const extra of [{synthetic:true},{fundsSynthetic:true},{fundsStatus:'unknown'}]){
 test(`nested original declarations cannot regain funds qualification: ${JSON.stringify(extra)}`,()=>{
  const valid={...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,mainPct:0};
  const h=setup({...valid,fundsEvidence:{...valid,...extra}});
  for(const row of h.rows){for(const [key,value]of Object.entries(extra))assert.equal(row.fundsEvidence[key],value);
   const view=realRequire('./src/core/quote-observation-view').fundsObservationView(row,NOW);
   assert.equal(view.analysisEligible,false);assert.equal(view.reportedEstimateEligible,false);}
  for(const message of h.messages())assert.doesNotMatch(message,/供应商资金净额 1\.0亿/);
 });
}
test('nested historical declaration cannot become current funds analysis',()=>{
 const valid={...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,mainPct:0};
 const h=setup({...valid,fundsEvidence:{...valid,fundsStatus:'historical'}});
 for(const row of h.rows){assert.equal(row.conditionInputs[0].values.mainFlowInput.fundsEvidence.fundsStatus,'historical');
  assert.equal(realRequire('./src/core/quote-observation-view').fundsObservationView(row,NOW).analysisEligible,false);}
 for(const message of h.messages())assert.match(message,/历史供应商资金净额/);
});
test('small nonzero CNY funds never round into a displayed zero',()=>{
 for(const amount of [1,-1,9999])for(const message of setup({...evidence,mainInflow:amount,mainPct:0}).messages()){
  assert.match(message,new RegExp(String(amount)+'元'));assert.doesNotMatch(message,/资金净额 0万/);
 }
});
test('the original two points require qualified funds for the research date, without a historical 15-second rule',()=>{
 const qualified={...evidence,fundsSourceTimestamp:NOW-3600000,fundsRetrievedAt:NOW-3599000,mainInflow:1e8};
 const baseline=setup({...qualified,mainPct:0}),positive=setup({...qualified,mainPct:3});
 for(let i=0;i<positive.rows.length;i++){
  assert.equal(positive.rows[i].prob-baseline.rows[i].prob,2);assert.equal(positive.rows[i].fundsScoreEligible,true);
  assert.match(positive.rows[i].why,/供应商资金占比正向/);
 }
});
for(const extra of [{fundsSourceTimestamp:null},{fundsConflict:true},{fundsWithdrawn:true},{synthetic:true},
 {fundsSourceTimestamp:NOW-86400000,fundsRetrievedAt:NOW-86399000}]){
 test(`unknown or inapplicable funds cannot add model points: ${JSON.stringify(extra)}`,()=>{
  const record={...evidence,fundsSourceTimestamp:NOW-2000,mainInflow:1e8,...extra};
  const baseline=setup({...record,mainPct:0}),positive=setup({...record,mainPct:3});
  for(let i=0;i<positive.rows.length;i++){
   assert.equal(positive.rows[i].prob,baseline.rows[i].prob);assert.equal(positive.rows[i].fundsScoreEligible,false);
   assert.doesNotMatch(positive.rows[i].why,/资金占比正向|主力正向/);assert.ok(positive.rows[i].conditionInputs[0].values.mainFlowInput.fundsScoreMissingReason);
  }
 });
}
