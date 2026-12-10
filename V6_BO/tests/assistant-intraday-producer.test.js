'use strict';

// Execute the original server producer/buffer/render functions. Only the
// original source/config readers, timer and final I/O boundary are isolated.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const serverFile=require.resolve('../server.js'),source=fs.readFileSync(process.env.V6_TEST_INTRADAY_DEADLINE_BASELINE||serverFile,'utf8');
const {readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const NOW=Date.parse('2026-11-30T10:00:00+08:00');
const clean=value=>JSON.parse(JSON.stringify(value));
function fn(name){const a=source.indexOf('function '+name+'('),b=source.indexOf('\n}\n',a)+2;
  assert.ok(a>=0&&b>a,name);return source.slice(a,b);}
function configuration(patch={}){
  const base=readAssistantPreferences({enabled:true});
  return {...base,...patch,categories:{...base.categories,...patch.categories},schedule:{...base.schedule,...patch.schedule}};
}
function row(code='000001',patch={}){return {code,name:'原股票'+code,type:'趋势票',price:10,pct:1,
  ts:NOW,quoteAt:NOW-1000,receivedAt:NOW,quoteSource:'original-provider',mode:'public-live-unverified',
  canNotify:true,amount:1e8,volume:10000,signalId:crypto.createHash('sha256').update(code).digest('hex'),
  strategyVersion:'original-signal-v3',sector:'银行',prob:60,riseProb:60,logic:'原触发条件',...patch};}
function harness(saved){
  let at=NOW,watch=[{code:'000001'}],holdings=[{code:'000001'}],readFailure=false;
  const jobs=[],logs=[],released=[],timers=[],traceLinks=[];
  class Clock extends Date{constructor(...args){super(...(args.length?args:[at]));}static now(){return at;}}
  const originalRequire=createRequire(serverFile);
  const c=vm.createContext({Date:Clock,Buffer,structuredClone,console:{log(){},warn(){},error(){}},
    S:{config:saved===undefined?{}:{investmentAssistant:clean(saved)}},HD:{raw:{items:holdings}},
    fastStockWatch:{read:()=>{if(readFailure)throw Error('unavailable original watch');return watch;}},
    userConfigStore:{verify(){if(readFailure)throw Error('unavailable original config');return 4;}},
    require(name){
      if(name==='./src/core/runtime-trace')return {associate:value=>value,contextOf:value=>({original:value.code||'part'}),
        detached:run=>run(),withLinks:(links,run)=>{traceLinks.push(links);return run();},sync:(_name,run)=>run({mark(){}})};
      return originalRequire(name);
    },
    setTimeout(run,wait){const timer={run,wait};timers.push(timer);return timer;},clearTimeout(){},
    govReleaseAll:values=>{released.push(...clean(values));return values.length;},modDayRelease:value=>released.push(value),
    pushLog:(...args)=>logs.push(clean(args)),
    pushAll:(text,force,options)=>{jobs.push({text,force,options});return true;},
    probDef:key=>key,fuseLine:()=>'',stopRefNote:()=>'',
    reviewSnapshotFields:input=>({quoteAt:input.quoteAt,receivedAt:input.receivedAt,quoteSource:input.quoteSource,
      mode:input.mode,canNotify:input.canNotify,amount:input.amount,volume:input.volume})});
  for(const name of ['freezeRecommendationRows','freezeNewsRecommendationRows','recommendationSendOptions','buildAlertsReport'])
    vm.runInContext(fn(name),c);
  const start=source.indexOf('const INTRADAY = '),end=source.indexOf('\nfunction buildAlertsReport(',start);
  assert.ok(start>=0&&end>start);vm.runInContext(source.slice(start,end),c);
  const api=vm.runInContext('({enqueueIntraday,enqueueIntradayMsg,flushIntraday,state:INTRADAY})',c);
  return {...api,c,jobs,logs,released,timers,traceLinks,
    at(value){at=value;},save(value){c.S.config.investmentAssistant=clean(value);},removeSettings(){delete c.S.config.investmentAssistant;},
    watch(value){watch=value;},holdings(value){holdings=value;c.HD.raw.items=value;},failReads(){readFailure=true;},
    part(rows,text){return c.recommendationSendOptions(rows,{intradaySourceRows:rows,undo:rows.map(r=>({code:r.code,type:'pool'})),modDay:['pool']});}};
}

test('actual P03 preserves an unconfigured legacy user and original private renderer',()=>{
  const h=harness();h.enqueueIntraday([row()]);h.flushIntraday();
  assert.equal(h.jobs.length,1);assert.equal(h.jobs[0].options.private,true);
  assert.match(h.jobs[0].text,/原股票000001\(000001\).*现价10/);
  assert.equal(h.traceLinks.length,1);assert.equal(h.jobs[0].options.assistantAdmission,undefined);
  assert.equal(h.jobs[0].options.priority,undefined);
});

test('K01 actual admitted producer and original renderer keep unknown percentage and risk distinct from zero and cleared risk',()=>{
  const h=harness(),input=row('000001',{pct:null,risk:null});h.enqueueIntraday([input]);h.flushIntraday();
  assert.equal(h.jobs.length,1);
  assert.equal(require('../src/core/recommendation-evidence-review').reviewRecommendationEvidence(
    h.jobs[0].options.recommendationRows[0],{purpose:'intraday-recommendation',now:NOW}).canRecommend,true,'counterexample reaches the original admitted delivery path');
  assert.match(h.jobs[0].text,/涨跌幅未知/);assert.doesNotMatch(h.jobs[0].text,/\+0\.00%|暂无特殊风险/);
  assert.match(h.jobs[0].text,/风险证据不足/);
});
test('K01 real zero and signed percentages remain exact and renderer does not promise a transport deadline',()=>{
  for(const [pct,expected]of [[0,'+0.00%'],[-1.25,'-1.25%'],[1.25,'+1.25%']]){
    const h=harness();h.enqueueIntraday([row('000001',{pct,risk:'原风险：高波动'})]);h.flushIntraday();
    assert.equal(h.jobs.length,1);assert.ok(h.jobs[0].text.includes(expected));assert.match(h.jobs[0].text,/原风险：高波动/);
    assert.doesNotMatch(h.jobs[0].text,/60 秒内必发|60秒内必发/);
  }
});

for(const [name,patch] of [['disabled',{enabled:false}],['monitor off',{schedule:{monitor:false}}],['stock category off',{categories:{stock:false}}]])
test('actual P03 obeys explicitly saved '+name+' on both entry points',()=>{
  const h=harness(configuration(patch)),r=row();
  h.enqueueIntraday([r]);h.enqueueIntradayMsg('原预拼股票段 000001',h.part([r]));h.flushIntraday();
  assert.equal(h.jobs.length,0);assert.equal(h.state.buf.size,0);assert.equal(h.state.parts.length,0);
  assert.equal(h.timers.length,0,'filtered content must not arm an empty timer');
  assert.deepEqual(h.released,[{code:'000001',type:'pool'},'pool']);
});

test('actual P03 filters saved watch scope before ranking and the original four-item cap',()=>{
  const h=harness(configuration({mode:'watchlist-only'}));
  h.watch(['000001','000002','000003','000004','000005'].map(code=>({code})));
  const rows=[row('600001',{prob:100}),row('600002',{prob:99}),row('600003',{prob:98}),row('600004',{prob:97}),
    ...['000001','000002','000003','000004','000005'].map((code,i)=>row(code,{prob:50-i}))];
  h.enqueueIntraday(rows);h.flushIntraday();
  assert.equal(h.jobs.length,1);
  assert.deepEqual(clean(h.jobs[0].options.signalRefs.map(r=>r.code)),['000001','000002','000003','000004']);
  assert.doesNotMatch(h.jobs[0].text,/600001|600002|600003|600004|000005/);
});

test('actual P03 holdings scope uses the current original holdings reader',()=>{
  const h=harness(configuration({mode:'holdings-only'}));h.holdings([{code:'000002'}]);
  h.enqueueIntraday([row('000001'),row('000002')]);h.flushIntraday();
  assert.deepEqual(clean(h.jobs[0].options.signalRefs.map(r=>r.code)),['000002']);
});

test('actual P03 industry scope refuses missing and mixed original industry membership',()=>{
  const h=harness(configuration({mode:'industries-only',industries:['银行']}));
  h.enqueueIntraday([row('000001'),row('000002',{sector:'',sectors:[]}),row('000003',{sector:'银行',sectors:['煤炭']})]);
  h.flushIntraday();assert.deepEqual(clean(h.jobs[0].options.signalRefs.map(r=>r.code)),['000001']);
});

for(const mode of ['important-opportunities','risk-only','market-summary','ai-research'])
test('actual P03 does not manufacture a different kind or approved opportunity for '+mode,()=>{
  const h=harness(configuration({mode}));
  h.enqueueIntraday([row('000001',{prob:100,score:100,opportunityLevel:1,approved:true,priority:'P0'})]);h.flushIntraday();
  assert.equal(h.jobs.length,0);
});

test('actual P03 freezes the original row before buffering and retains unknown source fields',()=>{
  const h=harness(configuration()),r=row(),unknown=row('000002',{signalId:null,ts:undefined,quoteAt:null,strategyVersion:null});
  h.enqueueIntraday([r,unknown]);
  r.code='600999';r.price=999;r.quoteAt=NOW+5000;r.strategyVersion='substituted';r.logic='changed after enqueue';
  h.flushIntraday();const job=h.jobs[0];
  assert.match(job.text,/原股票000001\(000001\).*现价10/);assert.doesNotMatch(job.text,/600999|999|changed after enqueue/);
  assert.equal(job.options.recommendationRows[0].quoteAt,NOW-1000);
  const source=job.options.intradayProducer.sources.find(r=>r.code==='000001');
  assert.equal(source.signalId,crypto.createHash('sha256').update('000001').digest('hex'));
  assert.equal(source.triggerAt,NOW);assert.equal(source.quoteAt,NOW-1000);assert.equal(source.strategyVersion,'original-signal-v3');
  const missing=job.options.intradayProducer.sources.find(r=>r.code==='000002');
  for(const key of ['signalId','triggerAt','quoteAt','strategyVersion'])assert.equal(missing[key],null,key);
  assert.deepEqual(clean(missing.missing),['signalId','triggerAt','quoteAt','strategyVersion']);
  assert.equal(job.options.intradayProducer.ruleApproval,'not-evaluated');
  assert.equal(job.options.intradayProducer.textHash,crypto.createHash('sha256').update(job.text).digest('hex'));
});

test('actual P03 rejects a whole pre-rendered mixed-scope part and releases its original handles',()=>{
  const h=harness(configuration({mode:'watchlist-only'})),rows=[row(),row('000002')];
  h.enqueueIntradayMsg('原正文 000001 与 000002，不可剪接',h.part(rows));h.flushIntraday();
  assert.equal(h.jobs.length,0);
  assert.deepEqual(h.released,[{code:'000001',type:'pool'},{code:'000002',type:'pool'},'pool']);
});

test('actual P03 freezes queued pre-rendered source rows and composes an existing dispatch guard',()=>{
  const h=harness(configuration({mode:'watchlist-only'})),r=row(),opt=h.part([r]);
  let originalCurrent=true;opt.beforeSend=()=>({ok:originalCurrent,why:'original-plan-revoked'});
  h.state.lastSent=NOW;h.enqueueIntradayMsg('原预拼正文 000001',opt);
  r.code='600999';opt.recommendationRows[0]={code:'600999'};opt.undo.length=0;
  h.flushIntraday();assert.equal(h.jobs.length,1);const job=h.jobs[0];
  assert.equal(job.options.recommendationRows[0].code,'000001');
  assert.equal(typeof job.options.beforeSend,'function');assert.equal(job.options.beforeSend().ok,true);
  originalCurrent=false;assert.equal(job.options.beforeSend().ok,false);
});

for(const change of ['settings','watch','settings-removed','reader-failure'])
test('actual P03 rechecks '+change+' after aggregation and before the original transport',()=>{
  const h=harness(configuration({mode:'watchlist-only'}));h.enqueueIntraday([row()]);h.flushIntraday();
  assert.equal(h.jobs.length,1);const job=h.jobs[0];assert.equal(typeof job.options.beforeSend,'function');
  assert.equal(job.options.beforeSend().ok,true);
  if(change==='settings')h.save(configuration({schedule:{monitor:false}}));
  if(change==='watch')h.watch([]);
  if(change==='settings-removed')h.removeSettings();
  if(change==='reader-failure')h.failReads();
  assert.equal(job.options.beforeSend().ok,false);
  assert.deepEqual(h.released,[],'the original transport owns queued reservation settlement');
});

test('actual P03 rechecks saved settings before flush without manufacturing an empty send',()=>{
  const h=harness(configuration()),r=row();h.enqueueIntraday([r]);h.save(configuration({enabled:false}));h.flushIntraday();
  assert.equal(h.jobs.length,0);assert.equal(h.state.lastSent,0);
});

test('actual P03 does not downgrade a managed buffered event when saved settings disappear',()=>{
  const h=harness(configuration());h.enqueueIntraday([row()]);h.removeSettings();h.flushIntraday();
  assert.equal(h.jobs.length,0);
});

test('actual P03 higher-score replacement retains the original reservation without releasing its duplicate handle',()=>{
  const h=harness(configuration()),first=row(),second=row('000001',{prob:90});
  const handle={undo:[{code:'000001',type:'trendsig'}],modDay:['trendsig']};
  h.enqueueIntraday([first],new Map([[first,handle]]));h.enqueueIntraday([second]);h.flushIntraday();
  assert.equal(h.jobs.length,1);assert.deepEqual(h.released,[]);
  assert.deepEqual(clean(h.jobs[0].options.undo),handle.undo);
});

test('actual P03 stronger replacement with its own handles cannot drop the managed buffer binding',()=>{
  const h=harness(configuration()),first=row('000001',{prob:60}),second=row('000001',{prob:90});
  const handles=()=>({undo:[{code:'000001',type:'trendsig'}],modDay:['trendsig']});
  h.enqueueIntraday([first],new Map([[first,handles()]]));h.removeSettings();
  h.enqueueIntraday([second],new Map([[second,handles()]]));h.flushIntraday();
  assert.equal(h.jobs.length,0,'a replacement keeps the original saved-subscription requirement even with its own reservation');
  assert.equal(h.state.lastSent,0);
  assert.deepEqual(h.released,[{code:'000001',type:'trendsig'},'trendsig']);
  assert.ok(h.logs.some(log=>log[2]?.note==='saved-settings-removed'));
});

test('actual P03 invalid explicit trigger time cannot be repaired with another original alias',()=>{
  const h=harness(configuration());h.enqueueIntraday([row('000001',{triggerAt:null})]);h.flushIntraday();
  assert.equal(h.jobs[0].options.intradayProducer.sources[0].triggerAt,null);
});

test('actual P03 renders a selected original repeat-flow signal in the same message as its source reference',()=>{
  const h=harness(configuration()),r=row('000001',{type:'🔁 持续大单流入',pushNo:2,strong:true,
    logic:'今日第2次原持续流入',riseProb:72});
  h.enqueueIntraday([r]);h.flushIntraday();assert.equal(h.jobs.length,1);
  assert.equal(h.jobs[0].options.signalRefs[0].type,r.type);
  assert.match(h.jobs[0].text,/【大单流入】/);assert.match(h.jobs[0].text,/原股票000001\(000001\)/);
  assert.match(h.jobs[0].text,/今日第2次原持续流入/);
});

test('actual P03 only passes original reservation handles for included signals and releases omitted ones',()=>{
  const h=harness(configuration({mode:'watchlist-only'})),kept=row(),dropped=row('000002');
  const reservations=new Map([[kept,{undo:[{code:'000001',type:'trendsig'}],modDay:['trendsig']}],
    [dropped,{undo:[{code:'000002',type:'trendsig'}],modDay:['trendsig']}]]);
  h.enqueueIntraday([kept,dropped],reservations);h.flushIntraday();
  assert.deepEqual(h.released,[{code:'000002',type:'trendsig'},'trendsig']);
  assert.deepEqual(clean(h.jobs[0].options.undo),[{code:'000001',type:'trendsig'}]);
  assert.deepEqual(clean(h.jobs[0].options.modDay),['trendsig']);
  assert.equal(h.jobs[0].options.onReceipt,undefined,'no second callback may release unknown in-flight results');
});

test('original digest stock links use only the included frozen signal references',()=>{
 const h=harness(),r=row();h.c.URL=URL;h.c.aShareCalendarDate=require('../src/core/a-share-calendar').aShareCalendarDate;h.c.process={env:{QD_PUBLIC_URL:'https://fayo.example.invalid'}};
 h.enqueueIntraday([r]);h.flushIntraday();assert.equal(h.jobs.length,1);
 const target=new URL(h.jobs[0].text.match(/https:\/\/fayo\.example\.invalid\/[^\s]*/)[0]);
 assert.equal(target.searchParams.get('symbol'),r.code);assert.equal(target.searchParams.get('signal'),r.signalId);
 assert.equal(target.searchParams.get('day'),h.c.aShareCalendarDate(r.ts));
 assert.equal(target.hash,'#/opportunities/intraday');
});

test('buffered user conditions are checked again for expiry and removal immediately before send',()=>{
 const condition={direction:'above',price:9,approachDistance:.1,expiresAt:NOW+1000};
 const h=harness(),r=row('000001',{watchCondition:{...condition,key:'original',state:'confirmed'}});
 h.watch([{code:r.code,condition}]);h.enqueueIntraday([r]);h.flushIntraday();assert.equal(h.jobs.length,1);
 const guard=h.jobs[0].options.beforeSend;assert.equal(guard().ok,true);
 h.at(NOW+1001);assert.equal(guard().ok,false);h.at(NOW);
 h.watch([]);assert.equal(guard().ok,false);
});

test('actual user-condition digest contains state, exact reference price, evidence time and risk without a forecast percentage',()=>{
 const h=harness(),condition={direction:'above',price:10.8,approachDistance:.2,expiresAt:NOW+60000};
 const r=row('000001',{type:'自选条件成立',price:10.9,prob:null,riseProb:null,logic:'用户设定不低于10.8元',risk:'实际可成交性待核验',watchCondition:{...condition,key:'original',state:'confirmed'}});
 h.watch([{code:r.code,condition}]);h.enqueueIntraday([r]);h.flushIntraday();assert.equal(h.jobs.length,1);
 assert.match(h.jobs[0].text,/自选条件成立/);assert.match(h.jobs[0].text,/10.9 元/);assert.match(h.jobs[0].text,/不低于10.8元/);
 assert.match(h.jobs[0].text,/实际可成交性待核验/);assert.match(h.jobs[0].text,new RegExp(new Date(r.quoteAt).toISOString().replace(/\./g,'\\.')));assert.doesNotMatch(h.jobs[0].text,/概率.*%/);
});

test('stage4 K04 original digest preserves distinct same-stock strategy events and counts stocks independently of signals',()=>{
 const h=harness(),identity=label=>crypto.createHash('sha256').update(label).digest('hex');
 const limit=row('000001',{type:'涨停',signalId:identity('seal-original'),prob:95});
 const trend=row('000001',{type:'趋势票',signalId:identity('trend-original'),prob:95});
 const others=['000002','000003','000004'].map((code,i)=>row(code,{prob:90-i,signalId:identity(code)}));
 h.enqueueIntraday([limit,trend,...others]);h.flushIntraday();
 assert.equal(h.jobs.length,1);
 const {text,options}=h.jobs[0],refs=clean(options.signalRefs);
 assert.equal(options.private,true);assert.equal(options.public,false);
 assert.equal(refs.length,4,'the existing four-item cap counts original signals');
 assert.equal(new Set(refs.map(ref=>ref.code)).size,3);
 assert.deepEqual(refs.filter(ref=>ref.code==='000001').map(ref=>ref.signalId),[limit.signalId,trend.signalId]);
 for(const ref of refs){
  const original=[limit,trend,...others].find(r=>r.signalId===ref.signalId);
  assert.ok(original);assert.equal(ref.code,original.code);assert.equal(ref.type,original.type);assert.equal(ref.ts,original.ts);
 }
 assert.match(text,/共命中 4 只票 \/ 5 条信号/);
 assert.match(text,/前 3 只（4 条）/);
 assert.match(text,/其余 1 只/);
 assert.match(text,/【涨停封板】/);assert.match(text,/【趋势票信号】/);
 assert.doesNotMatch(text,/000004/);assert.ok(refs.every(ref=>ref.code!=='000004'));
});

test('stage4 K04 enhancement of one original event keeps its selected frozen snapshot and cannot be replaced by a weaker late row',()=>{
 const h=harness(),signalId=crypto.createHash('sha256').update('one-original-trend-event').digest('hex');
 const first=row('000001',{signalId,prob:60,ts:NOW-2000,quoteAt:NOW-2500,logic:'初次原观察'});
 const enhanced=row('000001',{signalId,prob:90,ts:NOW-1000,quoteAt:NOW-1500,price:10.2,logic:'原事件增强'});
 const late=row('000001',{signalId,prob:30,ts:NOW,quoteAt:NOW-500,price:9.8,logic:'迟到较弱观察'});
 h.enqueueIntraday([first]);h.enqueueIntraday([enhanced]);h.enqueueIntraday([late]);
 enhanced.price=999;enhanced.logic='调用者后续污染';enhanced.ts=NOW+99999;
 h.flushIntraday();assert.equal(h.jobs.length,1);
 const {text,options}=h.jobs[0];
 assert.deepEqual(clean(options.signalRefs),[{code:'000001',type:'趋势票',ts:NOW-1000,signalId}]);
 assert.equal(options.recommendationRows.length,1);
 assert.equal(options.recommendationRows[0].price,10.2);assert.equal(options.recommendationRows[0].quoteAt,NOW-1500);
 assert.match(text,/现价10\.2/);assert.match(text,/原事件增强/);
 assert.doesNotMatch(text,/初次原观察|迟到较弱观察|调用者后续污染|现价999/);
});

test('actual mixed digest preserves per-row technical coverage policy without opting unknown alert types out',()=>{
 for(const type of ['后排涨停概率','大单快速流入','🔁 持续大单流入','趋势票','涨停','unknown-news-type']){
  const h=harness(),r=row('000001',{type});h.enqueueIntraday([r]);h.flushIntraday();
  assert.equal(h.jobs.length,1,type);
  assert.equal(h.jobs[0].options.newsRecommendationRows[0].newsCoverageRequired,type==='unknown-news-type',type);
 }
 const h=harness(),r=row(),options=h.c.recommendationSendOptions([r],{newsCoverageRequired:false,intradaySourceRows:[r]});
 h.enqueueIntradayMsg('原精选趋势消息',options);h.flushIntraday();assert.equal(h.jobs.length,1);
 assert.equal(h.jobs[0].options.newsRecommendationRows[0].newsCoverageRequired,false);
});

// Advance the original timer's actual delay before invoking the real frozen
// price review. Immediate manual flush tests cannot catch this timing defect.
test('actual buffered stock and prebuilt part reach original evidence review before their quote expires',()=>{
 for(const kind of ['row','part']){
  const h=harness(),r=row();h.state.lastSent=NOW;
  if(kind==='row')h.enqueueIntraday([r]);else h.enqueueIntradayMsg('原预拼正文 000001',h.part([r]));
  const timer=h.timers.at(-1);assert.ok(timer&&timer.wait<=12000,kind+' original quote deadline');
  h.at(NOW+timer.wait);timer.run();assert.equal(h.jobs.length,1);
  const frozen=h.jobs[0].options.recommendationRows[0];
  const review=require('../src/core/recommendation-evidence-review').reviewRecommendationEvidence(frozen,{purpose:'intraday-recommendation',now:NOW+timer.wait});
  assert.equal(review.canRecommend,true,kind);assert.equal(frozen.quoteAt,r.quoteAt);assert.equal(frozen.price,r.price);
 }
});
test('an older new quote advances the existing shared timer without creating a second live flush',()=>{
 const h=harness(),first=row(),second=row('000002',{quoteAt:NOW-13000});h.state.lastSent=NOW;
 h.enqueueIntraday([first]);const original=h.state.timer;
 h.enqueueIntraday([second]);assert.notEqual(h.state.timer,original);assert.equal(h.timers.at(-1).wait,0);
 original.run();assert.equal(h.jobs.length,0,'cancelled timer cannot consume the newer batch');
 h.timers.at(-1).run();assert.equal(h.jobs.length,1);assert.equal(h.jobs[0].options.recommendationRows.length,2);
 h.flushIntraday();assert.equal(h.jobs.length,1,'buffer was consumed exactly once');
});
test('delayed execution still rejects an expired original quote instead of renewing its timestamp',()=>{
 const h=harness(),r=row();h.state.lastSent=NOW;h.enqueueIntraday([r]);
 h.at(NOW+16000);h.timers.at(-1).run();assert.equal(h.jobs.length,1);
 const frozen=h.jobs[0].options.recommendationRows[0];assert.equal(frozen.quoteAt,r.quoteAt);
 assert.equal(require('../src/core/recommendation-evidence-review').reviewRecommendationEvidence(frozen,{purpose:'intraday-recommendation',now:NOW+16000}).canRecommend,false);
});
