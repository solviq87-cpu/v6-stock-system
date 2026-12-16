'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module'),realRequire=createRequire(require.resolve('../server.js'));
const S=require('../src/core/research-workspace-store'),M=require('../src/core/manual-decision-loop');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
function setup(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-manual-authority-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'manual'),workspaceRoot=path.join(dir,'workspace'),shortlineRoot=path.join(dir,'shortline');
 const now=Date.parse('2026-08-17T08:00:00+08:00');
 const source=S.appendEvent(workspaceRoot,'analysis',{symbol:'600001',name:'合成授权研究',tradeDate:'2026-08-14',asOf:now-86400000,
  systems:[{id:'fixture',label:'合成条件',verdict:'pass'}],regime:'up'},{requestId:'manual_authority_source',now:now-86400000});
 const input={action:'freeze',runId:source.hash,shares:100,limitPrice:'10.00',requestId:'manual_authority_freeze',expectedRevision:0};
 return {root,workspaceRoot,shortlineRoot,input,options:{workspaceRoot,now},payload:{action:'manual-loop',root,input,options:{workspaceRoot,now}}};
}
const denied=error=>error.code==='WORKSPACE_AUTHORIZATION'&&error.httpStatus===403;
for(const mode of ['false','nonboolean','throws'])test('manual source refuses '+mode+' permission before creating an archive',t=>{
 const x=setup(t),beforeCommit=()=>{if(mode==='throws')throw Error('private auth detail');return mode==='false'?false:1;};
 assert.throws(()=>M.execute(x.root,x.input,{...x.options,beforeCommit}),denied);assert.equal(fs.existsSync(x.root),false);
});
test('manual source rechecks before idempotent replay and preserves the previously authorized record',t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);const before=S.readEvents(x.root);
 assert.throws(()=>M.execute(x.root,x.input,{...x.options,beforeCommit:()=>false}),denied);assert.deepEqual(S.readEvents(x.root),before);
});
test('manual source refuses revocation during staged sync and removes unpublished staging files',t=>{
 const x=setup(t),sync=fs.fsyncSync;let allowed=true;
 t.mock.method(fs,'fsyncSync',function(fd){const result=sync.call(this,fd);allowed=false;return result;});
 assert.throws(()=>M.execute(x.root,x.input,{...x.options,beforeCommit:()=>allowed}),denied);
 assert.deepEqual(S.readEvents(x.root),[]);assert.ok(!fs.readdirSync(x.root).some(n=>n.startsWith('.stage-')));
});
test('manual source normal explicit authorization preserves exact ledger and replay semantics',t=>{
 const x=setup(t);let checks=0;const options={...x.options,beforeCommit:()=>{checks++;return true;}};
 const saved=M.execute(x.root,x.input,options),replay=M.execute(x.root,x.input,options);
 assert.equal(saved.revision,1);assert.equal(replay.reused,true);assert.equal(saved.recordId,replay.recordId);assert.ok(checks>=4);
 assert.equal(saved.accountWrites,false);assert.equal(S.readEvents(x.root).length,1);
});
for(const mode of ['missing','false','nonboolean','throws'])test('real manual worker intrinsically guards '+mode+' authorization without a caller flag',async t=>{
 const x=setup(t),options=mode==='missing'?undefined:{authorize:()=>{if(mode==='throws')throw Error('private');return mode==='false'?false:1;}};
 const result=await runWorkspaceJob(x.payload,options);assert.equal(result.httpStatus,403,JSON.stringify(result));assert.equal(fs.existsSync(x.root),false);
});
for(const change of ['revocation','role-ABA'])test('real manual worker fresh commit checkpoint blocks '+change,async t=>{
 const x=setup(t);let checks=0;
 const result=await runWorkspaceJob(x.payload,{authorize:()=>{if(++checks===2){if(change==='role-ABA')revokeNoticeAuthority();return change==='role-ABA';}return true;}});
 assert.equal(result.httpStatus,403,JSON.stringify(result));assert.equal(S.readEvents(x.root).length,0);assert.ok(checks>=2);
});
test('real authorized manual worker retains source and idempotence with the existing permit',async t=>{
 const x=setup(t);let checks=0;const result=await runWorkspaceJob(x.payload,{authorize:()=>{checks++;return true;}});
 assert.equal(result.ok,true,JSON.stringify(result));assert.ok(checks>=4);
 const replay=await runWorkspaceJob(x.payload,{authorize:()=>true});assert.equal(replay.result.reused,true);assert.equal(S.readEvents(x.root).length,1);
});
test('manual read worker remains read-only without a write permit',async t=>{
 const x=setup(t),result=await runWorkspaceJob({...x.payload,input:undefined});assert.equal(result.ok,true);assert.equal(result.result.revision,0);assert.equal(fs.existsSync(x.root),false);
});
test('manual projection refuses revoked permission before creating its derived archive',async t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);const before=S.readEvents(x.root);
 const {syncManualLedger}=await import('../src/research/shortline/store.mjs');
 await assert.rejects(syncManualLedger(x.shortlineRoot,x.root,undefined,{beforeCommit:()=>false}),denied);
 assert.equal(fs.existsSync(x.shortlineRoot),false);assert.deepEqual(S.readEvents(x.root),before);
});
test('manual projection rechecks after async imports and at publication, retaining its source',async t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);const before=S.readEvents(x.root);
 const {syncManualLedger}=await import('../src/research/shortline/store.mjs');let checks=0;
 await assert.rejects(syncManualLedger(x.shortlineRoot,x.root,undefined,{beforeCommit:()=>++checks===1}),denied);
 assert.equal(fs.existsSync(x.shortlineRoot),false);assert.deepEqual(S.readEvents(x.root),before);
});
test('manual projection revocation during staging cannot replace the derived archive',async t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);const before=S.readEvents(x.root);
 const {syncManualLedger}=await import('../src/research/shortline/store.mjs');let allowed=true;const sync=fs.fsyncSync;
 t.mock.method(fs,'fsyncSync',function(fd){const result=sync.call(this,fd);allowed=false;return result;});
 await assert.rejects(syncManualLedger(x.shortlineRoot,x.root,undefined,{beforeCommit:()=>allowed}),denied);
 assert.equal(fs.existsSync(path.join(x.shortlineRoot,'research.json')),false);assert.deepEqual(S.readEvents(x.root),before);
 assert.ok(!fs.readdirSync(x.shortlineRoot).some(n=>n.endsWith('.tmp')));
});
test('revocation after the real authorized source commit preserves it and defers only its projection',async t=>{
 const x=setup(t);let checks=0;
 const result=await runWorkspaceJob({...x.payload,shortlineRoot:x.shortlineRoot},{authorize:()=>++checks<=5});
 assert.equal(result.ok,true,JSON.stringify(result));assert.equal(result.shortlineSync,'待后台重试');assert.equal(S.readEvents(x.root).length,1);
 assert.equal(fs.existsSync(x.shortlineRoot),false);
});
test('original manual HTTP route forwards live header editor and primary checks to its write worker',async()=>{
 const server=fs.readFileSync(require.resolve('../server.js'),'utf8'),anchor="  if(p==='/api/research/manual-loop'){",a=server.indexOf(anchor),b=server.indexOf("  if(p==='/api/research/workspace'){",a);
 assert.ok(a>=0&&b>a);let received;const state={editor:true,primary:true};
 const context={p:'/api/research/manual-loop',req:{method:'POST',headers:{}},res:{writeHead(){},end(){}},u:new URL('http://localhost/api/research/manual-loop'),body:'{}',Buffer,process:{env:{}},
  sessionHeaderToken:()=> 'native-header-editor',clientIp:()=> '192.0.2.7',roleOf:token=>token==='native-header-editor'&&state.editor?'edit':null,isReplica:()=>!state.primary,
  HD:{raw:{}},manualResearchLedgerDir:()=>'/private-manual',shortlineResearchDir:()=>'/private-shortline',stockObservationOptions:()=>({workspaceRoot:'/private-workspace'}),
  require:id=>id==='./src/server/research-workspace-job'?{runWorkspaceJob:(payload,options)=>{received=options;return Promise.resolve({ok:true});}}:realRequire(id)};
 await vm.runInNewContext('(async()=>{'+server.slice(a,b)+'})()',context);
 assert.equal(typeof received?.authorize,'function');assert.equal(received.authorize(),true);
 state.editor=false;assert.equal(received.authorize(),false);state.editor=true;state.primary=false;assert.equal(received.authorize(),false);
});

