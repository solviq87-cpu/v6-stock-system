'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {createResearchReadReply}=require('../src/server/research-read-reply');
const store=require('../src/core/research-workspace-store');
function storage(t){
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-private-error-'));fs.chmodSync(root,0o700);
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return root;
}
const command=(root,requestId,value={},expectedRevision=0)=>({action:'evolution-preferences',workspaceRoot:root,replica:false,
 input:{action:'preferences',requestId,expectedRevision,value}});
async function reply(payload,authorize=()=>true){
 const result=await runWorkspaceJob(payload,{authorize}),out={};
 const res={writeHead(status,headers){out.status=status;out.headers=headers;},end(body){out.body=JSON.parse(body);}};
 const {httpStatus=200,...value}=result;
 createResearchReadReply(res,()=>true)(httpStatus,value);
 return out;
}
test('actual preference worker and private HTTP reply do not expose native guard errors or private paths',async t=>{
 const root=storage(t),guard=path.join(root,'workspace.guard');fs.mkdirSync(guard,{mode:0o700});
 const before=fs.lstatSync(guard),out=await reply(command(root,'private_boundary_0001'));
 assert.equal(out.status,422);assert.equal(out.body.ok,false);
 const encoded=JSON.stringify(out.body),leakedRoot=encoded.includes(root),nativeErrorReturned=/EISDIR|syscall|errno/.test(encoded);
 t.diagnostic(JSON.stringify({status:out.status,leakedRoot,nativeErrorReturned}));
 assert.equal(leakedRoot,false);assert.equal(nativeErrorReturned,false);
 assert.equal(out.body.error,'研究偏好读取或保存失败，原档案保留');
 assert.match(out.headers['Cache-Control'],/private.*no-store/);
 assert.equal(fs.lstatSync(guard).ino,before.ino);assert.deepEqual(fs.readdirSync(root),['workspace.guard']);
});
test('preference validation keeps original actionable messages and HTTP status',async t=>{
 const root=storage(t);
 const invalidField=await reply(command(root,'private_invalid_field_0001',{unknownField:true}));
 assert.equal(invalidField.status,422);assert.equal(invalidField.body.error,'个性化字段无效');
 const input=command(root,'private_invalid_revision_0001');delete input.input.expectedRevision;
 const invalidRevision=await reply(input);
 assert.equal(invalidRevision.status,422);assert.equal(invalidRevision.body.error,'保存工作台需要预期版本');
 assert.deepEqual(fs.readdirSync(root),[]);
});
test('preference success, original revision conflict and revoked authorization preserve the archive contract',async t=>{
 const root=storage(t),payload=command(root,'private_valid_preferences_0001',{selectedCode:'600001'});
 const saved=await reply(payload);assert.equal(saved.status,200);assert.equal(saved.body.ok,true);assert.equal(saved.body.result.revision,1);
 const before=store.readEvents(root),raw=fs.readFileSync(path.join(root,'000001.json'));
 const conflict=await reply(command(root,'private_conflict_preferences_0001',{selectedCode:'600002'}));
 assert.equal(conflict.status,409);assert.equal(conflict.body.error,'研究设置版本冲突，请重新读取');
 const revoked=await reply(command(root,'private_revoked_preferences_0001',{},1),()=>false);
 assert.equal(revoked.status,403);assert.equal(revoked.body.ok,false);
 assert.deepEqual(store.readEvents(root),before);assert.deepEqual(fs.readFileSync(path.join(root,'000001.json')),raw);
});
