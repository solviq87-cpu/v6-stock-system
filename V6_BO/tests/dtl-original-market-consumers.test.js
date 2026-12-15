'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createOriginalMarketConsumers:factory}=require('../src/core/dtl-original-market-consumers');
const {assessDtlDataReceiptReadiness:assess,executeDtlIncrementalRerun:execute,dtlRerunConsumerMap:map}=require('../src/core/dtl-data-receipt-readiness');
const asOf=Date.parse('2026-12-13T16:00:00+08:00');
const days=['2026-12-01','2026-12-02','2026-12-03'];
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'dtl-real-consumers-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'original.json');
 const data={schemaVersion:1,mode:'v6-dtl-close-market-research-evidence',researchOnly:true,canTrade:false,calendar:days,
  snapshots:days.map(tradeDate=>({tradeDate,source:'source-declaration',licenseScope:'research',snapshotScope:'close',receiptHash:'a'.repeat(64),universeBasis:'same',indexId:'index',knownAt:Date.parse(tradeDate+'T16:00:00+08:00'),recordedAt:Date.parse(tradeDate+'T16:05:00+08:00'),advancers:50,decliners:50,flat:0,universeCount:100,limitUp:0,limitDown:0,fundNetFlow:10,fundScope:'same',fundUnit:'CNY'}))};
 const bytes=Buffer.from(JSON.stringify(data));fs.writeFileSync(file,bytes,{mode:0o600});
 const original={source:'DAT',datasetId:'dataset',receiptHash:'b'.repeat(64),knownAt:asOf-2000,recordedAt:asOf-1000,coverageStart:days[0],coverageEnd:days[2],denominator:3,observedCount:3,unit:'CNY',scope:'same',originalEvidenceFile:file,originalFileSha256:crypto.createHash('sha256').update(bytes).digest('hex')};
 const evidence={'fund-flow-receipt':original};
 const current=assess({evidence,asOf}),row=current.rows.find(r=>r.key==='fund-flow-receipt');
 assert.equal(row.status,'ready-to-consume');return {dir,file,data,evidence,current,row};
}
test('registered original market consumers invoke the actual bounded reader and seal a real dispatch',async t=>{
 const f=fixture(t),consumers=factory({evidence:f.evidence,asOf}),before=fs.readFileSync(f.file);
 const result=await execute({current:f.current,consumers,admission:{authorized:true,researchOnly:true,canTrade:false},journalDir:path.join(f.dir,'journal'),now:asOf});
 assert.equal(result.status,'completed');assert.equal(result.actualDispatch,true);
 assert.equal(result.results[0].consumerStatus,'original-fund-flow-receipt-projection-consumed');
 assert.deepEqual(fs.readFileSync(f.file),before);
});
test('receipt fields alone cannot advance the original consumer without actual input reference',t=>{
 const f=fixture(t);delete f.evidence['fund-flow-receipt'].originalEvidenceFile;
 const current=assess({evidence:f.evidence,asOf}),row=current.rows.find(r=>r.key==='fund-flow-receipt');
 const r=factory({evidence:f.evidence,asOf})['fund-flow-receipt'].consume({row,researchOnly:true,canTrade:false});
 assert.equal(r.ok,false);assert.equal(r.status,'original-input-reference-missing');
});
test('changed bytes cannot inherit a ready metadata receipt',t=>{
 const f=fixture(t);fs.writeFileSync(f.file,JSON.stringify({...f.data,extra:'changed'}));
 const r=factory({evidence:f.evidence,asOf})['fund-flow-receipt'].consume({row:f.row,researchOnly:true,canTrade:false});
 assert.equal(r.ok,false);assert.equal(r.status,'original-input-bytes-changed');
});
test('wrong scope or a changed readiness binding cannot claim original consumption',t=>{
 const f=fixture(t);f.evidence['fund-flow-receipt'].scope='different';
 const consumers=factory({evidence:f.evidence,asOf});
 const r=consumers['fund-flow-receipt'].consume({row:f.row,researchOnly:true,canTrade:false});assert.equal(r.ok,false);
 const current=assess({evidence:f.evidence,asOf}),row=current.rows.find(r=>r.key==='fund-flow-receipt');
 assert.equal(consumers['fund-flow-receipt'].consume({row,researchOnly:true,canTrade:false}).ok,false);
});
test('unsupported owner keys stay explicitly unregistered and readonly withdrawal preserves source',t=>{
 const f=fixture(t),registry=factory({evidence:f.evidence,asOf}),m=map(registry);
 assert.equal(m.registeredConsume,4);assert.equal(m.registeredWithdraw,4);
 assert.equal(m.rows.find(r=>r.key==='event-original-receipt').registered.consume,false);
 const before=fs.readFileSync(f.file),r=registry['fund-flow-receipt'].withdraw({researchOnly:true,canTrade:false});
 assert.equal(r.projection,null);assert.equal(r.canTrade,false);assert.deepEqual(fs.readFileSync(f.file),before);
});
test('the original schedule prepares closures bound to its actual evidence file',async t=>{
 const f=fixture(t),evidenceFile=path.join(f.dir,'schedule-input.json');
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:f.evidence}),{mode:0o600});
 const section={evidenceFile,journalDir:path.join(f.dir,'scheduled-journal')};
 const {prepareDtlRerun,DTL_RERUN_CONSUMERS}=require('../src/core/dtl-rerun-schedule');
 assert.equal(map(DTL_RERUN_CONSUMERS).registeredConsume,17);
 const prepared=prepareDtlRerun(section,{now:asOf});assert.equal(prepared.ready,true);
 const r=await execute(prepared.arg);assert.equal(r.status,'completed');assert.equal(r.actualDispatch,true);
 assert.equal(r.results[0].consumerStatus,'original-fund-flow-receipt-projection-consumed');
});

