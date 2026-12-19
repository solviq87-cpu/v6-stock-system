'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createFixture}=require('./helpers/v6-studio-fixture');
const {financialFixtureRoots,archiveFinancialRevision}=require('./helpers/financial-linkage-fixture');
const {createDecisionFinancialCache}=require('../src/server/decision-financial-cache');
const {createDecisionFinancialReader}=require('../src/core/decision-evidence');
const {buildDecisionCenter}=require('../src/core/decision-center');
const {commandConditionContext}=require('../src/core/command-selection-view');
const {compileObservation}=require('../src/strategy/research36-observation');
const {readResearchFinancialEvidenceBundle}=require('../src/core/research-evidence-bundle');
const code='600000',other='600001',start=Date.parse('2026-11-20T10:00:00+08:00');
const metric=(r,key='roePct')=>r.market.financialHealth.metrics.find(m=>m.id===key);
const day=at=>new Date(at+28800000).toISOString().slice(0,10);
async function checked(cache,codes){
 for(let n=0;n<20;n++){
  const result=await cache.readReady(codes);
  if(codes.every(symbol=>result.validationByCode[symbol]?.status!=='pending'))return result;
  await new Promise(resolve=>setTimeout(resolve,5));
 }
 assert.fail('original financial worker did not finish');
}
test('L17 original HTTP worker and current stock consumers track new reports and revisions while frozen cutoffs remain unchanged',{timeout:120000},async t=>{
 const clockRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l17-clock-')),clockFile=path.join(clockRoot,'now');
 let now=start;t.mock.method(Date,'now',()=>now);fs.writeFileSync(clockFile,String(now));
 t.after(()=>fs.rmSync(clockRoot,{recursive:true,force:true}));
 const app=await createFixture({count:2,clockFile});t.after(()=>app.close());
 const roots=financialFixtureRoots(app.tmp),cache=createDecisionFinancialCache({...roots,ttlMs:300000,clock:()=>now});t.after(()=>cache.close());
 const first=archiveFinancialRevision(roots,{reportDate:'2026-06-30'});
 archiveFinancialRevision(roots,{code:other,reportDate:'2026-06-30',roe:7});
 const firstAt=now,oldRaw=path.join(roots.observationRoot,'source-responses',first.financials.datasets.period.rawHash+'.json'),oldBytes=fs.readFileSync(oldRaw);
 const frozen=compileObservation({asOf:firstAt,stock:{symbol:code,bars:[]},marketContext:{financials:first.financials}}),frozenBefore=JSON.stringify(frozen);
 async function readHttp(symbol=code,asOf=now){
  const response=await app.request('/api/research/evolution?symbol='+symbol+'&asOf='+asOf);
  assert.equal(response.status,200,response.raw);assert.equal(response.body.ok,true,response.raw);
  assert.match(response.headers['cache-control'],/private, no-store/);
  assert.equal(response.body.result.canTrade,false);assert.equal(response.body.result.productionWeightsChanged,false);
  return response.body.result;
 }
 async function current(expected,reportDate){
  const verified=await checked(cache,[code,other]),view=await readHttp();
  const center=await buildDecisionCenter({pool:[{code},{code:other}],decisionFinancials:verified},{now});
  const conditions=commandConditionContext({candidatePool:[{code},{code:other}]},{day:day(now),now,financials:codes=>cache.read(codes,{now})});
  assert.equal(metric(view).value,expected);
  const centerInput=center.evidenceByCode[code].fundamental.inputs.find(input=>input.field==='roePct');
  assert.equal(centerInput?.value??null,expected);assert.equal(conditions.byCode[code]?.roePct?.value??null,expected);
  if(expected!==null){
   assert.equal(metric(view).evidence.reportDate,reportDate);assert.equal(centerInput.reportDate,reportDate);
   assert.equal(metric(view).evidence.recordedAt,centerInput.recordedAt);
   assert.equal(conditions.byCode[code].roePct.knownAt,centerInput.availableAt);
  }else assert.equal(center.evidenceByCode[code].fundamental.value,null);
  assert.equal(metric(await readHttp(other)).value,7,'the changed security cannot invalidate or replace a different stock');
  return view;
 }
 const initial=await current(12,'2026-06-30');
 const advance=()=>{now+=1000;fs.writeFileSync(clockFile,String(now));};
 advance();const newReport=archiveFinancialRevision(roots,{roe:0});const newAt=now;
 assert.equal(cache.read([code]).byCode[code],undefined,'a committed new report clears the young old cache before checking');
 await current(0,'2026-09-30');
 assert.deepEqual((await readHttp(code,firstAt)).market.financialHealth,initial.market.financialHealth);
 advance();const revised=archiveFinancialRevision(roots,{roe:-2,updatedDate:'2026-11-20'});const revisedAt=now;
 const changed=await current(-2,'2026-09-30');assert.ok(changed.market.financialHealth.risks.some(r=>r.id==='roePct'));
 assert.equal(metric(await readHttp(code,newAt)).value,0);
 assert.equal(metric(changed).evidence.recordedAt,revised.financials.datasets.period.receivedAt);
 advance();archiveFinancialRevision(roots,{roe:null,updatedDate:'2026-11-20'});await current(null);
 assert.equal(metric(await readHttp(code,revisedAt)).value,-2,'a later missing field cannot rewrite the prior negative revision');
 advance();archiveFinancialRevision(roots,{roe:15,updatedDate:'2026-11-20',extra:{retracted:true}});await current(null);
 const withdrawn=await readHttp();assert.match(withdrawn.market.financialHealth.sourceReason,/校验/);
 const historical=createDecisionFinancialReader({...roots,ttlMs:0}).read([code],{now:firstAt});
 assert.equal(historical.byCode[code].datasets.period.rawHash,first.financials.datasets.period.rawHash);
 assert.equal(readResearchFinancialEvidenceBundle(roots.evidenceRoot,{symbol:code,provider:'eastmoney',asOf:firstAt}).hash,first.bundle.hash);
 assert.deepEqual(fs.readFileSync(oldRaw),oldBytes);assert.equal(JSON.stringify(frozen),frozenBefore);
 assert.equal(compileObservation({asOf:firstAt,stock:{symbol:code,bars:[]},marketContext:{financials:first.financials}}).result.asOf,frozen.result.asOf);
 assert.notEqual(newReport.financials.datasets.period.rawHash,first.financials.datasets.period.rawHash);
 for(const token of ['',app.viewerToken]){
  const denied=await app.request('/api/research/evolution?symbol='+code,'GET',null,token);
  assert.notEqual(denied.body?.ok,true);assert.equal(denied.body?.result,undefined);
 }
 const future=await app.request('/api/research/evolution?symbol='+code+'&asOf='+(now+1));assert.equal(future.status,400);
 assert.equal(fs.existsSync(path.join(app.tmp,'data/shortline-research/execution-reports')),false,'reading financial analysis must not dispatch an execution report');
});
test('L17 original evolution HTTP refuses wrong-stock and changed raw evidence, then recovers through the original archive reader',{timeout:120000},async t=>{
 const clockRoot=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-l17-invalid-')),clockFile=path.join(clockRoot,'now');
 let now=start;t.mock.method(Date,'now',()=>now);fs.writeFileSync(clockFile,String(now));t.after(()=>fs.rmSync(clockRoot,{recursive:true,force:true}));
 const app=await createFixture({count:1,clockFile});t.after(()=>app.close());
 const roots=financialFixtureRoots(app.tmp),first=archiveFinancialRevision(roots),file=path.join(roots.observationRoot,'source-responses',first.financials.datasets.period.rawHash+'.json'),original=fs.readFileSync(file);
 async function read(){const r=await app.request('/api/research/evolution?symbol='+code);assert.equal(r.status,200,r.raw);return r.body.result;}
 assert.equal(metric(await read()).value,12);
 const changed=Buffer.from(original);changed[changed.length-2]=32;fs.writeFileSync(file,changed);
 let rejected=await read();assert.equal(metric(rejected).value,null);assert.match(rejected.market.financialHealth.sourceReason,/原始财报/);
 fs.writeFileSync(file,original);assert.equal(metric(await read()).value,12,'a new HTTP worker rereads repaired original bytes');
 now+=1000;fs.writeFileSync(clockFile,String(now));archiveFinancialRevision(roots,{roe:99,extra:{symbol:other}});
 rejected=await read();assert.equal(metric(rejected).value,null);assert.match(rejected.market.financialHealth.sourceReason,/校验/);
 assert.deepEqual(fs.readFileSync(file),original);
});
test('fixture timeouts identify missing headers or incomplete bodies without leaking request data',async t=>{
 const http=require('node:http'),{request}=require('./helpers/v6-studio-fixture');
 const server=http.createServer((req,res)=>{
  if(req.url.includes('partial')){res.writeHead(200);res.write('not-public');}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>{server.closeAllConnections();server.close();});
 await Promise.all(['headers','body'].map(async phase=>{
  const url='/api/research/evolution?'+(phase==='body'?'partial':'silent')+'=hidden';
  await assert.rejects(request(server.address().port,url,'GET',null,'private-test'),e=>{
   assert.doesNotMatch(e.message,/hidden|partial|not-public|private-test/);
   const r=JSON.parse(e.message.slice('studio fixture timeout '.length));
   assert.equal(r.operation,'evolution');assert.equal(r.phase,phase);
   assert.equal(r.bytes,phase==='headers'?0:10);
   assert(r.elapsedMs>0&&r.connectedMs>=0&&r.sentMs>=0);
   return true;
  });
 }));
});

test('fixture requests do not inherit an earlier response keep-alive timeout',async t=>{
 const http=require('node:http'),{request}=require('./helpers/v6-studio-fixture');
 const sockets=new Set();
 const server=http.createServer((req,res)=>{
  sockets.add(req.socket);
  res.end('{}');
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 for(let i=0;i<2;i++)assert.equal((await request(server.address().port,'/')).status,200);
 assert.equal(sockets.size,2);
});
