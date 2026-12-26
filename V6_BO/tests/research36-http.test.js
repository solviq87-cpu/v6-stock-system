'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module'),server=require.resolve('../server.js'),source=fs.readFileSync(server,'utf8');
const block=source.slice(source.indexOf("  if(p==='/api/research/strategy36'){"),source.indexOf("  if(p==='/api/research/news-evidence'){"));
function call(method,body='',editor=true,query=''){
 const headers={};let response=null,checked=0;
 const context={p:'/api/research/strategy36',req:{method,__tok:'fixture'},u:new URL('http://localhost/api/research/strategy36'+query),body,Buffer,Date,require:createRequire(server),
  paperAuthorityCalendar:{isOpen:()=>false},isEditorReq:()=>editor,res:{setHeader:(k,v)=>headers[k]=v,getHeader:k=>headers[k],
  writeHead:(status,values)=>{response={status};Object.assign(headers,values);},end:raw=>{response.value=JSON.parse(raw);}},
  requireEditor:()=>{checked++;return editor;}};
 vm.runInNewContext('(function(){'+block+'})()',context);
 return {response,headers,checked};
}
test('real research36 route requires editor before GET or evaluation and marks responses no-store',()=>{
 for(const method of ['GET','POST']){const r=call(method,'{}',false);assert.equal(r.checked,1);assert.equal(r.response,null);assert.equal(r.headers['Cache-Control'],'no-store');}
 const r=call('GET');assert.equal(r.response.value.catalog.strategies.length,36);assert.equal(r.response.value.catalog.canTrade,false);
});
test('research36 route bounds payload, rejects future clocks and unsupported operations without executing a backtest',()=>{
 assert.equal(call('DELETE').response.status,405);
 assert.equal(call('POST',' '.repeat(256*1024+1)).response.status,413);
 for(const input of [null,[],{stock:{code:'600000'},asOf:Date.now()+100000},{action:'backtest'},{stock:{code:'600000'},asOf:Date.now(),config:{macd:{weight:-1}}}])assert.equal(call('POST',JSON.stringify(input)).response.status,422);
 const r=call('POST',JSON.stringify({stock:{code:'600000'},asOf:Date.now()}));assert.equal(r.response.status,200);assert.equal(r.response.value.result.matched,0);assert.equal(r.response.value.result.canNotify,false);
});

test('direct research input cannot relabel an incomplete, mismatched or future field as a hit',()=>{
 const code='600000',day='2024-02-29',at=Date.parse(day+'T00:01:00+08:00');
 const proof=(value,unit)=>({code,value,unit,source:'test',evidenceId:'test-only',observedAt:at,availableAt:at,recordedAt:at});
 const evaluate=extra=>{
  const features={dailyReturnPct:proof(2,'percent'),volumeRatio:{...proof(2,'ratio'),...extra}};
  const {response}=call('POST',JSON.stringify({stock:{code,features},asOf:at+86400000}));
  assert.equal(response.status,200);
  const {result}=response.value;
  assert.equal(result.canNotify,false);
  assert.equal(result.canTrade,false);
  return result.evaluations.find(s=>s.id==='price_volume');
 };
 assert.equal(evaluate({}).status,'research_candidate');
 assert.equal(evaluate({field:'volumeRatio',date:day,tradeDate:day,signalDate:day,partial:false,final:true}).status,'research_candidate');
 assert.equal(evaluate({status:'historical',quoteAt:at,sourceTimestamp:at,knownAt:at,isFinal:true}).status,'research_candidate');
 assert.equal(evaluate({sourceTimestamp:at-86400000,knownAt:at}).status,'research_candidate');
 assert.equal(evaluate({date:'2024-02-27',observedThrough:'2024-02-27'}).status,'research_candidate');
 for(const patch of [{field:'rsi14'},{field:null},{tradeDate:'2024-03-01'},{signalDate:'2024-03-02'},{signalDate:'2024-02-28'},
  {date:'2024-02-26'},{observedThrough:'2024-02-26'},{observedThrough:'2024-03-01',recordedAt:at+86400000},
  {quoteMissingReason:'stale',canTrade:false,canNotify:false,baseAnalysisAllowed:true},
  {date:'2024-02-30'},{tradeDate:null},{date:day,tradeDate:'2024-02-28'},{partial:true},{partial:'true'},
  {quoteFreshness:'missing'},{isFinal:false},{quoteMode:'delayed'},{mode:'cached'},{status:'replay'},
  {knownAt:at+1,recordedAt:at+10},{quoteAt:at,sourceTimestamp:at-10*86400000},
  {final:false},{complete:false},{closed:false},{isClosed:false}]){
  const row=evaluate(patch);
  assert.equal(row.status,'insufficient_data',JSON.stringify(patch));
  assert.equal(row.score,null);
  assert.deepEqual(row.missing.map(m=>[m.field,m.value,m.pass]),[['volumeRatio',null,null]]);
  assert.equal(row.support[0].field,'dailyReturnPct');
 }
});

