'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawnSync}=require('node:child_process');
const {freezeCohort}=require('../src/core/forward-signal-observer');
const {runOnce,readSnapshot}=require('../src/core/forward-tracking-store');
const {publishRollup}=require('../src/core/forward-daily-rollup');
const dates=['2026-11-02','2026-11-03','2026-11-04','2026-11-05','2026-11-06','2026-11-09'];
const at=d=>Date.parse(d+'T16:00:00+08:00');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-forward-txn-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const stateFile=path.join(dir,'current.json');
 const feed={source:'imported',provider:'offline-unit-test-not-certified',datasetId:'fayo-txn-test',priceBasis:'unadjusted'};
 const cohort=freezeCohort({schemaVersion:1,feed,signals:[{signalId:'frozen-one',symbol:'600001',system:'fourteen',cohort:'test',provenance:'synthetic-only',signalDate:dates[0],signalAt:at(dates[0]),baselineClose:10}]},{now:at(dates[0])+1000});
 const args=(end,file=stateFile)=>({cohort,stateFile:file,now:at(dates[end])+1000,market:{schemaVersion:1,feed,asOf:dates[end],observedAt:at(dates[end]),calendar:dates,stocks:[{symbol:'600001',corporateActions:[],bars:dates.slice(0,end+1).map((date,i)=>({date,close:10+i,volume:100,suspended:false}))}]}});
 const marker=path.join(dir,'forward-tracking-history.pending'),history=path.join(dir,'forward-tracking-history');
 const archive=(n,end)=>path.join(history,String(n).padStart(8,'0')+'-'+dates[end]+'.json');
 return {dir,stateFile,args,marker,history,archive};
}
function failDestination(method,target,fn){
 const original=fs[method];
 fs[method]=function(...args){if(args.at(-1)===target||args[0]===target)throw Object.assign(Error('synthetic EIO'),{code:'EIO'});return original.apply(this,args);};
 try{fn();}finally{fs[method]=original;}
}
test('interrupted immutable/current publication blocks readers and recovers exact prior revision before newer input',t=>{
 const f=fixture(t);
 runOnce(f.args(1));
 const first=fs.readFileSync(f.stateFile,'utf8');
 failDestination('renameSync',f.stateFile,()=>assert.throws(()=>runOnce(f.args(2)),/synthetic EIO/));
 assert.equal(fs.readFileSync(f.stateFile,'utf8'),first);
 assert.equal(fs.existsSync(f.marker),true);
 assert.throws(()=>readSnapshot(f.stateFile),/尚未完成/);
 assert.throws(()=>readSnapshot(f.archive(2,2)),/尚未完成/);
 const newer=runOnce(f.args(3));assert.equal(newer.revision,3);
 assert.equal(readSnapshot(f.archive(2,2)).revision,2);
 assert.equal(readSnapshot(f.stateFile).revision,3);
 assert.equal(fs.existsSync(f.marker),false);
 assert.deepEqual(fs.readdirSync(f.history).sort(),[f.archive(1,1),f.archive(2,2),f.archive(3,3)].map(x=>path.basename(x)));
});
test('failure before immutable publication recovers without inventing another revision',t=>{
 const f=fixture(t);
 failDestination('linkSync',f.archive(1,1),()=>assert.throws(()=>runOnce(f.args(1)),/synthetic EIO/));
 assert.equal(fs.existsSync(f.marker),true);assert.equal(fs.existsSync(f.archive(1,1)),false);
 assert.throws(()=>readSnapshot(f.stateFile),/尚未完成/);
 const result=runOnce(f.args(1));assert.equal(result.revision,1);assert.equal(result.changed,false);
 assert.equal(readSnapshot(f.stateFile).revision,1);assert.equal(fs.existsSync(f.marker),false);
});
test('failure removing pending marker after current state publication is idempotently recovered',t=>{
 const f=fixture(t);
 failDestination('unlinkSync',f.marker,()=>assert.throws(()=>runOnce(f.args(1)),/synthetic EIO/));
 assert.equal(fs.existsSync(f.stateFile),true);assert.throws(()=>readSnapshot(f.stateFile),/尚未完成/);
 assert.equal(runOnce(f.args(1)).changed,false);assert.equal(readSnapshot(f.stateFile).revision,1);
 assert.equal(fs.existsSync(f.marker),false);
});
test('damaged pending evidence and conflicting legacy orphan both fail closed',t=>{
 const f=fixture(t);runOnce(f.args(1));const before=fs.readFileSync(f.stateFile,'utf8');
 failDestination('renameSync',f.stateFile,()=>assert.throws(()=>runOnce(f.args(2)),/synthetic EIO/));
 fs.writeFileSync(f.marker,'{');
 assert.throws(()=>runOnce(f.args(3)));assert.throws(()=>readSnapshot(f.stateFile),/尚未完成/);
 assert.equal(fs.readFileSync(f.stateFile,'utf8'),before);
 // Simulate a legacy orphan with no marker, for which only exact replay is allowed.
 fs.unlinkSync(f.marker);
 assert.throws(()=>runOnce(f.args(3)),/冲突|对账/);
 assert.equal(fs.readFileSync(f.stateFile,'utf8'),before);
 assert.equal(runOnce(f.args(2)).revision,2);
});
test('real child exit during publication leaves guarded marker; dead-owner lock and exact transaction recover',t=>{
 const f=fixture(t);
 const payload=path.join(f.dir,'input.json');fs.writeFileSync(payload,JSON.stringify(f.args(1)));
 const modulePath=require.resolve('../src/core/forward-tracking-store');
 const code="const fs=require('node:fs');const a=JSON.parse(fs.readFileSync(process.argv[1],'utf8'));const orig=fs.renameSync;fs.renameSync=(from,to)=>{if(to===a.stateFile)process.exit(87);return orig(from,to);};require(process.argv[2]).runOnce(a);";
 const child=spawnSync(process.execPath,['-e',code,payload,modulePath],{encoding:'utf8',timeout:20000});
 assert.equal(child.status,87,child.stderr);
 assert.equal(fs.existsSync(f.stateFile+'.lock'),true);
 assert.throws(()=>readSnapshot(f.stateFile),/尚未完成/);
 const result=runOnce(f.args(1));assert.equal(result.changed,false);assert.equal(result.revision,1);
 assert.equal(fs.existsSync(f.stateFile+'.lock'),false);assert.equal(fs.existsSync(f.marker),false);
});
test('rollup uses same recoverable publication without exposing partial archive',t=>{
 const f=fixture(t),inputDir=path.join(f.dir,'source'),outDir=path.join(f.dir,'rollup');
 const input=path.join(inputDir,'current.json'),output=path.join(outDir,'current.json');
 runOnce(f.args(1,input));const args={snapshots:[input],stateFile:output};
 failDestination('renameSync',output,()=>assert.throws(()=>publishRollup(args),/synthetic EIO/));
 assert.throws(()=>readSnapshot(output),/尚未完成/);
 const out=publishRollup(args);assert.equal(out.changed,false);assert.equal(out.revision,1);
 assert.equal(readSnapshot(output).report.records.length,1);
});

