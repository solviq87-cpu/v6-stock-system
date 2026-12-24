'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {scanCoverage}=require('../src/core/candidate-scan-coverage');
test('ambiguous provider rows cannot increase completed screening and scoring coverage',()=>{
 const result=scanCoverage({universe:[{code:'600000',price:10},{code:'600000',price:11},{code:'000001',price:8}],
  prescreened:['600000','000001'],scored:[{code:'600000'},{code:'000001'}]});
 const group=result.groups.find(g=>g.dimension==='exchange'&&g.name==='SSE');
 assert.equal(group.prescreened,0);assert.equal(group.scored,0);
 assert.equal(result.funnel.exclusions['ambiguous-source-security'],1);
 assert.equal(result.funnel.scored,1);
});
test('the funnel reconciles actual input and preserves unexplained omissions as stage observations',()=>{
 const universe=[{code:'600000',price:10},{code:'600001',price:12},{code:'600002',price:0},
  {code:'000001',price:8},{code:600003,price:13}];
 const before=JSON.stringify(universe);
 const result=scanCoverage({universe,prescreened:['600000','600001'],scored:[{code:'600000'},{code:'600000'},{code:'600999'}]});
 assert.equal(result.invalidIdentifiers,1);
 assert.equal(result.funnel.uniqueReceived,4);
 assert.deepEqual(result.funnel.exclusions,{'ambiguous-source-security':0,'price-unavailable':1,'not-prescreened':1,'not-scored':1});
 assert.equal(result.funnel.scored,1);
 assert.equal(result.funnel.scored+Object.values(result.funnel.exclusions).reduce((n,x)=>n+x,0),4);
 assert.equal(result.funnel.anomalies.scoredOutsideUniverse,1);
 assert.equal(result.funnel.anomalies.duplicateScoredRows,1);
 assert.equal(result.funnel.rejectionCauseVerified,false);
 assert.equal(result.expectedListed,null);
 assert.equal(JSON.stringify(universe),before);
});
test('an out-of-order stage cannot silently inflate a completed funnel',()=>{
 const r=scanCoverage({universe:[{code:'600000',price:10}],prescreened:[],scored:[{code:'600000'}]});
 assert.equal(r.funnel.scored,0);
 assert.equal(r.funnel.anomalies.scoredWithoutPrescreen,1);
 assert.equal(r.funnel.exclusions['not-prescreened'],1);
});
test('two-day rank needs both observed turnovers and a consistent quote and history date',()=>{
 const {twoDayTurnover}=require('../src/core/candidate-scan-coverage');
 const bars=['09','10','11','12','13'].map(d=>({date:'2026-11-'+d,turnover:2})),day=bars.at(-1).date;
 const stock={turnover:0,tradeDate:'20261113'};
 const mean=(today,prior)=>twoDayTurnover({...stock,turnover:today},[...bars.slice(0,-2),{...bars.at(-2),turnover:prior},bars.at(-1)],day);
 assert.equal(mean(1.35,1.09),mean(1.17,1.27),'002913 and 002169 share exactly 1.22 percent');
 assert.equal(mean(1.35,1.09),1.22);
 assert.ok(mean(1.3500000001,1.09)>1.22,'keep higher precision');
 assert.equal(twoDayTurnover(stock,bars,day),1);
 assert.equal(twoDayTurnover({...stock,turnover:null},bars,day),null);
 assert.equal(twoDayTurnover({...stock,tradeDate:null},bars,day),null);
 assert.equal(twoDayTurnover({...stock,quoteAt:Date.parse('2026-11-12T15:00:00+08:00')},bars,day),null);
 for(const date of ['2026-11-12','2026-11-16']){
  assert.equal(twoDayTurnover(stock,[...bars.slice(0,-1),{date,turnover:2}],day),null);
 }
 assert.equal(twoDayTurnover(stock,[...bars.slice(0,-2),{...bars.at(-2),turnover:null},bars.at(-1)],day),null);
 assert.equal(twoDayTurnover(stock,[bars[2],...bars.slice(1)],day),null);
});
test('security lookup stages are taken from the same counted funnel',()=>{
 const stages=new Map(),ids=['600000','600001','600002','600003','600004'];
 const rows=ids.map((code,i)=>({code,price:i===1?null:12}));rows.push(rows[0]);
 const {funnel}=scanCoverage({universe:rows,prescreened:ids.slice(3),scored:[rows[4]]},stages);
 assert.deepEqual([...stages.values()],['ambiguous-source-security','price-unavailable','not-prescreened','not-scored','scored']);
 assert.equal(funnel.scored,1);assert.equal(stages.has('600005'),false);
});
test('a missing flow never ranks ahead of a genuine zero or outflow, and duplicate security identities cannot be scored',()=>{
 const {prescreenCandidates}=require('../src/core/candidate-scan-coverage');
 const tick=Date.parse('2026-12-18T10:03:00+08:00'),baseAt=tick+60000;
 const rows=[null,0,-2,4,5,6,7].map((mainInflow,i)=>({code:String(600000+i),name:'证券',price:1,mainInflow,
  quoteAt:tick,receivedAt:tick+2000,quoteSource:'tencent',priceBasis:'unadjusted',
  fundsSource:'eastmoney',fundsSourceTimestamp:i===5?null:tick,fundsRetrievedAt:tick+1000,
  fundsUnit:'CNY',fundsMethod:i===6?'vendor-active-order-estimate':'vendor-order-size-estimate'}));
 rows.push(rows[3]);rows[4].quoteSourceConflict=true;
 const result=prescreenCandidates(rows,{baseAt,isJunkName:()=>false,listedDaysAgo:()=>null,capTooSmall:()=>false});
 assert.deepEqual([...result.set.keys()],['600001','600002']);
});

