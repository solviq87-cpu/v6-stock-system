'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {RETRY_MS,reviewSourceSession,limitReviewVerificationDue}=require('../src/core/limit-review-verification');
const {createMarketSourceCadence}=require('../src/core/market-source-cadence');
const {auditLimitPoolRows}=require('../src/core/limit-review-pool');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(serverFile,'utf8'),localRequire=createRequire(serverFile);
const now=Date.parse('2026-11-15T01:00:00+08:00'),day='2026-11-13';
const functionText=name=>{const start=source.indexOf('async function '+name+'(');assert.ok(start>=0);return source.slice(start,source.indexOf('\n}',start)+2);};

function fixture({failWrite=false,badReadback=false,failSources=false}={}){
 let instant=now,emCalls=0,clsCalls=0,writes=0,saved='previous';
 const receivedAt=now-1000;
 const rows=['600101','600102'].map((code,index)=>({code,name:'合成样本'+index,src:'em',sector:'合成材料',
  firstSeal:index?'093001':'092501',tradeDate:day,sourceTradeDate:day,receivedAt,
  poolEvidence:{source:'em',scope:'eastmoney-limit-up-pool',tradeDate:day,receivedAt}}));
 rows.poolMeta=auditLimitPoolRows(rows,{totalCount:2,tradeDate:day,receivedAt});
 const cls={status:'available',complete:true,source:'cls',tradeDate:day,receivedAt,totalCount:2,fetchedCount:2,uniqueCount:2,
  items:rows.map(row=>({...row,src:'cls',source:'cls'}))};
 const oldPool=[{code:'600000',name:'原策略池',tradeDate:day}];
 const state={stocks:[],ztPool:oldPool,ztDay:'20261113',ztReviewPool:[{code:'600099',tradeDate:day,heldRecord:true}],
  ztReviewPoolMeta:{tradeDate:day,status:'retained'},ztReviewVerification:null,account:{cash:12345,orders:[{id:'keep-original'}]}};
 class Clock extends Date{static now(){return instant;}}
 const ctx=vm.createContext({Date:Clock,S:state,SECTORS_ZT_MS:30000,ZTPOOL_SNAP_FILE:'readonly-snapshot',
  dataTradeDay:async()=>day,A:{countsInZtTally:()=>true,isJunkName:()=>false},
  em:{fetchZTPool:async()=>{emCalls++;if(failSources)throw Error('source unavailable');return rows;}},
  readMarketSource:createMarketSourceCadence(()=>instant),
  require:name=>name==='./src/core/cls-limit-up-pool'?{fetchClsLimitPool:async()=>{clsCalls++;if(failSources)throw Error('source unavailable');return cls;}}:localRequire(name),
  atomicWrite(file,text){assert.equal(file,'readonly-snapshot');writes++;if(failWrite)return false;saved=text;return true;},
  fs:{readFileSync(file){assert.equal(file,'readonly-snapshot');return badReadback?'wrong bytes':saved;}}});
 vm.runInContext(functionText('refreshLimitReviewEvidence'),ctx);
 return {state,rows,run:ctx.refreshLimitReviewEvidence,advance(ms){instant+=ms;},counts:()=>({emCalls,clsCalls,writes}),saved:()=>saved};
}

test('休市午夜使用上个交易日收盘档，不因本机日期变更重复换档',()=>{
 assert.equal(reviewSourceSession(day,now),'20261113:close');
 assert.equal(reviewSourceSession('20261113',Date.parse(day+'T10:00:00+08:00')),'20261113:session');
 for(const value of ['2026-02-30','2026-11-16',null])assert.throws(()=>reviewSourceSession(value,now));
});

test('缺证据和重启保留态需要核验，失败冷却及倒退时钟不重新派发',()=>{
 assert.equal(limitReviewVerificationDue(null,null,now),true);
 assert.equal(limitReviewVerificationDue({status:'retained'},null,now),true);
 assert.equal(limitReviewVerificationDue(null,{status:'checking',attemptedAt:now},now),false);
 const attempt={status:'failed',attemptedAt:now,finishedAt:now+1000};
 assert.equal(limitReviewVerificationDue(null,attempt,now+RETRY_MS),false);
 assert.equal(limitReviewVerificationDue(null,attempt,now-1),false);
 assert.equal(limitReviewVerificationDue(null,attempt,now+RETRY_MS+1000),true);
 assert.equal(limitReviewVerificationDue(null,null,NaN),false);
});

test('实际核验函数只更新只读池，保存回读后才发布成功，健康闭市资料不反复采集',async()=>{
 const f=fixture(),strategy=JSON.stringify(f.state.ztPool),account=JSON.stringify(f.state.account);
 const result=await f.run();
 assert.equal(result.status,'available');assert.equal(result.canTrade,false);assert.equal(result.canNotify,false);
 assert.equal(f.state.ztReviewPool.length,2);assert.equal(f.state.ztReviewPoolMeta.providerComplete,true);
 assert.equal(JSON.stringify(f.state.ztPool),strategy);assert.equal(JSON.stringify(f.state.account),account);
 assert.equal(f.state.ztDay,'20261113');
 assert.equal(JSON.parse(f.saved()).reviewMeta.verification.status,'available');
 assert.deepEqual(f.counts(),{emCalls:1,clsCalls:1,writes:1});
 f.advance(RETRY_MS+1);
 assert.equal(limitReviewVerificationDue(f.state.ztReviewPoolMeta,f.state.ztReviewVerification,now+RETRY_MS+1),false);
});

