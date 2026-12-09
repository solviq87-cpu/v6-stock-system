'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createDecisionFinancialCache}=require('../src/server/decision-financial-cache');
const {createDecisionFinancialReader,fundamentalEvidence}=require('../src/core/decision-evidence');
const {buildDecisionCenter}=require('../src/core/decision-center');
const {commandConditionContext}=require('../src/core/command-selection-view');
const {parseFinancials}=require('../src/core/public-stock-financials');
const {archiveRawEvidence}=require('../src/core/stock-observation-research');
const {freezeResearchEvidenceBundle}=require('../src/core/research-evidence-bundle');
const workerBudget=require('../src/server/worker-admission-budget');
const code='600000',pause=()=>new Promise(resolve=>setTimeout(resolve,5));
function fixture(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-financial-revision-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 return {evidenceRoot:path.join(root,'evidence'),observationRoot:path.join(root,'observations')};
}
function freeze(roots,value=12,extra={},symbol=code){
 const receivedAt=Date.now()-1,record=(date,roe)=>({SECURITY_CODE:symbol,SECUCODE:symbol+'.SH',CURRENCY:'CNY',REPORT_DATE:date,
  NOTICE_DATE:date==='2025-09-30'?'2025-10-30':'2026-10-30',UPDATE_DATE:'2026-10-30',ROEJQ:roe,PARENTNETPROFITTZ:20,TOTALOPERATEREVETZ:10});
 const rows=[record('2025-09-30',10),record('2026-09-30',value)],sourceRefs=[],datasets={};
 for(const kind of ['period','quarter']){
  const raw=Buffer.from(JSON.stringify({success:true,result:{data:kind==='period'?rows:[rows[1]]}}));
  datasets[kind]=parseFinancials(raw,{symbol,kind,receivedAt,period:datasets.period});
  const ref=archiveRawEvidence(roots.observationRoot,{encoding:'base64',data:raw.toString('base64'),sha256:crypto.createHash('sha256').update(raw).digest('hex'),byteLength:raw.length});
  sourceRefs.push({...ref,source:'eastmoney-financials',url:null,receivedAt});
 }
 const financials={symbol,source:'eastmoney-financials',datasets,...extra};
 const bundle=freezeResearchEvidenceBundle(roots.evidenceRoot,{symbol,provider:'eastmoney',priceBasis:'unadjusted',decisionAt:Date.now(),
  observationHash:'c'.repeat(64),history:null,marketContext:{financials},stockStatus:null,sectorContext:null,sourceRefs,trigger:'isolated-financial-revision-regression'});
 return {financials,bundle};
}
async function ready(cache,codes=[code]){
 const deadline=Date.now()+5000;let result;
 do{result=await cache.readReady(codes);if(codes.every(symbol=>result.validationByCode[symbol]?.status!=='pending'))return result;await pause();}while(Date.now()<deadline);
 assert.fail('original financial worker did not complete');
}
test('L25 a committed manual revision invalidates the original worker projection before TTL and reaches financial research',async t=>{
 const roots=fixture(t),first=freeze(roots),cache=createDecisionFinancialCache({...roots,ttlMs:300000});
 t.after(()=>cache.close());
 const original=await ready(cache);assert.equal(original.byCode[code].datasets.period.records.at(-1).values.ROEJQ,12);
 const center=financials=>buildDecisionCenter({pool:[{code,name:'隔离财报候选'}],decisionFinancials:financials},{now:Date.now()});
 const conditions=()=>{const now=Date.now();return commandConditionContext({candidatePool:[{code}]},{now,day:new Date(now+28800000).toISOString().slice(0,10),
  financials:(codes,cutoff)=>cache.read(codes,{now:cutoff})});};
 assert.equal((await center(original)).evidenceByCode[code].fundamental.value,100);
 assert.equal(conditions().byCode[code].roePct.value,12);
 const receiptFiles=fs.readdirSync(path.join(roots.observationRoot,'source-responses'));
 const originalBytes=receiptFiles.map(name=>fs.readFileSync(path.join(roots.observationRoot,'source-responses',name)));
 await pause();const revised=freeze(roots,-2);
 const pending=cache.read([code]);assert.equal(pending.byCode[code],undefined,'a new committed version cannot reuse a still-young previous score');
 assert.equal(pending.validationByCode[code].status,'pending');
 assert.equal(conditions().byCode[code]?.roePct,undefined,'the original selection condition consumer must also clear the stale financial value');
 assert.equal((await center(pending)).evidenceByCode[code].fundamental.value,null,'the original decision center cannot retain a stale clean score while checking');
 const current=await ready(cache),data=current.byCode[code];assert.equal(data.datasets.period.records.at(-1).values.ROEJQ,-2);
 const at=Date.now(),view=fundamentalEvidence(data,{code,day:new Date(at+28800000).toISOString().slice(0,10),now:at});
 assert.equal(view.rules.find(r=>r.id==='positive-roe').pass,false);assert.equal(view.rules.find(r=>r.id==='roe-not-lower').pass,false);
 const board=await center(current),fact=board.evidenceByCode[code].fundamental;
 assert.equal(fact.value,50);assert.equal(fact.rules.find(r=>r.id==='positive-roe').pass,false);
 assert.equal(fact.knownAt,revised.financials.datasets.period.receivedAt);assert.equal(fact.canTrade,false);assert.deepEqual(board.cards,[]);
 assert.equal(conditions().byCode[code].roePct.value,-2);assert.equal(conditions().byCode[code].roePct.knownAt,revised.financials.datasets.period.receivedAt);
 assert.equal(view.sourceTimes[0].knownAt,revised.financials.datasets.period.receivedAt);
 assert.notEqual(data.datasets.period.rawHash,first.financials.datasets.period.rawHash);
 assert.deepEqual(receiptFiles.map(name=>fs.readFileSync(path.join(roots.observationRoot,'source-responses',name))),originalBytes,'old financial receipts remain byte-identical');
 await cache.close();const restarted=createDecisionFinancialCache({...roots,ttlMs:300000});t.after(()=>restarted.close());
 assert.deepEqual((await ready(restarted)).byCode[code],data,'restart consumes the same latest committed original receipt');
});
test('L25 a newly archived withdrawal or changed original bytes cannot keep a cached clean financial score',async t=>{
 const roots=fixture(t);freeze(roots);
 const cache=createDecisionFinancialCache({...roots,ttlMs:300000});t.after(()=>cache.close());
 const first=await ready(cache),raw=path.join(roots.observationRoot,'source-responses',first.byCode[code].datasets.period.rawHash+'.json'),bytes=fs.readFileSync(raw);
 const altered=Buffer.from(bytes);altered[altered.length-2]=32;fs.writeFileSync(raw,altered);
 assert.equal(cache.read([code]).byCode[code],undefined,'changed original bytes invalidate without an explicit collector callback');
 const rejected=await ready(cache);assert.equal(rejected.byCode[code],undefined);assert.match(rejected.missingByCode[code],/原始财报/);
 fs.writeFileSync(raw,bytes);await pause();freeze(roots,12,{retracted:true});
 assert.equal(cache.read([code]).byCode[code],undefined);
 const withdrawn=await ready(cache);assert.equal(withdrawn.byCode[code],undefined);assert.match(withdrawn.missingByCode[code],/校验/);
});
test('L25 unchanged archives share one checked projection and a change during validation queues only the original next generation',async t=>{
 const roots=fixture(t);freeze(roots);
 let calls=0,release=null,held=false;
 const readAsync=async(codes,{now})=>{
  calls++;const result=createDecisionFinancialReader({...roots,ttlMs:0}).read(codes,{now});
  if(held){held=false;await new Promise(resolve=>release=resolve);}return result;
 };
 const cache=createDecisionFinancialCache({...roots,ttlMs:300000,readAsync});t.after(()=>cache.close());
 await ready(cache);for(let i=0;i<20;i++)assert.ok(cache.read([code,code]).byCode[code]);assert.equal(calls,1);
 held=true;cache.invalidate(code);const old=cache.readReady([code]);while(!release)await pause();
 await pause();freeze(roots,-3);for(let i=0;i<20;i++)assert.equal(cache.read([code]).byCode[code],undefined);
 release();await old;const latest=await ready(cache);
 assert.equal(latest.byCode[code].datasets.period.records.at(-1).values.ROEJQ,-3);assert.equal(calls,3,'one initial read, one discarded generation, one replacement');
});
test('L25 a new raw hash changed after the real worker verified it cannot become the parent cache baseline',async t=>{
 const roots=fixture(t);freeze(roots);
 const cache=createDecisionFinancialCache({...roots,ttlMs:300000});t.after(()=>cache.close());
 const first=await ready(cache);await pause();const revised=freeze(roots,-4);
 const hash=revised.financials.datasets.period.rawHash;
 assert.notEqual(hash,first.byCode[code].datasets.period.rawHash);
 const file=path.join(roots.observationRoot,'source-responses',hash+'.json'),original=fs.readFileSync(file);
 let changed=false,workerValidated=false;
 const acquire=workerBudget.tryAcquire;
 workerBudget.tryAcquire=kind=>{
  const lease=acquire(kind);if(kind!=='decision-financial-cache'||!lease)return lease;
  return {options:lease.options,watch(worker){worker.once('message',message=>{
   workerValidated=message?.ok===true&&message.result?.byCode[code]?.datasets.period.rawHash===hash;
  });return lease.watch(worker);},async stop(...args){
   const stopped=await lease.stop(...args);
   // readInWorker awaits the real worker's stop before giving its result to
   // publish. Alter a newly referenced file in that exact handoff window.
   if(workerValidated&&!changed){const altered=Buffer.from(original);altered[altered.length-2]=32;fs.writeFileSync(file,altered);changed=true;}
   return stopped;
  }};
 };
 t.after(()=>{workerBudget.tryAcquire=acquire;});
 cache.invalidate(code);
 const rejected=await ready(cache);
 assert.equal(workerValidated,true);assert.equal(changed,true);
 assert.equal(rejected.byCode[code],undefined,'the new-file metadata cannot certify the old bytes held by the worker');
 assert.equal(rejected.validationByCode[code].status,'error');assert.match(rejected.missingByCode[code],/校验暂不可用/);
 workerBudget.tryAcquire=acquire;fs.writeFileSync(file,original);cache.invalidate(code);
 assert.equal((await ready(cache)).byCode[code].datasets.period.records.at(-1).values.ROEJQ,-4,'the original worker re-verifies repaired bytes');
});
test('L25 one bounded multi-stock read shares path observations and an unrelated raw receipt does not refresh an unchanged stock',async t=>{
 const roots=fixture(t),codes=Array.from({length:10},(_,i)=>String(600000+i));
 for(const symbol of codes)freeze(roots,12,{},symbol);
 const admitted=()=>workerBudget.stats().jobs.find(job=>job.type==='decision-financial-cache').admitted;
 const before=admitted(),cache=createDecisionFinancialCache({...roots,ttlMs:300000});t.after(()=>cache.close());
 const first=await ready(cache,codes);assert.equal(Object.keys(first.byCode).length,10);assert.equal(admitted()-before,1,'ten selected stocks share the original bounded worker batch');
 const stat=fs.lstatSync,paths=[];
 try{
  fs.lstatSync=(file,...args)=>{paths.push(file);return stat(file,...args);};
  assert.equal(Object.keys(cache.read(codes).byCode).length,10);
 }finally{fs.lstatSync=stat;}
 assert.equal(paths.length,new Set(paths).size,'one get observes each ancestor or scoped file at most once');
 assert.ok(paths.length<=100,'ten cached stocks must use at most 100 metadata observations, got '+paths.length);
 for(let i=0;i<20;i++)assert.equal(Object.keys(cache.read(codes).byCode).length,10);
 await new Promise(resolve=>setImmediate(resolve));assert.equal(admitted()-before,1,'identical input cannot start another worker');
 await pause();freeze(roots,-5,{},codes[1]);
 assert.ok(cache.read([code]).byCode[code],'another stock adding raw files does not clear this checked projection');
 await new Promise(resolve=>setImmediate(resolve));assert.equal(admitted()-before,1);
 assert.equal(cache.read([codes[1]]).byCode[codes[1]],undefined);
 assert.equal((await ready(cache,[codes[1]])).byCode[codes[1]].datasets.period.records.at(-1).values.ROEJQ,-5);
 assert.equal(admitted()-before,2,'only the changed stock needs the next original worker');
 assert.deepEqual(cache.read([code]).byCode[code],first.byCode[code]);
 t.diagnostic('10 stocks: '+paths.length+' unique lstat calls in one cached read; 20 repeats admitted 0 new workers; 1 revised stock admitted 1 worker');
});
test('L25 the original server background factory emits one revision invalidation and reuses the verified replacement without recollecting',async t=>{
 const roots=fixture(t),vm=require('node:vm'),{createRequire}=require('node:module');
 let now=Date.parse('2026-12-07T10:00:00+08:00'),collections=0;
 t.mock.method(Date,'now',()=>now);
 const cache=createDecisionFinancialCache({...roots,ttlMs:300000});t.after(()=>cache.close());
 const serverFile=path.resolve(__dirname,'../server.js'),serverRequire=createRequire(serverFile),source=fs.readFileSync(serverFile,'utf8');
 const start=source.indexOf('function decisionBackground(){'),end=source.indexOf('let _paperConditionalStore=',start);
 assert.ok(start>=0&&end>start,'the original production factory must exist');
 const notifications=[],context={S:{candidatePool:[{code}],trendPool:[]},
  decisionCenterEnabled:()=>true,isReplica:()=>false,researchPrimary:()=>true,
  marketDisplaySession:()=>({openDay:true,calendarKnown:true,trading:true,minute:600,day:'20261207'}),
  decisionFinancialReader:()=>cache,stockObservationOptions:()=>roots,
  sseSendEdit:(event,payload)=>notifications.push({event,payload}),
  require(id){
   if(id==='./src/server/stock-observation-job')return {async runStockObservationJob(input,options,{authorize}){
    assert.equal(authorize(),true);assert.equal(input.includeFinancials,true);assert.equal(options.jobGroup,'automatic');
    collections++;now+=10;const captured=freeze(roots);
    return {ok:true,result:{marketContext:{financials:captured.financials}}};
   }};
   return serverRequire(id);
  }};
 // Execute the server's exact factory and SSE callback; only source transport
 // is replaced with an isolated capture using the original byte/archive writer.
 vm.runInNewContext('let _decisionBackground=null;\n'+source.slice(start,end)+'\nthis.background=decisionBackground();',context,{filename:'original-financial-background-composition.js'});
 const background=context.background;
 assert.equal((await background.tick()).status,'collected');assert.equal(collections,1);
 assert.equal(notifications.length,1);assert.equal(notifications[0].event,'evidence');assert.equal(notifications[0].payload.code,code);
 now+=60000;const revised=freeze(roots,-6);await background.tick();
 assert.equal(collections,1,'a newly sealed complete report is reused without another source capture');
 assert.equal(background.status().supplyReview.reused,1);assert.equal(background.status().supplyReview.latestOriginalReceiptAt,revised.financials.datasets.period.receivedAt);
 assert.equal(background.status().lastResult.reasonCode,'FINANCIAL_ARCHIVE_RECEIPT_MISMATCH');
 assert.equal(notifications.length,2);assert.equal(notifications[1].event,'evidence-revoked');assert.equal(notifications[1].payload.code,code);
 assert.equal(cache.read([code]).byCode[code].datasets.period.records.at(-1).values.ROEJQ,-6);
 now+=60000;await background.tick();assert.equal(collections,1);assert.equal(notifications.length,2,'unchanged replacement cannot emit duplicate invalidation');
 assert.equal(fs.existsSync(path.join(path.dirname(roots.evidenceRoot),'paper.json')),false);
});
