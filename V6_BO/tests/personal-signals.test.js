'use strict';
// Isolated rule contracts only. No provider credentials, network or real
// recipient. These cases are not market hits or learning evidence.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {randomBytes}=require('node:crypto');
const {admission,reviewPacket,steadySource}=require('../src/selection/admission');
const {createPersonalDelivery,readPreferences,savePreferences,readDeliveryHistory}=require('../src/server/personal-delivery');
const {preparePrivateChannelOwnerBinding,preparePrincipalIdentity}=require('../src/server/assistant-principal-identity');
const {createFeishuTransportScheduler}=require('../src/server/feishu-transport-scheduler');
const {security,closeAt}=require('../src/server/personal-daily-store');
const {restrictions}=require('../src/selection/directory');
const day='2026-12-25',close=closeAt(day),receivedAt=close+900000;
const at=minute=>close+minute*60000;
const key=()=>randomBytes(32).toString('hex');
const codes=['600000','600007','600008','600009','600010','600028','600036','600030','600031'];
function example(id='scan',symbols=codes,minute=56){
 const now=at(minute),relay=id.startsWith('relay-');
 const rows=symbols.map((code,i)=>{
  const name=security(code).name,level=id==='relay-first'?1:i%2===0?2:3;
  return {code,name,price:15,
   researchEvidence:{tradeDate:day,receivedAt,source:'em',...(relay?{}:{code})},
   ...(relay?{level,targetLevel:level+1,maxLb:7,fundsScoreEligible:true,sectorStrength:{inflowSum:250},
    mainline:true,...restrictions}:{sourceAt:close,ztP:35,lift:10})};
 });
 const items=rows.map(({code,name,price})=>({code,name,day,entry:{price},selectedAt:now,...restrictions,
   receivedAt,sourceAt:relay?null:close,signalId:key(),strategyVersion:'f70ee237/'+id,
   reasons:['原条件命中'],risks:['次日低开'],invalidation:['依据撤回'],
   newsStatus:'available',riskReviewedAt:now}));
 const shown={id,day,items,count:items.length,missing:[],status:'complete'};
 const results={[id]:{status:'complete',missing:[],items:rows,total:rows.length,unjudged:0}};
 const view={kind:'provider',pools:[shown],day,completedAt:now};
 const state={day,dailyCoverageComplete:true,ztPool:rows.map(r=>({code:r.code,name:r.name,price:r.price})),
  klines:new Map(rows.map(({code,name,price})=>[code,{code,name,sourceAt:close,receivedAt,rows:[{date:day,close:price}]}]))};
 const build=()=>admission(view,results,null,state,now);
 return {rows,items,shown,state,results,build,now,view};
}
function isolated(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'fayo-private-signals-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const file=path.join(dir,'personal-delivery.json'),prefs=path.join(dir,'personal-push-preferences.json');
 const prepared={verifiedAt:at(-360),verify:()=>true};
 const {identity}=preparePrincipalIdentity({},{...prepared,verifiedAction:'initial-setup'});
 const channel={id:key(),revision:1,secret:key()};
 const binding=preparePrivateChannelOwnerBinding(identity,{...prepared,channelId:channel.id,channelRevision:1});
 const route={channel,identity,binding,configRevision:1};
 const calls=[],reserved=[];
 const options={file,clock:()=>at(56),scheduler:createFeishuTransportScheduler({minGap:1}),
  authority:()=>({primary:true,quiet:false,modelReady:true,configuration:{configured:false},route}),
  review:(row,now)=>({current:true,riskPassed:true,signalId:row.signalId,expiresAt:at(70),
   news:{code:row.code,checkedAt:now,status:'available',coverageStatus:'available',canRecommend:true,matches:[]}}),
  reserve:job=>{reserved.push(job);return {ok:true,valid:()=>true,settle:()=>{}};},
  transport:{offline:true,simulate:message=>{calls.push(message);return {statusCode:200,payload:{code:0}};}}};
 return {file,prefs,options,calls,reserved,run:pub=>createPersonalDelivery(options).consume(pub)};
}
test('original dated windows and ranking caps use the exact UI signals, without self-authorizing a card',()=>{
 for(const [id,minute,max] of [['scan',45,8],['ztpre',55,3],['relay-first',30,5],['relay-next',30,5]]){
  const symbols=id==='relay-next'?codes.slice(0,6):id==='relay-first'?codes.slice(0,8):codes;
  const early=example(id,symbols,minute-1);
  assert.deepEqual(early.build(),[]);
  const x=example(id,symbols,minute);
  const [packet]=x.build();
  assert.ok(packet,id);
  const before=structuredClone(x.view);
  const batch=reviewPacket(x.view,packet,x.now);
  assert.equal(batch.kind,'dated-stock-observation');
  assert.deepEqual(batch.rows.map(r=>r.signalId),x.items.slice(0,max).map(r=>r.signalId));
  assert.deepEqual(x.view,before);
  x.items[0].reasons=['内容已替换'];
  assert.equal(reviewPacket(x.view,packet,x.now),null);
 }
 const x=example('relay-next',codes.slice(0,4));
 x.rows[1].maxLb=6;
 const selected=reviewPacket(x.view,x.build()[0],x.now);
 assert.deepEqual(selected.rows.map(r=>r.code),[codes[0],codes[2],codes[3]]);
 for(const id of ['relay-second','limits','focused','matches','unknown'])assert.deepEqual(example(id).build(),[]);
});
test('retained and research evidence, partial coverage, altered clock and conflicting quotes cannot notify',()=>{
 for(const mutate of [
  x=>x.state.imported=true,x=>x.state.dailyCoverageComplete=false,
  x=>x.state.klines.get(codes[0]).researchOnly=true,x=>x.state.klines.get(codes[0]).sourceAt=null,
  x=>x.state.klines.get(codes[0]).rows[0].source='WB122',x=>x.shown.status='retained',
  x=>x.results.scan.status='partial',x=>x.results.scan.unjudged=1,
  x=>x.rows.at(-1).sourceConflict=true,x=>x.rows[0].canNotify=true,x=>x.items[0].entry.price=9,
  x=>x.items[0].canRecommend=true,x=>x.rows[0].researchEvidence.receivedAt=x.now+1,
  x=>x.rows[0].researchEvidence.source='archive',x=>x.items[0].signalId=x.items[1].signalId,
  x=>x.rows[0].riskWarning=true,x=>x.rows[0].withdrawn=true,x=>x.rows[0].validUntil=x.now
 ]){
  const x=example();mutate(x);assert.deepEqual(x.build(),[],String(mutate));
 }
 const x=example('relay-first',[codes[0]]);x.state.ztPool[0].researchOnly=true;
 assert.deepEqual(x.build(),[]);
 const y=example('scan',[codes[0]]);
 y.state.klines.get(codes[0]).researchOnly=true;
 assert.equal(steadySource(y.results.scan,y.state,y.now),null);
});
test('two independent original modules share one offline queue and private, durable ledger',async t=>{
 const a=example('relay-first',[codes[0]]),b=example('ztpre',[codes[1]]);
 const pub={...a.view,pools:[a.shown,b.shown],admission:[...a.build(),...b.build()]};
 const {calls,reserved,run,file}=isolated(t);
 assert.equal((await run(pub)).status,'accepted');
 assert.equal(calls.length,2);
 assert.match(calls[0].text,/一进二.*收盘观察（非即时推荐）/);
 assert.match(calls[1].text,/形态前沿[\s\S]*中国国贸 600007 · 收盘 15 元[\s\S]*风险 · 次日低开[\s\S]*失效 · 依据撤回/);
 assert.deepEqual(reserved.map(r=>r.module),['yier','ztPre']);
 assert.deepEqual(calls.flatMap(r=>r.signalIds),[a.items[0].signalId,b.items[0].signalId]);
 assert.equal((await run(pub)).status,'duplicate');
 assert.equal(calls.length,2);
 const history=readDeliveryHistory(file);
 assert.deepEqual(history.map(e=>e.poolId),['ztpre','relay-first']);
 assert.ok(history.every(e=>e.status==='accepted'&&e.offline&&e.ownerReceivedAt===null&&!e.records));
 const other=example('scan',[codes[1]]);
 assert.equal((await run({...other.view,admission:other.build()})).status,'duplicate');
 assert.equal(calls.length,2);
});
test('owner pause uses revision control, rejects unexpected capabilities and vetoes already queued rows',async t=>{
 const {calls,prefs,run,options}=isolated(t);
 const x=example('relay-next',[codes[0]]);
 const pub={...x.view,admission:x.build()};
 const initial=readPreferences(prefs);
 assert.deepEqual(initial,{paused:false,pausedPools:[],revision:0});
 for(const patch of [{paused:1},{pausedPools:['unknown']},{pausedPools:['plan','plan']},{canNotify:true},{revision:-1}])
  assert.throws(()=>savePreferences(prefs,{...initial,...patch}),{code:'INVALID'});
 let saved=savePreferences(prefs,{...initial,paused:true});
 assert.throws(()=>savePreferences(prefs,initial),{code:'CONFLICT'});
 assert.deepEqual(readPreferences(prefs),saved);
 let checks=0;
 assert.throws(()=>savePreferences(prefs,{...saved,paused:false},()=>++checks===1),{code:'REVOKED'});
 assert.equal(checks,2);
 assert.deepEqual(readPreferences(prefs),saved);
 assert.equal(fs.statSync(prefs).mode&0o777,0o600);
 assert.equal((await run(pub)).status,'blocked');
 saved=savePreferences(prefs,{...saved,paused:false,pausedPools:['relay-second']});
 pub.pools.push({...x.shown,id:'relay-second'});
 assert.equal((await run(pub)).status,'blocked');
 saved=savePreferences(prefs,{...saved,pausedPools:[]});
 const scheduler=options.scheduler;
 options.scheduler={schedule(job){
  saved=savePreferences(prefs,{...saved,paused:true});
  saved=savePreferences(prefs,{...saved,paused:false});
  return scheduler.schedule(job);
 }};
 assert.equal((await run(pub)).status,'blocked');
 fs.writeFileSync(prefs,'{}');
 assert.equal((await run(pub)).status,'blocked');
 assert.equal(calls.length,0);
});
test('authority rechecks coverage and withdrawal after reserve, unknown receipts prevent replay',async t=>{
 const x=example('scan',[codes[0]]),pub={...x.view,admission:x.build()};
 const {run,file,options,calls}=isolated(t);
 const other=example('scan',[codes[1]]);
 other.items[0].risks.push('未复核代码 600000');
 assert.equal((await run({...other.view,admission:other.build()})).reason,'content');
 const read=options.review,reserve=options.reserve;
 for(const mutate of [v=>v.news.coverageStatus='unknown',v=>v.withdrawn=true,v=>v.riskPassed=false]){
  let hold=false;
  options.reserve=job=>{hold=true;return reserve(job);};
  options.review=(...args)=>{const v=read(...args);if(hold)mutate(v);return v;};
  assert.equal((await run(pub)).status,'blocked');
 }
 assert.equal(calls.length,0);
 options.review=read;
 options.transport.simulate=msg=>{calls.push(msg);return {statusCode:500,payload:{code:0}};};
 assert.equal((await run(pub)).status,'unknown');
 assert.equal(readDeliveryHistory(file)[0].status,'unknown');
 assert.equal((await run(pub)).status,'duplicate');
 assert.equal(calls.length,1);
});
test('next-session date, original main and high-risk score gates and frozen plan integrity',async t=>{
 const {createParticipationPlan}=require('../src/core/participation-plan');
 const {view,items,rows,state,now}=example('plan',codes.slice(0,2));
 const applyDate='2026-12-28';
 const split=a=>({day,applyDate,missing:[],main:a.slice(0,1),relay:a.slice(1)});
 view.plans=split(items);view.pools=[];
 const plan={...split(rows),evaluated:2};
 for(const [i,row] of rows.entries()){
  const score=i?45:55;items[i].score=score;
  const signal={code:row.code,name:row.name,dataAt:close,expiresAt:closeAt(applyDate)};
  Object.assign(row,{day,applyDate,quoteAt:close,historyThrough:day,score,highRisk:!!i,
   from:i?'涨停':'趋势',category:'dated-stock-observation',...restrictions,
   participationPlan:createParticipationPlan({signal,now})});
 }
 const build=()=>admission(view,{},plan,state,now);
 const isolatedRun=isolated(t);
 assert.equal((await isolatedRun.run({...view,admission:build()})).status,'accepted');
 assert.match(isolatedRun.calls[0].text,/次日计划 · 适用 2026-12-28 · 2026-12-25 收盘观察（非即时推荐）[\s\S]*高风险接力/);
 for(const [i,row] of rows.entries()){
  row.score--;items[i].score--;
  assert.deepEqual(build(),[]);
  row.score++;items[i].score++;
 }
 plan.applyDate=view.plans.applyDate='2026-12-29';
 assert.deepEqual(build(),[]);
 plan.applyDate=view.plans.applyDate=applyDate;
 plan.main[0].participationPlan.termsHash='mutated';
 assert.deepEqual(build(),[]);
});
function liveBatch(){
 const tick=Date.parse(day+'T09:40:00+08:00'),now=tick+1000;
 const quote={code:'600000',name:'浦发银行',price:10,volume:1000,amount:10000,quoteSource:'tencent',
  quoteMode:'public-live-unverified',priceBasis:'unadjusted',quoteAt:tick,receivedAt:now,canNotify:true,
  mainInflow:100,mainPct:1,fundsSource:'eastmoney',fundsMethod:'vendor-order-size-estimate',
  fundsUnit:'CNY',fundsSourceTimestamp:tick,fundsRetrievedAt:now};
 const sector={...quote,code:'BK001',name:'行业甲',quoteSource:'eastmoney'};
 return {tick,now,quote,sector};
}
test('intraday evidence requires the original early window, current flow, sector and quote',()=>{
 const {reviewLive,liveEligible,liveProof}=require('../src/selection/admission-live');
 const {sectorFlowReceipt}=require('../src/core/candidate-fund-evidence');
 const {retainNoticeLimit,notificationDenied}=require('../src/core/quote-publication-order');
 assert.equal(notificationDenied,require('../src/core/quote-publication-constraints').notificationDenied);
 const {tick,now,quote,sector}=liveBatch();
 const row={...quote,day,prob:50,ztP:7,sector:'行业甲',sectorFlowReceipt:sectorFlowReceipt(sector,now)};
 row.liveProof=liveProof(row,quote,[sector],now);
 const v={quote,lastPx:new Map(),sectors:[sector]};
 assert.equal(reviewLive('pre',row,v,now),true);
 assert.equal(liveEligible('pre',{...row,ztP:6.99},day,now),false);
 assert.equal(liveEligible('buzhang',{...row,prob:49.99},day,now),false);
 assert.equal(liveEligible('pre',{...row,canNotify:false},day,now),false);
 assert.equal(liveEligible('pre',{...row,quoteUse:'base-research-only'},day,now),false);
 assert.equal(liveEligible('pre',row,day,tick+15000),true);
 assert.equal(liveEligible('pre',row,day,tick+15001),false);
 for(const patch of [{sectors:[]},{quote:{...quote,fundsSourceTimestamp:tick-1}},{quote:{...quote,mainInflow:110}},
  {quote:{...quote,price:11}},{lastPx:new Map([[row.code,{priceConflict:true,quoteAt:tick}]])},
  {lastPx:retainNoticeLimit(new Map(),quote,{canNotify:false},now)}])
  assert.equal(reviewLive('pre',row,{...v,...patch},now),false);
 assert.equal(reviewLive('ranked',row,v,now),false);
 assert.equal(reviewLive('ranked',row,{...v,previousCodes:[row.code]},now),false);
 const auction=Date.parse(day+'T09:25:00+08:00');
 const opening={...row,quoteAt:auction,receivedAt:auction,openingEvidence:{...quote,source:'tencent',quoteAt:auction,receivedAt:auction}};
 assert.equal(liveEligible('auction',opening,day,auction+1),true);
 assert.equal(liveEligible('auction',{...opening,quoteAt:auction+300000,receivedAt:auction+300000},day,auction+300000),false);
});
test('private intraday rehearsal requires a matching governance reservation and cannot upgrade research inputs',async t=>{
 const {tick,now,quote,sector}=liveBatch();
 const row={...quote,prob:52,ztP:8,sector:sector.name};
 const item={...restrictions,day,signalId:key(),strategyVersion:'f70ee237/pre',name:row.name,code:row.code,
  sourceAt:tick,receivedAt:now,selectedAt:now,entry:{price:row.price},newsStatus:'available',riskReviewedAt:now,
  reasons:['原形态和市场量价证据'],risks:['追高回落'],invalidation:['成交量异动']};
 const view={kind:'provider',day,completedAt:now,pools:[{id:'pre',day,status:'complete',count:1,items:[item],missing:[]}]};
 const build=state=>admission(view,{pre:{status:'complete',items:[row]}},null,{day,stocks:[quote],sectors:[sector],...state},now);
 assert.deepEqual(build({stocks:[{...quote,researchOnly:true}]}),[]);
 assert.deepEqual(build({sectors:[]}),[]);
 const publication={...view,admission:build()};
 assert.equal(publication.admission.length,1);
 const {options,run,calls}=isolated(t),{review,reserve}=options;
 options.clock=()=>now;
 options.review=(...args)=>({...review(...args),quote,lastPx:new Map(),sectors:[sector]});
 assert.equal((await run(publication)).status,'blocked');
 options.reserve=job=>({...reserve(job),module:job.module,governedIds:[item.signalId]});
 assert.equal((await run(publication)).status,'accepted');
 assert.equal(calls.length,1);
 assert.match(calls[0].text,/蓄势池.*盘中信号观察（非即时推荐）[\s\S]*入选价 10 元/);
 assert.equal(item.canNotify,false);
 assert.equal(item.canRecommend,false);
 options.clock=()=>tick+15001;
 assert.equal((await run(publication)).status,'blocked');
});

