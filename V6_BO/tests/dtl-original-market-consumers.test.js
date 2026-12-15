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
 assert.equal(m.registeredConsume,2);assert.equal(m.registeredWithdraw,2);
 assert.equal(m.rows.find(r=>r.key==='event-original-receipt').registered.consume,false);
 const before=fs.readFileSync(f.file),r=registry['fund-flow-receipt'].withdraw({researchOnly:true,canTrade:false});
 assert.equal(r.projection,null);assert.equal(r.canTrade,false);assert.deepEqual(fs.readFileSync(f.file),before);
});
test('the original schedule prepares closures bound to its actual evidence file',async t=>{
 const f=fixture(t),evidenceFile=path.join(f.dir,'schedule-input.json');
 fs.writeFileSync(evidenceFile,JSON.stringify({schemaVersion:1,mode:'v6-dtl-rerun-evidence',evidence:f.evidence}),{mode:0o600});
 const section={evidenceFile,journalDir:path.join(f.dir,'scheduled-journal')};
 const {prepareDtlRerun,DTL_RERUN_CONSUMERS}=require('../src/core/dtl-rerun-schedule');
 assert.equal(map(DTL_RERUN_CONSUMERS).registeredConsume,2);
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
