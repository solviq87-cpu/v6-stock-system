'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {reviewPushedOutcomes}=require('../src/core/pushed-outcome-review');
const serverFile=path.join(__dirname,'../server.js'),server=fs.readFileSync(serverFile,'utf8');
const start=server.indexOf('function buildOutcomesReport() {'),end=server.indexOf('// Durable market-only view:',start);
assert.ok(start>=0&&end>start,'the real outcomes report entrypoints must remain available');
const adapterStart=server.indexOf('function researchNotificationOptions('),adapterEnd=server.indexOf('// ── 学习日报',adapterStart);
const actualFunctions=(adapterStart>=0?server.slice(adapterStart,adapterEnd)+'\n':'')+server.slice(start,end),date='20261112';
const timerStart=server.indexOf('  let _outcomesBusy = false;'),timerEnd=server.indexOf('\n  }, 60000);',timerStart)+'\n  }, 60000);'.length;
assert.ok(timerStart>=0&&timerEnd>timerStart,'the original daily scheduler must remain available');
const actualTimer=server.slice(timerStart,timerEnd);
const stamp=(ds,clock)=>Date.parse(ds.slice(0,4)+'-'+ds.slice(4,6)+'-'+ds.slice(6,8)+'T'+clock+':00+08:00');
const now=stamp(date,'17:00');
function report(ds=date,{count=3,unknownLimit=false}={}){
  const accepted=stamp(ds,'10:00'),receivedAt=stamp(ds,'15:01');
  const codes=Array.from({length:count},(_,i)=>String(600000+i));
  const histories=Object.fromEntries(codes.map((code,i)=>[code,{src:'original-cache',rows:[{
    code,date:ds,close:10+i,pct:i===0?10:i===1?-2:0,receivedAt,
    ...(!unknownLimit&&i===0?{isLimitUp:true}:{})
  }]}]));
  return {...reviewPushedOutcomes({date:ds,now,pushlog:[{ts:accepted,status:'gateway-accepted',title:'原趋势提醒',codes}],histories}),updatedAt:now};
}
function harness(t,{withLegacy=true,configuredRoot=true,clock=now}={}){
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'v6-outcome-consumer-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const app=path.join(root,'app'),source=configuredRoot?path.join(root,'original-review'):app;
  fs.mkdirSync(app);fs.mkdirSync(source,{recursive:true});
  const old=path.join(root,'stock-dashboard-artifacts','daily-brief',`_all_outcomes_report_${date}.json`);
  fs.mkdirSync(path.dirname(old),{recursive:true});
  if(withLegacy)fs.writeFileSync(old,JSON.stringify({summary:{total:99999,zt:99999,up:99999,down:0,flat:0,winRate:99999},
    titleStats:[{title:'伪规律',n:99999,winRate:99999,ztRate:99999}],topDiffs:[{key:'pct',upMedian:99999,downMedian:0,direction:'up更高'}]}));
  const file=path.join(source,'learn_pushed_outcomes_review.json'),calls=[],errors=[],timers=[];
  let currentTime=clock;
  class ClockDate extends Date{
    constructor(...args){super(...(args.length?args:[currentTime]));}
    static now(){return currentTime;}
    getHours(){return new Date(this.getTime()+28800000).getUTCHours();}
    getMinutes(){return new Date(this.getTime()+28800000).getUTCMinutes();}
  }
  const context={fs,path,__dirname:app,require:createRequire(serverFile),Date:ClockDate,
    S:{config:{}},userConfigStore:{verify:()=>true},
    process:{env:configuredRoot?{V6_PUSH_OUTCOME_ROOT:source}:{}},todayStr:()=>date,
    outcomesReportSentDate:null,sentToday:(saved,ds)=>saved===ds,
    isReplica:()=>false,privReady:()=>true,isTradeDay:()=>true,
    console:{error:(...args)=>errors.push(args)},setInterval:(fn,ms)=>{timers.push({fn,ms});return timers.length;},
    pushAll:(...args)=>{calls.push(args);return true;}};
  vm.createContext(context);vm.runInContext(actualFunctions,context,{filename:serverFile});
  vm.runInContext(actualTimer,context,{filename:serverFile});
  return {root,source,file,old,calls,errors,timers,context,write:value=>fs.writeFileSync(file,JSON.stringify(value)),
    build:()=>context.buildOutcomesReport(),push:()=>context.pushOutcomesReport(),tick:()=>timers[0].fn(),setClock:value=>{currentTime=value;}};
}
function originalInputs(h,{status='gateway-accepted',receivedAt=stamp(date,'15:01'),cache=true}={}){
  const log=[{ts:stamp(date,'10:00'),status,title:'原趋势提醒',codes:['600000']}];
  fs.writeFileSync(path.join(h.source,'pushlog.json'),JSON.stringify(log));
  if(cache){
    fs.mkdirSync(path.join(h.source,'.kline_cache'),{recursive:true});
    fs.writeFileSync(path.join(h.source,'.kline_cache','600000.json'),JSON.stringify({src:'original-cache',rows:[{
      code:'600000',date,close:10,pct:10,receivedAt,isLimitUp:true
    }]}));
  }
}

