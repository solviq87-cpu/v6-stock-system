'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const S=require('../src/core/research-workspace-store'),E=require('../src/core/native-strategy-experiment');
const V=require('../src/core/native-strategy-experiment-view'),{runUnifiedStrategyProject}=require('../src/core/unified-strategy-project');
const {parseArgs}=require('../scripts/unified-strategy-project');
const dates=Array.from({length:44},(_,i)=>new Date(Date.UTC(2025,0,i+1)).toISOString().slice(0,10));
const history=()=>({source:'fixture',asOf:dates.at(-1),stocks:[{code:'600001',bars:dates.map((date,i)=>({date,open:10+i*.01,close:10+i*.01,high:10.5+i*.01,low:9.5+i*.01,volume:100000}))}]});
function fixture(t){
 const parent=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-trial-readback-'));fs.chmodSync(parent,0o700);t.after(()=>fs.rmSync(parent,{recursive:true,force:true}));
 const root=path.join(parent,'journal'),options={experiment:{root,experimentId:'trial',seed:7}};
 return {parent,root,options};
}
const files=dir=>fs.existsSync(dir)?fs.readdirSync(dir).sort().map(n=>[n,fs.statSync(path.join(dir,n)).isFile()?fs.readFileSync(path.join(dir,n),'utf8'):'directory']):null;
function run(f){runUnifiedStrategyProject(history(),f.options);return S.readEvents(f.root);}
test('explicit historical report read returns the original stored data without changing records or guards',t=>{
 const f=fixture(t),events=run(f),before=files(f.root),siblings=fs.readdirSync(f.parent).sort();
 const r=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(r.selected.status,'archived-result-not-recomputed');assert.equal(r.reportStatus,'original-stored-report-not-recomputed');
 assert.deepEqual(r.report,events.find(e=>e.data.type===E.RESULT).data.report);
 assert.equal(r.configurationSource,'stored-registration-only');assert.deepEqual(files(f.root),before);assert.deepEqual(fs.readdirSync(f.parent).sort(),siblings);
 for(const key of ['canTrade','canNotify','rankingAuthorized','autoPromotion','verifiedLive'])assert.equal(r[key],false);
});
test('a changed code observation blocks replay but never blocks archival read or triggers native computation',t=>{
 const f=fixture(t);run(f);const before=files(f.root),original=fs.readSync,target=path.resolve(__dirname,'../src/core/unified-strategy-project.js');let sourceReads=0;
 fs.readSync=function(...args){const n=original.apply(this,args);if(n>0&&fs.readlinkSync('/proc/self/fd/'+args[0])===target){args[1][args[2]||0]^=1;sourceReads++;}return n;};
 try{
  const result=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});assert.ok(result.report);assert.equal(sourceReads,0);
  assert.throws(()=>runUnifiedStrategyProject(history(),f.options),/已冻结/);assert.ok(sourceReads>0);
 }finally{fs.readSync=original;}
 assert.deepEqual(files(f.root),before);
});
test('missing private history is explicit, read-only and never initialized as an empty successful trial',t=>{
 const f=fixture(t),r=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(r.storageAvailability,'not-present');assert.equal(r.status,'no-registration-evidence-at-cutoff');assert.equal(r.report,null);
 const W=require('../src/core/research-workspace'),view=W.workspaceView(f.root);
 assert.equal(view.nativeExperiments.storageAvailability,'not-present');assert.equal(view.storageReview.availability,'not-present');
 assert.equal(W.exportResearch(view).nativeExperiments.storageAvailability,'not-present');
 assert.equal(fs.existsSync(f.root),false);assert.deepEqual(fs.readdirSync(f.parent),[]);
});
test('a cutoff between registration and result cannot expose future result existence or values',t=>{
 const f=fixture(t),source=run(f),root=path.join(f.parent,'historical'),at=Date.now()-3000;
 const reg=S.appendEvent(root,'diagnostic',source[0].data,{requestId:'historical_register',now:at});
 S.appendEvent(root,'diagnostic',{...source[1].data,registrationId:reg.hash},{requestId:'historical_result',now:at+1000});
 const past=V.readNativeExperiment(root,{asOf:at+500,experimentId:'trial',includeReport:true});
 assert.equal(past.selected.status,'registered-no-terminal-evidence');assert.deepEqual(past.selected.terminalCounts,{completed:0,failed:0});
 assert.equal(past.report,null);assert.equal(past.visibleRecordCount,1);assert.deepEqual(past.selected.terminalReferences,[]);
 const matured=V.readNativeExperiment(root,{asOf:at+1500,experimentId:'trial',includeReport:true});assert.ok(matured.report);assert.equal(matured.visibleRecordCount,2);
});
test('duplicate experiment identity and contradictory terminal records remain conflicted, not favorable winners',t=>{
 const f=fixture(t),events=run(f);
 S.appendEvent(f.root,'diagnostic',events[0].data,{requestId:'duplicate_registration'});
 const duplicate=V.readNativeExperiment(f.root,{experimentId:'trial',includeReport:true});
 assert.equal(duplicate.rows.length,2);assert.ok(duplicate.rows.every(r=>r.status==='ambiguous-experiment-identity'));assert.equal(duplicate.report,null);
 const other=path.join(f.parent,'conflict'),reg=S.appendEvent(other,'diagnostic',events[0].data,{requestId:'conflict_registration'});
 S.appendEvent(other,'diagnostic',{...events[1].data,registrationId:reg.hash},{requestId:'conflict_result'});
 S.appendEvent(other,'diagnostic',{type:E.FAILED,registrationId:reg.hash,...S.FLAGS},{requestId:'conflict_failure'});
 const result=V.readNativeExperiment(other,{experimentId:'trial',includeReport:true});
 assert.equal(result.selected.status,'conflicting-terminal-evidence');assert.deepEqual(result.selected.terminalCounts,{completed:1,failed:1});assert.equal(result.report,null);
});
test('orphan receipts and unsupported future record types are retained as unresolved evidence',t=>{
 const f=fixture(t);
 S.appendEvent(f.root,'diagnostic',{type:E.RESULT,registrationId:'a'.repeat(64),report:{},...S.FLAGS},{requestId:'orphan_result'});
 S.appendEvent(f.root,'diagnostic',{type:'native-strategy-experiment-future-v99',...S.FLAGS},{requestId:'unknown_protocol'});
 const r=V.readNativeExperiment(f.root);
 assert.equal(r.orphanTerminalCount,1);assert.equal(r.unsupportedRecordCount,1);assert.equal(r.status,'unresolved-experiment-evidence');assert.equal(r.report,null);
});
test('failed or incomplete trials stay unavailable and are never resumed by reading',t=>{
 const f=fixture(t),events=run(f),other=path.join(f.parent,'failed');
 const reg=S.appendEvent(other,'diagnostic',events[0].data,{requestId:'failed_registration'});
 S.appendEvent(other,'diagnostic',{type:E.FAILED,registrationId:reg.hash,...S.FLAGS},{requestId:'failed_terminal'});
 const before=files(other),r=V.readNativeExperiment(other,{experimentId:'trial',includeReport:true});
 assert.equal(r.selected.status,'failed-stop-and-review');assert.equal(r.report,null);assert.deepEqual(files(other),before);
});
test('pagination and security scope return summaries only; explicit report requires one selected experiment',t=>{
 const f=fixture(t),events=run(f);
 const other={...events[0].data,experimentId:'second',scope:{...events[0].data.scope,symbols:['600002']}};
 S.appendEvent(f.root,'diagnostic',other,{requestId:'second_registration'});
 const first=V.readNativeExperiment(f.root,{limit:1});assert.equal(first.total,2);assert.equal(first.hasMore,true);assert.equal(first.rows[0].experimentId,'second');assert.equal(first.report,null);
 const second=V.readNativeExperiment(f.root,{offset:1,limit:1});assert.equal(second.rows[0].experimentId,'trial');assert.equal(second.hasMore,false);
 const stock=V.readNativeExperiment(f.root,{symbol:'600001'});assert.equal(stock.total,1);assert.equal(stock.rows[0].experimentId,'trial');
 assert.ok(Buffer.byteLength(JSON.stringify(first))<8192);assert.equal(JSON.stringify(first).includes('independentPortfolios'),false);
 assert.throws(()=>V.readNativeExperiment(f.root,{includeReport:true}));
});
test('future cutoffs, invalid identifiers, unknown query controls and oversized pages fail before reads',t=>{
 const f=fixture(t);
 for(const q of [{asOf:Date.now()+86400000},{asOf:0},{experimentId:12},{symbol:600001},{limit:51},{offset:-1},{includeReport:true,experimentId:'trial',offset:1},{includeReport:'true'},{unknown:true}])assert.throws(()=>V.readNativeExperiment(f.root,q));
 assert.deepEqual(fs.readdirSync(f.parent),[]);
});
test('public or symlink roots cannot be used for historical report reads',t=>{
 const f=fixture(t);run(f);const alias=path.join(f.parent,'alias');fs.symlinkSync(f.root,alias,'dir');const before=files(f.root);
 assert.throws(()=>V.readNativeExperiment(alias),/符号链接/);assert.throws(()=>V.readNativeExperiment(path.join(f.parent,'public','journal')),/公开/);
 assert.deepEqual(files(f.root),before);assert.equal(fs.existsSync(path.join(f.parent,'public')),false);
});
test('existing workspace and historical export contain bounded catalogues while full reports stay opt-in',t=>{
 const f=fixture(t);run(f);const W=require('../src/core/research-workspace'),view=W.workspaceView(f.root),before=files(f.root);
 assert.equal(view.nativeExperiments.total,1);assert.equal(view.nativeExperiments.report,null);
 assert.equal(view.nativeExperiments.storageAvailability,'verified');assert.equal(view.storageReview.availability,'verified');
 assert.deepEqual(W.exportResearch(view).nativeExperiments,view.nativeExperiments);
 assert.equal(W.workspaceView(f.root,{symbol:'600002'}).nativeExperiments.total,0);
 assert.deepEqual(files(f.root),before);
});
test('missing historical security scope stays unknown rather than borrowing a current stock universe',t=>{
 const f=fixture(t),events=run(f),other=path.join(f.parent,'missing-scope'),data={...events[0].data,scope:{...events[0].data.scope,symbols:null}};
 const reg=S.appendEvent(other,'diagnostic',data,{requestId:'scope_registration'});
 S.appendEvent(other,'diagnostic',{...events[1].data,registrationId:reg.hash},{requestId:'scope_result'});
 const r=V.readNativeExperiment(other,{experimentId:'trial',includeReport:true});assert.equal(r.selected.status,'registration-scope-unknown');assert.equal(r.report,null);
 const stock=V.readNativeExperiment(other,{symbol:'600001'});assert.equal(stock.unresolvedScopeCount,1);assert.equal(stock.status,'unresolved-experiment-evidence');
});
test('CLI read mode needs no market history, ignores new parameter proposals and cannot execute a Python script',t=>{
 const f=fixture(t),events=run(f),config=path.join(f.parent,'read-config.json');
 fs.writeFileSync(config,JSON.stringify({...f.options.experiment,seed:99,portfolioConfig:{initialCash:7}}),{mode:0o600});
 const script=path.resolve(__dirname,'../scripts/unified-strategy-project.js'),before=files(f.root);
 assert.equal(parseArgs(['--read-experiment','--experiment-config',config]).readOnly,true);
 const result=JSON.parse(execFileSync(process.execPath,[script,'--read-experiment','--experiment-config',config],{encoding:'utf8',maxBuffer:4*1024*1024}));
 assert.deepEqual(result.report,events[1].data.report);assert.equal(result.selected.initialCash,1000000);assert.equal(result.configurationSource,'stored-registration-only');
 assert.deepEqual(files(f.root),before);
 const preload=path.join(f.parent,'read-only-load-guard.cjs'),runner=require.resolve('../src/core/unified-strategy-project'),bridge=require.resolve('../src/core/python-native-bridge');
 fs.writeFileSync(preload,`const M=require('node:module'),load=M._load;M._load=function(r,p,...args){const f=M._resolveFilename(r,p);if(f===${JSON.stringify(runner)}||f===${JSON.stringify(bridge)})throw Error('forbidden-computation-import');return load.call(this,r,p,...args);};`,{mode:0o600});
 const guarded=JSON.parse(execFileSync(process.execPath,['--require',preload,script,'--read-experiment','--experiment-config',config],{encoding:'utf8',maxBuffer:4*1024*1024}));
 assert.deepEqual(guarded.report,result.report);assert.deepEqual(files(f.root),before);
 for(const args of [['--read-experiment'],['history.json','--read-experiment','--experiment-config',config],['--read-experiment','--experiment-config',config,'--python-native-script','/synthetic/script.py'],['--read-experiment','--read-experiment','--experiment-config',config]])assert.throws(()=>parseArgs(args));
});

