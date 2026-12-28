'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
const {createFixture}=require(path.resolve('tests/helpers/v6-studio-fixture'));
(async()=>{
 const source=fs.readFileSync('server.js','utf8');
 const anchor='let _quantPicksCache = { ts: 0, data: null, busy: false };';
 assert.ok(source.includes(anchor));
 const serverSource=source.replace(anchor,anchor+"\nrunLearningOperation('force',async()=>{throw Error('isolated failure')}).catch(()=>{});");
 const f=await createFixture({count:2,serverSource});
 try{
  const editor=await f.request('/api/learn-status'),viewer=await f.request('/api/learn-status','GET',null,f.viewerToken);
  const op=editor.body.status.operation;
  assert.equal(op.state,'failed');assert.ok(op.finishedAt>0);assert.equal(viewer.body.status,undefined);
  const {learningDailyRows}=await import(path.resolve('public/nova/phoenix-business-readouts.mjs'));
  const value=learningDailyRows({learnStatus:editor.body}).find(r=>r[0].includes('学习完成时间'))[1];
  console.log(JSON.stringify({GET:'/api/learn-status',editor:editor.status,viewer:viewer.status,viewerOk:viewer.body.ok,viewerHasStatus:!!viewer.body.status,state:op.state,finishedAt:op.finishedAt,value}));
  assert.match(value,/处理失败.*学习完成时间未判定/);
  const check=spawnSync('python',[path.join(__dirname,'c23.py')],{input:JSON.stringify({base:'http://127.0.0.1:'+f.port,edit:f.token}),encoding:'utf8',timeout:90000});
  console.log(check.stdout,check.stderr);
  assert.equal(check.status,0);
 }finally{await f.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1});
