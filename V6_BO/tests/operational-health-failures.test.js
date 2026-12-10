'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {operationalHealthFailures:read}=require('../src/core/operational-health-failures');
const now=Date.parse('2026-12-10T06:00:00Z');
test('recent actual failure is visible, zero results and old failures are not faults',()=>{
 const rows=read({now,labels:{pool:'精选池',zero:'零结果',old:'旧失败'},tasks:{pool:{ok:false,t:now,error:'PRIVATE_WEBHOOK'},zero:{ok:true,n:0,t:now},old:{ok:false,t:now-900001}}});
 assert.equal(rows.length,1);assert.match(rows[0],/精选池/);assert.doesNotMatch(rows[0],/PRIVATE_WEBHOOK/);
});
test('missing news coverage and rejected push are distinct from gateway acceptance',()=>{
 assert.equal(read({now,news:{status:'unknown',checkedAt:now},lastPush:{ret:false,t:now}}).length,2);
 assert.equal(read({now,lastPush:{ret:true,sent:true,t:now}}).length,0);
});
test('unknown labels, future clocks and invalid clocks cannot produce notices',()=>{
 assert.deepEqual(read({now,tasks:{unknown:{ok:false,t:now}}}),[]);
 assert.deepEqual(read({now,lastPush:{ret:false,t:now+1}}),[]);
 assert.deepEqual(read({now:NaN}),[]);
 assert.deepEqual(read({now:Number.MAX_SAFE_INTEGER}),[]);
});

test('actual original pool execution failure reaches health collector without TASK_RULE or raw errors',async()=>{
 const trace=require('../src/core/runtime-trace').createRuntimeTrace({clock:()=>now});
 await assert.rejects(trace.async('task.pool',async()=>{throw Error('PRIVATE_TOKEN_AND_URL');}));
 const rows=read({now,trace:trace.read({recent:128})});
 assert.equal(rows.length,1);assert.match(rows[0],/精选池扫描/);assert.doesNotMatch(rows[0],/PRIVATE_TOKEN|URL/);
 await trace.async('task.pool',async()=>{});
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);
});
test('source unknown is visible while normal zero results, superseded and active stages are not faults',async()=>{
 const trace=require('../src/core/runtime-trace').createRuntimeTrace({clock:()=>now});
 await trace.async('market.history',async span=>span.mark('unknown','SOURCE_UNAVAILABLE'));
 assert.match(read({now,trace:trace.read({recent:128})})[0],/历史行情采集/);
 await trace.async('market.history',async span=>span.mark('skipped','NO_CANDIDATE'));
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);
 const active=trace.begin('task.pool');
 assert.deepEqual(read({now,trace:trace.read({recent:128})}),[]);active.end();
});
test('trace requires bounded original scope, allowed stage and valid nonfuture interval',()=>{
 const span={stage:'task.pool',status:'failed',startedAt:now-2,finishedAt:now};
 const trace={schemaVersion:1,scope:'this-process-observed-stages',spans:[span]};
 assert.equal(read({now,trace}).length,1);
 for(const changed of [{scope:'client-supplied'},{spans:Array(129).fill(span)},
  {spans:[{...span,stage:'unregistered PRIVATE'}]},{spans:[{...span,finishedAt:now+1}]},
  {spans:[{...span,startedAt:now+1}]},{spans:[{...span,finishedAt:now-900001,startedAt:now-900002}]}])
  assert.deepEqual(read({now,trace:{...trace,...changed}}),[]);
});

test('the original funds supplement reports incomplete evidence without leaking supplier errors or claiming current time',()=>{
 const fundsSupplement={schemaVersion:1,provider:'eastmoney',startedAt:now-1000,finishedAt:now,status:'partial',requested:422,returned:100,completeTodayRows:99,error:'PRIVATE_TOKEN'};
 const rows=read({now,fundsSupplement});assert.equal(rows.length,1);assert.match(rows[0],/99\/422/);assert.match(rows[0],/不代表原始资金时点/);assert.doesNotMatch(rows[0],/PRIVATE_TOKEN/);
 for(const changes of [{status:'observed',completeTodayRows:422},{status:'empty-request',requested:0},{provider:'other'},
  {finishedAt:now+1},{finishedAt:now-900001,startedAt:now-900002},{completeTodayRows:-1},{requested:701},{completeTodayRows:423}])
  assert.deepEqual(read({now,fundsSupplement:{...fundsSupplement,...changes}}),[]);
 assert.match(read({now,fundsSupplement:{...fundsSupplement,status:'unavailable',completeTodayRows:0}})[0],/0\/422/);
});

test('a prior scan/news warning does not suppress the original private funds warning and repeated warnings stay bounded',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const a=source.indexOf('  const _healthAlerted = {};'),b=source.indexOf('  // —— 补推：每日复盘',a);assert.ok(a>0&&b>a);
 const calls=[],context=vm.createContext({Date,_bootAt:now,todayStr:()=> '20261210',pushedToday:()=>false,pushAll:(...args)=>{calls.push(args);return true;}});
 vm.runInContext(source.slice(a,b)+"\n_healthAlert('operational','扫描与供数','news missing');_healthAlert('funds','资金补采','0/422','原调度退避');_healthAlert('funds','资金补采','0/422');",context);
 assert.equal(calls.length,2);assert.equal(calls[1][2].private,true);assert.match(calls[1][0],/资金补采/);assert.match(calls[1][0],/原调度退避/);
 assert.doesNotMatch(calls[1][0],/面板手动补发/);
});