for(const mode of ['failWrite','badReadback'])test(mode+'不发布新资料或成功回执，不改原账户与策略池',async()=>{
 const f=fixture({[mode]:true}),before=JSON.stringify({pool:f.state.ztPool,review:f.state.ztReviewPool,meta:f.state.ztReviewPoolMeta,account:f.state.account});
 const result=await f.run();assert.equal(result.status,'failed');assert.match(result.reason,/保存或回读失败/);
 assert.equal(JSON.stringify({pool:f.state.ztPool,review:f.state.ztReviewPool,meta:f.state.ztReviewPoolMeta,account:f.state.account}),before);
});

test('来源失败保留旧记录并说明缺项，不将空返回当零涨停或验证通过',async()=>{
 const f=fixture({failSources:true}),result=await f.run();
 assert.equal(result.status,'incomplete');assert.equal(result.nextRetryAt,now+RETRY_MS);
 assert.equal(f.state.ztReviewPool[0].code,'600099');assert.equal(f.state.ztReviewPool[0].heldRecord,true);
 assert.equal(f.state.ztReviewPoolMeta.status,'retained');assert.equal(f.state.ztReviewVerification.status,'incomplete');
});

test('较旧日期的慢返回不能覆盖更新的只读证据',async()=>{
 const f=fixture();f.state.ztReviewPoolMeta.tradeDate='2026-11-14';
 const before=JSON.stringify(f.state.ztReviewPool),result=await f.run();
 assert.equal(result.status,'superseded');assert.equal(JSON.stringify(f.state.ztReviewPool),before);assert.equal(f.counts().writes,0);
});

test('历史日期请求不能误报最新批次为同日核验成功，也不替换当前资料',async()=>{
 const f=fixture(),before=JSON.stringify(f.state.ztReviewPool),result=await f.run('2026-11-12');
 assert.equal(result.status,'not-current-date');assert.equal(result.requestedDate,'2026-11-12');assert.equal(result.availableDate,day);
 assert.equal(JSON.stringify(f.state.ztReviewPool),before);assert.deepEqual(f.counts(),{emCalls:0,clsCalls:0,writes:0});
 assert.equal(limitReviewVerificationDue(f.state.ztReviewPoolMeta,result,now),true);
});

test('实际休市启动路径登记受guard保护的资料核验，不启动盘中板块计算',async()=>{
 const start=source.indexOf('  (async () => {\n    compactDeviceRegistry();'),end=source.indexOf('\n  })();',start)+10;
 assert.ok(start>=0&&end>start);
 let readonly=0,regular=0,models=0;
 const ctx=vm.createContext({S:{stocks:[]},compactDeviceRegistry(){},isTradingTime:()=>false,
  guard(name,fn){assert.equal(name,'sectorsZT');return fn;},initStep:async(name,fn)=>fn(),
  refreshLimitReviewEvidence:async()=>{readonly++;},refreshSectorsZT:async()=>{regular++;},
  rebuildPool:async()=>{models++;},captureAuction:async()=>{models++;},refreshGlobal:async()=>{},console:{log(){}}});
 await vm.runInContext(source.slice(start,end),ctx);
 assert.equal(readonly,1);assert.equal(regular,0);assert.equal(models,0);
});

test('实际原定时器复用核验冷却，盘中仍走原任务',async()=>{
 const start=source.indexOf("  tracedInterval('sectorszt',guard('sectorsZT', async () => {"),end=source.indexOf('\n  // 盘面摘要',start);
 assert.ok(start>=0&&end>start);
 let tick,readonly=0,regular=0,trading=false,instant=now;
 class Clock extends Date{static now(){return instant;}}
 const state={ztReviewPoolMeta:null,ztReviewVerification:null};
 const ctx=vm.createContext({Date:Clock,S:state,SECTORS_ZT_MS:30000,require:localRequire,
  isTradingTime:()=>trading,guard:(_name,fn)=>fn,setInterval:fn=>{tick=fn;},
  refreshLimitReviewEvidence:async()=>{readonly++;state.ztReviewVerification={status:'failed',attemptedAt:instant,finishedAt:instant};},
  refreshSectorsZT:async()=>{regular++;}});
 const verifyTimer=require('./helpers/fayo-traced-scheduler-fixture').install(ctx,source,'sectorszt',30000);
 vm.runInContext(source.slice(start,end),ctx);verifyTimer();await tick();await tick();assert.equal(readonly,1);
 instant+=RETRY_MS;await tick();assert.equal(readonly,2);
 trading=true;await tick();assert.equal(regular,1);assert.equal(readonly,2);
});

test('真实内核ENOSPC拒写保留原文件，并通过可选回执返回磁盘原因',{skip:process.platform!=='linux'||!fs.existsSync('/dev/full')},()=>{
 const os=require('node:os'),path=require('node:path'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'review-enospc-')),file=path.join(dir,'snapshot.json');
 const start=source.indexOf('function atomicWrite('),end=source.indexOf('\n}',start)+2;
 const ctx=vm.createContext({fs,require:localRequire,console:{error(){}}});vm.runInContext(source.slice(start,end),ctx);
 try{
  fs.writeFileSync(file,'original');fs.symlinkSync('/dev/full',file+'.tmp');let cause;
  assert.equal(ctx.atomicWrite(file,'new public evidence',error=>{cause=error;}),false);
  assert.match(cause.message,/暂存路径/);
  assert.equal(fs.readlinkSync(file+'.tmp'),'/dev/full');
  fs.unlinkSync(file+'.tmp');
  ctx.fs={...fs,writeFileSync(fd,text){assert.equal(typeof fd,'number');fs.writeFileSync('/dev/full',text);}};
  assert.equal(ctx.atomicWrite(file,'new public evidence',error=>{cause=error;}),false);
  assert.equal(cause.code,'ENOSPC');assert.equal(fs.readFileSync(file,'utf8'),'original');assert.equal(fs.existsSync(file+'.tmp'),false);
 }finally{fs.rmSync(dir,{recursive:true,force:true});}
});
