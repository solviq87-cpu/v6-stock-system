'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOpportunityRadar}=require('../src/server/opportunity-radar');
const now=Date.parse('2026-12-02T10:30:00+08:00'),day='2026-12-02';
const quote=patch=>({code:'600001',name:'合成条件',price:10,quoteAt:now-500,receivedAt:now,quoteSource:'tencent',quoteMode:'public-live-unverified',canNotify:true,canTrade:true,...patch});
const signal={...quote(),ts:now,type:'趋势票',publicMarketDiscovery:true,signalId:'a'.repeat(64),evidenceArchiveStatus:'archived',qualityEvidence:{canNotify:true},logic:'原规则',invalidWhen:'原条件失效'};
function setup(t){const root=fs.mkdtempSync(path.join(os.tmpdir(),'unified-radar-'));t.after(()=>fs.rmSync(root,{recursive:true,force:true}));return {root,clock:()=>now,canWrite:()=>true};}
test('receiver read/focus/preferences persist for the owner only with exact original version and CAS',t=>{const f=setup(t),r=createOpportunityRadar(f);r.observe({signals:[signal],quotes:[quote()]});let v=r.view({day,quotes:[quote()],actor:'edit'});assert.equal(v.system.unreadCount,1);r.updateReceiver('edit',{action:'read',revision:0,items:[{id:v.items[0].rootSignalId,version:v.items[0].readVersion}]});v=r.view({day,quotes:[quote()],actor:'edit'});assert.equal(v.system.unreadCount,0);assert.equal(r.view({day,actor:'view'}).system.unreadCount,null);assert.throws(()=>r.updateReceiver('edit',{action:'preferences',revision:0,focus:[]}),/变化/);r.updateReceiver('edit',{action:'preferences',revision:1,focus:['600001'],preferences:{popup:true,sound:false,desktop:false,minimumPriority:2}});const again=createOpportunityRadar(f).view({day,actor:'edit'});assert.equal(again.items[0].focused,true);assert.equal(again.system.unreadCount,0);assert.equal(again.receiver.preferences.popup,true);assert.equal(r.view({day,actor:'view'}).receiver.preferences,null);assert.equal(fs.statSync(path.join(f.root,'receiver-preferences.json')).mode&0o777,0o600);});
test('not scanned, valid empty original batch and missing quotes remain distinct',t=>{const r=createOpportunityRadar(setup(t));assert.equal(r.view({day}).status,'not-yet-observed');r.observe({publicOnly:true,quotes:[quote()]});assert.equal(r.view({day}).status,'data-unavailable');assert.deepEqual(r.view({day}).statusEvidenceMissing,['scan-evidence']);const {scanCoverage,reconcileScanCoverage,buildScanEvidence}=require('../src/core/candidate-scan-coverage');const stages=new Map(),coverage=scanCoverage({universe:[{code:'600001',price:10}],prescreened:['600001'],scored:[{code:'600001'}]},stages);reconcileScanCoverage(coverage,stages,{published:[]});r.observe({publicOnly:true,quotes:[quote()],scanEvidence:buildScanEvidence({coverage,prescreened:1,published:0,day})});assert.equal(r.view({day}).status,'valid-empty');assert.equal(r.view({day}).scanReceipt.fullMarketCertified,false);
 r.observe({publicOnly:false,quotes:[quote({quoteAt:now-16000})]});
 assert.equal(r.view({day,publicOnly:true}).status,'valid-empty');
 assert.equal(r.view({day,publicOnly:false,actor:'edit'}).status,'data-unavailable');r.observe({publicOnly:true,quotes:[quote({quoteAt:now-16000})]});assert.equal(r.view({day}).status,'data-unavailable');});