function schedule(f){
 const evidenceFile=path.join(f.dir,'schedule-input.json');
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:f.evidence}),{mode:0o600});
 return {evidenceFile,journalDir:path.join(f.dir,'scheduled-journal')};
}
test('underlying original bytes change scheduled perception even when receipt envelope is unchanged',t=>{
 const f=fixture(t),section=schedule(f),{dtlPerception}=require('../src/core/dtl-rerun-schedule');
 const envelope=fs.readFileSync(section.evidenceFile),before=dtlPerception(section);
 fs.writeFileSync(f.file,JSON.stringify({...f.data,extra:'replacement'}));
 assert.deepEqual(fs.readFileSync(section.evidenceFile),envelope);
 assert.notDeepEqual(dtlPerception(section),before);
 assert.equal(JSON.stringify(dtlPerception(section)).includes(f.dir),false);
});
test('raw original replacement between dispatch and settlement cannot advance sealed state',async t=>{
 const f=fixture(t),section=schedule(f);
 const {prepareDtlRerun,settleDtlRerun,readState}=require('../src/core/dtl-rerun-schedule');
 const prepared=prepareDtlRerun(section,{now:asOf});
 const dtlDispatch=await execute(prepared.arg);assert.equal(dtlDispatch.status,'completed');
 fs.writeFileSync(f.file,JSON.stringify({...f.data,extra:'replacement'}));
 const result=settleDtlRerun(section,{now:asOf,prepared,dtlDispatch});
 assert.equal(result.dtlReverified,false);assert.equal(result.dtlStateAdvanced,false);
 assert.equal(readState(section).status,'no-state');
});
test('unchanged actual original may settle and remain byte bound',async t=>{
 const f=fixture(t),section=schedule(f);
 const {prepareDtlRerun,settleDtlRerun,readState}=require('../src/core/dtl-rerun-schedule');
 const prepared=prepareDtlRerun(section,{now:asOf});
 const dtlDispatch=await execute(prepared.arg);
 const result=settleDtlRerun(section,{now:asOf,prepared,dtlDispatch});
 assert.equal(result.dtlReverified,true);assert.equal(result.dtlStateAdvanced,true);
 assert.equal(readState(section).status,'state-loaded');
});

