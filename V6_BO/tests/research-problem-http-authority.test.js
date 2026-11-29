'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {revokeNoticeAuthority}=require('../src/research/shortline-notice-scheduler');
const {createFixture}=require('./helpers/v6-studio-fixture');

test('forecast and research problem workers intrinsically reject absent authority without an optional guard flag',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'problem-worker-authority-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 for(const action of ['forecast','research-problem']){
  const root=path.join(dir,action);
  for(const authorize of [undefined,()=>false,()=>1,()=>{throw Error('denied');}]){
   const r=await runWorkspaceJob({action,root,input:{}},{authorize});
   assert.equal(r.ok,false);assert.equal(r.httpStatus,403);
   assert.equal(fs.existsSync(root),false);
  }
 }
});
test('queued research intake cannot regain authority after a primary-replica-primary transition',async t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'problem-worker-epoch-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const root=path.join(dir,'workspace');
 const pending=runWorkspaceJob({action:'research-problem',root,input:{}},{authorize:()=>true});
 revokeNoticeAuthority();
 const r=await pending;
 assert.equal(r.httpStatus,403);assert.equal(r.ok,false);assert.equal(fs.existsSync(root),false);
});
test('the native research HTTP route keeps problem registration private, bounded and separate from settings', {timeout:30000},async t=>{
 const server=await createFixture({count:1});t.after(()=>server.close());
 const url='/api/research/workspace',body={action:'register-research-problem',requestId:'http_problem_001',
  expectedRevision:0,evidence:[],hypothesis:'合成合同测试，不是已确认策略错误',validUntil:Date.now()+86400000};
 const anonymous=await server.request(url,'POST',body,'');
 assert.equal(anonymous.status,200);assert.equal(anonymous.body.locked,true);
 assert.equal(anonymous.body.needPassword,true);assert.equal(anonymous.body.result,undefined);
 const viewer=await server.request(url,'POST',body,server.viewerToken);
 assert.equal(viewer.status,403);assert.equal(viewer.body.ok,false);assert.equal(viewer.body.result,undefined);
 for(const extra of [{price:10},{weights:{factor:1}},{confirmedError:true},{accountId:'pool'}]){
  const r=await server.request(url,'POST',{...body,...extra});
  assert.equal(r.status,422);assert.equal(r.body.error,'未知研究问题字段');
 }
 const rejected=await server.request(url,'POST',body);
 assert.equal(rejected.status,422);assert.equal(rejected.body.ok,false);
 assert.notEqual(rejected.body.error,'设置无效或版本冲突，请重新读取后再保存');
 assert.equal(rejected.raw.includes(server.tmp),false,'private paths cannot leak from failed validation');
 assert.equal(fs.existsSync(path.join(server.tmp,'data','research-workspace')),false,'rejected intake cannot create history');
 const readonly=await server.request(url);
 assert.equal(readonly.status,200);assert.equal(readonly.body.ok,true);
 assert.equal(readonly.body.result.canTrade,false);assert.match(readonly.headers['cache-control'],/no-store/);
});
