'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverFile=path.join(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8'),serverRequire=createRequire(serverFile);
const date='20261112',stamp=(clock,ds=date)=>Date.parse(`${ds.slice(0,4)}-${ds.slice(4,6)}-${ds.slice(6,8)}T${clock}:00+08:00`);
function slice(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a,from);return source.slice(a,b);}
const entries=slice(source.includes('function researchNotificationOptions(')?'function researchNotificationOptions(':'function buildLearnReport() {','// Durable market-only view:');
const preseal=slice("function presealAggregate() {","const LEARN_MISSED_FILE =");
const missed=slice('const LEARN_MISSED_FILE =','setInterval(guard(\'learnMissed\'');
const atomic=slice('function atomicWrite(file, text, onFailure) {','// ⛔ 落盘失败统一留痕');
const timerStart=source.indexOf('  let learnReportBusy = false;'),timerEnd=source.indexOf('\n  }, 30000);',timerStart)+'\n  }, 30000);'.length;
const startup=slice('  const _learnReportStartupCheck = () => {','  setTimeout(_learnReportStartupCheck, 5 * 60 * 1000);');
assert.ok(timerStart>=0&&timerEnd>timerStart);

function harness(t,preferences={enabled:true}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-research-producer-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const cache=path.join(dir,'.kline_cache');fs.mkdirSync(cache);
  fs.writeFileSync(path.join(cache,'600000.json'),JSON.stringify({src:'original-cache',rows:[{code:'600000',date,close:10,pct:10,receivedAt:stamp('15:01'),isLimitUp:true}]}));
  fs.writeFileSync(path.join(dir,'pushlog.json'),JSON.stringify([{ts:stamp('10:00'),status:'gateway-accepted',title:'原趋势提醒',codes:['600000']}]));
  const jobs=[],timers=[],remedies=[],logs=[],learning={n:10,base:0.5,baseZt:0.2};let currentTime=stamp('17:00'),day=date;
  class Clock extends Date{
    constructor(...args){super(...(args.length?args:[currentTime]));}
    static now(){return currentTime;}
    getHours(){return new Date(this.getTime()+28800000).getUTCHours();}
    getMinutes(){return new Date(this.getTime()+28800000).getUTCMinutes();}
  }
  const c={fs,path,__dirname:dir,process:{env:{V6_PUSH_OUTCOME_ROOT:dir}},require:serverRequire,Date:Clock,
    S:{config:preferences===null?{}:{investmentAssistant:readAssistantPreferences(preferences)},stocks:[{code:'600000',name:'原样本',price:10,preClose:9,pct:10,open:9,turnover:1}],
      ztDay:date,ztPool:[{code:'600000',name:'原样本',firstSeal:'093500',src:'derive',quoteSource:'tencent',
        tradeDate:'2026-11-12',quoteAt:stamp('15:00'),receivedAt:stamp('15:01'),
        researchEvidence:{source:'tencent',tradeDate:'2026-11-12',receivedAt:stamp('15:01')}}],ztSentLog:[]},
    todayStr:()=>day,userConfigStore:{verify:()=>true},isReplica:()=>false,privReady:()=>true,isTradeDay:()=>true,
    KLINE_CACHE:cache,_kbfProg:{day:date,scanned:1,added:1,fail:0},laDb:()=>learning,zpDb:()=>({n:3}),empTable:()=>({}),EMP_BUCKETS:[],
    bigMoneyStats:()=>null,similarStats:()=>null,trendStats:()=>null,learnFusedReport:()=>({fusedN:0,rows:[]}),
    loadAuctionLog:()=>[],_secSurgeFired:new Set(),sectorOfStock:()=>'',
    readJsonSafe:file=>{try{return JSON.parse(fs.readFileSync(file,'utf8'));}catch{return null;}},
    outcomesReportSentDate:null,learnReportSentDate:null,sentToday:(saved,current)=>saved===current,
    console:{error:(...args)=>logs.push(args),log:(...args)=>logs.push(args)},
    setInterval:(fn,ms)=>{timers.push({fn,ms});return timers.length;},
    remedySkip:(...args)=>remedies.push(['skip',...args]),remedyDone:(...args)=>remedies.push(['done',...args]),
    pushAll:(text,force,options)=>{jobs.push({text,force,options:{private:true,...options}});return true;}};
  vm.createContext(c);vm.runInContext(atomic+'\n'+entries+'\n'+preseal+'\n'+missed+'\n'+source.slice(timerStart,timerEnd)+'\n'+startup+'\nglobalThis.runBoot=_learnReportStartupCheck;',c,{filename:serverFile});
  return {c,dir,cache,jobs,logs,learning,remedies,timers,
    run:kind=>c[{learn:'pushLearnReport',missed:'learnMissedSeals',outcomes:'pushOutcomesReport'}[kind]](),
    tick:()=>timers[0].fn(),boot:()=>c.runBoot(),setClock:value=>{currentTime=value;},setDay:value=>{day=value;},
    preferences:patch=>{c.S.config.investmentAssistant=readAssistantPreferences(patch);},
    file:kind=>path.join(dir,kind==='missed'?'learn_missed_seals.json':'learn_pushed_outcomes_review.json')};
}

