'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(process.env.FAYO_REPLY_BASELINE_SOURCE||serverFile,'utf8'),realRequire=createRequire(serverFile);
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const routes=[
 ['import-workbook','stock-workbook-job','runStockWorkbookJob','POST'],
 ['public-factors','public-factor-job','runPublicFactorJob','POST'],
 ['adaptive-latest','adaptive-monitor-view','readLatestAdaptiveReport','GET'],
 ['adaptive-market','adaptive-research-job','runAdaptiveJob','POST'],
 ['complete-run','research-job','runResearchJob','POST'],
 ['learning-runtime','learning-runtime-job','runLearningRuntimeJob','GET'],
 ['stock-observation-status','stock-observation-job','runStockObservationJob','GET'],
 ['public-sectors','stock-observation-job','runStockObservationJob','GET'],
 ['observe-stock','stock-observation-job','runStockObservationJob','POST'],
 ['stock-observations','stock-observation-job','runStockObservationJob','GET'],
 ['sector-capture-relations','stock-observation-job','runStockObservationJob','POST'],
 ['linked-intelligence','linked-intelligence-job','runLinkedIntelligenceJob','POST'],
 ['stock-memory','linked-intelligence-job','runLinkedIntelligenceJob','GET'],
 ['public-context','../scripts/capture-public-market-context','capturePublicContext','POST']
];
function named(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a);assert.ok(a>=0&&b>a,name);return source.slice(a,b+2);}
function routeBlock(id){
 const anchor=['observe-stock','stock-observations','sector-capture-relations'].includes(id)?"  if (['/api/research/observe-stock'":
  ['linked-intelligence','stock-memory','public-context'].includes(id)?"  if (['/api/research/linked-intelligence'":
  id==='public-sectors'?"  if(p==='/api/research/public-sectors')":id==='stock-observation-status'?"  if (p==='/api/research/stock-observation-status')":
  "  if (p === '/api/research/"+id+"') {";
 const a=source.indexOf(anchor),next=/\n  if\s*\(/g;next.lastIndex=a+4;const b=next.exec(source)?.index;assert.ok(a>=0&&b>a,id);return source.slice(a,b);
}
function harness(route,change='none',resultOverride){
 const [id,module,method,verb]=route,out={headers:{}},state={allowed:true,calls:0};let resolve;
 const pending=new Promise(r=>resolve=r),workerResult=resultOverride||{ok:true,result:{fixtureEvidence:'private-unit-result-'+id,canTrade:false}};
 const captured=id==='public-context'?{report:workerResult.result,hash:'a'.repeat(64),reused:false}:workerResult;
 const privateResult=id==='public-context'?{ok:true,result:workerResult.result,archive:{hash:captured.hash,reused:false}}:
  id==='stock-observation-status'?{ok:workerResult.ok,enabled:false,error:null,running:false,...workerResult.result,researchOnly:true,canTrade:false}:workerResult;
 const alter=()=>{if(change==='revoked')state.allowed=false;if(change==='role-restored')revokeNoticeAuthority();};
 const req={method:verb,headers:{},__tok:'isolated-editor-token'},res={setHeader:(k,v)=>out.headers[k]=v,
  writeHead:(status,headers)=>{out.status=status;Object.assign(out.headers,headers);},end:data=>{out.raw=String(data);out.body=JSON.parse(out.raw);}};
 const query=id==='stock-memory'?'?symbol=600000':id==='stock-observations'?'?symbol=600000&provider=tencent':'';
 const context=vm.createContext({req,res,p:'/api/research/'+id,u:new URL('http://localhost/api/research/'+id+query),body:id==='sector-capture-relations'?JSON.stringify({sectorIds:['industry|BK0475']}):verb==='POST'?'{}':'',
  Buffer,process:{env:{}},_gzipOn:false,_curReq:req,isLocalReq:()=>false,clientIp:()=> '192.0.2.17',
  path:require('node:path'),__dirname:'/isolated-research-unit',stockObservationOptions:()=>({}),getStockObservationMonitor:()=>null,_stockObservationMonitorError:null,
  roleOf:()=>state.allowed?'edit':null,sessionHeaderToken:()=> 'isolated-editor-token',
  require:path=>path===(id==='public-context'?'./scripts/capture-public-market-context':'./src/server/'+module)?{MAX_REQUEST:710000,[method]:(input,options,permit)=>{state.calls++;state.input=input;state.permit=permit;if(id==='adaptive-latest'){alter();return captured;}return pending;}}:realRequire(path)});
 const editor=named('authorizedReplica')+'\n'+named('isEditorReq');
 vm.runInContext(editor+'\n'+named('json')+'\n'+named('requireEditor'),context);
 return {state,out,context,privateResult,run:()=>vm.runInContext('(async()=>{'+routeBlock(id)+'})()',context),
  finish:()=>{alter();resolve(captured);}};
}
test('actual research calculation failures use the declared failure status and retain the error body',async()=>{
 for(const route of routes.slice(0,6)){
  const failure={ok:false,error:'isolated invalid research input'},h=harness(route,'none',failure),running=h.run();h.finish();await running;
  assert.equal(h.out.status,422,route[0]);assert.deepEqual(h.out.body,failure);assert.equal(h.state.calls,1);
 }
});
test('both legacy JSON research routes preserve method and input limits with actual error statuses',async()=>{
 for(const id of ['adaptive-market','complete-run']){
  const route=routes.find(r=>r[0]===id),method=harness(route);method.context.req.method='GET';await method.run();
  assert.equal(method.out.status,405);assert.equal(method.state.calls,0);
  const invalid=harness(route);invalid.context.body='{';await invalid.run();assert.equal(invalid.out.status,400);assert.equal(invalid.state.calls,0);
 }
 const oversized=harness(routes.find(r=>r[0]==='adaptive-market'));oversized.context.body=' '.repeat(2*1024*1024+1);await oversized.run();
 assert.equal(oversized.out.status,413);assert.equal(oversized.state.calls,0);
});
for(const route of routes){
 const id=route[0];
 test('actual '+id+' retains the original authorized research result',async()=>{
  const h=harness(route),running=h.run();h.finish();await running;
  assert.equal(h.state.calls,1);assert.equal(h.out.status,200);assert.deepEqual(h.out.body,h.privateResult);
 });
 for(const change of ['revoked','role-restored'])test('actual '+id+' does not disclose a late result after '+change,async()=>{
  const h=harness(route,change),running=h.run();h.finish();await running;
  assert.equal(h.state.calls,1);assert.equal(h.out.status,403);assert.equal(h.out.body.locked,true);
  assert.equal(h.out.body.readOnly,true);assert.equal(h.out.body.result,undefined);
  assert.ok(!h.out.raw.includes('private-unit-result-'));
 });
}

test('public-sectors legacy directory and selected capture remain separate and recheck authority at commit',async()=>{
 const route=['public-sectors','stock-observation-job','runStockObservationJob','POST'];
 const boards=[{category:'industry',code:'BK0475'}];
 for(const body of [{},{directoryOnly:true},{boards}]){
  const h=harness(route);
  let replica=false;
  h.context.isReplica=()=>replica;
  h.context.body=JSON.stringify(body);
  const running=h.run();
  assert.equal(h.state.calls,1);
  assert.deepEqual(JSON.parse(JSON.stringify(h.state.input)),body.boards?{boards}:{directoryOnly:true});
  assert.equal(h.state.permit.authorize(),true);
  replica=true;
  assert.equal(h.state.permit.authorize(),false);
  replica=false;
  h.context.res.destroyed=true;
  assert.equal(h.state.permit.authorize(),false);
  h.finish();await running;
 }
 const h=harness(route);
 h.context.isReplica=()=>true;
 await h.run();
 assert.equal(h.out.status,403);
 assert.equal(h.state.calls,0);
});

test('sector-capture-relations refuses implicit all-sector selection and never starts a worker for malformed scopes',async()=>{
 for(const body of [{},{directoryOnly:false},{directoryOnly:true,sectorIds:['industry|BS_A']},{sectorIds:[]},{sectorIds:['concept|A1','concept|A1']},{sectorIds:['industry|X1'],asOf:123}]){
  const h=harness(['sector-capture-relations','stock-observation-job','runStockObservationJob','POST']);
  h.context.body=JSON.stringify(body);
  h.finish();await h.run();
  assert.ok([400,422].includes(h.out.status));
  assert.equal(h.state.calls,0);
 }
});
