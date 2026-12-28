'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {homeAccountReadout}=require('../src/core/home-account-readout');
const {createFixture}=require('./helpers/v6-studio-fixture');
const now=Date.parse('2026-11-30T10:00:00+08:00');
const readers=()=>({
  readManual:()=>({revision:2,positions:[{userConfirmed:true,quantity:100,lastFillAt:now-2000}]}),
  readAccount:id=>({mode:'authoritative-paper-readonly-projection',accountId:id,paperOnly:true,authoritative:true,
    events:[],eventCount:0,accounting:{droppedTradeCount:0}}),
  readHistory:()=>({scope:'assistant-scheduled-reports-v1',readOnly:true,receiverConfirmed:false,capturedTransitions:2,
    rows:[{status:'gateway-accepted',at:now-1000},{status:'sending',at:now-2000}]})
});
test('home reads keep confirmed positions, retained paper fills and gateway evidence separate',async()=>{
 const r=await homeAccountReadout(readers(),now);
 assert.deepEqual(r.positions,{state:'observed',open:1,revision:2,lastFillAt:now-2000});
 assert.equal(r.pool.state,'empty');assert.equal(r.pre.state,'empty');assert.equal(r.notice.acceptedAt,now-1000);
 assert.equal(r.notice.deviceReceivedAt,null);assert.equal(r.notice.readAt,null);
});
test('an unavailable private source cannot turn into zero or discard a different account result',async()=>{
 const r=readers();r.readManual=()=>{throw Error()};r.readHistory=()=>({});const base=r.readAccount;
 r.readAccount=id=>id==='pre'?{}:base(id);
 const result=await homeAccountReadout(r,now);
 for(const key of ['positions','pre','notice'])assert.deepEqual(result[key],{state:'unavailable'});
 assert.equal(result.pool.count,0);
});
test('normal private HTTP route returns separate projections and rejects a retired viewer token',async t=>{
 const server=await createFixture({count:0});t.after(()=>server.close());
 const reply=await server.request('/api/decision-center/account-summary');
 assert.equal(reply.body.ok,true);assert.equal(reply.body.summary.positions.state,'empty');
 assert.equal(reply.body.summary.pre.state,'empty');
 const seen=await server.request('/api/decision-center/account-summary','GET',null,server.viewerToken);
 const body=seen.body;assert.equal(seen.status,403);assert.equal(body.needPassword,true);assert.equal(body.locked,true);assert.notEqual(body.ok,true);assert.equal(body.summary,undefined);
});

test('news summary respects original receipt times and withdrawals across versions',async()=>{
 const {latestSourcedNews}=await import('../public/nova/market-evidence.js');
 const base={source:'公告源',url:'https://example.org/notice',eventId:'a1',title:'原文',publishedAt:now-3000};
 const read=items=>latestSourcedNews({goodNews:{items}},{now});
 assert.equal(read([base]).publishedAt,base.publishedAt);
 assert.equal(read([{...base,receivedAt:now+1}]),null);
 assert.equal(read([{...base,receivedAt:now-4000}]),null);
 assert.equal(read([base,{...base,publishedAt:now-1000,retracted:true}]),null);
 assert.equal(read([base,{...base,publishedAt:now+1,receivedAt:now+2,retracted:true}]).title,'原文');
});