for(const kind of ['learn','missed','outcomes']){
  test(`original ${kind} notification consumes explicit saved off without disabling statistics`,t=>{
    const h=harness(t,{enabled:false});h.run(kind);assert.equal(h.jobs.length,0);
    if(kind==='learn')assert.match(h.c.buildLearnReport(),/全A走势学习：10 条样本/);
    else{const r=JSON.parse(fs.readFileSync(h.file(kind),'utf8'));assert.equal(kind==='missed'?r.days.length:r.samples.length,1);}
    if(kind!=='missed')assert.equal(h.c[kind==='learn'?'learnReportSentDate':'outcomesReportSentDate'],null);
  });

  test(`original ${kind} notification honors research category and the original subscription modes`,t=>{
    for(const preferences of [{enabled:true,categories:{research:false}},...['holdings-only','watchlist-only','industries-only','important-opportunities','risk-only','market-summary'].map(mode=>({enabled:true,mode,industries:['银行']}))]){
      const h=harness(t,preferences);h.run(kind);assert.equal(h.jobs.length,0,JSON.stringify(preferences));
    }
  });

  test(`original ${kind} research summary keeps custom, research and legacy subscriptions private`,t=>{
    for(const preferences of [{enabled:true,mode:'custom'},{enabled:true,mode:'ai-research'},null]){
      const h=harness(t,preferences);h.run(kind);assert.equal(h.jobs.length,1);
      const {options,text}=h.jobs[0];assert.equal(options.private,true);assert.equal(options.beforeSend().ok,true);
      assert.equal(options.assistantAdmission,undefined);assert.equal(options.pushPolicy,undefined);assert.equal(options.priority,undefined);
      h.setClock(stamp('17:01'));assert.equal(options.beforeSend().ok,true,'clock passage must not change a stable report');
      assert.ok(text.length>0);
    }
  });

  test(`queued ${kind} research summary rechecks withdrawal and never treats deleted settings as legacy opt-in`,t=>{
    for(const change of [h=>h.preferences({enabled:false}),h=>h.preferences({enabled:true,categories:{research:false}}),h=>{delete h.c.S.config.investmentAssistant;}]){
      const h=harness(t);h.run(kind);assert.equal(h.jobs.length,1);assert.equal(typeof h.jobs[0].options.beforeSend,'function');
      change(h);assert.equal(h.jobs[0].options.beforeSend().ok,false);h.preferences({enabled:true});assert.equal(h.jobs[0].options.beforeSend().ok,false);
    }
  });

  test(`queued ${kind} research summary rejects changed original facts and a changed day`,t=>{
    const h=harness(t);h.run(kind);assert.equal(h.jobs.length,1);assert.equal(typeof h.jobs[0].options.beforeSend,'function');
    if(kind==='learn')h.learning.n++;
    else if(kind==='missed'){const file=h.file(kind),r=JSON.parse(fs.readFileSync(file,'utf8'));r.days[0].missed=999;fs.writeFileSync(file,JSON.stringify(r));}
    else fs.writeFileSync(h.file(kind),'{broken');
    assert.equal(h.jobs[0].options.beforeSend().ok,false);
    const next=harness(t);next.run(kind);next.setDay('20261113');assert.equal(next.jobs[0].options.beforeSend().ok,false);
  });

  test(`queued ${kind} research summary retains current primary, private and verified configuration gates`,t=>{
    for(const change of [h=>{h.c.isReplica=()=>true;},h=>{h.c.privReady=()=>false;},h=>{h.c.userConfigStore.verify=()=>{throw Error('config unavailable');};}]){
      const h=harness(t);h.run(kind);assert.equal(h.jobs.length,1);assert.equal(typeof h.jobs[0].options.beforeSend,'function');
      change(h);assert.equal(h.jobs[0].options.beforeSend().ok,false);
    }
  });
}

