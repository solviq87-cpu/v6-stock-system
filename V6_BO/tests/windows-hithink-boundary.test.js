'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {createHash}=require('node:crypto');
const {childEnvironment,verifyBundle}=require('../deploy/windows-host/host-runtime');

test('WSL normal and smoke children do not inherit the shell provider grant or credential',()=>{
 const shell={
  HITHINK_FINANCE_API_KEY:'fixture',HITHINK_FINANCE_ENABLED:'1',
  FAYO_HITHINK_BUDGET_FILE:'/tmp/grant.json',FAYO_HITHINK_CODES:'000001',
  XDG_CONFIG_HOME:'/tmp/fixture'
 };
 for(const smoke of [true,false]){
  const env=childEnvironment(shell,8787,smoke);
  for(const key of Object.keys(shell))assert.equal(Object.hasOwn(env,key),false);
  assert.equal(env.QD_PUSH_FORCE,'0');
  assert.equal(env.V6_ENABLE_OFFLINE_ORDER_API,'0');
 }
});

test('WSL rejects packaged provider credentials even when their manifest hashes match',t=>{
 const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-host-private-'));
 t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
 const files=[];
 function add(name){
  const target=path.join(root,'payload',name);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  const value='offline-fixture';
  fs.writeFileSync(target,value);
  files.push({path:name,sha256:createHash('sha256').update(value).digest('hex')});
  fs.writeFileSync(path.join(root,'manifest.json'),JSON.stringify({schemaVersion:1,sourceSha:'1'.repeat(40),files}));
 }
 add('server.js');
 add('scripts/configure-hithink-key.py');
 assert.equal(verifyBundle(root).manifest.files.length,2);
 for(const name of ['config/hithink-finance/credentials.env','public/CREDENTIALS.ENV','src/credentials.env.bak']){
  add(name);
  assert.throws(()=>verifyBundle(root),{code:'invalid-manifest'});
  files.pop();
  fs.unlinkSync(path.join(root,'payload',name));
 }
});