test('the native research card distinguishes an absent market from a genuine zero and keeps pending results dated',async t=>{
 const fs=require('node:fs'),path=require('node:path');
 const source=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8'),hook='function handle(req, res, u, body) {';
 assert.equal(source.split(hook).length,2);
 const server=await createFixture({count:0,serverSource:source.replace(hook,hook+`
  if(u.searchParams.get('scenario')==='known-zero'){
   u.searchParams.delete('scenario'); // fixture selector only, never part of the dashboard request
   S.candidatePool=[{code:'600000',name:'隔离样本',price:10,strategy:'rule14'}];
   S.marketBreadthScore=0;S.indexTrendScore='0';S.marketVolumeScore=60;S.sentimentScore=50;S.volatilityScore=50;S.marketRiskScore=35;
   S.backtest={总样本:0};S.backtestRecordedAt=1234567890;S.backtestPending=true;
  }`)});t.after(()=>server.close());
 const get=async path=>(await server.request(path)).body;
 for(const route of ['/api/strategy/dashboard','/api/reference-strategy-stats','/api/backtest/result']){
  const denied=await server.request(route,'GET',null,server.viewerToken);
  assert.equal(denied.status,403);assert.equal(denied.body.locked,true);
 }
 const missing=await get('/api/strategy/dashboard');assert.equal(missing.regime,null);assert.equal(missing.ok,false);assert.equal(missing.code,'MARKET_INPUTS_INCOMPLETE');
 assert.equal(missing.market.breadthScore,null);assert.ok(missing.evidence.missing.includes('breadthScore'));assert.deepEqual(missing.items,[]);
 const zero=await get('/api/strategy/dashboard?scenario=known-zero');assert.equal(zero.market.breadthScore,0);
 assert.equal(zero.market.indexTrendScore,0);assert.deepEqual(zero.evidence.missing,[]);
 const first=zero.items[0];
 assert.equal(first.code,'600000');
 assert.equal(zero.evidence.sourceRows,1);assert.equal(zero.evidence.sampleLimit,50);
 assert.ok(Number.isFinite(first.finalScore));assert.match(first.strategyConfigHash,/^[a-f0-9]{64}$/);
 assert.ok(first.rulesByStrategy.length>0);
 assert.ok(first.rulesByStrategy.every(r=>Array.isArray(r.hits)&&Array.isArray(r.counterEvidence)));
 const attribution=await get('/api/reference-strategy-stats');
 assert.equal(attribution.sourceRows,1);assert.equal(attribution.explicitUnique,1);
 assert.equal(attribution.items.rule14.count,1);assert.equal(attribution.items.gpt.count,null);
 const saved=await get('/api/backtest/result');assert.equal(saved.总样本,0);assert.equal(saved.recordedAt,1234567890);assert.equal(saved.pending,true);
});

test('transient archive contention retries the read alone and rechecks the original authorization',async()=>{
 const {readWorkspaceReceipt}=require('../src/server/research-workspace-job');
 const data={action:'shortline'},busy={ok:false,code:'WORKSPACE_BUSY'};let calls=0,allowed=true;
 const recovered=await readWorkspaceReceipt(data,{active:()=>true,read:async()=>++calls===1?busy:{ok:true,state:{revision:7}}});
 assert.equal(recovered.state.revision,7);assert.equal(calls,2);
 const revoked=await readWorkspaceReceipt(data,{active:()=>allowed,read:async()=>{allowed=false;return busy;}});
 assert.equal(revoked.httpStatus,403);
 await assert.rejects(readWorkspaceReceipt({...data,input:{action:'learn:plan'}},{active:()=>true}),/只支持读取/);
});

test('C20 uses finalScore and the strategy pack, preserving counter-evidence and the sample denominator',()=>{
 const src=require('node:fs').readFileSync(require.resolve('../public/nova/muse-live.js'),'utf8');
 const start=src.indexOf('function datedBreadth('),end=src.indexOf('async function diagnostics(',start);
 assert.ok(start>=0&&end>start);
 const [row,breadth]=new Function('text','num','dateOf','stamp','kv',src.slice(start,end)+';return [strategyRow,datedBreadth]')(
  String,x=>Number.isFinite(x)?String(x):'未知',x=>x,String,JSON.stringify);
 const html=row({code:'000586',score:92,finalScore:0,strategyVersion:'test-version',rulesByStrategy:[
  {name:'独立检查',pass:false,hits:[],counterEvidence:[{label:'量',status:'input-unavailable',observedValue:null}]}]});
 assert.match(html,/综合分 0</);assert.doesNotMatch(html,/综合分 92/);
 assert.match(html,/test-version/);assert.match(html,/缺少输入/);assert.match(html,/观测 未知/);
 const snapshot={day:'2026-12-17',listed:5,quotes:{rising:1,falling:2,flat:1,changeUnknown:1,dated:5}};
 assert.match(breadth(snapshot),/25.00%/);
 snapshot.quotes.changeUnknown=0;assert.equal(breadth(snapshot),'');
});

test('archive view retries only explicit worker contention while still authorized, never a write or export',async()=>{
 const {readWorkspaceReceipt}=require('../src/server/research-workspace-job');
 const payload={action:'view',archive:true,export:false,query:{symbol:'600418'},now:123};
 let calls=0;
 const options={active:()=>true,read:async value=>{
  assert.equal(value,payload);
  return ++calls===1?{ok:false,code:'WORKSPACE_BUSY'}:{ok:true,asOf:value.now};
 }};
 assert.deepEqual(await readWorkspaceReceipt(payload,options),{ok:true,asOf:123});
 for(const patch of [{input:{}},{guardWorkspaceWrite:true},{decisionPlan:{}},{export:true},{workspaceWrite:true}]){
  await assert.rejects(readWorkspaceReceipt({...payload,...patch},options),/只支持读取/);
 }
 assert.equal(calls,2);
 const denied=await readWorkspaceReceipt(payload,{...options,active:()=>false});
 assert.equal(denied.httpStatus,403);
 assert.equal(calls,2);
});

test('RT011 invalid counters cannot become a verified empty section or suppress a valid sibling',async()=>{
 const r=readers(),readAccount=r.readAccount;
 r.readManual=()=>({revision:-1,positions:[]});
 r.readHistory=()=>({...readers().readHistory(),rows:[]});
 r.readAccount=id=>{
  const a=readAccount(id);
  if(id==='pre')a.accounting.droppedTradeCount=-1;
  return a;
 };
 const summary=await homeAccountReadout(r,now);
 for(const key of ['notice','positions','pre'])assert.deepEqual(summary[key],{state:'unavailable'});
 assert.equal(summary.pool.state,'empty');
 assert.equal(summary.pool.count,0);
});
