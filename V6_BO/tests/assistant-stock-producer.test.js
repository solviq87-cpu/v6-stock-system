'use strict';

// Actual pushAll, original evidence reviews, private/public queues and quota.
// Only the clock, known-empty news source, private state and gateway are isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const {createRequire}=require('node:module');
const {spawnSync}=require('node:child_process');
const {createQueue}=require('../feishuq');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {createAssistantSendAuthority}=require('../src/server/assistant-send-authority');
const serverPath=require.resolve('../server.js'),baseDir=path.dirname(serverPath),realRequire=createRequire(serverPath);
const source=fs.readFileSync(process.env.FAYO_STOCK_SERVER_SOURCE||serverPath,'utf8');
const NOW=Date.parse('2026-11-30T02:00:00Z');
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function section(start,end){const a=source.indexOf(start),b=source.indexOf(end,a);assert.ok(a>=0&&b>a,start);return source.slice(a,b);}
function fixture({preferences,holdings=[],watchlist=[]}={}){
  const f={now:NOW,waits:[],slots:[],sent:[],publicSent:[],mail:[],logs:[],releases:[],watch:watchlist.map(code=>({code})),
    holdings:holdings.map(code=>({code})),primary:true,ready:true,manual:false,revision:1,configReads:0,privateReads:0,
    transport:{ok:true,msg:'isolated acceptance'},mailOn:false,queues:[],grantChecks:0};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.now]));}static now(){return f.now;}}
  const S={config:preferences===undefined?{}:{investmentAssistant:readAssistantPreferences(preferences)},lastPx:new Map(),
    stocks:[{code:'000001',name:'隔离甲股'},{code:'600000',name:'隔离乙股'}],sectors:[{name:'银行'},{name:'新能源'}]};
  const queue=(send,options={})=>{const q=createQueue(send,{...options,now:()=>f.now,minGap:0,
    sleep:(_ms,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer(){}});f.queues.push(q);return q;};
  const c=require('./helpers/notice-archive-fixture').createContext({Date:Clock,require:realRequire,structuredClone,process:{env:{}},S,
    userConfigStore:{verify(){f.configReads++;return f.revision;}},
    HD:{get raw(){f.privateReads++;return {items:f.holdings};}},fastStockWatch:{read(){f.privateReads++;return f.watch;}},
    FSQ:{createQueue:queue},feishuTransportScheduler:{schedule:slot=>f.slots.push(slot)},
    redactSecrets:text=>text,inManualPush:()=>f.manual,isReplica:()=>!f.primary,inQuietHours:()=>false,
    todayStr:()=>new Date(f.now).toISOString().slice(0,10),_govCfg:key=>key==='pushDailyMsgs'?100:0,
    sseSendEdit(){},sseSend(){},privReady:()=>f.ready,
    feishuChannel:kind=>({id:kind==='public'?'isolated-public':'isolated-private',secret:'',revision:1}),
    feishuSecId:()=> 'isolated-private',feishuSecMask:()=> 'isolated',feishuReady:()=>true,mailReady:()=>f.mailOn,
    feishuProbeSend:async(_id,_secret,text)=>{f.sent.push(text);return f.transport;},
    sendQQMail:async input=>{f.mail.push(input.text);},
    pushLog:(...args)=>f.logs.push(args),_pushLast:{},govReleaseAll:rows=>f.releases.push(...rows),modDayRelease:key=>f.releases.push(key),
    console:{log(){},warn(){},error(){}}});
  require('./helpers/news-known-empty-fixture').install(c);
  for(const name of ['reviewRecommendation','reviewSnapshotFields','freezeRecommendationRows','recommendationSendOptions',
    'prepareRecommendationDelivery','extractStockCodes','pushAll','sendResultUnknown','feishuProbeAuthority'])
    vm.runInContext(fn(name),c);
  vm.runInContext(section('const MSG_CAP =','// ⛔⛔ 返回值语义'),c);
  vm.runInContext(section('const _fsPrivateQueue =','// 将同一轮触发的信号'),c);
  c._fsQueue=queue((text,done)=>{f.publicSent.push(text);done(f.transport.ok,f.transport.msg);},
    {scheduleAttempt:(_text,attempt)=>f.slots.push(attempt)});
  f.row=(patch={})=>({code:'000001',name:'隔离甲股',price:10,sector:'银行',quoteAt:f.now-1000,receivedAt:f.now,
    mode:'public-live-unverified',quoteSource:'isolated-original',canNotify:true,amount:1e8,volume:10000,
    ts:f.now,signalId:'a'.repeat(64),type:'趋势票',...patch});
  f.options=(kind='current',patch={},rows=[f.row()])=>kind==='dated'
    ?c.newsRecommendationSendOptions(rows,{private:true,undo:['original-stock'],modDay:'original-module',...patch})
    :c.recommendationSendOptions(rows,{private:true,undo:['original-stock'],modDay:'original-module',...patch},kind==='historical');
  f.text='原结构化股票观察：隔离甲股(000001)';
  f.push=(options=f.options(),text=f.text,force=false)=>c.pushAll(text,force,options);
  f.dispatch=async()=>{
    for(let turn=0;turn<20;turn++){
      while(f.waits.length)f.waits.shift()();while(f.slots.length)f.slots.shift().run();
      await new Promise(setImmediate);if(!f.waits.length&&!f.slots.length)break;
    }
  };
  f.quota=vm.runInContext('MSG_STAT',c);f.c=c;f.S=S;
  return f;
}
function none(f){assert.equal(f.sent.length+f.publicSent.length+f.mail.length,0);}
function early(f){none(f);assert.equal(f.quota.total,0);assert.equal(f.quota.blocked,0);assert.deepEqual(f.releases,['original-stock','original-module']);}

