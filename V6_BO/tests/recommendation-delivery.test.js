'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs');
const {createRequire}=require('node:module'),serverPath=require.resolve('../server.js'),source=fs.readFileSync(serverPath,'utf8');
const at=Date.parse('2026-11-13T10:00:00+08:00');
const row=patch=>({code:'000001',name:'正常股票',price:10,quoteAt:at-1000,receivedAt:at,mode:'public-live-unverified',
 quoteSource:'vendor-original',canNotify:true,amount:1e8,volume:10000,ts:at,signalId:'a'.repeat(64),type:'趋势票',...patch});
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function engine(){
 let now=at;const sends=[],logs=[],releases=[];
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:createRequire(serverPath),structuredClone,process:{env:{}},console:{log(){},error(){},warn(){}},S:{config:{}},
  userConfigStore:{verify:()=>0},
  HD:{raw:{items:[]}},fastStockWatch:{read:()=>[]},setTimeout:()=>({isolated:true}),clearTimeout(){},
  FSQ:{createQueue:(send,options)=>require('../feishuq').createQueue(send,{...options,minGap:0,sleep:(_ms,callback)=>callback()})},
  // This existing evidence fixture isolates platform capacity. The real shared
  // scheduler plus all server lanes are exercised by feishu-server-transport.
  feishuTransportScheduler:{schedule:({run})=>run()},
  redactSecrets:x=>x,extractStockCodes:()=>['000001'],inManualPush:()=>false,isReplica:()=>false,inQuietHours:()=>false,
  todayStr:()=>new Clock().toISOString().slice(0,10),_govCfg:key=>key==='pushDailyMsgs'?1:0,
  quietWindow:()=>({}),_hhmm:(_value,defaultValue)=>defaultValue,
  sseSendEdit(){},sseSend(){},privReady:()=>true,feishuChannel:()=>({secret:'',revision:0}), feishuSecId:()=> 'send-mock',feishuSecMask:()=> 'send-mock',
  feishuProbeSend:async(_id,_secret,text)=>{sends.push(text);return require('../src/core/feishu-receipt').classifyFeishuReceipt(200,{code:0});},pushLog:(...args)=>logs.push(args),_pushLast:{},
  govReleaseAll:list=>releases.push(...list),modDayRelease:mod=>releases.push(mod),
  INTRADAY:{buf:new Map(),parts:[],firstAt:at,lastSent:0},INTRADAY_MAX_ITEMS:4,ALERT_RANK:{},alertScore:()=>1,
  buildAlertsReport:()=> '现价10 · 当前可买 · 参考止损9.7'});
 require('./helpers/news-known-empty-fixture').install(c);
 for(const name of ['reviewRecommendation','reviewedRows','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions','prepareRecommendationDelivery','pushAll','sendResultUnknown','feishuProbeAuthority'])vm.runInContext(fn(name),c);
 vm.runInContext(source.slice(source.indexOf('const INTRADAY = '),source.indexOf('\nfunction buildAlertsReport(')),c);
 c.INTRADAY=vm.runInContext('INTRADAY',c);
 vm.runInContext(source.slice(source.indexOf('const MSG_CAP ='),source.indexOf('// ⛔⛔ 返回值语义')),c);
 const queueStart=source.indexOf('const _fsPrivateQueue ='),queueEnd=source.indexOf('// opts.priority',queueStart);
 vm.runInContext(source.slice(queueStart,queueEnd),c);
 return {c,sends,logs,releases,quota:vm.runInContext('MSG_STAT',c),set:value=>{now=value;}};
}
test('actual final sender rechecks same original row, and a fresh approved recommendation still sends',async()=>{
 const e=engine(),r=row(),opts=e.c.recommendationSendOptions([r],{private:true});
 r.price=999;r.quoteAt=0;
 assert.equal(e.c.pushAll('当前价格10 · 已审核候选',false,opts),true);await new Promise(setImmediate);
 assert.deepEqual(e.sends,['当前价格10 · 已审核候选']);assert.equal(opts.recommendationRows[0].price,10);assert.ok(Object.isFrozen(opts.recommendationRows[0]));
});
for(const delay of [60000,180000])test('actual '+delay+'ms batch keeps the trigger observation without stale current-price recommendations',async()=>{
 const e=engine();e.c.enqueueIntraday([row()]);e.set(at+delay);e.c.flushIntraday();await new Promise(setImmediate);
 assert.equal(e.sends.length,1,'buffered functionality remains available');
 assert.match(e.sends[0],/历史触发观察 · 非当前推荐/);assert.match(e.sends[0],/当时报价10/);
 assert.ok(e.sends[0].includes(new Date(at-1000).toISOString()));assert.ok(e.sends[0].includes('a'.repeat(64)));
 assert.doesNotMatch(e.sends[0],/现价10|当前可买|参考止损9\.7/);
 const receipt=e.logs.find(entry=>entry[0]==='✅ 网关已受理(私密)');
 assert.ok(receipt,'the private gateway acceptance must remain visible');
 assert.equal(receipt[2].detail,'accepted');
 assert.equal(require('../src/core/notification-delivery-view').projectPushLogDelivery({status:receipt[0],...receipt[2]}).gatewayAccepted,true);
 assert.equal(receipt[1],e.sends[0],'the acceptance belongs to the historical observation actually sent');
 assert.equal(receipt[2]?.channel,'飞书·私密');
 assert.match(receipt[2]?.note||'',/尚未确认接收端收到/,'gateway acceptance must explicitly leave device receipt unconfirmed');
 assert.ok(!e.logs.some(entry=>/已送达\(私密\)|用户已确认收到|接收端已收到|设备已收到|receiver-confirmed/.test(String(entry[0]))),
  'a successful gateway response is not evidence of user or device receipt');
});
test('buffered text sections carry immutable original rows through the same actual flush',async()=>{
 const e=engine(),opts=e.c.recommendationSendOptions([row()],{undo:[{code:'000001',type:'pool'}],modDay:'pool'});
 e.c.INTRADAY.lastSent=at;e.c.enqueueIntradayMsg('现价10 当前可买 参考止损9.7',opts);
 e.set(at+180000);e.c.flushIntraday();await new Promise(setImmediate);
 assert.equal(e.sends.length,1);assert.match(e.sends[0],/当时报价10/);assert.doesNotMatch(e.sends[0],/当前可买|参考止损9\.7/);
});
test('actual P03 saved subscription revocation stops its queued message before private I/O and releases only original handles',async()=>{
 const e=engine(),c=e.c,r=row();
 c.S.config.investmentAssistant=require('../src/core/investment-assistant-preferences').readAssistantPreferences({enabled:true});
 let unblock;c.feishuProbeSend=async(_id,_secret,text)=>{
  if(text==='占用队列')return new Promise(resolve=>{unblock=resolve;});
  e.sends.push(text);return {ok:true};
 };
 const first=c.feishuSendPrivate('占用队列',{});
 c.enqueueIntraday([r],new Map([[r,{undo:['original-signal'],modDay:['trendsig']}]]));c.flushIntraday();
 c.S.config.investmentAssistant.schedule.monitor=false;
 unblock({ok:true});await first;await new Promise(setImmediate);
 assert.deepEqual(e.sends,[]);assert.equal(e.quota.total,0);
 assert.deepEqual(e.releases,['original-signal','trendsig']);
});
test('actual P03 still executes the original current-news veto before private dispatch',async()=>{
 const e=engine(),c=e.c,r=row();
 c.S.config.investmentAssistant=require('../src/core/investment-assistant-preferences').readAssistantPreferences({enabled:true});
 c.enqueueIntraday([r],new Map([[r,{undo:['original-signal'],modDay:['trendsig']}]]));
 c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});c.flushIntraday();await new Promise(setImmediate);
 assert.deepEqual(e.sends,[]);assert.equal(e.quota.total,0);
 assert.deepEqual(e.releases,['original-signal','trendsig']);
});
test('actual P03 unknown private result retains the original signal and message reservations',async()=>{
 const e=engine(),c=e.c,r=row();let attempts=0;
 c.S.config.investmentAssistant=require('../src/core/investment-assistant-preferences').readAssistantPreferences({enabled:true});
 c.feishuProbeSend=async()=>{attempts++;return {ok:false,msg:'ETIMEDOUT'};};
 c.enqueueIntraday([r],new Map([[r,{undo:['original-signal'],modDay:['trendsig']}]]));c.flushIntraday();
 await new Promise(setImmediate);
 assert.equal(attempts,1);assert.equal(e.quota.total,1);assert.deepEqual(e.releases,[]);
 assert.ok(e.logs.some(entry=>String(entry[0]).includes('未知')));
});
test('an originally missing or prohibited row never becomes an approved historical trigger, including force send',()=>{
 for(const patch of [{quoteAt:null},{canNotify:false},{mode:'simulated'},{volume:0},{receivedAt:at-2000}]){
  const e=engine(),opts=e.c.recommendationSendOptions([row(patch)],{undo:[{code:'000001',type:'pool'}],modDay:'pool'});
  e.set(at+180000);assert.equal(e.c.pushAll('当前可买',true,opts),false);assert.equal(e.sends.length,0);
  assert.equal(e.releases.length,2);
  const rejected=e.logs.find(entry=>entry[0]==='推荐证据未通过·不外发');
  assert.ok(rejected);
  assert.deepEqual(Array.from(rejected[2].extra.codes),['000001']);
  const ref=rejected[2].extra.signalRefs[0];
  assert.equal(ref.code,'000001');assert.equal(ref.signalId,'a'.repeat(64));
  assert.equal(ref.ts,at);assert.equal(ref.type,'趋势票');
  assert.equal(rejected[2].extra.deliveryRejection.stage,'evidence-review');
  assert.equal(rejected[2].extra.deliveryRejection.reason,'unverified-original-trigger');
  assert.equal(e.c._pushLast.ret,false);
  assert.equal(e.c._pushLast.sent,false);
  assert.match(require('../src/core/operational-health-failures').operationalHealthFailures({now:at+180000,lastPush:e.c._pushLast})[0],/正式发送入口/);
 }
});
test('manual resend is an explicit historical observation even when its original row remains fresh',async()=>{
 const e=engine(),opts=e.c.recommendationSendOptions([row()],{private:true},true);
 assert.equal(e.c.pushAll('当前可买 参考止损9.7',true,opts),true);await new Promise(setImmediate);
 assert.match(e.sends[0],/手动历史重发/);assert.doesNotMatch(e.sends[0],/当前可买|参考止损9\.7/);
});
for(const stoppedBy of ['missing private channel','quiet hours','definitive refusal']){
 test(stoppedBy+' returns message quota so another approved recommendation can send',async()=>{
  const e=engine(),{c,quota}=e,accepted=c.feishuProbeSend;
  const message='盘中推送 · 已审核候选';
  const opts=c.recommendationSendOptions([row()],{undo:['stock'],modDay:'pool'});
  c.privReady=()=>stoppedBy!=='missing private channel';
  c.inQuietHours=()=>stoppedBy==='quiet hours';
  c.feishuProbeSend=async()=>({ok:false,msg:'code=19021'});
  assert.equal(c.pushAll(message,false,opts),stoppedBy==='definitive refusal');
  await new Promise(setImmediate);
  assert.equal(quota.total,0);
  assert.equal(quota.by['盘中'],undefined);
  assert.deepEqual(e.releases,['stock','pool']);

  c.privReady=()=>true;
  c.inQuietHours=()=>false;
  c.feishuProbeSend=accepted;
  assert.equal(c.pushAll(message,false,opts),true);
  await new Promise(setImmediate);
  assert.deepEqual(e.sends,[message]);
  assert.equal(quota.total,1);
  assert.equal(quota.by['盘中'],1);
 });
}
test('an unknown private receipt retains the quota and cannot trigger an automatic duplicate',async()=>{
 const e=engine(),{c,quota}=e;
 let attempts=0;
 c.feishuProbeSend=async()=>{attempts++;return {ok:false,msg:'ETIMEDOUT'};};
 const opts=c.recommendationSendOptions([row()],{undo:['stock'],modDay:'pool'});
 assert.equal(c.pushAll('盘中推送 · 已审核候选',false,opts),true);
 await new Promise(setImmediate);
 assert.equal(quota.total,1);
 assert.deepEqual(e.releases,[]);
 assert.equal(c.pushAll('盘中推送 · 已审核候选',false,opts),true);
 assert.equal(attempts,1);
 assert.equal(quota.blocked,1);
});
test('a late refusal leaves the next day quota intact',async()=>{
 const e=engine(),{c,quota}=e;
 let refuse;
 c.feishuProbeSend=()=>new Promise(resolve=>{refuse=resolve;});
 assert.equal(c.pushAll('盘中推送 · 已审核候选',false,c.recommendationSendOptions([row()],{})),true);
 await new Promise(setImmediate);
 e.set(at+86400000);
 assert.equal(c.msgGate('盘中推送 · 新交易日').ok,true);
 refuse({ok:false,msg:'code=19021'});
 await new Promise(setImmediate);
 assert.equal(quota.total,1);
 assert.equal(quota.by['盘中'],1);
});