test('actual server report consumes strict stored observations and states the descriptive target',t=>{
  const h=harness(t);h.write(report());const text=h.build();
  assert.equal(typeof text,'string');assert.match(text,/2026-11-12/);
  assert.match(text,/当日.*3.*收盘观测/);assert.match(text,/上涨\s*1.*下跌\s*1.*平盘\s*1/);
  assert.match(text,/收盘.*昨收/);assert.match(text,/不代表.*推送后.*收益/);
  assert.match(text,/网关.*受理/);assert.match(text,/设备.*未确认|未确认.*设备/);
  assert.doesNotMatch(text,/99999|伪规律|分水岭|整体上涨率|TOP 信号/);
});

test('actual server has no fallback to the older unvalidated outcomes report',t=>{
  const h=harness(t);assert.equal(h.build(),null);
});

test('actual report recomputes summaries from canonical samples and leaves full coverage unknown',t=>{
  const h=harness(t),r=report();
  r.summary={samples:99999,observedDays:99999,strategyReturnVerified:true,causalAttributionVerified:true,outcomeCounts:{up:99999}};
  r.targetDayCoverage={acceptedSymbols:99999,observedSymbols:99999,unobservedSymbols:0,observedPct:100};
  r.titleStats=[{title:'伪规律',n:99999,winRate:99999}];r.topDiffs=[{key:'pct',direction:'up更高'}];
  r.feedback={runId:'research-version-only',reviewed:99999,messageReadRate:88.8};
  h.write(r);const text=h.build();assert.equal(typeof text,'string');
  assert.match(text,/覆盖.*未知/);assert.doesNotMatch(text,/99999|88\.8|伪规律|分水岭|阅读率|已读率/);
  assert.match(text,/上涨\s*1.*下跌\s*1.*平盘\s*1/);
});

test('actual report retains the existing latest thirty observed-date summary without changing sample labels',t=>{
  const h=harness(t),r=report(),samples=[];
  for(let offset=31;offset>=0;offset--){
    const ds=new Date(Date.parse('2026-11-12T00:00:00Z')-offset*86400000).toISOString().slice(0,10).replace(/-/g,'');
    samples.push(...report(ds,{count:1}).samples);
  }
  r.samples=samples;h.write(r);const text=h.build();
  assert.equal(typeof text,'string');assert.match(text,/近\s*30\s*个有观测日期/);assert.match(text,/30\s*个证券日/);
  assert.doesNotMatch(text,/已晋级|可用于策略晋级|净收益已验证|胜率/);
});