test('shared stock boundary preserves all three original delivery kinds for a legacy user',async()=>{
  for(const kind of ['current','historical','dated']){
    const f=fixture();assert.equal(f.push(f.options(kind)),true);await f.dispatch();assert.equal(f.sent.length,1,kind);
    assert.equal(f.quota.total,1);assert.equal(f.privateReads,0);assert.deepEqual(f.releases,[]);
  }
});
test('saved assistant disabled blocks each structurally identified stock delivery before message quota',async()=>{
  for(const kind of ['current','historical','dated']){
    const f=fixture({preferences:{enabled:false}});f.push(f.options(kind));await f.dispatch();early(f);
  }
});
test('saved stock category is consumed by the actual common sender',async()=>{
  const f=fixture({preferences:{enabled:true,categories:{stock:false}}});f.push();await f.dispatch();early(f);
});
test('unmapped stock modes cannot borrow a score, caller approval or opportunity level',async()=>{
  for(const mode of ['important-opportunities','risk-only','market-summary','ai-research']){
    const f=fixture({preferences:{enabled:true,mode}}),rows=[f.row({opportunityLevel:1,approved:true,prob:99})];
    f.push(f.options('current',{opportunityLevel:1},rows));await f.dispatch();early(f);
  }
});
test('a matching complete holdings stock message still sends through the original queue',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});f.push();
  assert.equal(f.sent.length,0);await f.dispatch();assert.equal(f.sent.length,1);assert.deepEqual(f.releases,[]);
});
test('the common holdings filter checks all original rows and all codes in the body',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  f.push(f.options('current',{},[f.row(),f.row({code:'600000',name:'隔离乙股'})]),f.text+'，隔离乙股(600000)');
  await f.dispatch();early(f);
});
test('an extra body code cannot escape watch scope through a shorter recommendationRows array',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'watchlist-only'},watchlist:['000001']});
  f.push(f.options(),f.text+'，另有证券 600000');await f.dispatch();early(f);
});
test('a known extra stock name in the rendered message is part of its scope',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  f.push(f.options(),f.text+'，同板强势：隔离乙股');await f.dispatch();early(f);
});
test('a name-only historical producer without complete rendered identities stays unknown in a personal mode',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});
  f.push(f.options('dated'),'隔离甲股，同板强势名单未提供代码');await f.dispatch();early(f);
});
test('matching original industry evidence allows the complete structured stock message',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'industries-only',industries:['银行']}});f.push();
  await f.dispatch();assert.equal(f.sent.length,1);assert.deepEqual(f.releases,[]);
});
test('an extra body stock without an original frozen industry cannot inherit another stocks industry',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'industries-only',industries:['银行']}});
  f.push(f.options(),f.text+'，另有证券 600000');await f.dispatch();early(f);
});
test('conflicting or missing original industry rows cannot be replaced by current market classification',async()=>{
  for(const patch of [{sector:'新能源'},{sector:null},{sector:'银行',industry:'新能源'}]){
    const f=fixture({preferences:{enabled:true,mode:'industries-only',industries:['银行']}});
    f.push(f.options('current',{},[f.row(patch)]));await f.dispatch();early(f);
  }
});
test('explicit industry references in the complete body are included in the subscription check',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'industries-only',industries:['银行']}});
  f.push(f.options(),f.text+'，新能源板块观察');await f.dispatch();early(f);
});
test('a current holdings withdrawal during queue wait blocks the frozen message and releases once',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']});f.push();f.holdings=[];
  await f.dispatch();none(f);assert.equal(f.quota.total,0);assert.deepEqual(f.releases,['original-stock','original-module']);
});
test('a current watchlist withdrawal during queue wait blocks the original dispatch',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'watchlist-only'},watchlist:['000001']});f.push();f.watch=[];
  await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('saved preferences removed after admission cannot restore legacy allowance',async()=>{
  const f=fixture({preferences:{enabled:true}});f.push();delete f.S.config.investmentAssistant;
  await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('the original beforeSend callback is followed by another current subscription check',async()=>{
  const f=fixture({preferences:{enabled:true}});let calls=0;
  f.push(f.options('current',{beforeSend(){calls++;f.S.config.investmentAssistant.categories.stock=false;return {ok:true};}}));
  await f.dispatch();early(f);assert.ok(calls>=1);
});
test('an original Promise with a forged ok field cannot serve as a synchronous stock callback',async()=>{
  const f=fixture({preferences:{enabled:true}});
  f.push(f.options('current',{beforeSend:()=>Object.assign(Promise.resolve({ok:true}),{ok:true})}));
  await f.dispatch();early(f);
});
test('an original synchronous veto is preserved by the shared stock guard',async()=>{
  const f=fixture({preferences:{enabled:true}});f.push(f.options('current',{beforeSend:()=>({ok:false,why:'原风险未通过'})}));
  await f.dispatch();none(f);assert.equal(f.quota.total,0);assert.deepEqual(f.releases,['original-stock','original-module']);
});
test('force and existing manual permission cannot turn a disabled stock subscription into approval',async()=>{
  const f=fixture({preferences:{enabled:false}});f.manual=true;
  f.push(f.options('current',{manual:true,priority:'P0',urgent:true}),f.text,true);await f.dispatch();early(f);
});
test('the shared stock layer retains the original final quote and news vetoes',async()=>{
  for(const change of ['quote','news']){
    const f=fixture({preferences:{enabled:true}});f.push();
    if(change==='quote')f.now+=16000;else f.c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
    await f.dispatch();none(f);assert.equal(f.quota.total,0);assert.deepEqual(f.releases,['original-stock','original-module']);
  }
});
test('an I/O outcome unknown keeps every original reservation and does not retry',async()=>{
  const f=fixture({preferences:{enabled:true}});f.transport={ok:false,msg:'送达结果未知：socket timeout'};
  f.push();await f.dispatch();assert.equal(f.sent.length,1);assert.equal(f.quota.total,1);assert.deepEqual(f.releases,[]);
  assert.equal(f.queues.reduce((n,q)=>n+q.stats().retried,0),0);
});
test('an original risk message without a structured stock delivery is not classified by its title or security code',async()=>{
  const f=fixture({preferences:{enabled:false}});f.push({private:true},'账户独立风险预警：隔离甲股(000001)');
  await f.dispatch();assert.equal(f.sent.length,1);assert.deepEqual(f.releases,[]);
});
test('fabricated assistant capability flags cannot bypass either original grant validation or stock preferences',async()=>{
  const f=fixture({preferences:{enabled:false}});
  f.c.investmentAssistantSendAuthority=createAssistantSendAuthority({review:()=>({decision:'deny'}),now:()=>f.now});
  const result=f.push(f.options('current',{assistantEventId:'a'.repeat(64),assistantAdmission:{priority:'P0'}}),f.text,true);
  assert.equal(result,false);await f.dispatch();none(f);assert.equal(f.quota.total,0);
});
test('a common public stock queue repeats subscription review before its actual gateway attempt',async()=>{
  const f=fixture({preferences:{enabled:true}});f.push(f.options('current',{public:true,private:false}));
  f.S.config.investmentAssistant.categories.stock=false;await f.dispatch();none(f);
  assert.equal(f.quota.total,0);assert.deepEqual(f.releases,['original-stock','original-module']);
});
test('public and optional email dispatch cannot skip changes made inside the original stock callback',async()=>{
  const f=fixture({preferences:{enabled:true}});f.mailOn=true;
  f.S.config.qqMail={user:'isolated',authCode:'isolated',to:'isolated@example.test'};
  f.push(f.options('current',{public:true,private:false,beforeSend(){f.S.config.investmentAssistant.enabled=false;return true;}}));
  await f.dispatch();early(f);
});
test('mutating caller arrays after queueing cannot move a previously rendered stock into the new selected scope',async()=>{
  const f=fixture({preferences:{enabled:true,mode:'holdings-only'},holdings:['000001']}),options=f.options();
  f.push(options);options.recommendationRows=f.options('current',{},[f.row({code:'600000'})]).recommendationRows;
  options.newsRecommendationRows=f.c.freezeNewsRecommendationRows([f.row({code:'600000'})]);f.holdings=[{code:'600000'}];
  await f.dispatch();none(f);assert.equal(f.quota.total,0);
});

test('a preference record first observed inside the original callback cannot later disappear into legacy mode',async()=>{
  const f=fixture();let seen=false;
  f.push(f.options('current',{beforeSend(){if(!seen){seen=true;f.S.config.investmentAssistant=readAssistantPreferences({enabled:true});}return true;}}));
  delete f.S.config.investmentAssistant;await f.dispatch();none(f);assert.equal(f.quota.total,0);
});

test('the actual stock sender keeps valid assistant capabilities under their own current review chain',async()=>{
  for(const revoke of [false,true]){
    const f=fixture({preferences:{enabled:false}}),eventId='d'.repeat(64);let current=true,reviews=0;
    // A deliberately isolated policy provider tests routing ownership only; it
    // is not a production approval of the source, stock or disabled settings.
    const policy={decision:'allow',ruleVersion:'isolated-stock-routing',eventId,category:'B',priority:'P1',
      expiresAt:NOW+60000,privacy:'private',reasonCodes:[],sourcePolicy:{schemaVersion:1,messageId:'b'.repeat(64),
        category:'B01',priority:'P1',generatedAt:NOW,expiresAt:NOW+60000,eventId,eventVersion:1,phase:'first',
        severity:'info',privateChannel:true,sensitiveKind:'private',bypassOrdinaryQuota:false,urgent:false,purpose:'assistant-summary'}};
    const authority=createAssistantSendAuthority({review:()=>{reviews++;return structuredClone(policy);},now:()=>f.now});
    f.c.investmentAssistantSendAuthority=authority;
    const options=f.options('current',{assistantEventId:eventId,assistantEvent:{eventId,judgedAt:NOW,center:'stock'},
      assistantReport:{expiresAt:NOW+60000},assistantPolicy:policy,expiresAt:NOW+60000,beforeSend:()=>({ok:current})});
    options.assistantAdmission=authority.issue(f.text,options);assert.ok(options.assistantAdmission);
    assert.equal(f.push(options),true);if(revoke)current=false;await f.dispatch();
    assert.equal(f.sent.length,revoke?0:1);assert.ok(reviews>=3);
  }
});

test('rejected asynchronous original stock callbacks are synchronously denied without an unhandled rejection',()=>{
  const script=[
    "const assert=require('node:assert/strict');const {createStockProducerGuard}=require('./src/server/assistant-stock-producer');",
    "const gate=createStockProducerGuard({delivery:{ok:true,kind:'dated-stock-observation',newsRows:[{code:'000001'}]},",
    "options:{beforeSend:()=>Promise.reject(Error('isolated-original-review-failure'))},text:'000001',bodyCodes:['000001'],",
    "readConfiguration:()=>({configured:false})});",
    "assert.equal(gate.beforeSend().ok,false);setImmediate(()=>process.stdout.write('rejected-and-drained'));"
  ].join('\n');
  const child=spawnSync(process.execPath,['--unhandled-rejections=strict','-e',script],{cwd:baseDir,encoding:'utf8'});
  assert.equal(child.status,0,child.stderr);assert.match(child.stdout,/rejected-and-drained/);
});

for(const kind of ['public-quote','private-dated-news'])
test('the original source check follows a stock callback that changes final dispatch evidence: '+kind,async()=>{
  const f=fixture({preferences:{enabled:true}});let dispatching=false;
  const options=f.options(kind==='public-quote'?'current':'dated',{
    ...(kind==='public-quote'?{public:true,private:false}:{}),beforeSend(){
      if(dispatching){
        if(kind==='public-quote')f.now=NOW+16000;
        else f.c.newsEvidenceCurrent=()=>({unknown:true,latest:new Map()});
      }
      return true;
    }});
  f.push(options);dispatching=true;await f.dispatch();none(f);
  assert.equal(f.quota.total,0);assert.deepEqual(f.releases,['original-stock','original-module']);
});

// SYS06. The queue can outlive the price cache snapshot used at preparation.
test('a same-feed withdrawal survives a retry, a staged clone and both mode spellings without consuming another use',async()=>{
 for(const warm of [false,true])for(const correction of [
  {canNotify:false},{feed:{quality:{canNotify:false}}},{sourceReceipt:{canNotify:false}},
  {revoked:true},{sourceReceipt:{quality:{withdrawn:true}}},{canTrade:false},{partial:true}
 ]){
  const f=fixture(),row=f.row({quoteSource:'tencent',canTrade:true,preClose:10});
  vm.runInContext(fn('ingestPx'),f.c);
  if(warm)f.c.ingestPx([row]);
  assert.ok(f.push(f.options('current',{},[row])));
  f.now+=3;
  const {mode,...same}=row;
  f.c.ingestPx([{...same,quoteMode:mode,...correction,receivedAt:f.now}]);
  const copy=f.S.lastPx.clonePriceCache();
  f.S.lastPx.clear();
  f.S.lastPx=copy;
  f.c.ingestPx([{...row,receivedAt:f.now}]);
  const contract=realRequire('./src/core/quote-observation-view');
  if(contract.quoteUseEligibility({...row,...correction},f.now).canTrade)
   assert.ok(contract.quoteUseEligibility(copy.get(row.code).wireQuote,f.now).canTrade);
  await f.dispatch();early(f);
  f.now+=10;
  const next={...row,quoteAt:f.now-1,receivedAt:f.now,ts:f.now,signalId:'b'.repeat(64)};
  f.c.ingestPx([next]);
  assert.ok(f.push(f.options('current',{},[next])));
  await f.dispatch();
  assert.equal(f.sent.length,1);
  assert.equal(f.quota.total,1);
 }
});

test('a shorter same-tick expiry is retained at dispatch, without borrowing a newer quote or another provider',async()=>{
 for(const delta of [0,1])for(const source of ['tencent','eastmoney']){
  const f=fixture(),row=f.row({quoteSource:'tencent',canTrade:true,preClose:10});
  vm.runInContext(fn('ingestPx'),f.c);
  assert.ok(f.push(f.options('current',{},[row])));
  f.c.ingestPx([{...row,quoteSource:source,feed:{quality:{validUntil:f.now+10}}}]);
  f.now+=10+delta;
  f.c.ingestPx([{...row,quoteAt:f.now-1,receivedAt:f.now}]);
  await f.dispatch();
  if(delta===1&&source==='tencent')early(f);
  else assert.equal(f.sent.length,1);
 }
});

test('a private adapter reread must not start a request for an expired quote or relabel local refusal as a gateway attempt',async()=>{
 for(const change of ['late','expiry','channel','recipient','unchanged']){
  const f=fixture(),c=f.c,original=c.feishuChannel,receipts=[];
  let reserved=false,reads=0,requests=0;
  c.PUSH_LOG=Object.assign([],{archiveOriginal(rows){
   receipts.push(...structuredClone(rows));
   if(rows[0].extra.deliveryReservation.phase==='reserved')reserved=true;
   return true;
  }});
  c.feishuChannel=kind=>{
   const channel=original(kind);
   if(!reserved||++reads!==2)return channel;
   if(change==='late')f.now+=14001;
   if(change==='expiry')f.now+=100;
   if(change==='recipient')return {...channel,id:'isolated-replacement'};
   return change==='channel'?{...channel,revision:channel.revision+1}:channel;
  };
  const sink={request(){requests++;throw Error('in-memory adapter');}};
  const load=c.require;
  Object.assign(c,{Buffer,setTimeout:()=>0,clearTimeout(){},
   require:name=>name==='https'||name==='node:https'?sink:load(name)});
  vm.runInContext(fn('feishuProbeSend'),c);
  const row=f.row(change==='expiry'?{sourceReceipt:{quality:{expiresAt:NOW+100}}}:{});
  assert.ok(f.push(f.options('current',{},[row])));
  await f.dispatch();none(f);
  const receipt=realRequire('./src/server/feishu-archive-admission').readArchivedFeishuAdmission(receipts,
    receipts[0].extra.deliveryReservation.eventId);
  assert.equal(receipt.ok,true);
  assert.equal(receipt.receiverConfirmed,false);
  assert.equal(receipt.canRetry,false);
  assert.equal(requests,Number(change==='unchanged'),change);
  if(change!=='unchanged'){assert.equal(receipt.gatewayStatus,null,change);early(f);}
 }
});
