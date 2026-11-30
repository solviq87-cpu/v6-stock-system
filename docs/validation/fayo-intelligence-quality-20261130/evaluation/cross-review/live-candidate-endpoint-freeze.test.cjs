'use strict';
// Executes the actual two server route bodies, actual candidate bridge,
// actual research pipelines and actual revocation-aware reply adapter. Only
// market I/O and the server's editor-session predicate are controlled locally.
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const repo=path.resolve(process.env.FAYO_REPO_ROOT||path.join(__dirname,'../../../../..')),bo=path.join(repo,'V6_BO');
const source=fs.readFileSync(path.join(bo,'server.js'),'utf8');
const begin=source.indexOf("  if (p === '/api/research/live-market')"),end=source.indexOf("  if(p==='/api/research/automatic-evidence')",begin);
assert.ok(begin>0&&end>begin,'exact original route bodies found');
const block=source.slice(begin,end),bridge=require(path.join(bo,'src/core/live-candidate-bridge'));
const live=require(path.join(bo,'src/core/live-market-research')),decision=require(path.join(bo,'src/core/decision-research-pipeline'));
const reply=require(path.join(bo,'src/server/research-read-reply'));
const routes=['/api/research/live-market','/api/research/decision-pipeline'];
function fixture({allowed=true,method='POST'}={}){
 const now=Date.now(),day=new Date(now+28800000).toISOString().slice(0,10);
 const pool=Array.from({length:73},(_,i)=>({code:String(600000+i),name:'original-'+i,finalScore:90-i,
  risk:{status:'original'},quoteGate:{status:'original'}}));
 const S={candidatePool:pool,positions:{'600999':{shares:100}},cash:100000},sentinel=JSON.stringify({positions:S.positions,cash:S.cash});
 const snapshot={date:day,source:'eastmoney-unverified',universeSize:73,pages:1,startedAt:new Date(now).toISOString(),retrievedAt:new Date(now).toISOString(),samplingDurationMs:0,
  stocks:pool.map(r=>({code:r.code,pctChange:1,amount:100000,latestPrice:10,volumeLots:1000,turnoverPct:1,vendorQuoteAt:now}))};
 let release,started,fetches=0,guardCalls=0,input,authority=allowed;
 const waiting=new Promise(resolve=>{release=resolve;}),entered=new Promise(resolve=>{started=resolve;});
 const fetchSnapshot=async()=>{fetches++;started();await waiting;return snapshot;};
 const requested=[];
 const context={Buffer,Date,JSON,structuredClone,S,
  requireEditor:(res,tok,req)=>{guardCalls++;assert.equal(tok,'isolated-editor-session');assert.equal(req.__tok,tok);if(authority===true)return true;res.writeHead(403,{});res.end(JSON.stringify({ok:false,locked:true,readOnly:true}));return false;},
  isEditorReq:(req,tok)=>{assert.equal(req.__tok,tok);return authority===true;},
  json:(res,value)=>{res.writeHead(200,{});res.end(JSON.stringify(value));},
  require:name=>{requested.push(name);
   if(name==='./src/core/live-candidate-bridge')return bridge;
   if(name==='./src/server/research-read-reply')return reply;
   if(name==='./src/core/live-market-research')return {researchLiveMarket:options=>{input=options;return live.researchLiveMarket({...options,now,fetchSnapshot});}};
   if(name==='./src/core/decision-research-pipeline')return {buildDecisionResearch:options=>{input=options;return decision.buildDecisionResearch({...options,now,fetchSnapshot});}};
   throw Error('unexpected route capability: '+name);
  }};
 const handle=vm.runInNewContext('(function(req,res,p,body){'+block+'})',context);
 const res={writableEnded:false,destroyed:false,status:null,headers:null,body:null,
  getHeader(){return undefined;},writeHead(status,headers){this.status=status;this.headers=headers;},
  end(raw){this.writableEnded=true;this.body=JSON.parse(raw);}};
 return {S,pool,now,res,entered,release,setAllowed:x=>{authority=x;},
  run:route=>handle({method,__tok:'isolated-editor-session'},res,route,'{}'),
  inspect:()=>({fetches,guardCalls,input,requested,sentinelUnchanged:sentinel===JSON.stringify({positions:S.positions,cash:S.cash})})};
}
for(const route of routes){
 test(route+' freezes original candidates and all input dispositions before market await',async()=>{
  const f=fixture(),before=structuredClone(f.pool),pending=f.run(route);await f.entered;
  const seen=f.inspect();assert.equal(seen.guardCalls,1);assert.equal(seen.fetches,1);assert.equal(seen.input.candidates.length,50);
  assert.notEqual(seen.input.candidates[0],f.pool[0]);
  f.pool[0].code='600999';f.pool[0].finalScore=999;f.pool[0].risk.status='mutated-during-I/O';f.pool[0].quoteGate.status='changed';
  f.pool.reverse();f.S.candidatePool=[{code:'601999',finalScore:999,risk:{status:'replacement'}}];
  const replacement=JSON.stringify(f.S.candidatePool);f.release();await pending;
  assert.equal(f.res.status,200,JSON.stringify(f.res.body));assert.equal(f.res.body.ok,true);
  assert.deepEqual(seen.input.candidates,before.slice(0,50));assert.equal(JSON.stringify(f.S.candidatePool),replacement);
  const coverage=f.res.body.candidateInputScope;
  assert.equal(coverage.provided,73);assert.equal(coverage.selected,50);assert.equal(coverage.omitted,23);assert.equal(coverage.limit,50);
  assert.equal(coverage.dispositions.length,73);assert.equal(coverage.dispositions[0].code,'600000');assert.equal(coverage.dispositions[72].code,'600072');
  assert.ok(coverage.dispositions.slice(0,50).every(r=>r.reason==='provided-to-research'));
  assert.ok(coverage.dispositions.slice(50).every(r=>r.reason==='caller-input-budget'));assert.equal(coverage.unreportedRange,null);
  const market=route.endsWith('/live-market')?f.res.body:f.res.body.market;
  assert.equal(market.candidateIntersection.items.length,50,JSON.stringify({intersection:market.candidateIntersection.reason,breadth:market.breadth.reason,timing:market.snapshotTiming}));assert.equal(market.candidateIntersection.items[0].code,'600000');
  assert.equal(market.candidateIntersection.items[0].candidateScore,90);
  assert.ok(market.candidateIntersection.items.every(r=>r.canTrade===false));assert.equal(market.rankingModified,false);
  if(route.endsWith('/decision-pipeline')){assert.equal(f.res.body.ranked[0].originalScore,90);assert.equal(f.res.body.canTrade,false);assert.equal(f.res.body.releaseGate.eligible,false);assert.equal(f.res.body.productionRankingModified,false);}
  assert.equal(f.inspect().sentinelUnchanged,true);assert.match(f.res.headers['Cache-Control'],/private.*no-store/);
  process.stdout.write(JSON.stringify({route,case:'async-original-input',status:f.res.status,fetches:f.inspect().fetches,coverage:{provided:coverage.provided,selected:coverage.selected,omitted:coverage.omitted},originalFirst:market.candidateIntersection.items[0].code,originalScore:market.candidateIntersection.items[0].candidateScore,ledgerSentinelUnchanged:true})+'\n');
 });
 test(route+' retains original editor and POST gates before any research work',async()=>{
  const denied=fixture({allowed:false});await denied.run(route);
  assert.equal(denied.res.status,403);assert.equal(denied.inspect().fetches,0);assert.equal(denied.inspect().input,undefined);assert.equal(denied.inspect().sentinelUnchanged,true);
  const method=fixture({method:'GET'});await method.run(route);
  assert.equal(method.res.status,405);assert.equal(method.inspect().fetches,0);assert.equal(method.inspect().guardCalls,0);
  process.stdout.write(JSON.stringify({route,case:'initial-gates',editorDenied:denied.res.status,wrongMethod:method.res.status,fetches:0})+'\n');
 });
 test(route+' checks the original authorization callback again after asynchronous research completes',async()=>{
  const f=fixture(),pending=f.run(route);await f.entered;
  f.setAllowed(false);f.release();await pending;
  assert.equal(f.res.status,403);assert.equal(f.res.body.ok,false);assert.equal(f.res.body.readOnly,true);
  assert.equal(f.res.body.candidateInputScope,undefined);assert.equal(f.res.body.market,undefined);assert.equal(f.res.body.candidateIntersection,undefined);
  assert.equal(f.inspect().sentinelUnchanged,true);assert.match(f.res.headers['Cache-Control'],/private.*no-store/);
  process.stdout.write(JSON.stringify({route,case:'revoked-during-I/O',status:f.res.status,privateResultDisclosed:false,ledgerSentinelUnchanged:true})+'\n');
 });
}
test('whole input accounting remains bounded after the 5000-row audit cap',()=>{
 const scope=bridge.freezeCandidateInputScope(Array.from({length:5002},(_,i)=>({code:String(600000+i)})),{capturedAt:Date.now()});
 assert.equal(scope.candidates.length,50);assert.equal(scope.coverage.provided,5002);assert.equal(scope.coverage.omitted,4952);assert.equal(scope.coverage.dispositions.length,5000);
 assert.deepEqual(scope.coverage.unreportedRange,{firstRank:5001,lastRank:5002,reason:'audit-output-budget'});
});