test('actual report rejects invalid sample identity, duplicate records and invented maturity flags',t=>{
  const h=harness(t),base=report();
  const badSamples=[{id:'wrong-id'},{ds:'20261111'},{firstAcceptedAt:stamp(date,'15:00')},
    {outcomeReceivedAt:stamp(date,'14:59')},{outcome:'flat'},{trainEligible:true},{sourceVerified:true},
    {deliveryBasis:'device-confirmed'},{feat:{futurePrice:99}}];
  for(const patch of badSamples){const r=structuredClone(base);Object.assign(r.samples[0],patch);h.write(r);assert.equal(h.build(),null,JSON.stringify(patch));}
  const repeated=structuredClone(base);repeated.samples.push(repeated.samples[0]);h.write(repeated);assert.equal(h.build(),null);
});

test('actual report refuses wrong date, missing current samples, future generation and unclosed observations',t=>{
  const h=harness(t);
  for(const r of [report('20261111'),{...report(),date:'20260230'},{...report(),samples:[]},
    {...report(),samples:report('20261111').samples},{...report(),updatedAt:now+1},
    {...report(),updatedAt:stamp(date,'14:59')},{...report(),updatedAt:null}]){
    h.write(r);assert.equal(h.build(),null);
  }
  h.write(report());h.setClock(stamp(date,'14:59'));assert.equal(h.build(),null);
});

test('actual report keeps unknown limit-up evidence separate from known denominators',t=>{
  const h=harness(t);h.write(report(date,{count:2,unknownLimit:true}));const text=h.build();
  assert.equal(typeof text,'string');assert.match(text,/涨停.*已知\s*0.*未知\s*2/);
  assert.doesNotMatch(text,/涨停率\s*0(?:\.0)?%|涨停率\s*100%|99999/);
});

test('actual report rejects invalid JSON, writer locks, symlinks and oversized snapshots without moving them',t=>{
  const h=harness(t);fs.writeFileSync(h.file,'{broken');assert.equal(h.build(),null);assert.equal(fs.readFileSync(h.file,'utf8'),'{broken');
  h.write(report());fs.writeFileSync(h.file+'.lock','writer');assert.equal(h.build(),null);fs.unlinkSync(h.file+'.lock');
  const target=h.file+'.original';fs.renameSync(h.file,target);fs.symlinkSync(target,h.file);assert.equal(h.build(),null);fs.unlinkSync(h.file);
  fs.writeFileSync(h.file,'');fs.truncateSync(h.file,32*1024*1024+1);assert.equal(h.build(),null);assert.equal(fs.statSync(h.file).size,32*1024*1024+1);
});

test('actual report reads the default strict CLI location and preserves every original file',t=>{
  const h=harness(t,{configuredRoot:false});h.write(report());
  const original=fs.readFileSync(h.file,'utf8'),legacy=fs.readFileSync(h.old,'utf8');
  assert.match(h.build(),/当日.*3.*收盘观测/);assert.equal(fs.readFileSync(h.file,'utf8'),original);assert.equal(fs.readFileSync(h.old,'utf8'),legacy);
  assert.deepEqual(fs.readdirSync(h.source),['learn_pushed_outcomes_review.json']);
});

test('actual scheduled consumer sends the strict report through the original private path only once',t=>{
  const h=harness(t);h.write(report());h.push();h.push();
  assert.equal(h.calls.length,1);assert.match(h.calls[0][0],/收盘.*昨收/);assert.equal(h.calls[0][1],true);
  assert.equal(h.calls[0][2].private,true);assert.equal(h.context.outcomesReportSentDate,date);
});

test('actual scheduled consumer leaves missing or invalid strict reports unsent and unmarked',t=>{
  const h=harness(t);h.push();assert.equal(h.calls.length,0);assert.equal(h.context.outcomesReportSentDate,null);
  h.write({...report(),schemaVersion:1});h.push();assert.equal(h.calls.length,0);assert.equal(h.context.outcomesReportSentDate,null);
});

