'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverFile=path.join(__dirname,'../server.js'),source=fs.readFileSync(serverFile,'utf8'),serverRequire=createRequire(serverFile);
const date='20261112',stamp=(clock,ds=date)=>Date.parse(`${ds.slice(0,4)}-${ds.slice(4,6)}-${ds.slice(6,8)}T${clock}:00+08:00`);
function slice(from,to){const a=source.indexOf(from),b=source.indexOf(to,a);assert.ok(a>=0&&b>a,from);return source.slice(a,b);}
const entries=slice(source.includes('function researchNotificationOptions(')?'function researchNotificationOptions(':'function buildLearnReport() {','// Durable market-only view:');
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
      ztPool:[{code:'600000',name:'原样本',firstSeal:'093500'}],ztSentLog:[]},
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
  vm.createContext(c);vm.runInContext(atomic+'\n'+entries+'\n'+missed+'\n'+source.slice(timerStart,timerEnd)+'\n'+startup+'\nglobalThis.runBoot=_learnReportStartupCheck;',c,{filename:serverFile});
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