test('tracking inputs reject invalid UTF-8 and public paths regardless of case',t=>{
 const f=fixture(t),{readJson}=require('../src/core/forward-tracking-store');
 const bad=path.join(f.dir,'bad.json');
 fs.writeFileSync(bad,Buffer.concat([Buffer.from('{"x":"'),Buffer.from([255]),Buffer.from('"}')]));
 assert.throws(()=>readJson(bad),/UTF-8/);
 const exposed=path.join(f.dir,'Public');fs.mkdirSync(exposed);
 const input=path.join(exposed,'test.json');fs.writeFileSync(input,'{"x":1}');
 assert.throws(()=>readJson(input),/公开目录/);
});
test('tracking snapshot rejects replacement during descriptor read rather than certifying detached bytes',t=>{
 const f=fixture(t);runOnce(f.args(1));const valid=fs.readFileSync(f.stateFile);
 const original=fs.readSync,ino=fs.statSync(f.stateFile,{bigint:true}).ino;let changed=false;
 fs.readSync=function(fd,...args){
  const n=original.call(this,fd,...args);
  if(n>0&&!changed&&fs.fstatSync(fd,{bigint:true}).ino===ino){
   changed=true;fs.writeFileSync(f.stateFile+'.new',valid);fs.renameSync(f.stateFile+'.new',f.stateFile);
  }return n;
 };
 try{assert.throws(()=>readSnapshot(f.stateFile),/身份|变化|修改/);assert.equal(changed,true);}
 finally{fs.readSync=original;}
 assert.equal(readSnapshot(f.stateFile).revision,1);
});
test('immutable replay comparison is byte exact, not UTF-8 replacement equivalence',t=>{
 const f=fixture(t),{writeImmutable}=require('../src/core/forward-tracking-store');
 const file=path.join(f.dir,'immutable.json'),bad=Buffer.from([255]);
 fs.writeFileSync(file,bad);
 assert.throws(()=>writeImmutable(file,'\uFFFD'),/不同的不可变/);
 assert.deepEqual(fs.readFileSync(file),bad);
});