test('original daily timer generates the strict archive from original files and queues one private report',t=>{
  const h=harness(t,{configuredRoot:false});originalInputs(h);
  const log=fs.readFileSync(path.join(h.source,'pushlog.json'),'utf8'),cache=fs.readFileSync(path.join(h.source,'.kline_cache/600000.json'),'utf8');
  assert.deepEqual(h.timers.map(timer=>timer.ms),[60000]);h.tick();
  assert.equal(h.calls.length,1);assert.equal(h.context.outcomesReportSentDate,date);
  assert.equal(h.calls[0][1],true);assert.equal(h.calls[0][2].private,true);
  assert.match(h.calls[0][0],/当日.*1.*收盘观测/);assert.match(h.calls[0][0],/不代表.*推送后.*收益/);
  const saved=fs.readFileSync(h.file,'utf8'),r=JSON.parse(saved),mtime=fs.statSync(h.file).mtimeMs;
  assert.equal(r.schemaVersion,2);assert.equal(r.updatedAt,now);assert.equal(r.samples.length,1);
  assert.equal(r.samples[0].outcomeReceivedAt,stamp(date,'15:01'));assert.equal(r.trainEligible,false);
  h.tick();assert.equal(h.calls.length,1);assert.equal(fs.readFileSync(h.file,'utf8'),saved);assert.equal(fs.statSync(h.file).mtimeMs,mtime);
  assert.equal(fs.readFileSync(path.join(h.source,'pushlog.json'),'utf8'),log);
  assert.equal(fs.readFileSync(path.join(h.source,'.kline_cache/600000.json'),'utf8'),cache);
  assert.equal(fs.existsSync(h.file+'.lock'),false);
});

test('read-only report preview never invokes the original writer even when valid source files exist',t=>{
  const h=harness(t);originalInputs(h);assert.equal(h.build(),null);
  assert.equal(fs.existsSync(h.file),false);assert.equal(fs.existsSync(h.file+'.lock'),false);assert.equal(h.calls.length,0);
});

test('original timer time and trade-day gates plus primary/private gates precede generation',t=>{
  const h=harness(t);originalInputs(h);
  h.setClock(stamp(date,'16:59'));h.tick();assert.equal(fs.existsSync(h.file),false);
  h.setClock(now);h.context.isTradeDay=()=>false;h.tick();assert.equal(fs.existsSync(h.file),false);
  h.context.isTradeDay=()=>true;h.context.isReplica=()=>true;h.tick();assert.equal(fs.existsSync(h.file),false);
  h.context.isReplica=()=>false;h.context.privReady=()=>false;h.tick();assert.equal(fs.existsSync(h.file),false);
  assert.equal(h.calls.length,0);assert.equal(h.errors.length,0);
  h.context.privReady=()=>true;h.tick();assert.equal(h.calls.length,1);assert.equal(fs.existsSync(h.file),true);
});

test('unchanged missing inputs are not regenerated every minute and recover through the existing timer',t=>{
  const h=harness(t);h.tick();assert.equal(h.errors.length,1);h.tick();assert.equal(h.errors.length,1);
  assert.equal(fs.existsSync(h.file),false);assert.equal(h.context.outcomesReportSentDate,null);
  originalInputs(h,{cache:false});h.tick();assert.equal(h.errors.length,2);h.tick();assert.equal(h.errors.length,2);
  assert.equal(fs.existsSync(h.file),false);assert.equal(h.calls.length,0);
  originalInputs(h);h.tick();assert.equal(h.calls.length,1);assert.equal(fs.existsSync(h.file),true);
});

test('zero accepted samples never become an empty valid report and an original receipt update can recover',t=>{
  const h=harness(t);originalInputs(h,{status:'⚠️ 送达结果未知(私密)'});
  h.tick();h.tick();assert.equal(h.errors.length,1);assert.equal(h.calls.length,0);assert.equal(fs.existsSync(h.file),false);
  assert.equal(h.context.outcomesReportSentDate,null);originalInputs(h);h.tick();assert.equal(h.calls.length,1);
});