test('newer price cannot borrow a public predicate confirmation, upstream conflicts veto the original proof',t=>{const r=createOpportunityRadar(setup(t));r.observe({signals:[signal],quotes:[quote()]});assert.equal(r.view({day,quotes:[quote()]}).items[0].currentValid,true);assert.equal(r.view({day,quotes:[quote({quoteAt:now,price:9})]}).items[0].currentValid,false);assert.equal(r.view({day,quotes:[quote({sourceConflict:true})]}).items[0].currentValid,false);});
test('malformed receiver file is visible as unavailable and cannot overwrite original signal history',t=>{const f=setup(t),r=createOpportunityRadar(f);r.observe({signals:[signal],quotes:[quote()]});fs.writeFileSync(path.join(f.root,'receiver-preferences.json'),'{bad',{mode:0o600});const v=r.view({day,actor:'edit'});assert.equal(v.items.length,1);assert.equal(v.receiver.status,'unavailable');assert.equal(v.system.unreadCount,null);assert.throws(()=>r.updateReceiver('edit',{action:'preferences',revision:0,focus:[]}));});
test('duplicate source identity and expired predicate confirmation cannot retain a confirmed display stage',t=>{const r=createOpportunityRadar(setup(t));r.observe({signals:[signal],quotes:[quote(),quote()]});let v=r.view({day,quotes:[quote()]});assert.equal(v.items[0].currentValid,false);assert.equal(v.items[0].stage,'待核验');});
test('fresh original strategies for one stock and the same raw quote retain every source ID without confidence voting',t=>{const r=createOpportunityRadar(setup(t)),other={...signal,type:'大单快速流入',signalId:'b'.repeat(64),logic:'原资金条件'};r.observe({signals:[signal,other],quotes:[quote()]});const result=r.view({day,quotes:[quote()]});assert.equal(result.items.length,1);assert.deepEqual([...result.items[0].signalIds].sort(),['a'.repeat(64),'b'.repeat(64)]);assert.ok(result.items[0].strategies.includes('趋势票'));assert.ok(result.items[0].strategies.includes('大单快速流入'));assert.equal(result.items[0].publicStrategyReview.confluence.status,'blocked');assert.equal(result.items[0].publicStrategyReview.confluence.ruleCount,0);assert.equal(result.items[0].probability,null);assert.equal(result.items[0].canTrade,false);});

test('receiver rejects coercible codes and malformed actor stores without claiming a successful write',t=>{
 const f=setup(t),r=createOpportunityRadar(f);
 for(const patch of [{focus:[600001]},{focus:[['600001']]},{preferences:[]},{preferences:'on'},{preferences:{desktop:'false'}}]){
  assert.throws(()=>r.updateReceiver('edit',{revision:0,action:'preferences',...patch}));
  assert.equal(r.view({day,actor:'edit'}).receiver.revision,0);
 }
 const file=path.join(f.root,'receiver-preferences.json');
 for(const actors of [[],{view:{read:'',focus:[],preferences:{}}},{edit:{read:{},focus:[600001],preferences:{desktop:false,sound:false,popup:false,minimumPriority:3}}}]){
  const raw=JSON.stringify({schemaVersion:1,revision:0,actors});
  fs.writeFileSync(file,raw,{mode:0o600});
  assert.equal(r.view({day,actor:'edit'}).receiver.status,'unavailable');
  assert.throws(()=>r.updateReceiver('edit',{revision:0,action:'preferences',focus:['000001']}));
  assert.equal(fs.readFileSync(file,'utf8'),raw);
 }
 fs.unlinkSync(file);
 assert.equal(r.updateReceiver('edit',{revision:0,action:'preferences',focus:['000001']}),1);
 assert.deepEqual(createOpportunityRadar(f).view({day,actor:'edit'}).receiver.focus,['000001']);
});

test('isolated receiver HTTP re-reads the exact saved role, rejects stale writes and never crosses watch permissions',async t=>{
 const f=await require('./helpers/v6-studio-fixture').createFixture({count:1});
 t.after(()=>f.close());
 const route='/api/opportunity-radar/receiver',watch='/api/fast-stock-moves/watch';
 const saved=await f.request(route,'POST',{revision:0,action:'preferences',focus:['000001'],preferences:{minimumPriority:2}});
 assert.equal(saved.status,200);
 assert.equal(saved.body.ok,true);
 const v=saved.body.result.receiver;
 assert.deepEqual(v.focus,['000001']);assert.equal(v.revision,1);assert.equal(v.preferences.minimumPriority,2);
 assert.equal((await f.request(route,'POST',{revision:0,action:'preferences',focus:[]})).status,409);
 const visible=await f.request(route,'GET',null,f.viewerToken);
 assert.equal(visible.status,403);assert.equal(visible.body.result,undefined);
 const retired=await f.request(route,'POST',{revision:1,action:'preferences',focus:[]},f.viewerToken);
 assert.equal(retired.status,403);assert.equal(retired.body.result,undefined);
 const wrong=await f.request(route,'POST',{revision:1,action:'preferences',focus:[600001]});
 assert.equal(wrong.status,400);assert.deepEqual((await f.request(route)).body.result.receiver,v);
 const input={code:'600000',enabled:true,condition:{price:10,direction:'above',approachDistance:0.1,expiresAt:Date.now()+3600000}};
 const denied=await f.request(watch,'POST',input,f.viewerToken);
 assert.ok(denied.status===403||denied.body.locked);
 const result=(await f.request(watch,'POST',input)).body;
 assert.equal(result.ok,true);assert.equal(result.items[0].code,input.code);
 assert.equal(result.items[0].condition.price,input.condition.price);
 assert.deepEqual((await f.request(watch)).body.items,result.items);
 assert.deepEqual((await f.request(watch,'POST',{code:input.code,enabled:false})).body.items,[]);
});

