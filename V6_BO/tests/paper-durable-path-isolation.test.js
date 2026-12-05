'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createDurablePaperOrderService}=require('../src/core/paper-durable-order-service');
const command={id:'isolated-submit',action:'submit',args:{id:'isolated-order',side:'BUY',code:'600000',quantity:100,limitPrice:10,tradingDay:'2026-11-05'}};
function fixture(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-paper-path-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));const owned=path.join(root,'owned'),outside=path.join(root,'outside');fs.mkdirSync(owned,{mode:0o700});fs.mkdirSync(outside,{mode:0o700});return {root,owned,outside,file:path.join(owned,'orders.json')};}
const create=file=>createDurablePaperOrderService({file,initialCash:100000});
test('an ancestor symlink cannot redirect a research ledger into another directory',t=>{
 const f=fixture(t),link=path.join(f.root,'alias');fs.symlinkSync(f.outside,link,'dir');
 assert.throws(()=>create(path.join(link,'orders.json')),/符号链接/);assert.deepEqual(fs.readdirSync(f.outside),[]);
});
for(const operation of ['read','execute'])test('directory retargeting after construction is rejected before '+operation,t=>{
 const f=fixture(t),service=create(f.file);fs.renameSync(f.owned,f.owned+'-old');fs.symlinkSync(f.outside,f.owned,'dir');
 assert.throws(()=>operation==='read'?service.read():service.execute(command),/符号链接/);
 assert.deepEqual(fs.readdirSync(f.outside),[],'no target ledger, guard or temporary file may be created');
});
test('public and non-private parent directories cannot hold experiment accounts',t=>{
 const f=fixture(t),publicDir=path.join(f.root,'public');fs.mkdirSync(publicDir,{mode:0o700});
 assert.throws(()=>create(path.join(publicDir,'orders.json')),/公开/);
 fs.chmodSync(f.owned,0o755);assert.throws(()=>create(f.file),/0700/);assert.deepEqual(fs.readdirSync(f.owned),[]);
});
test('private nested storage is lazy and preserves normal durable replay',t=>{
 const f=fixture(t),parent=path.join(f.owned,'experiment','account'),file=path.join(parent,'orders.json'),service=create(file);
 assert.equal(fs.existsSync(parent),false);service.execute(command);
 assert.equal(fs.statSync(parent).mode&0o777,0o700);assert.equal(fs.statSync(file).mode&0o777,0o600);
 assert.deepEqual(create(file).read(),service.read());assert.equal(service.read().brokerConnected,false);
});