function extremeFixture(t,{includeTurnover=true,mixedUnit=false,mixedScope=false,wrongField=null}={}){
 const f=fixture(t);f.data.qs={extremeThresholds:{broadDeclineMaxAdvShare:0.1,panicMinLimitDownShare:0.1,limitDownCrowdingMinShare:0.1,broadRallyMinAdvShare:0.9,limitUpCrowdingMinShare:0.1}};
 if(includeTurnover)f.data.snapshots.forEach((r,i)=>Object.assign(r,{turnoverAmount:100,turnoverUnit:mixedUnit&&i===1?'CNY10000':'CNY',turnoverScope:mixedScope&&i===1?'other':'same'}));
 const raw=Buffer.from(JSON.stringify(f.data));fs.writeFileSync(f.file,raw);
 const original={...f.evidence['fund-flow-receipt'],originalFileSha256:crypto.createHash('sha256').update(raw).digest('hex'),
  rows:days.map(date=>({date,limitUp:0,limitDown:0,advancers:50,decliners:50,turnover:100}))};
 if(wrongField)original.rows[1][wrongField]+=1;
 const evidence={'extreme-session-coverage':original},current=assess({evidence,asOf}),row=current.rows.find(r=>r.key==='extreme-session-coverage');
 assert.equal(row.status,'ready-to-consume');
 return ()=>factory({evidence,asOf})['extreme-session-coverage'].consume({row,researchOnly:true,canTrade:false});
}
test('actual five-field same-scope extreme series may be consumed',t=>{
 assert.equal(extremeFixture(t)().ok,true);
});
for(const options of [{includeTurnover:false},{mixedUnit:true},{mixedScope:true},{wrongField:'turnover'},{wrongField:'advancers'},{wrongField:'limitDown'}])
 test('extreme metadata cannot replace missing or disagreeing actual fields '+JSON.stringify(options),t=>{
  const result=extremeFixture(t,options)();assert.equal(result.ok,false);
  assert.equal(result.status,'original-input-does-not-support-ready-receipt');
 });

const indexKey='index-breadth-same-window',recoveryKey='recovery-dimension-series';
function seriesFixture(t){
 const f=fixture(t),base=f.evidence['fund-flow-receipt'];
 const changes=[1,-2,.5],advancers=[40,55,60],volume=[5,12,15],coreStocks=[0,2,3],strategySignals=[1,0,0];
 f.data.snapshots.forEach((row,i)=>Object.assign(row,{
  indexChangePct:changes[i],advancers:advancers[i],decliners:100-advancers[i],
  volume:volume[i],volumeUnit:'shares',volumeScope:'same',
  recoveryDimensions:Object.fromEntries(Object.entries({coreStocks,strategySignals}).map(([key,values])=>
   [key,{value:values[i],source:row.source,version:'source-v1',scope:'same',unit:'count',knownAt:row.knownAt}]))
 }));
 f.data.qs={troughDate:days[0],recoveryThresholds:{
  breadth:{direction:'at-or-above',value:.5},volume:{direction:'at-or-above',value:10},
  coreStocks:{direction:'at-or-above',value:2},strategySignals:{direction:'at-or-above',value:1}}};
 const {originalEvidenceFile,knownAt,recordedAt,coverageStart,coverageEnd,denominator,observedCount}=base;
 const common={source:'source-declaration',datasetId:'dataset',knownAt,recordedAt,coverageStart,coverageEnd,denominator,observedCount,scope:'same'};
 const reference={originalEvidenceFile,originalFileSha256:null};
 const index={...common,...reference,receiptHash:'1'.repeat(64),indexId:'index',indexReturnUnit:'ratio',
  rows:days.map((date,i)=>({date,indexReturn:changes[i]/100,advancers:advancers[i],decliners:100-advancers[i]}))};
 const recovery={...reference};
 const dimensions=[['breadth',advancers.map(n=>n/100),'ratio'],['volume',volume,'shares'],
  ['coreStocks',coreStocks,'count'],['strategySignals',strategySignals,'count']];
 dimensions.forEach(([key,values,unit],i)=>{
  recovery[key]={...common,receiptHash:String(i+2).repeat(64),unit,rows:days.map((date,n)=>({date,value:values[n]}))};
 });
 const seal=()=>{
  const raw=JSON.stringify(f.data);fs.writeFileSync(f.file,raw);
  index.originalFileSha256=recovery.originalFileSha256=crypto.createHash('sha256').update(raw).digest('hex');
 };
 seal();
 return {...f,evidence:{[indexKey]:index,[recoveryKey]:recovery},seal};
}