test('actual asynchronous failure and uncertain outcomes reach health with distinct labels, not a fake delivery result',()=>{
 const failed=read({now,lastPush:{ret:true,sent:false,why:'私密通道拒收（禁止公开退回）',t:now}});
 assert.equal(failed.length,1);assert.match(failed[0],/排队发送未成功/);
 const unknown=read({now,lastPush:{ret:true,sent:false,why:'私密通道结果未知',t:now}});
 assert.equal(unknown.length,1);assert.match(unknown[0],/结果未知/);assert.doesNotMatch(unknown[0],/返回拒绝/);
 assert.deepEqual(read({now,lastPush:{ret:true,sent:null,why:'私密通道异步发送中',t:now}}),[]);
 assert.deepEqual(read({now,lastPush:{ret:true,sent:true,t:now}}),[]);
});

test('the original health sender consumes real private audit receipts and retains unknown or accepted claims',()=>{
 const fs=require('node:fs'),vm=require('node:vm'),source=fs.readFileSync(require.resolve('../server.js'),'utf8');
 const a=source.indexOf('  const _healthAlerted = {};'),b=source.indexOf('  // —— 补推：每日复盘',a);
 const fa=source.indexOf('function sendResultUnknown('),fb=source.indexOf('\n}\n',fa)+2;assert.ok(a>0&&b>a&&fa>0);
 const {createFeishuDeliveryAudit}=require('../src/server/feishu-delivery-audit');
 for(const outcome of ['rejected','unknown','accepted']){
  const jobs=[],context=vm.createContext({Date,_bootAt:now,todayStr:()=> '20261210',pushedToday:()=>false,
   pushAll:(...args)=>{jobs.push(args);return true;}});
  vm.runInContext(source.slice(fa,fb)+'\n'+source.slice(a,b)+"\n_healthAlert('funds','资金补采','0/422');",context);
  const audit=createFeishuDeliveryAudit({recipientClass:'private',channelRevision:1,authority:{epoch:1,revision:1},capturedAt:now,clock:()=>now});
  const attempt=audit.attempt();audit.receipt(attempt,outcome);
  jobs[0][2].onReceipt({ok:outcome==='accepted',msg:outcome==='accepted'?'ok':outcome==='unknown'?'送达结果未知：timeout':'code=9499',deliveryAudit:audit.settle(outcome)});
  vm.runInContext("_healthAlert('funds','资金补采','0/422');",context);
  assert.equal(jobs.length,outcome==='rejected'?2:1,outcome);
 }
});

test('the actual minute tick captures failures before sending and does not suppress later faults with an early news warning',async()=>{
 const fs=require('node:fs'),vm=require('node:vm'),{createRequire}=require('node:module'),serverPath=require.resolve('../server.js'),source=fs.readFileSync(serverPath,'utf8');
 const a=source.indexOf('  const _healthAlerted = {};'),b=source.indexOf('  // —— 补推：每日复盘',a);
 const fa=source.indexOf('function sendResultUnknown('),fb=source.indexOf('\n}\n',fa)+2;
 const ta=source.indexOf('  const _pushHealthTick = async () => {'),tb=source.indexOf('\n  };',ta)+5;assert.ok(ta>0&&tb>ta);
 class Clock extends Date{constructor(...args){super(...(args.length?args:[now]));}static now(){return now;}}
 const jobs=[],load=createRequire(serverPath),context=vm.createContext({Date:Clock,_bootAt:now,todayStr:()=> '20261210',pushedToday:()=>false,
  isReplica:()=>false,_taskState:{},TASK_RULE:{scan:'原扫描'},PUSH_HEALTH_RULE:[],_pushLast:{ret:true,sent:true,t:now},
  S:{news:{riskSnapshot:{status:'unknown',checkedAt:now}},bigMoney:{}},
  require:name=>name==='./src/core/runtime-trace'?{read:()=>({schemaVersion:1,scope:'this-process-observed-stages',spans:[]})}:load(name),
  pushAll:(...args)=>{jobs.push(args);context._pushLast={ret:true,sent:true,t:now};return true;}});
 vm.runInContext(source.slice(fa,fb)+'\n'+source.slice(a,b)+'\n'+source.slice(ta,tb),context);
 await vm.runInContext('_pushHealthTick()',context);assert.equal(jobs.length,1);assert.match(jobs[0][0],/新闻供数/);
 context._taskState.scan={ok:false,t:now};context._pushLast={ret:true,sent:false,why:'私密通道拒收',t:now};
 context.S.bigMoney.fundsSupplement={schemaVersion:1,provider:'eastmoney',status:'unavailable',startedAt:now-1,finishedAt:now,requested:422,completeTodayRows:0};
 await vm.runInContext('_pushHealthTick()',context);assert.equal(jobs.length,4);
 for(const label of ['新闻供数','发送异常','扫描与供数','资金补采'])assert.equal(jobs.filter(job=>job[0].includes('健康告警 · '+label)).length,1,label);
 assert.ok(jobs.every(job=>job[2].private===true));
});