test('only an explicit owner reads receiver state, including after a legacy store is restored',t=>{
 const f=setup(t),r=createOpportunityRadar(f);
 const file=path.join(f.root,'receiver-preferences.json');
 const historical={read:{},focus:['600001'],preferences:{popup:true,sound:true,desktop:true,minimumPriority:1}};
 const original=JSON.stringify({schemaVersion:1,revision:7,actors:{view:historical}});
 fs.writeFileSync(file,original,{mode:0o600});
 r.observe({signals:[signal,{...signal,code:'600002',signalId:'b'.repeat(64),publicMarketDiscovery:false,
   watchCondition:{key:'owner',state:'near',direction:'above',price:11,expiresAt:now+60000}}],
   quotes:[quote(),quote({code:'600002'})]});
 for(const actor of [undefined,null,'view','admin','__proto__','constructor']){
  const frame=r.view({day,actor,publicOnly:false,queue:{pendingSignals:1}});
  assert.deepEqual(frame.items.map(x=>x.code),['600001']);
  assert.deepEqual(frame.receiver,{status:'unavailable',revision:null,preferences:null,focus:null});
  assert.equal(frame.system.queue,null);
  assert.equal(frame.system.unreadCount,null);
  assert.equal(frame.items[0].focused,null);
  assert.equal(frame.items[0].readVersion,undefined);
  assert.throws(()=>r.updateReceiver(actor,{revision:7,action:'preferences',focus:[]}),/权限/);
 }
 assert.equal(fs.readFileSync(file,'utf8'),original);
 const owner=r.view({day,actor:'edit',publicOnly:false});
 assert.equal(owner.items.length,2);
 assert.deepEqual(owner.receiver.focus,[]);
 assert.equal(owner.receiver.preferences.popup,false);
 assert.equal(r.updateReceiver('edit',{revision:7,action:'preferences',focus:['600002']}),8);
 const stored=JSON.parse(fs.readFileSync(file,'utf8'));
 assert.deepEqual(stored.actors.view,historical);
 assert.deepEqual(stored.actors.edit.focus,['600002']);
 assert.deepEqual(createOpportunityRadar(f).view({day,actor:'edit'}).receiver.focus,['600002']);
});

test('dated and current readers remember committed receiver bytes before any next read',t=>{
 const f={...setup(t),receiverHead:{}},writer=createOpportunityRadar(f);
 const archive=createOpportunityRadar({...f,canWrite:()=>false});
 const file=path.join(f.root,'receiver-preferences.json');
 const write=(revision,code)=>writer.updateReceiver('edit',{action:'preferences',revision,focus:[code]});
 const read=r=>r.view({day,actor:'edit'}).receiver;
 write(0,'600001');
 const first=fs.readFileSync(file);
 fs.unlinkSync(file);
 assert.equal(read(archive).status,'unavailable');
 assert.throws(()=>write(0,'600002'));
 fs.writeFileSync(file,first,{mode:0o600});
 assert.equal(read(archive).revision,1);
 write(1,'600002');
 const second=fs.readFileSync(file);
 for(const content of [first,second.toString().replace('600002','600003')]){
  fs.writeFileSync(file,content);
  for(const r of [writer,archive])assert.equal(read(r).status,'unavailable');
  assert.throws(()=>write(JSON.parse(content).revision,'600004'));
  fs.writeFileSync(file,second);
  assert.deepEqual(read(archive).focus,['600002']);
 }
 assert.equal(write(2,'600005'),3);
 assert.deepEqual(read(archive).focus,['600005']);
});
