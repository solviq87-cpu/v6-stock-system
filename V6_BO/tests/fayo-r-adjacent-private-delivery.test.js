'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const serverFile=require.resolve('../server.js'),realRequire=createRequire(serverFile);
const source=fs.readFileSync(process.env.FAYO_PRIVATE_BASELINE_SOURCE||serverFile,'utf8');
const {revokeNoticeAuthority}=realRequire('./src/research/shortline-notice-scheduler');
test('explicit conflict compatibility preserves only the status after revocation, never the private body',()=>{
 const {createResearchReadReply}=realRequire('./src/server/research-read-reply');
 for(const preserveConflictStatus of [false,true]){
  let allowed=true;const out={},reply=createResearchReadReply({writeHead:status=>out.status=status,end:raw=>out.raw=raw},()=>allowed,{preserveConflictStatus});
  allowed=false;reply(409,{ok:false,error:'private conflict detail',result:{privateEvidence:true}});
  assert.equal(out.status,preserveConflictStatus?409:403);assert.equal(JSON.parse(out.raw).locked,true);
  assert.ok(!out.raw.includes('private conflict detail'));assert.ok(!out.raw.includes('privateEvidence'));
 }
});
const routes=[
 ['strategy36/observe','POST',"  if(p==='/api/research/strategy36/observe'){"],
 ['manual-loop','GET',"  if(p==='/api/research/manual-loop'){"],
 ['live-market','POST',"  if (p === '/api/research/live-market') {"],
 ['decision-pipeline','POST',"  if (p === '/api/research/decision-pipeline') {"],
 ['automatic-evidence','GET',"  if(p==='/api/research/automatic-evidence'){"],
 ['learn-status','POST',"  if (p === '/api/learn-status'"],
 ['holdings','GET',"  if (p === '/api/holdings' && req.method === 'GET') {"],
 ['risk-workbench','GET',"  if (p === '/api/risk-workbench' || p === '/api/risk-workbench/alerts') {"],
 ['risk-workbench/alerts','POST',"  if (p === '/api/risk-workbench' || p === '/api/risk-workbench/alerts') {"]
];
function named(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a);assert.ok(a>=0&&b>a,name);return source.slice(a,b+2);}
function block(anchor){const a=source.indexOf(anchor),next=/\n  if\s*\(/g;next.lastIndex=a+4;const b=next.exec(source)?.index;assert.ok(a>=0&&b>a,anchor);return source.slice(a,b);}
for(const [id,verb,anchor]of routes)for(const change of id==='automatic-evidence'?['none','revoked','role-restored','failed','failed-revoked']:['none','revoked','role-restored'])test('original '+id+' private delivery after '+change,async()=>{
 let resolve,reject;const pending=new Promise((r,j)=>{resolve=r;reject=j;}),state={allowed:true,calls:0},out={};
 const work=(_payload,_options,guard)=>{state.calls++;state.guard=guard;return pending;},marker='private-fixture-'+id;
 const reuseMarker='private-reuse-fixture';
 if(id==='automatic-evidence')Object.defineProperty(work,'reuseStats',{value:()=>({scope:reuseMarker,requests:1})});
 const result={ok:true,result:{evidence:marker},evidence:marker};
 const p=id==='holdings'||id==='learn-status'||id.startsWith('risk-workbench')?'/api/'+id:'/api/research/'+id;
 const payload=id==='strategy36/observe'?{symbol:'600000'}:id==='learn-status'?{force:true}:id==='risk-workbench/alerts'?{action:'view',accountId:'pool',rootCauseId:'isolated',expectedRevision:0}:{};
 const req={method:verb,__tok:'isolated-editor',headers:{}},res={setHeader(){},writeHead:status=>out.status=status,end:raw=>{out.raw=String(raw);out.body=JSON.parse(out.raw);}};
 const context=vm.createContext({p,req,res,u:new URL('http://localhost'+p),body:verb==='POST'?JSON.stringify(payload):'',Buffer,process:{env:{}},
  _gzipOn:false,_curReq:req,isLocalReq:()=>false,clientIp:()=> '192.0.2.7',roleOf:()=>state.allowed?'edit':null,sessionHeaderToken:()=> 'isolated-editor',
  stockObservationOptions:()=>({}),breadthDailyOptions:()=>({}),isReplica:()=>false,manualResearchLedgerDir:()=>'/private-fixture',shortlineResearchDir:()=>'/private-fixture',
  HD:{raw:{},declarationRevision:()=>1,readForDisplay:work},S:{candidatePool:[],learn:{samples:1,hits:1,buckets:{},groups:{evidence:marker}}},
  automaticResearch:work,accessSecret:{identity:{principalId:'private-fixture-owner'}},crypto:require('node:crypto'),riskWorkbenchRuntime:()=>({read:work,update:work}),
  learningStatus:()=>({counts:{total:1,void:0,matured:1,pending:0},byType:{}}),probThreshold:()=>.5,resolveSignalsDeep:work,seedLearnFromHistory:work,
  require:module=>module==='./src/server/stock-observation-job'?{runStockObservationJob:work}:
   module==='./src/server/research-workspace-job'?{runWorkspaceJob:work}:
   module==='./src/core/live-market-research'?{researchLiveMarket:work}:
   module==='./src/core/decision-research-pipeline'?{buildDecisionResearch:work}:realRequire(module)});
 vm.runInContext(named('authorizedReplica')+'\n'+named('isEditorReq')+'\n'+named('json')+'\n'+named('requireEditor'),context);
 const running=vm.runInContext('(async()=>{'+block(anchor)+'\n})()',context);
 assert.equal(state.calls,1,id);
 if(id==='strategy36/observe'){
  const check=state.guard.authorize;
  assert.equal(check(),true);
  res.destroyed=true;assert.equal(check(),false);res.destroyed=false;
  res.writableEnded=true;assert.equal(check(),false);res.writableEnded=false;
  context.isReplica=()=>true;assert.equal(check(),false);context.isReplica=()=>false;
 }
 if(change==='revoked'||change==='failed-revoked')state.allowed=false;if(change==='role-restored')revokeNoticeAuthority();
 if(change.startsWith('failed'))reject(Error(marker));else resolve(result);
 await running;await new Promise(setImmediate);
 if(change==='none'){assert.equal(out.status,200);assert.ok(out.raw.includes(marker));
  if(id==='automatic-evidence'&&source.includes('reuse:automaticResearch.reuseStats()'))assert.deepEqual(out.body.reuse,{scope:reuseMarker,requests:1});
 }
 else if(change==='failed'){assert.equal(out.status,422);assert.equal(out.body.error,marker);assert.deepEqual(out.body.reuse,{scope:reuseMarker,requests:1});}
 else{assert.equal(out.status,403);assert.ok(!out.raw.includes(marker));assert.ok(!out.raw.includes(reuseMarker));}
});

test('B26 actual authenticated HTTP failure returns only aggregate reuse counts to the editor',{timeout:20000},async t=>{
 const {createFixture}=require('./helpers/v6-studio-fixture'),app=await createFixture({count:0});t.after(()=>app.close());
 // Invalid identity is rejected before history loading; the fixture also denies
 // external network. No supplier or model is contacted for this HTTP contract.
 const url='/api/research/automatic-evidence?symbol=invalid-code';
 const failure=await app.request(url);assert.equal(failure.status,422);assert.equal(failure.body.ok,false);
 assert.equal(failure.headers['cache-control'],'private, no-store');assert.equal(failure.body.reuse.scope,'automatic-evidence-process-local');
 assert.equal(failure.body.reuse.historyAdapterCalls,0);assert.equal(failure.body.reuse.decisionComputations,0);
 assert.equal(failure.body.reuse.cachedResults,0);assert.equal(failure.body.result,undefined);
 for(const token of ['',app.viewerToken]){const denied=await app.request(url,'GET',null,token);
  assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.reuse,undefined);}
});