// Offline transport contracts only. Nothing here issues a market-data grant.
function riskFixture(t,market=false){
 const x=isolated(t),{digest}=require('../src/selection/checkpoint');
 const now=at(-260),sourceAt=now-1000,expiresAt=now+14000;
 const base={day,at:sourceAt,level:'high',recordedAt:now,learningEligible:false};
 const code='600007',name=security(code).name,signalId=key(),trigger='watch:crossed';
 const id=market?digest([day,'market','high',sourceAt]):digest([day,code,name,signalId,trigger]);
 const event={id:trigger,at:sourceAt,reason:'触及本人跟踪下限',level:'high',triggered:true};
 const fields={code,name,signalId,day,price:10,changePct:-1.2,quoteAt:sourceAt,expiresAt};
 const scope={...fields,poolId:'watch',label:'本人重点跟踪',selectedAt:null,originalReasons:['本人跟踪条件']};
 const marketRisk={day,triggered:true,level:'high',sourceAt,expiresAt,blocked:true,transition:'strong-defense',
  reasons:['原防守条件触发'],coverage:'隔离范围',impact:'拦截机会提醒'};
 const record=market?{...base,id,scope:'market',reason:marketRisk.reasons[0]}:
  {...base,...scope,id,scope:'stock',reason:event.reason};
 const alert=market?{scope:'market',id,market:marketRisk}:{...record,trigger,receivedAt:now};
 const view={kind:'provider',day,completedAt:now,alerts:[alert],pools:[],marketRisk:market?marketRisk:null,
  riskChanges:[record],prices:[{...fields,status:'base'}],riskMonitors:[{...scope,events:[event],triggered:true}]};
 const auth=x.options.authority;
 x.options.clock=()=>now;
 x.options.authority=()=>({...auth(),riskAuthorized:true});
 x.options.review=(r,tick)=>({...fields,current:true,revalidated:true,checkedAt:tick,alertId:id,
  reviewHash:digest(market?marketRisk:{...alert,sourceAt})});
 x.options.reserve=job=>({ok:true,module:job.module,governedIds:job.rows.map(r=>r.signalId),valid:()=>true,settle:()=>{}});
 return {...x,view,alert,now,expiresAt,signalId};
}
test('risk warnings use the same private reservation, original identity, trigger, price and durable restart veto',async t=>{
 for(const market of [false,true]){
  const x=riskFixture(t,market);
  assert.equal((await x.run(x.view)).status,'accepted');
  assert.equal((await x.run(x.view)).status,'duplicate');
  assert.equal(x.calls.length,1);
  assert.equal(x.calls[0].text.includes('推荐'),false);
  if(market)assert.match(x.calls[0].text,/大盘风险变化.*\n原防守条件触发.*\n范围.*\n影响/);
  else{
   assert.match(x.calls[0].text,/中国国贸 600007 · 10 元 · -1.20%/);
   assert.ok(x.calls[0].text.includes(x.signalId));
   assert.match(x.calls[0].text,/触及本人跟踪下限.*\n本人重点跟踪 · 本人跟踪条件/);
  }
  assert.equal(readDeliveryHistory(x.file)[0].ownerReceivedAt,null);
 }
});
test('revocation, stale, swapped, unaudited, or changed risks do not reach even the offline simulator',async t=>{
 for(const mutate of [
  x=>x.view.prices[0].name='不符',x=>x.alert.reason='变更',x=>x.view.riskChanges[0].signalId=key(),
  x=>x.view.riskMonitors[0].events[0].triggered=false,x=>x.options.clock=()=>x.expiresAt,
  x=>{const auth=x.options.authority;x.options.authority=()=>({...auth(),riskAuthorized:false});},
  x=>{const review=x.options.review;let i=0;x.options.review=(...a)=>({...review(...a),current:++i===1});},
  x=>x.options.transport.offline=false]){
  const x=riskFixture(t);
  mutate(x);
  assert.equal((await x.run(x.view)).status,'blocked');
  assert.equal(x.calls.length,0);
 }
});
test('original cold market uplift, lower preselection ceiling and halved message limits require matching governed IDs',()=>{
 const {coldReservation}=require('../src/server/personal-delivery');
 const id=key(),p={minimum:50,totalCap:9,used:3,categoryCap:5,categoryUsed:1,category:'竞价共振',fused:[{signalId:id,prob:58}]};
 const ok=(patch,pool='auction')=>coldReservation({...p,...patch},pool,[id]);
 assert(ok({}));assert(!ok({used:4}));assert(!ok({categoryUsed:2}));
 assert(!ok({fused:[{signalId:id,prob:57}]}));
 assert(!ok({fused:[{signalId:key(),prob:100}]}));
 assert(ok({preMinimum:48,fused:[{signalId:id,prob:48}]},'pre'));
 assert(ok({minimum:0,fused:[{signalId:id,prob:1}]}));
});