test('private queue rechecks a newer native price while the frozen signal is still fresh', async () => {
 const e=engine(), initial=row(), text='当前价格10 · 已审核候选';
 vm.runInContext(fn('ingestPx'),e.c);
 e.c.S.lastPx=new Map();
 const opts=e.c.recommendationSendOptions([initial],{private:true,undo:['original-slot']});
 let unblock;
 e.c.feishuProbeSend=async (_id,_secret,body)=>{
  if(body==='占用队列') return new Promise(resolve=>{unblock=resolve;});
  e.sends.push(body);return {ok:true};
 };
 const first=e.c.feishuSendPrivate('占用队列',{});
 assert.equal(e.c.pushAll(text,false,opts),true);
 e.set(at+2000);
 e.c.ingestPx([row({price:11,quoteAt:at+1000,receivedAt:at+2000,canTrade:true})]);
 assert.equal(e.c.S.lastPx.get(initial.code).wireQuote.price,11);
 assert.equal(e.c.reviewRecommendation(opts.recommendationRows[0],'intraday-recommendation',at+2000).canRecommend,true);
 unblock({ok:true});await first;await new Promise(setImmediate);
 assert.deepEqual(e.sends,[],'a known superseding price must stop the queued current-price wording');
 assert.equal(e.quota.total,0);
 assert.deepEqual(e.releases,['original-slot']);
 assert.equal(opts.recommendationRows[0].price,10);
});

