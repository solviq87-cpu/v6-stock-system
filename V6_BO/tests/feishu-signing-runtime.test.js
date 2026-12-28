'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {createRequire}=require('node:module'),serverRequire=createRequire(require.resolve('../server'));
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const source=fs.readFileSync(require.resolve('../server'),'utf8');
const signature='dS97l9LWRDQR1VIj5lOPettZgMRsMjo0vQOh3/zjbbY='; // Independent Python hmac fixture.
function fn(name){const start=source.indexOf('function '+name+'(');assert.ok(start>=0);return source.slice(start,source.indexOf('\n}\n',start)+2);}
function harness(env={},config={}){
 const sent=[];
 const https={request(options,callback){return {on(){return this;},setTimeout(){},destroy(){},end(body){
  sent.push({options,payload:JSON.parse(body.toString())});const handlers={};
  callback({statusCode:200,on(event,handler){handlers[event]=handler;}});
  handlers.data?.(JSON.stringify({code:0,msg:'success'}));handlers.end?.();
 } };}};
 const context={PUSH_LOG:Object.defineProperty([],'archiveOriginal',{value:()=>true}),setTimeout,clearTimeout,feishuSettings:require('../src/server/feishu-settings'),process:{env},S:{config},crypto,Buffer,Date:{now:()=>1599360473000},
  privateOwnerRoute:()=>({channel:env.V6_FEISHU_PRIVATE_WEBHOOK?
   require('../src/server/feishu-settings').channelValues(config,env,'private'):
   {id:'fixture-private-id',secret:'fixture-signing-key',revision:1}}),userConfigStore:{verify:()=>0},isReplica:()=>false,
  feishuTransportScheduler:createFeishuTransportScheduler({setTimer:(run,ms)=>{const timer=setTimeout(run,ms);timer.unref();return timer;}}),
  FSQ:{createQueue:(send,options)=>require('../feishuq').createQueue(send,{...options,
   sleep:(ms,run)=>ms===0?run():setTimeout(run,ms)})},
  classifyFeishuReceipt:require('../src/core/feishu-receipt').classifyFeishuReceipt,
  console:{log(){},error(){}},require:name=>name==='https'?https:
   name==='./src/research/shortline-notice-scheduler'?{noticeAuthorityVersion:()=>0}:serverRequire(name),stripHtmlTags:x=>x};
 vm.createContext(context);
 for(const name of ['feishuChannel','feishuSecId','feishuProbeSend','feishuProbeAuthority','feishuProbe','sendResultUnknown'])vm.runInContext(fn(name),context);
 const start=source.indexOf('const _fsPrivateQueue ='),end=source.indexOf('// 将同一轮触发的信号',start);
 assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end),context);
 return {context,sent,https};
}
test('signed private probe follows the official empty-message HMAC protocol',async()=>{
 for(const sender of ['feishuProbeSend','feishuProbe']){
  const h=harness();const result=await h.context[sender]('fixture-private-id','fixture-signing-key','测试卡片',h.https);
  assert.equal(result.ok,true);assert.equal(h.sent[0].payload.timestamp,'1599360473');assert.equal(h.sent[0].payload.sign,signature);
  assert.equal(h.sent[0].payload.content.text,'测试卡片');assert.equal(h.sent[0].options.hostname,'open.feishu.cn');
 }
});
test('the final transport refuses any replacement robot or signature before I/O',async()=>{
 const h=harness();
 for(const [id,key] of [['replacement-id','fixture-signing-key'],['fixture-private-id','']]){
  const result=await h.context.feishuProbeSend(id,key,'isolated',h.https);
  assert.equal(result.status,'rejected');
 }
 assert.equal(h.sent.length,0);
});
test('ordinary default-private selection push consumes runtime secret without public or email delivery',async()=>{
 const h=harness({V6_FEISHU_PRIVATE_WEBHOOK:new URL('/open-apis/bot/v2/hook/' + 'runtime-private-id', 'https://open.feishu.cn').href,V6_FEISHU_PRIVATE_SECRET:'fixture-signing-key'}, {feishuSecSecret:'wrong-stored-secret'});
 Object.assign(h.context,{prepareRecommendationDelivery:text=>({ok:true,text}),redactSecrets:x=>x,extractStockCodes:()=>[],inManualPush:()=>false,
  isReplica:()=>false,msgGate:()=>({ok:true}),inQuietHours:()=>false,sseSendEdit(){},privReady:()=>true,pushLog(){},feishuSecMask:()=> 'masked',_pushLast:{},
  feishuSend:()=>assert.fail('private message reached public bot'),sendQQMail:()=>assert.fail('private message reached email')});
 vm.runInContext(fn('pushAll'),h.context);assert.equal(h.context.pushAll('fixture research observation',false),true);
 await Promise.resolve();await Promise.resolve();assert.equal(h.sent.length,1);
 assert.ok(h.sent[0].options.path.endsWith('/runtime-private-id'));assert.equal(h.sent[0].payload.sign,signature);
});
test('diagnostics judge the actual private route, independent of public/email setup',()=>{
 const start=source.indexOf('if (diag.replica) diag.verdict =');const end=source.indexOf('\n    if (!sDry)',start);assert.ok(start>0&&end>start);
 for(const privateReady of [true,false]){
  const c={diag:{replica:false,trading:true,quiet:false},feishuSecReady:()=>privateReady,feishuReady:()=>!privateReady,mailReady:()=>!privateReady};
  vm.runInNewContext(source.slice(start,end),c);
  assert.match(c.diag.verdict,privateReady?/未确认手机送达/:/私密推送通道或本人绑定未核验/);
 }
});