test('workspace experiment pages are independent from analysis pages, keep the cutoff and never read later registrations',t=>{
 const f=fixture(t),W=require('../src/core/research-workspace'),at=Date.now()-10000,flags={researchOnly:true,canTrade:false,canNotify:false,productionWeightsChanged:false};
 for(let i=0;i<24;i++)S.appendEvent(f.root,'diagnostic',{type:E.REGISTER,experimentId:'page_'+i,scope:{symbols:['600001']},configuration:{initialCash:1000000},implementation:{fingerprint:'a'.repeat(64)},...flags},{requestId:'page_register_'+i,now:at+i});
 const before=files(f.root),asOf=at+100;
 const first=W.workspaceView(f.root,{offset:1,asOf}),last=W.workspaceView(f.root,{offset:1,experimentOffset:20,asOf});
 assert.equal(first.runs.offset,1);assert.equal(last.runs.offset,1);assert.equal(last.nativeExperiments.pagingSupported,true);
 assert.equal(first.nativeExperiments.rows.length,20);assert.equal(last.nativeExperiments.rows.length,4);assert.equal(last.nativeExperiments.offset,20);
 assert.equal(new Set([...first.nativeExperiments.rows,...last.nativeExperiments.rows].map(r=>r.experimentId)).size,24);
 const past=W.workspaceView(f.root,{asOf:at+12,experimentOffset:20});assert.equal(past.nativeExperiments.total,13);assert.equal(past.nativeExperiments.rows.length,0);
 assert.equal(W.exportResearch(last).nativeExperiments.asOf,asOf);assert.equal(last.nativeExperiments.report,null);assert.deepEqual(files(f.root),before);
});
test('workspace rejects malformed independent experiment offsets instead of silently serving another page',t=>{
 const f=fixture(t),W=require('../src/core/research-workspace');
 for(const experimentOffset of [-1,.5,2001,'20',true,NaN,Infinity])assert.throws(()=>W.workspaceView(f.root,{experimentOffset}),/查询/);
 assert.equal(fs.existsSync(f.root),false);
});
