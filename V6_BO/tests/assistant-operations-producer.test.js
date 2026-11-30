'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {createOperationsProducerGuard}=require('../src/server/assistant-operations-producer');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {openUserConfigStore}=require('../src/server/user-config-store');
const now=Date.parse('2026-11-30T09:15:00+08:00');
const purposes=['opening-diagnostic','manual-review-failure','manual-auction-failure','source-package-ready'];
const preferences=patch=>readAssistantPreferences({enabled:true,...patch});
function fixture(patch={}){
  const f={time:now,primary:true,privateChannel:true,current:true,sourceReads:0,
    configuration:{configured:true,revision:7,preferences:preferences()},...patch};
  f.options={purpose:'opening-diagnostic',text:'原普通系统通知\n只说明该次原生成结果。',generatedAt:now,
    clock:()=>f.time,isPrimary:()=>f.primary,privateReady:()=>f.privateChannel,
    readConfiguration:()=>f.configuration,isCurrent:()=>{f.sourceReads++;return typeof f.current==='function'?f.current():f.current;}};
  f.make=extra=>createOperationsProducerGuard({...f.options,...extra});
  return f;
}

for(const purpose of purposes)test('explicit original '+purpose+' retains its exact body and grants only a narrowing check',()=>{
  const f=fixture(),text='  原始 '+purpose+'\n第二行。  ',guard=f.make({purpose,text});
  assert.equal(guard.beforeSend().ok,true);assert.equal(guard.text,text);assert.equal(guard.generatedAt,now);
  assert.equal(guard.purpose,purpose);assert.equal(Object.isFrozen(guard),true);
  assert.deepEqual(Object.keys(guard).sort(),['beforeSend','generatedAt','purpose','text']);
  assert.deepEqual(guard.beforeSend(),{ok:true});
  f.time+=3600000;assert.equal(guard.beforeSend().ok,true,'this preference check invents no source TTL');
  f.current=false;assert.equal(guard.beforeSend().ok,false,'the native event owns its original expiry/currentness');
});

test('ordinary diagnostics honor saved master/category and all non-operations subscription modes',()=>{
  for(const patch of [{enabled:false},{categories:{operations:false}},
    ...['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary','ai-research'].map(mode=>({mode}))]){
    const f=fixture({configuration:{configured:true,revision:1,preferences:preferences(patch)}}),guard=f.make();
    assert.equal(guard.beforeSend().ok,false,JSON.stringify(patch));assert.equal(f.sourceReads,0,'selection denies before the original source callback');
  }
  const f=fixture({configuration:{configured:true,revision:1,preferences:preferences({categories:{research:false,security:false},minimumPriority:'P0'})}});
  assert.equal(f.make().beforeSend().ok,true,'unrelated categories and an unreviewed priority never relabel an operations message');
});

test('never-configured original users remain compatible while later enrollment invalidates the queued message',()=>{
  const f=fixture({configuration:{configured:false,revision:4,preferences:undefined}}),guard=f.make();
  assert.equal(guard.beforeSend().ok,true);
  f.configuration={configured:true,revision:5,preferences:preferences()};
  assert.equal(guard.beforeSend().ok,false);f.configuration={configured:false,revision:4};
  assert.equal(guard.beforeSend().ok,false,'a denied original event cannot revive as legacy');
  assert.equal(f.make().beforeSend().ok,true,'a newly created original legacy event has its own snapshot');
});

test('existing saved settings cannot be removed or re-enabled to revive an original queued notice',()=>{
  for(const change of ['remove','off-on','revision']){
    const f=fixture(),guard=f.make();assert.equal(guard.beforeSend().ok,true);
    if(change==='remove')f.configuration={configured:false,revision:8};
    else if(change==='off-on')f.configuration={configured:true,revision:9,preferences:preferences()};
    else f.configuration={...f.configuration,revision:8};
    const rejected=guard.beforeSend();assert.equal(rejected.ok,false,change);
    f.configuration={configured:true,revision:7,preferences:preferences()};
    assert.equal(guard.beforeSend(),rejected,'denial is sticky even after old values reappear');
  }
});

test('source callback is synchronous and cannot change preferences or primary authority between checks',async()=>{
  for(const change of ['off','revision','removed','primary','private','clock','throw','promise','rejected-promise','object','number']){
    const f=fixture(),guard=f.make();assert.equal(guard.beforeSend().ok,true);
    f.current=()=>{
      if(change==='off')f.configuration.preferences=preferences({enabled:false});
      if(change==='revision')f.configuration.revision++;
      if(change==='removed')f.configuration={configured:false,revision:8};
      if(change==='primary')f.primary=false;
      if(change==='private')f.privateChannel=false;
      if(change==='clock')f.time--;
      if(change==='throw')throw Error('isolated original source failure');
      if(change==='promise')return Promise.resolve(true);
      if(change==='rejected-promise')return Promise.reject(Error('isolated rejected source'));
      if(change==='object')return {ok:true};
      if(change==='number')return 1;
      return true;
    };
    assert.equal(guard.beforeSend().ok,false,change);
  }
  await new Promise(resolve=>setImmediate(resolve));
});

