'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const base='https://api.zizizaizai.com/';
test('zzshare aliases share one supplier cooldown without blocking official background sources',async()=>{
 const g=createMarketRequestGovernor({minIntervalMs:0});
 assert.throws(()=>g.checkResponse(base+'v3/market/trade/days',429,{'Retry-After':'120'}),e=>e.code==='MARKET_RESTRICTED');
 let calls=0;
 await assert.rejects(g.run(base+'v3/market/kline/realtime',()=>{calls++;}),e=>e.provider==='zzshare');
 assert.equal(calls,0);assert.equal(g.state(base).provider,'zzshare');
 assert.equal(await g.run('https://api.worldbank.org/v2/',()=>42),42);
});
test('a lookalike or subdomain cannot assume the registered supplier identity',()=>{
 const g=createMarketRequestGovernor();
 for(const url of ['https://api.zizizaizai.com.evil.example/','https://unreviewed.api.zizizaizai.com/'])assert.equal(g.state(url).provider,'other');
});
test('zzshare cooldown persists and survives governor recreation',async()=>{
 const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-zzshare-'));fs.chmodSync(dir,0o700);
 try{
  const opts={stateFile:path.join(dir,'cooldown.json')},g=createMarketRequestGovernor(opts);
  assert.throws(()=>g.checkResponse(base,403));
  const restored=createMarketRequestGovernor(opts);
  await assert.rejects(restored.run(base,()=>true),e=>e.code==='MARKET_RESTRICTED'&&e.provider==='zzshare');
  assert.equal(restored.state('https://api.worldbank.org/').stateUnavailable,false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