test('same-window breadth and recovery invoke the original projections, seal results and withdraw',async t=>{
 const f=seriesFixture(t),section=schedule(f),before=fs.readFileSync(f.file);
 const {prepareDtlRerun,settleDtlRerun}=require('../src/core/dtl-rerun-schedule');
 const prepared=prepareDtlRerun(section,{now:asOf});
 for(const key of [indexKey,recoveryKey])
  assert.equal(prepared.current.rows.find(r=>r.key===key).status,'ready-to-consume');
 const dtlDispatch=await execute(prepared.arg);
 assert.equal(dtlDispatch.status,'completed');
 const result=Object.fromEntries(dtlDispatch.results.map(r=>[r.key,r.originalProjection]));
 assert.equal(result[indexKey].observedDays,3);
 assert.equal(result[indexKey].resultCount,2);
 assert.equal(result[recoveryKey].observedDays,3);
 assert.equal(result[recoveryKey].resultCount,3);
 for(const key of [indexKey,recoveryKey]){
  assert.equal(result[key].originalFileSha256,f.evidence[key].originalFileSha256);
  assert.match(result[key].projectionSha256,/^[a-f0-9]{64}$/);
 }
 const resultFile=path.join(section.journalDir,'dtl-rerun-result-'+dtlDispatch.planFingerprint+'.json');
 assert.deepEqual(JSON.parse(fs.readFileSync(resultFile,'utf8')).results,dtlDispatch.results);
 assert.equal(settleDtlRerun(section,{now:asOf,prepared,dtlDispatch}).dtlStateAdvanced,true);
 const withdrawn=prepareDtlRerun(schedule({...f,evidence:{}}),{now:asOf});
 const withdrawal=await execute(withdrawn.arg);
 assert.deepEqual(withdrawal.results.map(r=>[r.key,r.action,r.consumerStatus]),
  [indexKey,recoveryKey].map(key=>[key,'withdraw','original-readonly-projection-withdrawn']));
 assert.equal(settleDtlRerun(section,{now:asOf,prepared:withdrawn,dtlDispatch:withdrawal}).dtlStateAdvanced,true);
 assert.deepEqual(fs.readFileSync(f.file),before);
 assert.ok(fs.existsSync(resultFile));
});

test('same-window and recovery require matching actual units, values, scope and original clocks',t=>{
 const f=seriesFixture(t);
 const consume=key=>{
  const row=assess({evidence:f.evidence,asOf}).rows.find(r=>r.key===key);
  assert.equal(row.status,'ready-to-consume');
  return factory({evidence:f.evidence,asOf})[key].consume({row,researchOnly:true,canTrade:false});
 };
 f.evidence[indexKey].indexReturnUnit='percent';
 assert.equal(consume(indexKey).ok,false);
 f.evidence[indexKey].indexReturnUnit='ratio';
 f.data.snapshots[1].indexId='another-index';f.seal();
 assert.equal(consume(indexKey).ok,false);
 f.evidence[recoveryKey].volume.rows[1].value+=1;
 assert.equal(consume(recoveryKey).ok,false);
 f.evidence[recoveryKey].volume.rows[1].value-=1;
 f.data.snapshots[1].recoveryDimensions.coreStocks.knownAt=asOf;f.seal();
 assert.equal(consume(recoveryKey).ok,false);
});

