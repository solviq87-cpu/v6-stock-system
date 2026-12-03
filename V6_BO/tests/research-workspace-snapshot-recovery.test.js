'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const S=require('../src/core/research-workspace-store'),W=require('../src/core/research-workspace');
function setup(t){const base=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-snapshot-recovery-'));t.after(()=>fs.rmSync(base,{recursive:true,force:true}));const root=path.join(base,'workspace'),now=Date.now()-10000;S.appendEvent(root,'diagnostic',{asOf:now,status:'completed'},{requestId:'snapshot_original',now});return{root,now};}
function injectAppend(t,root,{maximum=1,onAppend}={}){
 const original=fs.readdirSync;let dirReads=0,appends=0,injecting=false;
 t.mock.method(fs,'readdirSync',function(dir,...args){
  if(String(dir)===root&&!injecting){dirReads++;if(dirReads%2===0&&appends<maximum){injecting=true;try{appends++;if(onAppend)onAppend(appends);else S.appendEvent(root,'diagnostic',{status:'newly-received'},{requestId:'snapshot_append_'+appends});}finally{injecting=false;}}}
  return original.call(this,dir,...args);
 });
 return{get dirReads(){return dirReads},get appends(){return appends}};
}
function countOpens(t,root){const original=fs.openSync;let opens=0;t.mock.method(fs,'openSync',function(file,...args){if(path.dirname(String(file))===root&&/^\d{6}\.json$/.test(path.basename(String(file))))opens++;return original.call(this,file,...args);});return()=>opens;}
test('a proven append-only names extension is fully reread once and succeeds without weakening validation',t=>{
 const {root,now}=setup(t),injected=injectAppend(t,root),r=S.readEventReceipt(root,{asOf:now+100});assert.equal(r.rows.length,1,'the original cutoff does not borrow a later receipt');
 assert.equal(r.records.length,2);assert.equal(r.readCost.attempts,2);assert.equal(injected.appends,1);assert.equal(injected.dirReads,4);
 assert.equal(r.readCost.completeBufferReads,3);assert.ok(r.readCost.completeBufferBytes>r.bytes);
});
test('at most two additional complete rereads are allowed and exhausted contention has a stable recoverable error',t=>{
 const {root}=setup(t),injected=injectAppend(t,root,{maximum:9});let error;
 try{S.readEventReceipt(root);}catch(e){error=e;}assert.ok(error);assert.equal(error.code,'WORKSPACE_SNAPSHOT_CHANGED');assert.equal(error.retryable,true);assert.equal(error.attempts,3);
 assert.equal(injected.appends,3);assert.equal(injected.dirReads,6);assert.equal(error.readCost.completeBufferReads,6);
});
test('stable reads remain one pass with exact committed-file open counts and physical bytes separate from I/O',t=>{
 const {root}=setup(t);S.appendEvent(root,'diagnostic',{}, {requestId:'snapshot_stable_second'});const opens=countOpens(t,root),r=S.readEventReceipt(root);
 assert.equal(opens(),2);assert.equal(r.readCost.attempts,1);assert.equal(r.readCost.completeBufferReads,2);assert.equal(r.readCost.completeBufferBytes,r.bytes);
 const view=W.workspaceView(root);assert.equal(view.storageReview.readCost.attempts,1);assert.equal(view.storageReview.readCost.completeBufferReads,2);
});
test('the default asOf is frozen before retry even when the real receipt clock advances',t=>{
 const {root}=setup(t),anchor=Date.now();let clock=anchor;t.mock.method(Date,'now',()=>clock);
 injectAppend(t,root,{onAppend:()=>{clock=anchor+100;S.appendEvent(root,'diagnostic',{asOf:anchor+50},{requestId:'snapshot_after_cutoff',now:anchor+50});}});
 const r=S.readEventReceipt(root);assert.equal(r.asOf,anchor);assert.equal(r.rows.length,1);assert.equal(r.records.length,2);assert.equal(r.readCost.attempts,2);
});
for(const defect of ['hash','permission','illegal-record','unknown-name'])test('known '+defect+' evidence is rejected immediately without a retry or repair',t=>{
 const {root}=setup(t),file=path.join(root,'000001.json');
 if(defect==='hash'){const e=JSON.parse(fs.readFileSync(file));e.data.status='mutated';fs.writeFileSync(file,JSON.stringify(e));}
 if(defect==='permission')fs.chmodSync(file,0o644);
 if(defect==='illegal-record'){const{hash,...e}=JSON.parse(fs.readFileSync(file));e.schemaVersion=99;fs.writeFileSync(file,JSON.stringify({...e,hash:S.digest(e)}));}
 if(defect==='unknown-name')fs.writeFileSync(path.join(root,'unexpected.json'),'{}',{mode:0o600});
 const original=fs.readdirSync;let reads=0;t.mock.method(fs,'readdirSync',function(dir,...args){if(String(dir)===root)reads++;return original.call(this,dir,...args);});
 assert.throws(()=>S.readEventReceipt(root),e=>e.code!=='WORKSPACE_SNAPSHOT_CHANGED');assert.equal(reads,1);assert.equal(fs.existsSync(file),true);
});
test('a removal cannot be retried into an apparently complete shorter history',t=>{
 const {root}=setup(t),injected=injectAppend(t,root,{onAppend:()=>fs.unlinkSync(path.join(root,'000001.json'))});
 assert.throws(()=>S.readEventReceipt(root),e=>e.code!=='WORKSPACE_SNAPSHOT_CHANGED');assert.equal(injected.dirReads,2);
});
test('an invalid new record is detected by the next complete verification and never skipped',t=>{
 const {root}=setup(t),injected=injectAppend(t,root,{onAppend:()=>fs.writeFileSync(path.join(root,'000002.json'),'{}',{mode:0o600})});
 assert.throws(()=>S.readEventReceipt(root),/完整性/);assert.equal(injected.appends,1);assert.equal(injected.dirReads,3);assert.equal(fs.readFileSync(path.join(root,'000002.json'),'utf8'),'{}');
});

test('two concurrent extensions can settle on the third complete verification',t=>{
 const{root,now}=setup(t),injected=injectAppend(t,root,{maximum:2}),r=S.readEventReceipt(root,{asOf:now+100});
 assert.equal(r.readCost.attempts,3);assert.equal(r.readCost.completeBufferReads,6);assert.equal(r.records.length,3);assert.equal(r.rows.length,1);assert.equal(injected.dirReads,6);
});
test('a changed directory identity is not reclassified as an append and is never retried',t=>{
 const{root}=setup(t),backup=root+'-old',originalRead=fs.readSync,originalList=fs.readdirSync;let changed=false,dirReads=0;
 t.mock.method(fs,'readdirSync',function(dir,...args){if(String(dir)===root)dirReads++;return originalList.call(this,dir,...args);});
 t.mock.method(fs,'readSync',function(...args){const n=originalRead.apply(this,args);if(n>0&&!changed){changed=true;fs.renameSync(root,backup);fs.mkdirSync(root,{mode:0o700});fs.copyFileSync(path.join(backup,'000001.json'),path.join(root,'000001.json'));fs.chmodSync(path.join(root,'000001.json'),0o600);}return n;});
 assert.throws(()=>S.readEventReceipt(root),e=>e.code!=='WORKSPACE_SNAPSHOT_CHANGED'&&/目录身份.*变化/.test(e.message));assert.equal(changed,true);assert.equal(dirReads,1);
});
test('a lookalike filesystem error code cannot opt arbitrary failures into retry',t=>{
 const{root}=setup(t),original=fs.readdirSync;let calls=0;t.mock.method(fs,'readdirSync',function(dir,...args){if(String(dir)===root){calls++;throw Object.assign(Error('injected filesystem failure'),{code:'WORKSPACE_SNAPSHOT_CHANGED',retryable:true});}return original.call(this,dir,...args);});
 assert.throws(()=>S.readEventReceipt(root),/injected filesystem failure/);assert.equal(calls,1);
});

const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function httpFixture(t){
 const app=await require('./helpers/v6-studio-fixture').createFixture({count:0});t.after(()=>app.close());const root=path.join(app.tmp,'data/research-workspace'),now=Date.now()-10000;
 S.appendEvent(root,'diagnostic',{asOf:now,status:'completed'},{requestId:'snapshot_http_original',now});
 const mode=path.join(app.tmp,'snapshot-test-mode'),held=path.join(app.tmp,'snapshot-test-held'),release=path.join(app.tmp,'snapshot-test-release');fs.writeFileSync(mode,'recover');
 fs.appendFileSync(path.join(app.tmp,'deny-external.cjs'),`\n{const{isMainThread,workerData}=require('node:worker_threads');if(!isMainThread&&workerData?.__v6ResearchWorkspaceJob&&workerData.action==='view'){const fs=require('node:fs'),path=require('node:path'),old=fs.readdirSync;let calls=0,count=0,nested=false;fs.readdirSync=function(dir,...args){if(String(dir)===workerData.root&&!nested){calls++;const mode=fs.readFileSync(${JSON.stringify(mode)},'utf8');if(calls%2===0&&mode!=='off'&&(mode==='exhaust'||count===0)){nested=true;try{count++;require(path.join(process.cwd(),'src/core/research-workspace-store')).appendEvent(dir,'diagnostic',{status:'synthetic-concurrent-receipt'},{requestId:'snapshot_http_append_'+process.threadId+'_'+count+'_'+workerData.now});if(mode==='hold'){fs.writeFileSync(${JSON.stringify(held)},'started');for(let i=0;i<300&&!fs.existsSync(${JSON.stringify(release)});i++)Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,10);}}finally{nested=false;}}}return old.call(this,dir,...args);};}}\n`);
 return{app,root,now,mode,held,release};
}
test('original HTTP maps only exhausted append contention to409 and old generic clients still reject !ok', {timeout:20000},async t=>{
 const {app,root,now,mode}=await httpFixture(t);const query='/api/research/workspace?limit=20&asOf='+now;
 let r=await app.request(query);assert.equal(r.status,200);assert.equal(r.body.ok,true);assert.equal(r.body.result.asOf,now);assert.equal(r.body.result.storageReview.readCost.attempts,2);
 fs.writeFileSync(mode,'exhaust');r=await app.request(query);assert.equal(r.status,409);assert.equal(r.body.ok,false);assert.equal(r.body.code,'WORKSPACE_SNAPSHOT_CHANGED');assert.equal(r.body.retryable,true);assert.equal(r.body.attempts,3);assert.equal(r.body.result,undefined);assert.equal(r.body.error,'研究资料正在更新，请稍后重新读取');
 const{readCardArchive}=await import('../public/nova/research-card-archive.mjs');await assert.rejects(()=>readCardArchive({api:async()=>r.body,signal:new AbortController().signal},''),/无法读取/);
 for(const token of ['',app.viewerToken]){const denied=await app.request(query,'GET',null,token);assert.ok(denied.status===403||denied.body.locked===true);assert.equal(denied.body.result,undefined);}
 fs.writeFileSync(mode,'off');const file=path.join(root,'000001.json'),before=fs.readFileSync(file,'utf8'),e=JSON.parse(before);e.data.status='damaged';fs.writeFileSync(file,JSON.stringify(e));r=await app.request(query);assert.equal(r.status,422);assert.equal(r.body.retryable,undefined);assert.equal(r.body.code,undefined);assert.equal(fs.readFileSync(file,'utf8'),JSON.stringify(e));
});
test('native device revocation during append recovery blocks the original delayed HTTP result', {timeout:20000},async t=>{
 const{app,now,mode,held,release}=await httpFixture(t);const login=(await app.request('/api/lock/unlock','POST',{password:app.password,role:'edit',fp:'snapshot-recovery-device'},'')).body;assert.equal(login.ok,true);fs.writeFileSync(mode,'hold');
 const pending=app.request('/api/research/workspace?limit=20&asOf='+now,'GET',null,login.token);
 let started=false;for(let i=0;i<200;i++){if(fs.existsSync(held)){started=true;break;}await pause(10);}assert.equal(started,true);
 const revoked=await app.request('/api/lock/revoke','POST',{id:crypto.createHash('sha256').update(login.deviceToken).digest('hex')});assert.equal(revoked.body.revoked,1);fs.writeFileSync(release,'release');
 const r=await pending;assert.equal(r.status,403);assert.equal(r.body.result,undefined);assert.equal(r.body.ok,false);assert.equal(r.body.error,'研究授权已失效，请重新登录');assert.equal(r.body.retryable,undefined);
});
