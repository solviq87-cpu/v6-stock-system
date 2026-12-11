'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {deepResearchHttp}=require('../src/server/deep-research-http');
const {decisionFeedbackHttp}=require('../src/server/decision-feedback-http');
const {feedbackFixture}=require('./helpers/intelligence-feedback-fixture');
const hash=x=>crypto.createHash('sha256').update(x).digest('hex');
function root(t){const value=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-adjacent-errors-'));fs.chmodSync(value,0o700);
 t.after(()=>fs.rmSync(value,{recursive:true,force:true}));return value;
}
function definitions(relative,boundary,tail){
 const file=path.join(__dirname,relative),source=fs.readFileSync(file,'utf8'),end=source.indexOf(boundary);
 assert.ok(end>0,'original legal fixture definitions');const holder={exports:{}};
 new Function('module','exports','require','__filename','__dirname',source.slice(0,end)+'\n'+tail)(
  holder,holder.exports,createRequire(file),file,path.dirname(file));return holder.exports;
}
const eventInput=()=>definitions('deep-research-workspace.test.js',"\ntest('same declaration keeps",'module.exports={input};').input();
const freezeFixture=()=>definitions('deep-decision-research.test.js',"\ntest('73 does not invent",'module.exports={freezeInput,now};');
async function deepReply(dir,input,suffix,{authenticate=()=>true}={}){
 const out={};await deepResearchHttp({method:'POST',headers:{host:'localhost'}},
  {writeHead(status){out.status=status;},end(raw){out.raw=raw;out.body=JSON.parse(raw);}},
  {url:new URL('http://localhost/api/research/deep/'+suffix),body:JSON.stringify(input),authenticate,isReplica:()=>false,
   root:dir,readSnapshot:async()=>({}),job:runWorkspaceJob,clock:Date.now});return out;
}
async function feedback(t){
 const x=await feedbackFixture(),dir=root(t),historyRoot=path.join(dir,'center-history');
 x.state.marketHistory=x.calendar.days.slice(0,-1).map((date,index)=>({date,nextTradingDay:x.calendar.days[index+1],
  calendarKnownAt:x.calendar.knownAt,knownAt:x.calendar.knownAt,calendarSource:x.calendar.source,source:x.calendar.source}));
 const state=structuredClone(x.state);delete state.catalog;delete state.dictionaryVersion;
 const file=path.join(dir,'research.json');fs.writeFileSync(file,JSON.stringify({digest:hash(JSON.stringify(state)),state}),{mode:0o600});
 const read=await runWorkspaceJob({action:'intelligence-research',root:dir,historyRoot,book:'main',replica:false,day:x.day,now:x.now,quotes:[]});
 assert.equal(read.ok,true);assert.equal(read.result.feedback.validationBridge.ready,true);
 const input={day:x.day,revision:read.result.feedback.archiveRevision,proposalFingerprint:read.result.feedback.proposalFingerprint};
 return {...x,dir,historyRoot,file,input};
}
async function feedbackReply(x,input=x.input,{authenticate=()=>true}={}){
 const out={};await decisionFeedbackHttp({method:'POST',headers:{host:'localhost'}},
  {writeHead(status){out.status=status;},end(raw){out.raw=raw;out.body=JSON.parse(raw);}},
  {url:new URL('http://localhost/api/decision-center/feedback'),body:JSON.stringify(input),authenticate,isReplica:()=>false,
   isOpenDay:day=>x.calendar.days.includes(day),root:x.dir,historyRoot:x.historyRoot,job:runWorkspaceJob,clock:()=>x.now});return out;
}
function privateFailure(out,dir,message){
 // Baseline failures must not print a private native message or absolute path.
 assert.equal(out.raw.includes(dir),false);assert.equal(/\b(?:EISDIR|ELOOP|syscall|errno)\b/.test(out.raw),false);
 assert.equal(out.status,422);assert.equal(out.body.ok,false);assert.equal(out.body.error,message);
}
function frozen(t){
 const source=freezeFixture(),dir=root(t),original=source.freezeInput();
 require('../src/core/deep-decision-research').freezeDecisionAlternatives(dir,original,
  {requestId:'freeze_request_001',expectedRevision:0,now:source.now});
 return {dir,event:path.join(dir,'000001.json'),input:{requestId:'freeze_request_001',revision:0,
  horizonDays:original.horizonDays,selectedId:original.selectedId,alternatives:original.alternatives}};
}
test('actual deep import native guard failure remains private and preserves the damaged boundary',async t=>{
 const dir=root(t),guard=path.join(dir,'workspace.guard');fs.mkdirSync(guard,{mode:0o700});const ino=fs.lstatSync(guard).ino;
 privateFailure(await deepReply(dir,eventInput(),'evidence'),dir,'深度研究资料读取或保存失败，原档案保留');
 assert.equal(fs.lstatSync(guard).ino,ino);assert.deepEqual(fs.readdirSync(dir),['workspace.guard']);
});
test('actual frozen original-intent retry does not expose a native guard error or rewrite its event',async t=>{
 const x=frozen(t),before=hash(fs.readFileSync(x.event)),guard=path.join(x.dir,'workspace.guard');
 fs.unlinkSync(guard);fs.mkdirSync(guard,{mode:0o700});const ino=fs.lstatSync(guard).ino;
 privateFailure(await deepReply(x.dir,x.input,'alternatives'),x.dir,'深度研究资料读取或保存失败，原档案保留');
 assert.equal(hash(fs.readFileSync(x.event)),before);assert.equal(fs.lstatSync(guard).ino,ino);
});
test('an actual ready feedback proposal never exposes the refused private archive path',async t=>{
 const x=await feedback(t),before=hash(fs.readFileSync(x.file)),copy=path.join(x.dir,'retained-original.json');
 fs.renameSync(x.file,copy);fs.symlinkSync(copy,x.file);
 privateFailure(await feedbackReply(x),x.dir,'中心提案证据读取或保存失败，原档案保留');
 assert.equal(hash(fs.readFileSync(copy)),before);assert.equal(fs.lstatSync(x.file).isSymbolicLink(),true);
});
test('deep success, original validation, revision conflicts and authorization keep their original contract',async t=>{
 const dir=root(t),input=eventInput(),saved=await deepReply(dir,input,'evidence');assert.equal(saved.status,200);assert.equal(saved.body.ok,true);
 const before=hash(fs.readFileSync(path.join(dir,'000001.json')));
 const conflict=await deepReply(dir,{...input,requestId:'another_import_0002'},'evidence');
 assert.equal(conflict.status,409);assert.equal(conflict.body.error,'研究设置版本冲突，请重新读取');
 const invalid=await deepReply(dir,{...input,type:'unsupported',requestId:'invalid_import_0003',revision:1},'evidence');
 // Keep the existing catch's version-word classification for this literal.
 assert.equal(invalid.status,409);assert.equal(invalid.body.error,'请选择支持的证据类型、1至100条记录及当前档案版本');
 const invalidRecord=await deepReply(dir,{...input,records:[{}],requestId:'invalid_import_0004',revision:1},'evidence');
 assert.equal(invalidRecord.status,422);assert.equal(invalidRecord.body.error,'每条证据需要稳定ID');
 assert.equal((await deepReply(dir,input,'evidence',{authenticate:()=>false})).status,403);
 assert.equal(hash(fs.readFileSync(path.join(dir,'000001.json'))),before);
 const x=frozen(t),retry=await deepReply(x.dir,x.input,'alternatives');
 assert.equal(retry.status,200);assert.equal(retry.body.ok,true);assert.equal(retry.body.result.reused,true);
});
test('feedback application conflict, denied editor and successful original proposal remain unchanged',async t=>{
 const x=await feedback(t),before=JSON.parse(fs.readFileSync(x.file)).state;
 const conflict=await feedbackReply(x,{...x.input,revision:x.input.revision+1});
 assert.equal(conflict.status,409);assert.equal(conflict.body.error,'另一台设备已更改档案，请重新读取后再提交');
 assert.equal((await feedbackReply(x,x.input,{authenticate:()=>false})).status,403);
 const saved=await feedbackReply(x);assert.equal(saved.status,200);assert.equal(saved.body.result.status,'待人工审批');
 assert.equal(saved.body.result.proposalFingerprint,x.input.proposalFingerprint);
 const after=JSON.parse(fs.readFileSync(x.file)).state;
 for(const key of ['versions','trades','plans'])assert.equal(hash(JSON.stringify(after[key])),hash(JSON.stringify(before[key])));
});
