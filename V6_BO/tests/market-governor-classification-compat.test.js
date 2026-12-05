'use strict';
// Synthetic private cooldown files and callback counters only. No network.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createMarketRequestGovernor}=require('../src/core/market-request-governor');
const {collectionIssue,adapterIssues}=require('../src/research/market-collection-issue');
const zz='https://api.zizizaizai.com/v3/market/trade/days';
function fixture(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-family-upgrade-'));fs.chmodSync(dir,0o700);t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return path.join(dir,'cooldown.json');}
test('legacy unattributed other cooldown is not bypassed by reclassifying zzshare',async t=>{
 const stateFile=fixture(t),until=121000;let clock=1000,calls=0;
 fs.writeFileSync(stateFile,JSON.stringify({schemaVersion:1,providers:{other:{blockedUntil:until,status:429}}}),{mode:0o600});
 const original=fs.readFileSync(stateFile),options={stateFile,minIntervalMs:0,now:()=>clock};
 const g=createMarketRequestGovernor(options);
 assert.equal(await g.run('https://qt.gtimg.cn/q=sh600000',()=>42),42,'unchanged canonical suppliers must remain available');
 for(const reader of [g,createMarketRequestGovernor(options)]){
  await assert.rejects(reader.run(zz,()=>{calls++;}),e=>e.code==='MARKET_RESTRICTED'&&e.provider==='zzshare'&&e.resumeAt===until&&e.restrictionOrigin==='legacy-other-unattributed'&&e.inheritedFrom==='other');
  assert.equal(reader.state(zz).responses429,0,'inherited uncertainty cannot fabricate a zzshare response');
  const inherited=Object.assign(Error('synthetic inherited hold'),{code:'MARKET_RESTRICTED',status:429,restrictionOrigin:'legacy-other-unattributed'});
  assert.equal(collectionIssue(inherited),'legacy-cooldown-unattributed');
  assert.equal(adapterIssues.has('legacy-cooldown-unattributed'),true);
  assert.equal(collectionIssue(Object.assign(Error('actual response'),{code:'MARKET_RESTRICTED',status:403,restrictionOrigin:'provider-response'})),'access-denied');
  assert.deepEqual(fs.readFileSync(stateFile),original,'read-only upgrade checks preserve original evidence');
 }
 assert.equal(calls,0);clock=until;
 await g.run(zz,()=>{calls++;});assert.equal(calls,1);
});
test('persisting a newer other response cannot erase or extend the old unattributed deadline',async t=>{
 const stateFile=fixture(t);let clock=1000;
 fs.writeFileSync(stateFile,JSON.stringify({schemaVersion:1,providers:{other:{blockedUntil:121000,status:429}}}),{mode:0o600});
 const options={stateFile,minIntervalMs:0,now:()=>clock},g=createMarketRequestGovernor(options);
 assert.throws(()=>g.checkResponse('https://api.worldbank.org/v2/',429,{'Retry-After':'600'}));
 const stored=JSON.parse(fs.readFileSync(stateFile));
 assert.equal(stored.schemaVersion,2);assert.deepEqual(stored.legacyOther,{blockedUntil:121000,status:429});
 assert.equal(stored.providers.other.blockedUntil,601000);assert.equal(stored.providers.zzshare,undefined);
 const restarted=createMarketRequestGovernor(options);
 await assert.rejects(restarted.run(zz,()=>assert.fail('must retain legacy hold')),e=>e.resumeAt===121000);
 clock=121000;assert.equal(await restarted.run(zz,()=>42),42);
 await assert.rejects(restarted.run('https://api.worldbank.org/v2/',()=>assert.fail('new other cooldown remains active')),e=>e.resumeAt===601000);
 assert.equal(restarted.state(zz).responses429,0);
});
test('malformed V2 migration metadata never dispatches or rewrites original bytes',async t=>{
 for(const legacyOther of [false,[],{}, {blockedUntil:0,status:429},{blockedUntil:121000,status:200},{blockedUntil:121000,status:429,token:'fixture-private-value'}]){
  const stateFile=fixture(t),original=JSON.stringify({schemaVersion:2,providers:{},legacyOther});fs.writeFileSync(stateFile,original,{mode:0o600});
  const g=createMarketRequestGovernor({stateFile,minIntervalMs:0,now:()=>1000});let calls=0;
  await assert.rejects(g.run(zz,()=>{calls++;}),e=>e.code==='MARKET_RESTRICTED'&&e.stateUnavailable===true);
  assert.equal(calls,0);assert.equal(fs.readFileSync(stateFile,'utf8'),original);
 }
});
test('a late legacy cooldown rejects only affected queued aliases, retaining canonical work',async t=>{
 const stateFile=fixture(t),g=createMarketRequestGovernor({stateFile,minIntervalMs:0,maxActive:1,now:()=>1000});
 const canonical='https://qt.gtimg.cn/',alias='https://qt.gtimg.cn./';let release,normalCalls=0,aliasCalls=0;
 const first=g.run(canonical,()=>{normalCalls++;return new Promise(resolve=>{release=resolve;});});
 const rejected=g.run(alias,()=>{aliasCalls++;}).then(()=>null,e=>e);
 const next=g.run(canonical,()=>{normalCalls++;return 42;});
 fs.writeFileSync(stateFile,JSON.stringify({schemaVersion:1,providers:{other:{blockedUntil:121000,status:429}}}),{mode:0o600});
 release();await first;const error=await rejected;
 assert.equal(error?.code,'MARKET_RESTRICTED');assert.equal(error.restrictionOrigin,'legacy-other-unattributed');
 assert.equal(await next,42);assert.equal(aliasCalls,0);assert.equal(normalCalls,2);
 assert.equal(g.state(canonical).cooldownUntil,0);assert.equal(g.state(alias).cooldownUntil,121000);
 assert.equal(g.state(canonical).queued,0);
});
test('an in-flight error cannot authorize fallback after a legacy restriction becomes known',async t=>{
 const stateFile=fixture(t),g=createMarketRequestGovernor({stateFile,minIntervalMs:0,now:()=>1000});let fail;
 const pending=g.run(zz,()=>new Promise((_resolve,reject)=>{fail=reject;})).then(()=>null,e=>e);
 const original=JSON.stringify({schemaVersion:1,providers:{other:{blockedUntil:121000,status:429}}});
 fs.writeFileSync(stateFile,original,{mode:0o600});fail(Error('ordinary transport failure'));
 const error=await pending;assert.equal(error.code,'MARKET_RESTRICTED');assert.equal(error.restrictionOrigin,'legacy-other-unattributed');
 assert.equal(error.resumeAt,121000);assert.equal(g.state(zz).responses429,0);assert.equal(fs.readFileSync(stateFile,'utf8'),original);
});
test('new-classification other responses remain independent after restart',async t=>{
 const stateFile=fixture(t),options={stateFile,minIntervalMs:0,now:()=>1000};
 const g=createMarketRequestGovernor(options);
 assert.throws(()=>g.checkResponse('https://api.worldbank.org/v2/',429,{'Retry-After':'120'}));
 const next=createMarketRequestGovernor(options);let calls=0;
 await next.run(zz,()=>{calls++;});assert.equal(calls,1);
 await assert.rejects(next.run('https://api.worldbank.org/v2/',()=>{calls++;}),e=>e.code==='MARKET_RESTRICTED');
 assert.equal(calls,1);
});
test('DNS absolute-name aliases cannot leave their physical supplier cooldown',async()=>{
 const hosts=['api.zizizaizai.com','qt.gtimg.cn','push2.eastmoney.com','hq.sinajs.cn','q.10jqka.com.cn'];
 let calls=0;
 const rows=await Promise.all(hosts.map(async host=>{
  const g=createMarketRequestGovernor({minIntervalMs:0,now:()=>1000}),url='https://'+host+'/';
  assert.throws(()=>g.checkResponse(url,429,{'Retry-After':'120'}));
  const alias='https://'+host+'.:443/';
  const result=await Promise.allSettled([g.run(alias,()=>{calls++;})]);
  return {provider:g.state(url).provider,aliasProvider:g.state(alias).provider,result:result[0]};
 }));
 assert.equal(calls,0,'a trailing DNS root dot cannot create a fresh request bucket');
 for(const row of rows){assert.equal(row.aliasProvider,row.provider);assert.equal(row.result.status,'rejected');assert.equal(row.result.reason.code,'MARKET_RESTRICTED');}
});