test('background manual projection worker requires fresh primary authority',async t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);const original=S.readEvents(x.root);
 const payload={action:'shortline-manual-ledger',root:x.root,shortlineRoot:x.shortlineRoot};
 const missing=await runWorkspaceJob(payload);
 assert.equal(missing.httpStatus,403);assert.equal(fs.existsSync(x.shortlineRoot),false);
 let checkpoints=0;
 const revoked=await runWorkspaceJob(payload,{authorize:()=>++checkpoints===1});
 assert.equal(revoked.httpStatus,403);assert.equal(fs.existsSync(path.join(x.shortlineRoot,'research.json')),false);
 assert.deepEqual(S.readEvents(x.root),original);
 const retry=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(retry.ok,true,JSON.stringify(retry));
 const file=path.join(x.shortlineRoot,'research.json'),saved=fs.readFileSync(file);
 const replay=await runWorkspaceJob(payload,{authorize:()=>true});assert.equal(replay.ok,true);
 assert.deepEqual(fs.readFileSync(file),saved);assert.deepEqual(S.readEvents(x.root),original);
});
test('background projection cannot publish a staged file after primary epoch changes',async t=>{
 const x=setup(t);M.execute(x.root,x.input,x.options);let staged=false;
 const result=await runWorkspaceJob({action:'shortline-manual-ledger',root:x.root,shortlineRoot:x.shortlineRoot},{authorize:()=>{
  if(fs.existsSync(x.shortlineRoot)&&fs.readdirSync(x.shortlineRoot).some(n=>n.startsWith('.research.json.')&&n.endsWith('.tmp'))){staged=true;revokeNoticeAuthority();}
  return true;
 }});
 assert.equal(staged,true);assert.equal(result.httpStatus,403);
 assert.equal(fs.existsSync(path.join(x.shortlineRoot,'research.json')),false);
 assert.ok(!fs.readdirSync(x.shortlineRoot).some(n=>n.endsWith('.tmp')));
});
test('background projection scheduler forwards a current primary callback',async()=>{
 const text=fs.readFileSync(require.resolve('../server.js'),'utf8'),a=text.indexOf('function manualResearchProjection(){'),b=text.indexOf('const previousResearchDay=',a);
 assert.ok(a>=0&&b>a);let options,primary=true;
 const tick=vm.runInNewContext(text.slice(a,b)+';manualResearchProjection()',{
  fs:{statSync:()=>({ino:1,mtimeMs:1,size:1})},path,Date,process:{env:{}},researchPrimary:()=>primary,
  manualResearchLedgerDir:()=>'/fixture/manual',shortlineResearchDir:()=>'/fixture/shortline',__dirname:'/fixture',
  require:()=>({runWorkspaceJob:async(p,o)=>{options=o;return {ok:true}}})});
 await tick();assert.equal(typeof options?.authorize,'function');assert.equal(options.authorize(),true);
 primary=false;assert.equal(options.authorize(),false);
});