const observeBlock=source.slice(source.indexOf("  if(p==='/api/research/strategy36/observe'){"),source.indexOf("  if(p==='/api/research/strategy36'){"));
async function observeCall(method,body,editor=true,query=''){
 let response=null;const jobs=[],headers={},realRequire=createRequire(server);
 await vm.runInNewContext('(function(){'+observeBlock+'})()',{p:'/api/research/strategy36/observe',req:{method,__tok:'fixture'},u:new URL('http://localhost/api/research/strategy36/observe'+query),body,Buffer,
  res:{setHeader:(k,v)=>headers[k]=v,getHeader:k=>headers[k],writeHead:(status,values)=>{response={status};Object.assign(headers,values);},end:raw=>{response.value=JSON.parse(raw);}},
  requireEditor:()=>editor,isEditorReq:()=>editor,json:(_r,value,status)=>{response={value,status};},stockObservationOptions:()=>({fixture:true}),require:p=>p==='./src/server/stock-observation-job'?{runStockObservationJob:async input=>{jobs.push(input);return {ok:true};}}:realRequire(p)});
 return {response,jobs,headers};
}
test('stock capture route bounds input and authenticates before any collection',async()=>{
 assert.equal((await observeCall('POST','{}',false)).jobs.length,0);
 for(const [method,body,status] of [['GET','{}',405],['POST',' '.repeat(65537),413],['POST','{}',422],['POST',JSON.stringify({symbol:'600000',url:'https://example.org'}),422],['POST',JSON.stringify({symbol:'600000',historyDays:501}),422],['POST',JSON.stringify({symbol:['600000']}),422],['POST',JSON.stringify({symbol:600000}),422]]){const r=await observeCall(method,body);assert.equal(r.response.status,status);assert.equal(r.jobs.length,0);}
 const r=await observeCall('POST',JSON.stringify({symbol:'600000',historyDays:120}));assert.equal(r.response.status,200);assert.equal(r.jobs[0].includeFinancials,true);assert.equal(r.headers['Cache-Control'],'no-store');
});

test('symbol GET reads exact close, rejects ambiguous dates and rechecks editor on delivery',async()=>{
 const date='2026-12-18',code='600000',now=Date.parse(date+'T16:00:00+08:00');
 async function read(query,retainEditor=true){
  let value,status,reads=0,editor=true;
  const context={p:'/api/research/strategy36',req:{url:'/api/research/strategy36?'+query,method:'GET'},u:new URL('http://localhost/?'+query),
   Date:{now:()=>now,parse:Date.parse},paperAuthorityCalendar:{isOpen:d=>d===date},require:createRequire(server),requireEditor:()=>true,isEditorReq:()=>editor,
   res:{setHeader(){},writeHead(s){status=s;},end(s){value=JSON.parse(s);}},
   json:(_r,v,s)=>{value=v;status=s;},getRepairObservationReader:()=>null,
   detailBars:async symbol=>{reads++;assert.equal(symbol,code);editor=retainEditor;return {history:{rows:[{date}]}};},
   chartFocus:()=>({focusBar:{date,close:10,low:9,high:10,periodComplete:true,adjustedPreviousClose:9},
    closeMeasures:{code,tradeDate:date,source:'tencent',scope:'market-close',price:10,retrospective:true,
     availableAt:now,quoteAt:now-1000,quoteRecordId:'a'.repeat(64),turnoverStatus:'consistent',turnover:4,
     canTrade:false,canNotify:false,canTrain:false}})};
  await vm.runInNewContext('(function(){'+block+'})()',context);
  return {status,value,reads};
 }
 const query='symbol='+code+'&date='+date;
 const success=await read(query);
 assert.equal(success.status,200);assert.equal(success.value.result.evaluations.length,36);
 assert.equal(success.value.result.evaluations.find(e=>e.id==='turnover').status,'research_candidate');
 assert.equal(success.value.result.canTrade,false);
 const rejected=await read(query,false);
 assert.equal(rejected.status,403);assert.equal(rejected.value.result,undefined);
 const invalid=await read(query+'&date='+date);
 assert.equal(invalid.status,400);assert.equal(invalid.reads,0);
});

test('scoped queries never fall back to a catalog or ignore a second identity',()=>{
 for(const query of ['?basis=szse-turnover','?basis=szse-turnover&basis=other','?symbol=600000','?date=2026-12-18','?code=600000','?token=other','?symbol=600000&symbol=000586&date=2026-12-18','?symbol=600000&date=2026-12-20']){
  const {response}=call('GET','',true,query);assert.equal(response.status,400);assert.equal(response.value.catalog,undefined);
 }
 assert.equal(call('POST','{}',true,'?symbol=600000').response.status,400);
});

test('observation admits only a single editor and an unambiguous supported stock before starting a worker',async()=>{
 const body=JSON.stringify({symbol:'600000'});
 for(const q of ['?token=other','?token=fixture&token=fixture','?symbol=600000','?symbol=000586','?date=2026-12-18','?provider=tencent']){
  const r=await observeCall('POST',body,true,q);
  assert.equal(r.response.status,400,q);assert.equal(r.jobs.length,0);
 }
 for(const patch of [{symbol:'999999'},{symbol:'510300'},{symbol:600000},{provider:0},{provider:false},{provider:null},{provider:''},{historyDays:26},{historyDays:501},{historyDays:null},{config:null}]){
  const r=await observeCall('POST',JSON.stringify({symbol:'600000',...patch}));
  assert.equal(r.response.status,422,JSON.stringify(patch));assert.equal(r.jobs.length,0);
 }
 for(const symbol of ['600000','000586','920001']){
  const r=await observeCall('POST',JSON.stringify({symbol,historyDays:27}),true,'?token=fixture');
  assert.equal(r.response.status,200);assert.equal(r.jobs.length,1);assert.equal(r.response.value.requestedSymbol,symbol);
 }
});