test('the existing writer lock is preserved and its release permits the next original timer attempt',t=>{
  const h=harness(t);originalInputs(h);fs.writeFileSync(h.file+'.lock','other writer');
  h.tick();h.tick();assert.equal(h.errors.length,1);assert.equal(h.calls.length,0);
  assert.equal(fs.readFileSync(h.file+'.lock','utf8'),'other writer');assert.equal(fs.existsSync(h.file),false);
  fs.unlinkSync(h.file+'.lock');h.tick();assert.equal(h.calls.length,1);assert.equal(fs.existsSync(h.file+'.lock'),false);
});

test('scheduled generation preserves canonical prior-day history and leaves legacy reports untouched',t=>{
  const h=harness(t);originalInputs(h);const prior=report('20261111',{count:1});h.write(prior);
  const old=fs.readFileSync(h.old,'utf8');h.tick();assert.equal(h.calls.length,1);
  const saved=JSON.parse(fs.readFileSync(h.file,'utf8'));assert.equal(saved.date,date);assert.equal(saved.samples.length,2);
  assert.deepEqual(saved.samples.find(sample=>sample.ds==='20261111'),prior.samples[0]);
  assert.match(h.calls[0][0],/近\s*2\s*个有观测日期/);assert.equal(fs.readFileSync(h.old,'utf8'),old);
});

test('invalid existing strict history is never overwritten or replaced by the old summary',t=>{
  const h=harness(t);originalInputs(h);fs.writeFileSync(h.file,'{broken');h.tick();h.tick();
  assert.equal(h.errors.length,1);assert.equal(h.calls.length,0);assert.equal(fs.readFileSync(h.file,'utf8'),'{broken');
  assert.equal(h.context.outcomesReportSentDate,null);h.write(report('20261111',{count:1}));h.tick();assert.equal(h.calls.length,1);
});

test('a pre-close cached receipt does not mature by waiting and requires changed original evidence',t=>{
  const h=harness(t);originalInputs(h,{receivedAt:stamp(date,'14:59')});h.tick();
  h.setClock(stamp(date,'18:00'));h.tick();assert.equal(h.errors.length,1);assert.equal(h.calls.length,0);assert.equal(fs.existsSync(h.file),false);
  originalInputs(h);h.tick();assert.equal(h.calls.length,1);
});

test('a future original receipt stays rejected until its own timestamp and is then revalidated',t=>{
  const h=harness(t);originalInputs(h,{receivedAt:stamp(date,'18:00')});h.tick();h.tick();assert.equal(h.errors.length,1);
  h.setClock(stamp(date,'17:59'));h.tick();assert.equal(h.errors.length,1);assert.equal(h.calls.length,0);
  h.setClock(stamp(date,'18:00'));h.tick();assert.equal(h.calls.length,1);
  assert.equal(JSON.parse(fs.readFileSync(h.file,'utf8')).samples[0].outcomeReceivedAt,stamp(date,'18:00'));
});

test('a private queue refusal preserves the strict archive and permits the next original tick without a rewrite',t=>{
  const h=harness(t);originalInputs(h);let accepted=false;
  h.context.pushAll=(...args)=>{h.calls.push(args);return accepted;};h.tick();assert.equal(h.calls.length,1);
  assert.equal(h.context.outcomesReportSentDate,null);const saved=fs.readFileSync(h.file,'utf8'),mtime=fs.statSync(h.file).mtimeMs;
  accepted=true;h.setClock(now+60000);h.tick();assert.equal(h.calls.length,2);assert.equal(h.context.outcomesReportSentDate,date);
  assert.equal(fs.readFileSync(h.file,'utf8'),saved);assert.equal(fs.statSync(h.file).mtimeMs,mtime);
  h.tick();assert.equal(h.calls.length,2);
});

test('actual read-only report fails closed if closing the snapshot descriptor reports an IO failure',t=>{
  const h=harness(t);h.write(report());
  h.context.fs={...fs,closeSync(fd){fs.closeSync(fd);throw Object.assign(Error('close failed'),{code:'EIO'});}};
  assert.equal(h.build(),null);assert.equal(h.calls.length,0);
});
