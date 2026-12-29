'use strict';
// Synthetic private authority and published observations, no network client,
// no production credentials, no mutation of any historical permission.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createPersonalDelivery}=require('../src/server/personal-delivery');
const {preparePrincipalIdentity,preparePrivateChannelOwnerBinding}=require('../src/server/assistant-principal-identity');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const {readArchivedFeishuAdmission}=require('../src/server/feishu-archive-admission');
const {revokeNoticeAuthority}=require('../src/core/notice-authority');
const {security,closeAt}=require('../src/server/personal-daily-store');
const day='2026-12-25',sourceAt=closeAt(day),receivedAt=sourceAt+15*60000,completedAt=sourceAt+30*60000;
const id=()=>crypto.randomBytes(32).toString('hex');
function sample(code='600000'){
 return {signalId:id(),day,code,name:security(code).name,sourceAt,receivedAt,price:10.3,
  reasons:['连续收涨 3 天'],risks:['公告变化'],invalidation:['收涨中断'],strategyVersion:'offline-rule',
  type:'dated-stock-observation',canRecommend:false,canNotify:false,
  researchEvidence:{code,source:'offline-contract',tradeDate:day,receivedAt}};
}
function isolated(t,items=[sample()]){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-private-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'offline.json'),events=()=>JSON.parse(fs.readFileSync(file,'utf8')).events;
 const prepared={verifiedAt:sourceAt-60000,verify:()=>true};
 const {identity}=preparePrincipalIdentity({},{...prepared,verifiedAction:'initial-setup'});
 const channel={id:id(),revision:1,secret:id()};
 const binding=preparePrivateChannelOwnerBinding(identity,{...prepared,channelId:channel.id,channelRevision:1});
 const state={primary:true,quiet:false,modelReady:true,configuration:{configured:false},
  route:{channel,identity,binding,configRevision:1}};
 const publication={kind:'provider',day,completedAt,
  steadyUp:{day,modelReady:true,status:'complete',unjudged:0,count:items.length,items}};
 const calls=[],settled=[];
 const opts={file,clock:()=>sourceAt+50*60000,authority:()=>state,
  scheduler:createFeishuTransportScheduler({minGap:1}),
  review:(row,now)=>({current:true,riskPassed:true,signalId:row.signalId,expiresAt:sourceAt+75*60000,
   news:{code:row.code,status:'available',canRecommend:true,checkedAt:now,matches:[]}}),
  reserve:()=>({ok:true,valid:()=>true,settle:status=>settled.push(status)}),
  transport:{offline:true,simulate:msg=>{calls.push(msg);return {statusCode:200,payload:{code:0}};}}};
 const run=()=>createPersonalDelivery(opts).consume(publication);
 return {publication,state,calls,opts,run,events,settled};
}
test('private dated batch uses the first six, keeps source and queue clocks, never claims a receiver',async t=>{
 const items=['600000','600007','600008','600009','600010','600028','600036'].map(sample);
 const {opts,run,calls,settled,events,state}=isolated(t,items);
 let now=opts.clock();
 opts.clock=()=>now++;
 const result=await run();
 assert.equal(result.status,'accepted');
 assert.equal(result.offline,true);
 assert.equal(result.receiverConfirmed,false);
 assert.equal(result.ownerReceivedAt,null);
 assert.deepEqual(settled,['accepted']);
 assert.deepEqual(calls[0].signalIds,items.slice(0,6).map(r=>r.signalId));
 assert.match(calls[0].text,/收盘观察.*非即时推荐.*\n生成于北京时间 15:30:00/);
 assert.match(calls[0].text,/浦发银行 600000.*\n连续收涨 3 天\n风险 · 公告变化\n失效 · 收涨中断/);
 assert.doesNotMatch(calls[0].text,/600036/);
 const [entry]=events();
 assert.equal(entry.ownerReceivedAt,null);
 assert.deepEqual([entry.signals[0].sourceAt,entry.signals[0].receivedAt,entry.completedAt],[sourceAt,receivedAt,completedAt]);
 assert.ok(entry.completedAt<=entry.riskReviewedAt&&entry.riskReviewedAt<=entry.queuedAt&&
  entry.queuedAt<=entry.recheckedAt&&entry.recheckedAt<=entry.requestStartedAt&&entry.requestStartedAt<=entry.gatewayReceiptAt);
 const proof=readArchivedFeishuAdmission(entry.records,entry.id);
 assert.equal(proof.gatewayStatus,'accepted');
 assert.equal(proof.receiverConfirmed,false);
 const raw=fs.readFileSync(opts.file,'utf8');
 for(const secret of [state.route.channel.id,state.route.channel.secret,state.route.identity.principalId])assert.ok(!raw.includes(secret));
 assert.equal(fs.statSync(opts.file).mode&0o777,0o600);
 assert.equal((await run()).status,'duplicate');
 assert.equal(calls.length,1);
});
test('no roles, historical permissions, unavailable models and stale or incomplete evidence fail closed',async t=>{
 const {publication,opts,state,calls}=isolated(t);
 const deny=async(p=publication,changes={})=>assert.equal((await createPersonalDelivery({...opts,...changes}).consume(p)).status,'blocked');
 for(const kind of ['archive','local','backtest','research'])await deny({...publication,kind});
 for(const patch of [{modelReady:false},{status:'partial'},{unjudged:1},{count:0}])await deny({...publication,steadyUp:{...publication.steadyUp,...patch}});
 for(const patch of [{imported:true},{category:'historical-observation'},{kind:'local'},{canObserve:false},
  {riskScore:100},{riskWarning:true},{isST:true},{tradable:false},{canNotify:true},{price:null},{canRecommend:true},{withdrawn:true},{name:'错名'},{receivedAt:completedAt+1},
  {sourceAt:sourceAt-1},{sourceConflict:true},{type:'intraday-recommendation'}]){
  await deny({...publication,steadyUp:{...publication.steadyUp,items:[{...sample(),...patch}]}});
 }
 for(const patch of [{quiet:true},{primary:false},{modelReady:false},{route:null},{configuration:null}])
  await deny(publication,{authority:()=>({...state,...patch})});
 for(const key of ['file','transport','authority','review','reserve','scheduler'])await deny(publication,{[key]:undefined});
 await deny(publication,{transport:{...opts.transport,offline:false}});
 await deny(publication,{clock:()=>sourceAt+50*60000-1});
 await deny(publication,{clock:()=>sourceAt+86400000});
 assert.equal(calls.length,0);
 assert.equal(fs.existsSync(opts.file),false);
});
test('dequeue rechecks recipient, owner, primary epoch, news, expiry, withdrawal and subscription',async t=>{
 for(const mutate of [
  ({state})=>state.route.channel.revision++,({state})=>state.route.channel.id=id(),
  ({state})=>state.route.configRevision++,({state})=>state.route=null,
  ({state})=>state.primary=false,({state})=>state.quiet=true,()=>revokeNoticeAuthority(),
  ({state})=>state.configuration={configured:true,preferences:{enabled:false}},
  ({publication})=>publication.steadyUp.items[0].withdrawn=true,
  ({opts})=>opts.clock=()=>sourceAt+75*60000,
  s=>s.reviewResult.current=false,s=>s.reviewResult.riskPassed=false,
  s=>s.reviewResult.news={status:'unknown'},s=>s.reviewResult.signalId=id(),
 ]){
  const s=isolated(t),{opts,run,calls}=s;
  const read=opts.review;
  s.reviewResult={};
  opts.review=(...args)=>({...read(...args),...s.reviewResult});
  const clock=opts.clock;
  const scheduled=opts.scheduler;
  const job=createPersonalDelivery({...opts,clock:()=>opts.clock(),scheduler:{schedule(args){mutate(s);return scheduled.schedule(args);}}});
  const rejected=await job.consume(s.publication);
  assert.equal(rejected.status,'blocked',String(mutate));
  assert.equal(calls.length,0);
  assert.equal(s.events()[0].requestStartedAt,null);
  assert.equal(clock(),sourceAt+50*60000);
 }
});
test('quota refusal permits a later confirmed attempt, reservations cannot survive revocation',async t=>{
 const {opts,run,state,calls,settled}=isolated(t),reserve=opts.reserve;
 opts.reserve=()=>({ok:false});
 assert.equal((await run()).status,'blocked');
 opts.reserve=()=>({...reserve(),valid:()=>false});
 assert.equal((await run()).status,'blocked');
 opts.reserve=()=>{state.route.configRevision++;return reserve();};
 assert.equal((await run()).status,'blocked');
 assert.deepEqual(settled,['blocked','blocked']);
 assert.equal(calls.length,0);
 opts.reserve=reserve;
 assert.equal((await run()).status,'accepted');
});
test('unknown, conflicting or rejected gateway results keep durable dedup across fresh consumers',async t=>{
 for(const [simulate,status] of [
  [()=>({statusCode:500,payload:{code:0}}),'unknown'],
  [()=>({statusCode:200,payload:{code:0,StatusCode:9}}),'unknown'],
  [()=>({statusCode:429,payload:{code:1}}),'rejected'],
  [()=>{throw Error('unknown');},'unknown'],
  [()=>Promise.reject(Error('unknown')),'unknown']
 ]){
  const {opts,run,settled,events}=isolated(t);
  opts.transport.simulate=simulate;
  assert.equal((await run()).status,status);
  assert.deepEqual(settled,[status]);
  assert.equal((await run()).status,'duplicate');
  assert.equal(events().length,1);
 }
});
test('an interrupted reservation or damaged log cannot release a second request',async t=>{
 const {opts,run,events}=isolated(t);
 let resolve;
 const started=new Promise(ready=>{opts.transport.simulate=()=>new Promise(r=>{resolve=r;ready();});});
 const inFlight=run();
 await started;
 const [e]=events();
 assert.equal(readArchivedFeishuAdmission(e.records,e.id).incomplete,true);
 assert.equal((await run()).status,'duplicate');
 resolve({statusCode:200,payload:{code:0}});
 assert.equal((await inFlight).status,'accepted');
 fs.writeFileSync(opts.file,'{}');
 assert.equal((await run()).status,'blocked');
 assert.equal(fs.readFileSync(opts.file,'utf8'),'{}');
});
test('original ownerRoute rejects a changed persisted principal before the private slot',async t=>{
 const {ownerRoute}=require('../src/server/feishu-settings');
 const {openUserConfigStore}=require('../src/server/user-config-store');
 const {opts,run,state,calls}=isolated(t);
 const {channel,identity,binding}=state.route,root=path.dirname(opts.file);
 const accessFile=path.join(root,'access.json'),config=path.join(root,'config.json');
 const access={identity},store=openUserConfigStore(config,config);
 const env={V6_FEISHU_PRIVATE_WEBHOOK:new URL('/open-apis/bot/v2/hook/'+channel.id,'https://open.feishu.cn').href,
  V6_FEISHU_PRIVATE_SECRET:channel.secret};
 fs.writeFileSync(accessFile,JSON.stringify(access),{mode:0o600});
 store.persist({feishuPrivateRevision:channel.revision,feishuPrivateOwnerBinding:binding},0);
 const scheduler=opts.scheduler;
 opts.authority=ctx=>({...state,route:ownerRoute({...ctx,access,accessFile,store,env})});
 opts.scheduler={schedule(job){
  fs.writeFileSync(accessFile,JSON.stringify({identity:{...identity,revision:identity.revision+1}}));
  return scheduler.schedule(job);
 }};
 assert.equal((await run()).status,'blocked');
 assert.equal(calls.length,0);
 fs.writeFileSync(accessFile,JSON.stringify(access));
 opts.scheduler=scheduler;
 assert.equal((await run()).status,'accepted');
 assert.equal(calls.length,1);
});

test('a withdrawn, duplicate or expired row outside the first six invalidates the ranking',async t=>{
 for(const patch of [{withdrawn:true},{expiresAt:sourceAt+49*60000},{revoked:true},{riskScore:91},{code:'600000'}]){
  const items=['600000','600007','600008','600009','600010','600028','600036'].map(sample);
  Object.assign(items[6],patch);
  const s=isolated(t,items);
  assert.equal((await s.run()).status,'blocked');
  assert.equal(s.calls.length,0);
 }
});
