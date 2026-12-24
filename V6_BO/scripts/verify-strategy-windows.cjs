'use strict';
// Offline only. Download FREE_DATA_v0/ashare_pit.duckdb from
// https://github.com/noblechang/a-share-data/releases/tag/FREE_DATA_v0
// python scripts/export-bk-history.py FILE.duckdb > LOCAL.jsonl
// node scripts/verify-strategy-windows.cjs LOCAL.jsonl
// The database and exported rows must remain outside the release.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {runNativeDaily}=require('../src/core/native-strategy-daily-runner');
const {buildFinalEvaluationEvidence}=require('../src/core/final-evaluation-evidence');
const {reviewNativeBacktest}=require('../src/strategy/native-backtest-review');
const {createFixture}=require('../tests/helpers/v6-studio-fixture');
const requested='000001 000333 000651 000858 002077 002594 300750 600000 600519 600884 601318 601398'.split(' ');

function readHistory(path){
 const file=fs.readFileSync(path);
 assert.equal(crypto.createHash('sha256').update(file).digest('hex'),
  'ccf015fb3a9291fb5af813be1b6dd00f285aa76173f80784683a5383611a6dd5','Expected the pinned FREE_DATA_v0 export');
 const [sessions,...all]=file.toString().trim().split('\n');
 const dates=JSON.parse(sessions).slice(-120),stocks=[];
 for(const line of all){
  const code=/^\["CN:(?:SSE|SZSE):(\d{6})"/.exec(line)?.[1];
  if(!requested.includes(code))continue;
  const [id,data]=JSON.parse(line),symbol=id.split(':').at(-1);
  const bars=data.slice(-120).map(([date,open,high,low,close,preclose,volume,amount,status,st,action],i)=>{
   assert.equal(date,dates[i]);
   // Ex-dates are adverse evidence only. Absent factors cannot certify no action.
   return {date,open,high,low,close,volume,amount,tradable:status===1,suspended:status===0,isST:st===1,
    ...(action?{exRights:true}:{})};
  });
  stocks.push({symbol,bars});
 }
 assert.deepEqual(stocks.map(s=>s.symbol).sort(),requested.slice().sort());
 return {stocks,source:'imported',provider:'BaoStock-FREE_DATA_v0',priceBasis:'unadjusted',asOf:dates.at(-1),splitDay:75};
}

async function compareHTTP(history){
 const server=await createFixture({count:1});
 try{
  const route='/api/research/rule-comparison',results=[];
  for(const {symbol,bars} of history.stocks){
   const last=bars.at(-1);
   const rows=bars.map((b,i)=>({...b,code:symbol,pct:i?100*(b.close/bars[i-1].close-1):null}));
   const request={symbol,date:last.date,myrulesInput:{stock:{code:symbol,price:last.close,amount:last.amount},rows},
    baziInput:{code:symbol,price:last.close,rows}};
   const {body}=await server.request(route,'POST',request);
   assert.equal(body.ok,true,body.error);
   const {identity,systems}=body.analysis;
   assert.deepEqual(identity,{symbol,date:last.date,status:'incomplete-identity',unbound:['gpt','python'],verifiedLive:false});
   assert.equal(systems.python.available,false);
   assert.ok(systems.gpt.every(s=>s.coverage.known===0));
   assert.equal(body.analysis.rankingModified,false);
   assert.equal(body.analysis.interpretation.combinedScore,null);
   results.push({symbol,fourteen:systems.fourteen.coverage,bazi:systems.bazi.coverage});
   const conflict=await server.request(route,'POST',{...request,date:bars.at(-2).date});
   assert.equal(conflict.body.ok,false);assert.match(conflict.body.error,/交易日/);
  }
  const viewer=await server.request(route,'POST',{},server.viewerToken);
  assert.equal(viewer.body.ok,false);assert.equal(viewer.body.readOnly,true);assert.equal(viewer.body.locked,true);assert.equal(viewer.body.analysis,undefined);
  return {route,viewerDenied:true,crossDateRejected:results.length,missing:['gpt','python'],results};
 }finally{await server.close();}
}

async function verify(path){
 const history=readHistory(path);
 const native=runNativeDaily(history);
 const report=buildFinalEvaluationEvidence(history,native);
 const scope=reviewNativeBacktest(history,{},native);
 const cells=report.observedMatrix.rows.flatMap(r=>Object.values(r.cells));
 const reasons={};
 for(const row of cells)for(const [key,value] of Object.entries(row.unavailableReasons))
  reasons[key]=(reasons[key]||0)+value;
 const total=k=>cells.reduce((n,c)=>n+c[k],0);
 assert.equal(total('passH5n'),0);
 assert.equal(total('pass'),total('immaturePass')+total('unavailablePass'));
 assert.equal(Object.values(reasons).reduce((a,b)=>a+b,0),total('unavailablePass'));
 const http=await compareHTTP(history);
 return {source:'noblechang/a-share-data FREE_DATA_v0 BaoStock retrospective research',asOf:history.asOf,
  windowStart:history.stocks[0].bars[0].date,dataFingerprint:native.dataFingerprint,
  symbols:history.stocks.map(s=>s.symbol),historyRows:report.scope.evaluatedCells,originalPriceBasis:history.priceBasis,
  snapshotSha256:'95601e2f1f5b62595a80e735a52da3a64c7446ebe7f8c984e3394b96f90e4778',
  coverage:native.coverage,environmentDays:report.scope.environmentDays,
  observedCells:report.observedMatrix.observedCells,totalCells:report.observedMatrix.cellCount,
  evaluatedLeafCount:report.evaluatedLeafCount,unknownLeafCount:report.unknownLeafCount,
  scope:'Up/down environment cells only. Not a PIT roster, execution estimate or performance certification.',
  pass:total('pass'),fail:total('fail'),unknown:total('unknown'),immature:total('immaturePass'),
  unavailable:total('unavailablePass'),unavailableReasons:reasons,passH5n:total('passH5n'),
  measuredLeafNames:report.leafEvaluations.filter(r=>r.evaluated>0).map(r=>r.declaredKey),
  windows:Object.fromEntries(Object.entries(scope.windows).map(([k,v])=>
   [k,{status:v.resonance.status,counts:v.resonance.counts}])),
  canTrade:scope.canTrade,live:false,effectVerified:false,http};
}
verify(process.argv[2]).then(result=>console.log(JSON.stringify(result,null,2))).catch(err=>{
 console.error(err.message);process.exitCode=1;
});