test('invalid, unavailable and asynchronous configuration never becomes legacy permission',async()=>{
  const inputs=[null,{},[],{configured:false,revision:0,preferences:{}},{configured:true,revision:0},
    {configured:'false',revision:0},{configured:false,revision:-1},{configured:false,revision:NaN},
    {configured:false,revision:Promise.resolve(0)},{configured:true,revision:0,preferences:{enabled:'true'}},
    {configured:true,revision:0,preferences:Promise.reject(Error('not sync prefs'))},
    Promise.resolve({configured:false,revision:0}),Promise.reject(Error('not sync config'))];
  for(const configuration of inputs){const f=fixture({configuration});assert.equal(f.make().beforeSend().ok,false);}
  const f=fixture();assert.equal(f.make({readConfiguration:()=>{throw Error('isolated unavailable configuration');}}).beforeSend().ok,false);
  await new Promise(resolve=>setImmediate(resolve));
});

test('original source, primary, private channel and monotonic generation time remain mandatory',async()=>{
  for(const patch of [{current:false},{primary:false},{privateChannel:false},{primary:Promise.resolve(true)},
    {privateChannel:Promise.resolve(true)},{time:now-1},{time:NaN}]){
    const f=fixture(patch);assert.equal(f.make().beforeSend().ok,false);
  }
  const f=fixture(),guard=f.make();f.time+=100;assert.equal(guard.beforeSend().ok,true);
  f.time--;assert.equal(guard.beforeSend().ok,false,'later wall-clock regression rejects the old event');
  const source=fixture();source.current=()=>false;assert.equal(source.make().beforeSend().ok,false);
  await new Promise(resolve=>setImmediate(resolve));
});

test('asynchronous clocks and overlapping authority exceptions refuse without unhandled rejections',async()=>{
  for(const key of ['clock','isPrimary','privateReady','readConfiguration','isCurrent']){
    const f=fixture(),guard=f.make({[key]:()=>Promise.reject(Error('isolated async '+key))});
    assert.equal(guard.beforeSend().ok,false,key);
  }
  const f=fixture(),guard=f.make({isPrimary:()=>Promise.reject(Error('isolated async primary')),
    privateReady:()=>{throw Error('isolated private failure');}});
  assert.equal(guard.beforeSend().ok,false);
  await new Promise(resolve=>setImmediate(resolve));
});

test('unknown purpose, caller-owned mutable inputs and invalid metadata cannot manufacture a guard',()=>{
  const f=fixture();
  for(const purpose of ['health-alert','device-approved','security-notice','account-otp','user-note','P0','',null])
    assert.equal(f.make({purpose}).beforeSend().ok,false,String(purpose));
  for(const extra of [{text:''},{text:[]},{text:{toString(){throw Error('must not coerce');}}},
    {generatedAt:0},{generatedAt:now+1},{generatedAt:'2026-11-30'},...['isCurrent','isPrimary','privateReady','readConfiguration','clock'].map(key=>({[key]:null}))])
    assert.equal(f.make(extra).beforeSend().ok,false);
  const input={...f.options},guard=createOperationsProducerGuard(input);input.text='replacement';input.generatedAt=now+1;
  assert.equal(guard.text,f.options.text);assert.equal(guard.generatedAt,now);assert.equal(guard.beforeSend().ok,true);
});

test('the actual original config store cancels old notices on a successful save and preserves a failed CAS',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-operations-config-')),file=path.join(dir,'config.json');
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  fs.writeFileSync(file,JSON.stringify({pushRole:'primary',investmentAssistant:preferences()}),{mode:0o600});
  const store=openUserConfigStore(file,file);let config=store.initial;
  const f=fixture(),readConfiguration=()=>({revision:store.verify(),configured:config.investmentAssistant!==undefined,preferences:config.investmentAssistant});
  const guard=f.make({readConfiguration});assert.equal(guard.beforeSend().ok,true);
  assert.throws(()=>store.persist({...config,investmentAssistant:preferences({enabled:false})},-1),{code:'CONFIG_CONFLICT'});
  assert.equal(guard.beforeSend().ok,true,'rejected original save has no effect');
  const save=value=>{config={...config,investmentAssistant:value};config.userSettingsRevision=store.persist(config,store.verify());};
  save(preferences({enabled:false}));save(preferences());
  assert.equal(guard.beforeSend().ok,false,'off/on between checks cannot revive the old revision');
  assert.equal(f.make({readConfiguration}).beforeSend().ok,true,'new event uses the durable latest selection');
  const restarted=openUserConfigStore(file,file),current=restarted.initial;
  const fresh=f.make({readConfiguration:()=>({revision:restarted.verify(),configured:true,preferences:current.investmentAssistant})});
  assert.equal(fresh.beforeSend().ok,true);
  fs.writeFileSync(file,'{broken',{mode:0o600});assert.equal(fresh.beforeSend().ok,false,'unverified disk state cannot send');
});