test('non-trading research setting narrows original post-close research notifications only',t=>{
  for(const kind of ['learn','missed','outcomes']){
    const h=harness(t,{enabled:true,schedule:{nonTradingResearch:false}});h.c.isTradeDay=()=>false;h.run(kind);assert.equal(h.jobs.length,0);
    if(kind!=='learn')assert.equal(fs.existsSync(h.file(kind)),true);
    const allowed=harness(t,{enabled:true,schedule:{nonTradingResearch:true}});allowed.c.isTradeDay=()=>false;allowed.run(kind);assert.equal(allowed.jobs.length,1);
  }
});

test('original learning timer delegates the same checked path without changing its window, once lock or retry',t=>{
  const h=harness(t,{enabled:false});assert.deepEqual(h.timers.map(timer=>timer.ms),[30000]);
  h.setClock(stamp('21:54'));h.tick();assert.equal(h.jobs.length,0);
  h.setClock(stamp('21:56'));h.tick();assert.equal(h.jobs.length,0);assert.equal(h.c.learnReportSentDate,null);
  h.preferences({enabled:true});h.tick();assert.equal(h.jobs.length,1);assert.equal(h.c.learnReportSentDate,date);
  h.tick();assert.equal(h.jobs.length,1);
});

test('original learning startup supplement keeps its old window and cannot report a disabled notification as queued',t=>{
  const h=harness(t,{enabled:false});h.setClock(stamp('15:29'));h.boot();assert.equal(h.jobs.length,0);
  h.setClock(stamp('15:30'));h.boot();assert.equal(h.jobs.length,0);assert.equal(h.remedies.filter(row=>row[0]==='done').length,0);
  h.preferences({enabled:true});h.boot();assert.equal(h.jobs.length,1);assert.equal(h.remedies.filter(row=>row[0]==='done').length,1);
});

test('original synchronous queue refusal retains the daily retry for the two report producers',t=>{
  for(const kind of ['learn','outcomes']){
    const h=harness(t);let accepts=false;
    h.c.pushAll=(text,force,options)=>{h.jobs.push({text,force,options});return accepts;};h.run(kind);
    const key=kind==='learn'?'learnReportSentDate':'outcomesReportSentDate';assert.equal(h.c[key],null);
    accepts=true;h.run(kind);assert.equal(h.c[key],date);assert.equal(h.jobs.length,2);h.run(kind);assert.equal(h.jobs.length,2);
  }
});

test('read-only original report builders remain usable while saved notifications are off',t=>{
  const h=harness(t,{enabled:false});assert.equal(typeof h.c.buildLearnReport(),'string');assert.equal(h.c.buildOutcomesReport(),null);
  assert.equal(fs.existsSync(h.file('outcomes')),false);h.run('outcomes');assert.equal(typeof h.c.buildOutcomesReport(),'string');assert.equal(h.jobs.length,0);
});

test('missed research queue rereads damaged original statistics without renaming or replacing them',t=>{
  const h=harness(t);h.run('missed');assert.equal(h.jobs.length,1);const file=h.file('missed');fs.writeFileSync(file,'{broken');
  assert.equal(typeof h.jobs[0].options.beforeSend,'function');assert.equal(h.jobs[0].options.beforeSend().ok,false);
  assert.equal(fs.readFileSync(file,'utf8'),'{broken');assert.equal(fs.readdirSync(h.dir).some(name=>name.includes('.corrupt-')),false);
});

test('missed seals scope discovery to retained same-day events and preserve known identities',t=>{
  const h=harness(t),{S}=h.c;
  for(const code of ['600001','600002','600003','600004','600005','600006'])S.ztPool.push({...S.ztPool[0],code});
  h.c.loadAuctionLog=()=>[{date,code:'600001'},{date,code:'600002',tier:'sub'},{date:'20261111',code:'600003'}];
  S.ztSentLog=[
    {code:'600000',type:'seal',at:stamp('13:30','20261111')},
    {code:'600001',type:'rush',at:stamp('10:05')},
    {code:'600003',type:'seal',at:stamp('10:10')},
    {code:'600003',type:'seal',at:stamp('10:15')},
    {code:'600004',type:'rush',at:stamp('18:00')},
    {code:'600005',type:'rush'},
    {code:'600006',type:'surge',at:stamp('10:20')}];
  h.run('missed');
  const row=JSON.parse(fs.readFileSync(h.file('missed'),'utf8')).days[0];
  assert.equal(row.discovered,2);
  assert.deepEqual(row.foundList,['600001','600003']);
  assert.deepEqual(row.missList,['600000','600002','600004','600005','600006']);
  assert.deepEqual(row.discovery.auction,['600001']);
  assert.deepEqual(row.discovery.sentinel,['600001','600003']);
  assert.equal(row.discovery.completeScanVerified,false);
  assert.equal(row.discovered+row.missed,row.sealed);
  assert.equal(h.jobs.length,1);
  assert.equal(h.jobs[0].options.beforeSend().ok,true);
});