test('only a qualified changed quote can supersede current wording, never the original decision',()=>{
 const e=engine(),opts=e.c.recommendationSendOptions([row()]),current='当前价格10';
 const next=row({price:11,quoteAt:at,receivedAt:at});
 const cases=[
  [next,true],
  [{...next,quoteAt:at-1000},true],
  [{...next,price:10},false],
  [{...next,code:'000002'},false],
  [{...next,quoteAt:at-2000},false],
  [{...next,quoteAt:at+1000,receivedAt:at+1000},false],
  [{...next,canNotify:false},false],
  [{...next,sourceConflict:true},false],
  [{...next,mode:'historical'},false]
 ];
 for(const [quote,changed] of cases){
  e.c.S.lastPx=new Map([['000001',{wireQuote:quote}]]);
  const result=e.c.prepareRecommendationDelivery(current,opts,at);
  assert.equal(result.canRecommend,!changed,JSON.stringify(quote));
  if(changed){
   assert.equal(result.kind,'historical-trigger-observation');
   assert.match(result.text,/当时报价10/);
   assert.doesNotMatch(result.text,/当前价格10/);
   assert.equal(result.reason,'CURRENT_PRICE_CHANGED');
  }
 }
 e.c.S.lastPx=new Map([['000001',{wireQuote:next}]]);
 const prohibited=e.c.recommendationSendOptions([row({canNotify:false})]);
 assert.equal(e.c.prepareRecommendationDelivery(current,prohibited,at).ok,false);
 assert.equal(opts.recommendationRows[0].quoteAt,at-1000);
});

