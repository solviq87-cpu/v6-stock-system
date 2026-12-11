'use strict';
// DTL original03/08/69: explicit virtual NOW under child-only ambient Date/TZ.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const {performance}=require('node:perf_hooks');
const NativeDate=Date,here=__dirname,root=path.resolve(here,'../../../..');
const cases={
 'past-utc':{ambient:'2015-01-01T00:00:00Z',tz:'UTC'},
 'past-shanghai':{ambient:'2015-01-01T00:00:00Z',tz:'Asia/Shanghai'},
 'future-utc':{ambient:'2035-01-01T00:00:00Z',tz:'UTC'},
 'future-shanghai':{ambient:'2035-01-01T00:00:00Z',tz:'Asia/Shanghai'}
};
const id=process.argv[2],spec=cases[id];assert.ok(spec,'only the four declared cases are allowed');assert.equal(process.env.TZ,spec.tz);
assert.equal(process.env.V6_OPTIONAL_RESEARCH_FILE,undefined);
const instant=NativeDate.parse(spec.ambient),calls={now:0,noArgumentConstructor:0,callWithoutNew:0};
function AmbientDate(...args){
 if(!new.target){calls.callWithoutNew++;return new NativeDate(instant).toString();}
 if(!args.length)calls.noArgumentConstructor++;
 return Reflect.construct(NativeDate,args.length?args:[instant],new.target);
}
Object.setPrototypeOf(AmbientDate,NativeDate);AmbientDate.prototype=NativeDate.prototype;
AmbientDate.now=()=>{calls.now++;return instant;};AmbientDate.UTC=NativeDate.UTC;AmbientDate.parse=NativeDate.parse;
globalThis.Date=AmbientDate;
const explicit=NativeDate.parse('2026-11-04T15:00:00+08:00');
assert.equal(Date.now(),instant);assert.equal(new Date().getTime(),instant);
assert.equal(Date.UTC(2026,10,4),NativeDate.UTC(2026,10,4));
assert.equal(Date.parse('2026-11-04T15:00:00+08:00'),explicit);
assert.equal(new Date(explicit).getTime(),new NativeDate(explicit).getTime());
assert.equal(new Date(2026,10,4,15,0).getTime(),new NativeDate(2026,10,4,15,0).getTime());
for(const key of Object.keys(calls))calls[key]=0;
const {stocksFor,project,implementation}=require(path.join(here,'scan-pressure.cjs'));
const {scanUniverse}=require(path.join(root,'V6_BO/src/strategy/universe-scanner'));
const goldenBytes=fs.readFileSync(path.join(here,'scan-pressure-baseline-up-100.json'));
const golden=JSON.parse(goldenBytes),sha=b=>crypto.createHash('sha256').update(b).digest('hex'),hash=o=>sha(JSON.stringify(o));
const sourceBefore=implementation();
const {stocks,identity}=stocksFor({id:'up-100',direction:'up',n:100,requireReal:false});
const inputFingerprint=hash({stocks,now:explicit,maxAgeMs:900000,requireReal:false});
const start=performance.now(),scan=scanUniverse({stocks,now:explicit,maxAgeMs:900000,requireReal:false}),scanElapsedMs=performance.now()-start;
const projected=project(scan),projectionFingerprint=hash(projected.projection),sourceAfter=implementation();
const comparisons={inputFingerprint:inputFingerprint===golden.inputFingerprint,projectionFingerprint:projectionFingerprint===golden.projectionFingerprint,
 counts:JSON.stringify(projected.counts)===JSON.stringify(golden.counts),barIdentity:JSON.stringify(identity)===JSON.stringify(golden.inputIdentity),implementationStable:JSON.stringify(sourceBefore)===JSON.stringify(sourceAfter)};
const report={schemaVersion:1,case:id,classification:'synthetic-ambient-clock-method-check-not-market',ambient:{instant,iso:spec.ambient,tz:process.env.TZ,observedNow:Date.now(),observedNoArgDate:new Date().getTime()},
 explicitVirtualNow:explicit,nowAndExplicitDateSemanticsChecked:true,optionalResearchFileUnset:true,inputFingerprint,inputIdentity:identity,projectionFingerprint,counts:projected.counts,
 baselineSha256:sha(goldenBytes),comparisons,sourceBefore,sourceAfter,ambientCallsDuringImportsBuildAndScan:{...calls},scanElapsedMs,
 nativeDiagnosticRecordedAt:new NativeDate().toISOString(),environment:{node:process.version,platform:process.platform,arch:process.arch,execArgv:process.execArgv,tz:process.env.TZ},
 projection:projected.projection,...(!comparisons.inputFingerprint?{unexpectedInput:stocks}:{}),canTrade:false,canNotify:false,productionChanged:false};
process.stdout.write(JSON.stringify(report)+'\n');
if(!Object.values(comparisons).every(Boolean))process.exitCode=2;