test('missed seals wait for one dated complete pool instead of locking on empty or stale observations',t=>{
  const h=harness(t),{S}=h.c,row=S.ztPool[0];
  for(const pool of [[],[row,row],[{...row,quoteAt:stamp('14:59')}],[{...row,tradeDate:'2026-11-11'}],
    [{...row,receivedAt:stamp('18:00')}],[{...row,researchEvidence:null}],[{...row,sourceConflict:true}]]){
    S.ztPool=pool;h.run('missed');
    assert.equal(fs.existsSync(h.file('missed')),false);
    assert.equal(h.jobs.length,0);
  }
  S.ztPool=[row];S.ztDay='20261111';h.run('missed');assert.equal(h.jobs.length,0);
  S.ztDay=date;h.run('missed');h.run('missed');
  assert.equal(h.jobs.length,1);
  assert.equal(JSON.parse(fs.readFileSync(h.file('missed'),'utf8')).days.length,1);
});

test('missed seals require the matching EM close receipt and reject the retained pool on a later day',t=>{
  const h=harness(t),{S}=h.c,day='2026-11-12',receivedAt=stamp('15:05');
  S.ztPool=[{code:'600000',src:'em',tradeDate:day,sourceTradeDate:day,receivedAt,
    researchEvidence:{tradeDate:day,source:'em',receivedAt}}];
  S.ztPoolFetchOk=true;
  S.ztPoolSourceStatus={status:'ready',requestedTradeDate:day,sourceTradeDate:day,receivedAt:stamp('14:50')};
  h.run('missed');assert.equal(h.jobs.length,0);assert.equal(fs.existsSync(h.file('missed')),false);
  S.ztPoolSourceStatus.receivedAt=receivedAt;
  h.run('missed');assert.equal(h.jobs.length,1);
  h.setDay('20261113');h.setClock(stamp('17:00','20261113'));
  h.run('missed');assert.equal(h.jobs.length,1);
});

test('missed seals only lock and queue once the daily observation is durable',t=>{
  const h=harness(t),write=h.c.atomicWrite;
  h.c.atomicWrite=()=>false;h.run('missed');
  assert.equal(h.jobs.length,0);assert.equal(fs.existsSync(h.file('missed')),false);
  h.c.atomicWrite=write;h.run('missed');h.run('missed');
  assert.equal(h.jobs.length,1);
  assert.equal(JSON.parse(fs.readFileSync(h.file('missed'),'utf8')).days.length,1);
});

test('preseal uses only current sentinel events and cannot mark a retained pool as today',t=>{
  const h=harness(t),{S}=h.c;
  S.ztSentLog=[{type:'seal',code:'600000',at:stamp('10:00','20261111')},
    {type:'seal',code:'600002',at:stamp('18:00')},{type:'rush',code:'600003'},
    {type:'rush',code:'600000',at:stamp('09:30')}];
  const result=h.c.presealAggregate();
  assert.equal(result.items.length,1);
  assert.equal(result.items[0].via,'冲板');
  assert.equal(result.preN,0,'a prior day seal cannot confirm today’s rush');
  S.ztSentLog.push({type:'seal',code:'600000',at:stamp('09:35')});
  assert.equal(h.c.presealAggregate().preN,1,'same-day seal confirms a retained rush');
  S.ztSentLog.push({type:'seal',code:'600007',at:stamp('11:00')},{type:'rush',code:'600007',at:stamp('10:00')});
  assert.equal(h.c.presealAggregate().preRate,100,'off-pool events cannot inflate the denominator-based rate');
  S.ztSentLog.push({type:'seal',code:'600000',at:stamp('09:29')});
  assert.equal(h.c.presealAggregate().preN,0,'a rush after the first retained seal is not prior discovery');
  S.ztDay='20261111';
  const stale=h.c.presealAggregate();
  assert.equal(stale.items.length,0);
  assert.equal(stale.sealedN,null);assert.equal(stale.preRate,null);
});