test('pool recovery does not rewrite shared historical turnover from current cap, including observed zero',()=>{
 const source=require('node:fs').readFileSync(require.resolve('../server.js'),'utf8');
 const left=source.indexOf('  codes=[...set.keys()];',source.indexOf('  const flowRanking=reconcileFunds('));
 const right=source.indexOf('  t2.sort(',left);assert.ok(left>0&&right>left);
 const {twoDayTurnover}=require('../src/core/candidate-scan-coverage');
 const tradeKey='2026-11-13',stock={code:'600000',turnover:4,price:10,floatCap:5e9,tradeDate:tradeKey};
 for(const previous of [null,0,1.75]){
  const rows=['09','10','11','12','13'].map((d,i)=>({date:'2026-11-'+d,open:10,high:11,low:9,close:10,volume:150000,turnover:[0,0.75,null,previous,4][i]}));
  const expected=structuredClone(rows);
  const {poolDailySnapshot}=require('../src/core/kline-source-continuity');
  const history={src:'tx',code:stock.code,adjust:'qfq',receivedAt:Date.parse(tradeKey+'T08:00:00Z'),rows};
  const ctx={S:{klines:new Map([[stock.code,history]])},tradeKey,set:new Map([[stock.code,stock]]),twoDayTurnover,poolDailySnapshot};
  const list=require('node:vm').runInNewContext('let codes;'+source.slice(left,right)+';t2',ctx);
  assert.deepEqual(rows,expected);
  assert.equal(list.length,previous===null?0:1);
  if(list.length)assert.equal(list[0].t2d,(4+previous)/2);
  const cold=disk=>require('node:vm').runInNewContext('let codes;'+source.slice(left,right)+';t2',{
   ...ctx,S:{klines:new Map([[stock.code,{...history,code:'600001'}]])},path:require('node:path'),KLINE_CACHE:'/fixture',
   fs:{readFileSync:()=>JSON.stringify(disk)}});
  assert.equal(cold(history).length,list.length);
  for(const patch of [{code:'600001'},{adjust:'hfq'},{src:null},{receivedAt:1},{simulated:true},
    {rows:[...rows.slice(0,-1),{...rows.at(-1),receivedAt:history.receivedAt+1}]}])assert.equal(cold({...history,...patch}).length,0);
 }
});