test('explicit row identity and receipt aliases must agree with the actual original',t=>{
 const f=seriesFixture(t),actual=f.data.snapshots[1];
 const recoveryRow=f.evidence[recoveryKey].coreStocks.rows[1];
 const indexRow=f.evidence[indexKey].rows[1];
 const actualCore=actual.recoveryDimensions.coreStocks;
 const consume=key=>{
  const row=assess({evidence:f.evidence,asOf}).rows.find(r=>r.key===key);
  assert.equal(row.status,'ready-to-consume');
  return factory({evidence:f.evidence,asOf})[key].consume({row,researchOnly:true,canTrade:false});
 };
 Object.assign(recoveryRow,{knownAt:actualCore.knownAt,recordedAt:actual.recordedAt,source:actualCore.source,
  scope:actualCore.scope,unit:actualCore.unit,version:actualCore.version,receiptHash:actual.receiptHash});
 Object.assign(indexRow,{tradeDate:actual.tradeDate,knownTimestamp:actual.knownAt,recordedTimestamp:actual.recordedAt,
  sourceId:actual.source,universeBasis:actual.universeBasis,indexId:actual.indexId,indexReturnUnit:'ratio',receiptHash:actual.receiptHash});
 assert.equal(consume(recoveryKey).ok,true);
 assert.equal(consume(indexKey).ok,true);
 const acceptedConflicts=[];
 for(const [key,row,changes] of [[recoveryKey,recoveryRow,{knownAt:asOf+60000,recordedAt:asOf+60000,
  source:'unrelated',scope:'other',unit:'CNY',version:'other-v1',dataVersion:'other-v1',quoteAt:actual.knownAt,
  receiptHash:'f'.repeat(64),withdrawn:true}], [indexKey,indexRow,{tradeDate:days[2],knownTimestamp:asOf+60000,
  recordedTimestamp:asOf+60000,sourceId:'unrelated',universeBasis:'other',indexId:'other',indexReturnUnit:'percent'}]]){
  for(const [field,value] of Object.entries(changes)){
   const prior=row[field],present=Object.hasOwn(row,field);
   row[field]=value;
   if(consume(key).ok)acceptedConflicts.push([key,field]);
   if(present)row[field]=prior;
   else delete row[field];
  }
 }
 assert.deepEqual(acceptedConflicts,[]);
});

test('both new original inputs are byte-bound through perception, dispatch and settle',async t=>{
 const f=seriesFixture(t),section=schedule(f);
 const {prepareDtlRerun,settleDtlRerun,readState,dtlPerception}=require('../src/core/dtl-rerun-schedule');
 const prepared=prepareDtlRerun(section,{now:asOf}),perception=dtlPerception(section);
 const dtlDispatch=await execute(prepared.arg);assert.equal(dtlDispatch.status,'completed');
 fs.appendFileSync(f.file,'\n');
 assert.deepEqual(dtlPerception(section).originalInputs.filter(r=>[indexKey,recoveryKey].includes(r.key)).map(r=>r.status),['changed','changed']);
 assert.notDeepEqual(dtlPerception(section),perception);
 for(const key of [indexKey,recoveryKey]){
  const row=prepared.current.rows.find(r=>r.key===key);
  const result=prepared.arg.consumers[key].consume({row,researchOnly:true,canTrade:false});
  assert.equal(result.status,'original-input-bytes-changed');
 }
 assert.equal(settleDtlRerun(section,{now:asOf,prepared,dtlDispatch}).dtlStateAdvanced,false);
 assert.equal(readState(section).status,'no-state');
});

test('a callback cannot self-report a private original projection proof',async t=>{
 const f=seriesFixture(t),section=schedule(f);
 const {prepareDtlRerun}=require('../src/core/dtl-rerun-schedule');
 const fake={originalFileSha256:f.evidence[indexKey].originalFileSha256,projectionSha256:'a'.repeat(64),observedDays:3,resultCount:2};
 const prepared=prepareDtlRerun(section,{now:asOf,consumers:{
  [indexKey]:()=>({ok:true,status:'original-index-breadth-same-window-projection-consumed',originalProjectionProof:fake})}});
 const dispatch=await execute(prepared.arg);
 const row=dispatch.results.find(r=>r.key===indexKey);
 assert.equal(row.status,'completed');
 assert.equal(row.originalProjection,undefined);
});