test('a pool stamped on a weekend cannot be a new missed-seal session',t=>{
  const h=harness(t),{S}=h.c,day='20261114',iso='2026-11-14';
  h.setDay(day);h.setClock(stamp('17:00',day));
  S.ztDay=day;
  const receivedAt=stamp('15:10',day);
  S.ztPool=[{code:'600000',src:'derive',quoteSource:'tencent',tradeDate:iso,
    quoteAt:stamp('15:00',day),receivedAt,researchEvidence:{tradeDate:iso,receivedAt,source:'tencent'}}];
  h.run('missed');
  assert.equal(h.jobs.length,0);assert.equal(fs.existsSync(h.file('missed')),false);
});

test('preseal requires a timed prior observation, excludes ties, and uses the earlier provider seal',t=>{
 const {c}=harness(t),code='600000';
 const at=stamp('09:25'),row={date,code,auctionSignalEvidence:{kind:'provider-opening-field-before-continuous',
  phase:3,status:'observed-unverified',source:'tencent',quoteAt:at,receivedAt:at+500,observedAt:at+1000,recordedAt:at+2000,price:10}};
 c.loadAuctionLog=()=>[row];
 const z=c.S.ztPool[0];
 Object.assign(z,{firstSeal:'092502',factEvidence:{kind:'provider-limit-up-pool-record',source:'em',tradeDate:'2026-11-12',observedAt:stamp('09:30')}});
 c.S.ztSentLog=[{type:'seal',code,at:stamp('09:35')},{type:'rush',code,at:stamp('09:31')}];
 assert.equal(c.presealAggregate().preN,0);
 z.firstSeal='092503';
 const found=c.presealAggregate();
 assert.equal(found.preN,1);assert.equal(found.items[0].priorAt,at+2000);
 assert.equal(found.items[0].firstSealAt,at+3000);
 row.auctionSignalEvidence.withdrawn=true;
 assert.equal(c.presealAggregate().preN,0);
 delete row.auctionSignalEvidence.withdrawn;row.tier='sub';
 assert.equal(c.presealAggregate().preN,0);
});

test('withdrawn and mismatched sentinel receipts cannot establish preseal or learning discovery',t=>{
 const h=harness(t),{S}=h.c;
 const code='600000',rush={code,type:'rush',at:stamp('09:31')};
 const seal={code,type:'seal',at:stamp('09:35')};
 for(const fault of [{withdrawnAt:stamp('11:00')},{sourceConflict:true},{symbol:'600001'},{tradeDate:'2026-11-11'}]){
  S.ztSentLog=[{...rush,...fault},seal];
  assert.equal(h.c.presealAggregate().preN,0,JSON.stringify(fault));
  S.ztSentLog=[rush,{...seal,...fault}];
  assert.equal(h.c.presealAggregate().preN,0);
 }
 h.c.loadAuctionLog=()=>[{date,code,withdrawnAt:stamp('10:30')},{date,code,auctionSignalEvidence:{revoked:true}}];
 S.ztSentLog=[{...rush,withdrawn:true},{...seal,sourceConflict:true}];
 h.run('missed');
 const result=JSON.parse(fs.readFileSync(h.file('missed'),'utf8')).days[0];
 assert.equal(result.discovered,0);
 assert.deepEqual(result.discovery.sentinel,[]);
});


test('retain same-session archived sentinel clocks and reject withdrawn provider seals',t=>{
 const h=harness(t),{S}=h.c;
 const history=require('../../docs/validation/fayo-1149-preseal182.json');
 for(const event of history.sentinel){
  assert.equal(h.c.retainedSentinelEvent(event,'20261221',event.at),true);
  assert.equal(h.c.retainedSentinelEvent({...event,quality:{withdrawn:true}},'20261221',event.at),false);
 }
 const z=S.ztPool[0];
 z.firstSeal='094000';
 const fact={kind:'provider-limit-up-pool-record',source:'em',tradeDate:'2026-11-12',observedAt:stamp('09:41')};
 S.ztSentLog=[{code:z.code,type:'rush',at:stamp('09:31')}];
 z.factEvidence=fact;
 assert.equal(h.c.presealAggregate().preN,1);
 for(const bad of [{withdrawn:true},{code:'600001'},{sourceConflict:true}]){
  z.factEvidence={...fact,...bad};
  assert.equal(h.c.presealAggregate().preN,0);
 }
});
