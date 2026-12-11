'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {runWorkspaceJob}=require('../src/server/research-workspace-job');
const {createResearchReadReply}=require('../src/server/research-read-reply');
test('a private path containing conflict never turns a native storage failure into a revision conflict',async t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'workspace-conflict-native-'));fs.chmodSync(root,0o700);
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const guard=path.join(root,'workspace.guard');fs.mkdirSync(guard,{mode:0o700});const inode=fs.statSync(guard).ino;
 const value=await runWorkspaceJob({action:'evolution-preferences',workspaceRoot:root,replica:false,
  input:{action:'preferences',requestId:'native_status_boundary_0001',expectedRevision:0,value:{}}},{authorize:()=>true});
 let status,body;createResearchReadReply({writeHead(code){status=code;},end(text){body=text;}},()=>true)(value.httpStatus,value);
 assert.equal(status,422);assert.equal(JSON.parse(body).error,'研究偏好读取或保存失败，原档案保留');
 assert.equal(body.includes(root),false);assert.equal(/EISDIR|syscall|errno/.test(body),false);
 assert.equal(fs.statSync(guard).ino,inode);assert.deepEqual(fs.readdirSync(root),['workspace.guard']);
});