test('explicit public transport rechecks the frozen text on retry and before email dispatch',async()=>{
 const e=engine(),{c}=e,opts=c.recommendationSendOptions([row()],{public:true,undo:['public-slot']});
 c.feishuReady=()=>true;c.mailReady=()=>true;c.S.config.qqMail={};c.S.lastPx=new Map();
 vm.runInContext(fn('ingestPx'),c);
 let checks=0,mailCalls=0;
 c.feishuSend=(_text,cb,transport)=>{
  assert.equal(transport.beforeSend().ok,true);checks++;
  e.set(at+2000);
  c.ingestPx([row({price:11,quoteAt:at+1000,receivedAt:at+2000,canTrade:true})]);
  const retry=transport.beforeSend();
  assert.equal(retry.ok,false);assert.match(retry.why,/价格已变化/);checks++;
  cb(false,retry.why);
 };
 c.sendQQMail=()=>{mailCalls++;};
 c.pushAll('当前价格10',false,opts);await new Promise(setImmediate);
 assert.equal(checks,2);assert.equal(mailCalls,0);
 assert.deepEqual(e.releases,['public-slot']);assert.equal(e.quota.total,0);
});

test('private dispatch stores only the canonical successful transport reply as gateway acceptance',async()=>{
 const {classifyFeishuReceipt}=require('../src/core/feishu-receipt');
 const {projectPushLogDelivery}=require('../src/core/notification-delivery-view');
 for(const [reply,expected] of [
  [classifyFeishuReceipt(200,{code:0,StatusCode:0}),'gateway-accepted'],
  [classifyFeishuReceipt(200,{code:0,StatusCode:9499}),'unconfirmed'],
  [{ok:true,msg:'socket timeout'},'unconfirmed'],[{ok:true},'unconfirmed']]){
  const e=engine();let attempts=0;
  e.c.feishuProbeSend=async()=>{attempts++;return reply;};
  e.c.pushAll('function integration fixture',e.c.recommendationSendOptions([row()],{private:true}));
  await new Promise(setImmediate);
  assert.equal(attempts,1);
  const raw=e.logs.find(([status])=>/网关已受理|送达结果未知/.test(status));assert.ok(raw);
  const projection=projectPushLogDelivery({status:raw[0],...raw[2]});
  assert.equal(projection.deliveryStatus,expected);
  assert.equal(projection.receiverConfirmed,false);
  if(reply.ok===true){
   const expectedSent=expected==='gateway-accepted'?true:null;
   const status=require('../src/core/dashboard-view').dashboardView({},null,at,{pushLast:e.c._pushLast});
   assert.equal(e.c._pushLast.sent,expectedSent);
   assert.equal(status.pushes.channels.lastDispatch.sent,expectedSent);
   assert.equal(e.releases.length,0,'an incomplete provider receipt must retain its reservation');
  }
 }
});
