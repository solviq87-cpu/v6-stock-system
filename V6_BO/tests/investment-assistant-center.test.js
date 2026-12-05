'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const {buildAssistantCenter:build,buildAssistantScheduledReport:report}=require('../src/core/investment-assistant-center');
const {CENTERS}=require('../src/core/investment-assistant-message');
const {createHash}=require('node:crypto');
const {assistantSchedule,readAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const at=x=>Date.parse(x+'+08:00');
const now=at('2026-11-30T10:00:00');
function session(time=now,openDay=true) {
  const d=new Date(time+28800000);
  return {day:d.toISOString().slice(0,10),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay,calendarKnown:true};
}
function source(time=now,patch={}) { return {source:'original-provider',sourceAt:time-1000,receivedAt:time,tradeDate:session(time).day,...patch}; }
function market(time=now,patch={}) { return {...source(time),mood:{mood:'原情绪观察',note:'原成交证据',advice:'等原条件成立'},snapshotDay:session(time).day,...patch}; }
function plan(key='noon',time=now,patch={}) {
  return {key,day:session(time).day,dueAt:time-1000,expiresAt:time+60000,researchOnly:false,...patch};
}
function input(time=now,patch={}) { return {now:time,session:session(time),market:market(time),...patch}; }
const card=(result,id)=>result.cards.find(item=>item.id===id);

test('an empty snapshot has all six honest unknown previews and cannot produce a scheduled report',()=>{
  const result=build({now,session:session()});
  assert.equal(result.cards.length,6);assert.deepEqual(Object.keys(result.messages),Object.keys(CENTERS));
  assert.equal(result.ready,false);assert.ok(result.cards.every(row=>row.ready===false));
  assert.ok(Object.values(result.sourceQuality).every(row=>row.status==='unknown'));
  assert.equal(result.authorizesDelivery,false);assert.equal(result.canTrade,false);
  assert.equal(report(plan(),{now,session:session()}).ready,false);
  assert.equal(report(plan(),{now,session:session()}).reason,'NO_VERIFIABLE_SOURCE_SNAPSHOT');
});

test('only existing original source and ordered times make a market fact available',()=>{
  const result=build(input()),row=card(result,'market');
  assert.equal(row.ready,true);assert.equal(row.mode,'current-observation');
  assert.equal(row.sourceRefs[0].sourceAt,now-1000);
  assert.equal(row.message.authorizesDelivery,false);
  for(const patch of [{source:null},{sourceAt:null},{receivedAt:null},{sourceAt:now+1},
    {receivedAt:now-2000},{receivedAt:now+1},{tradeDate:'2026-02-30'},
    {sourceConflict:true},{evidenceStatus:'conflict'},{source:'synthetic-feed'},{simulated:true},
    {quoteSource:'another-source'},{quoteAt:now-2000}]) {
    assert.equal(card(build(input(now,{market:market(now,patch)})),'market').ready,false,JSON.stringify(patch));
  }
});

test('stale and previous-day snapshots retain original dates and are explicitly historical',()=>{
  const old=at('2026-11-27T15:00:00');
  const result=build(input(now,{market:market(old)})),row=card(result,'market');
  assert.equal(row.ready,true);assert.equal(row.mode,'dated-observation');
  assert.equal(row.sourceRefs[0].sourceAt,old-1000);assert.deepEqual(result.sourceQuality.market.originalDates,['2026-11-27']);
  assert.match(row.message.text,/历史|原始时点/);
  const summary=report(plan(),input(now,{market:market(old)}));
  assert.equal(summary.ready,true);assert.equal(summary.event.sourceAt,old-1000);
  assert.equal(summary.event.dataQualityStatus,'historical');
  assert.equal(summary.event.authorizesDelivery,false);
  const refreshed={...market(old),receivedAt:now};
  assert.equal(card(build(input(now,{market:refreshed})),'market').mode,'dated-observation');
});

test('sector missing values do not become zero and supplied amounts do not become net capital flow',()=>{
  const sectors=[{name:'银行',pct:0,amount:200000,...source()},
    {name:'缺数板块',pct:null,...source()},{name:'无来源板块',pct:3}];
  const row=card(build(input(now,{sectors})),'sector');
  assert.equal(row.ready,true);assert.equal(row.sourceRefs.length,1);
  assert.match(row.message.text,/原涨跌幅 0%/);assert.match(row.message.text,/资金净流入未知/);
  assert.doesNotMatch(row.message.text,/200000|缺数板块|无来源板块/);
});

test('sector funds never borrow the price clock and historical estimates keep their own original time',()=>{
  const row={name:'银行',pct:1,...source(),mainInflow:100,fundsSource:'original-provider',
    fundsUnit:'CNY',fundsMethod:'vendor-order-size-estimate',fundsRetrievedAt:now};
  let projected=card(build(input(now,{sectors:[row]})),'sector');
  assert.match(projected.message.text,/资金净流入未知/);
  assert.doesNotMatch(projected.message.text,/供应商分类资金估算 100/);
  assert.equal(projected.sourceRefs.length,1);
  const originalFundsAt=now-60000;
  projected=card(build(input(now,{sectors:[{...row,fundsSourceTimestamp:originalFundsAt}]})),'sector');
  assert.match(projected.message.text,/供应商分类资金估算 100 CNY/);
  assert.match(projected.message.text,/资金原时点 2026-11-30 09:59:00 北京时间/);
  assert.equal(projected.mode,'dated-observation');
  assert.equal(projected.sourceRefs.length,2);
  assert.equal(projected.sourceRefs[1].sourceAt,originalFundsAt);
  projected=card(build(input(now,{sectors:[{...row,fundsSourceTimestamp:originalFundsAt,fundsSourceConflict:true}]})),'sector');
  assert.match(projected.message.text,/资金净流入未知/);assert.equal(projected.sourceRefs.length,1);
});

test('an ordinary live candidate remains preview-only and raw input fields are not exposed',()=>{
  const candidate={code:'600000',name:'浦发银行',price:10,quoteAt:now-1000,receivedAt:now,
    quoteSource:'original-provider',mode:'public-live-unverified',canNotify:true,volume:100,amount:1000,
    fullPrivateReport:'must-not-expose-raw-report',secret:'must-not-expose-secret'};
  const snapshot={now,session:session(),candidates:[candidate]};
  const result=build(snapshot),row=card(result,'stock');
  assert.equal(row.ready,true);assert.equal(row.message.stocks[0].opportunity.level,3);
  assert.equal(result.candidates[0].identity.code,'600000');
  assert.doesNotMatch(JSON.stringify(result),/must-not-expose/);
  assert.equal(report(plan(),snapshot).ready,false,'ordinary candidates alone do not force an investment summary');
  assert.equal(candidate.fullPrivateReport,'must-not-expose-raw-report');
});

test('outside continuous trading no candidate is presented as a current participation opportunity',()=>{
  const candidate={code:'600000',name:'浦发银行',price:10,quoteAt:now-1000,receivedAt:now,
    quoteSource:'original-provider',mode:'public-live-unverified',canNotify:true,volume:100,amount:1000};
  for(const s of [{...session(),openDay:false},{...session(),calendarKnown:false},{...session(),calendarKnown:undefined},
    {...session(),day:'2026-11-27'},{...session(),minute:540}]) {
    const result=build({now,session:s,candidates:[candidate]}),row=card(result,'stock');
    assert.equal(row.mode,'dated-observation');assert.equal(row.message.stocks.length,0);
    assert.match(row.message.text,/历史观察|非连续竞价/);
  }
});

test('news preserves publication time, merges duplicate headlines and does not certify keyword sentiment',()=>{
  const publishedAt=now-3600000;
  const item={title:'公司发布季度报告',source:'issuer-original',publishedAt,receivedAt:now-5000};
  const snapshot=input(now,{news:{good:[item],bad:[{...item}],neutral:[{...item,publishedAt:now+1}, {title:'缺来源',publishedAt}]}});
  const result=build(snapshot);
  assert.equal(result.news.length,1);assert.equal(result.news[0].publishedAt,publishedAt);
  assert.equal(result.news[0].sourceRef.sourceAt,publishedAt);
  assert.match(card(result,'research').message.text,/公司发布季度报告/);
  assert.doesNotMatch(card(result,'research').message.text,/已核实利好|确认利好|利好推升|缺来源/);
  assert.equal(build(input(now,{news:{good:[{...item,sourceAt:publishedAt-1}]}})).news.length,0,
    'a supplied contradictory original time cannot be overwritten by publication time');
});

test('learning does not copy premature win rates or reinterpret registered samples as mature outcomes',()=>{
  const learning={...source(),status:'observing',sampleCount:0,hitRate:99,
    summary:'胜率99%，已经盈利',mature:false};
  const row=card(build(input(now,{learning})),'research');
  assert.equal(row.ready,true);assert.match(row.message.text,/登记样本 0，不等同成熟有效样本/);
  assert.doesNotMatch(row.message.text,/99%|已经盈利/);assert.match(row.message.text,/未成熟/);
});

test('five report kinds use the original snapshots with bounded common message structure',()=>{
  const points={premarket:'08:50:00',auction:'09:25:00',noon:'11:35:00',close:'15:15:00',evening:'21:00:00'};
  const titles={premarket:'盘前计划',auction:'集合竞价分析',noon:'午间总结',close:'收盘复盘',evening:'明日投资预案'};
  const headings=new Set();
  for(const [key,hour] of Object.entries(points)) {
    const time=at('2026-11-30T'+hour);
    const result=report(plan(key,time,key==='auction'?{dueAt:time}:{}),input(time,{auction:{...source(time),stage:'原竞价阶段',validCount:0}}));
    assert.equal(result.ready,true,key);assert.match(result.text,new RegExp(titles[key]));
    assert.ok(result.text.split('\n')[0].endsWith(' · '+titles[key]));
    headings.add(result.text.split('\n')[0]);assert.equal(result.message.reportTitle,titles[key]);
    assert.ok(result.text.indexOf('结论：')<result.text.indexOf('依据：'));
    assert.ok(result.text.indexOf('条件：')<result.text.indexOf('风险：'));
    assert.ok([...result.text].length<=1800);
    assert.equal(result.event.privacy,'private');assert.equal(result.event.authorizesDelivery,false);
    assert.ok(result.event.sourceRefs.every(ref=>ref.sourceAt<=ref.receivedAt&&ref.receivedAt<=time));
    if(key==='auction')assert.match(result.text,/原有效候选 0 只/);
  }
  assert.equal(headings.size,5,'the original classifier receives a distinct truthful scheduled-report heading');
});

test('closed-day evening research excludes market prices and accepts only originally dated research/news',()=>{
  const closed=at('2026-11-29T21:00:00'),old=at('2026-11-27T15:00:00');
  const snapshot={now:closed,session:session(closed,false),market:market(old),
    sectors:[{...source(old),name:'旧板块',pct:7}],news:{neutral:[{title:'周末公告',
      source:'issuer-original',publishedAt:closed-10000,receivedAt:closed-5000}]}};
  const result=report(plan('evening',closed,{researchOnly:true}),snapshot);
  assert.equal(result.ready,true);assert.equal(result.event.center,'research');
  assert.equal(result.event.kind,'news');assert.equal(result.event.researchOnly,true);
  assert.equal(result.message.stocks.length,0);assert.deepEqual(result.event.sectors,[]);
  assert.match(result.text,/周末公告/);assert.doesNotMatch(result.text,/旧板块|7%|原情绪观察/);
  assert.ok(result.event.sourceRefs.every(ref=>ref.kind==='news'));
  assert.deepEqual(result.event.contentCategories,['news']);
  assert.equal(report(plan('premarket',closed,{researchOnly:true}),snapshot).ready,false);
  assert.equal(report(plan('evening',closed,{researchOnly:false}),snapshot).ready,false);
});

test('missing calendar identity or expired reports remain unavailable without creating fresh clocks',()=>{
  const active=plan();
  for(const patch of [{expiresAt:now},{dueAt:now+1},{day:'2026-11-27'},{key:'unknown'},
    {expiresAt:active.dueAt},{dueAt:null},{day:'2026-02-30'}])
    assert.equal(report({...active,...patch},input()).ready,false,JSON.stringify(patch));
  assert.equal(report(active,input(now,{session:{...session(),calendarKnown:false}})).reason,'TRADING_CALENDAR_UNKNOWN');
  assert.equal(report(active,input(now,{session:{...session(),calendarKnown:undefined}})).reason,'TRADING_CALENDAR_UNKNOWN');
  assert.equal(report(active,input(now,{session:{...session(),calendarKnown:'true'}})).reason,'TRADING_CALENDAR_UNKNOWN');
  assert.equal(report(active,input(now,{session:{...session(),calendarKnown:true,calendarStatus:'unknown'}})).reason,'TRADING_CALENDAR_UNKNOWN');
  assert.equal(report(active,input(now,{session:{...session(),minute:0}})).ready,false);
});

test('holdings and operations require their own original evidence and do not borrow market timestamps',()=>{
  const holdings=[{code:'600000',name:'浦发银行',alerts:['集中度风险'],...source()},
    {code:'000001',name:'缺证据持仓',alerts:['风险']}];
  const operations=[{title:'原任务运行异常',status:'failed',...source(),rawSecret:'do-not-copy'}];
  const snapshot=input(now,{holdings,operations}),result=build(snapshot);
  assert.equal(card(result,'portfolio').sourceRefs.length,1);
  assert.equal(card(result,'operations').ready,true);
  assert.doesNotMatch(JSON.stringify(result),/do-not-copy|缺证据持仓/);
  assert.deepEqual(report(plan(),snapshot).event.codes,['600000']);
  assert.deepEqual(report(plan(),snapshot).event.contentCategories,['market','portfolio']);
  assert.match(card(result,'operations').message.text,/独立安全队列按正式实现验收/);
  assert.doesNotMatch(card(result,'operations').message.text,/沿用独立安全队列/);
});

test('operations never become scheduled market evidence and dated news remains a news summary',()=>{
  const operations=[{title:'后台采集任务恢复',status:'ok',...source()}];
  const opsOnly={now,session:session(),operations};
  assert.equal(build(opsOnly).ready,true);
  assert.equal(report(plan(),opsOnly).reason,'NO_VERIFIABLE_SOURCE_SNAPSHOT');
  const publishedAt=at('2026-11-25T18:00:00');
  const premarket=at('2026-11-30T08:50:00');
  const newsOnly={...opsOnly,now:premarket,session:session(premarket),news:{good:[{title:'旧公告原文',source:'issuer-original',publishedAt,receivedAt:premarket-5000}]}};
  const result=report(plan('premarket',premarket),newsOnly);
  assert.equal(report(plan('premarket'),{...newsOnly,now,session:session()}).reason,'REPORT_TIME_OR_IDENTITY_INVALID');
  assert.equal(result.ready,true);assert.equal(result.event.center,'research');
  assert.equal(result.event.kind,'news');assert.equal(result.event.dataQualityStatus,'historical');
  assert.deepEqual(result.event.contentCategories,['news']);
  assert.match(result.text,/仅整理已发布新闻，市场状态和参与条件仍待核实/);
  assert.match(result.text,/2026-11-25 18:00:00 北京时间/);
  assert.doesNotMatch(result.text,/后台采集任务恢复|汇总现有市场、板块及账户观察/);
  assert.equal(result.event.sourceAt,publishedAt);
});

test('scheduled identity uses the runtime SHA-256 contract and cannot be overridden',()=>{
  const dedupeKey='investment-assistant:'+session().day+':noon';
  const expected=createHash('sha256').update(dedupeKey).digest('hex');
  const result=report(plan('noon',now,{dedupeKey,eventId:'arbitrary-caller-id'}),input());
  assert.equal(result.ready,true);assert.equal(result.event.eventId,expected);
  assert.equal(result.message.eventId,expected);
  for(const value of ['another-report','',null,expected,123])
    assert.equal(report(plan('noon',now,{dedupeKey:value}),input()).reason,'REPORT_TIME_OR_IDENTITY_INVALID');
});

test('only completely rendered news may contribute symbols, sectors and original evidence identities',()=>{
  const first={title:'入报甲'+ '甲'.repeat(197),source:'issuer-original',publishedAt:now-2000,receivedAt:now-1000,
    codes:['600000','600000'],sectors:['银行'],evidenceId:'a'.repeat(64)};
  const omitted={...first,title:'未入报乙'+ '乙'.repeat(196),codes:['000001'],sectors:['保险'],evidenceId:'b'.repeat(64)};
  const result=report(plan(),{now,session:session(),news:{neutral:[first,omitted]}});
  assert.equal(result.ready,true);assert.match(result.text,/入报甲/);assert.doesNotMatch(result.text,/未入报乙|乙/);
  assert.deepEqual(result.event.codes,['600000']);assert.deepEqual(result.event.sectors,['银行']);
  assert.deepEqual(result.event.newsEvidenceIds,['a'.repeat(64)]);assert.equal(result.event.sourceRefs.length,1);
  assert.equal(result.message.renderedSections.basis,result.message.sections.basis);
  const invalid={...first,title:'600000 仅有标题，标签无效',codes:['60000','600000x',123,'x600000','600000\n'],
    sectors:['<tag>','非法\n行业','长'.repeat(81),null,50,''],evidenceId:'G'.repeat(64)};
  const denied=report(plan(),{now,session:session(),news:{neutral:[invalid]}});
  assert.deepEqual(denied.event.codes,[]);assert.deepEqual(denied.event.sectors,[]);
  assert.deepEqual(denied.event.newsEvidenceIds,[]);
  const mixed=report(plan(),{now,session:session(),news:{neutral:[{...first,title:'完整证明新闻'},
    {...omitted,title:'缺原始证明新闻',evidenceId:null}]}});
  assert.match(mixed.text,/完整证明新闻/);assert.match(mixed.text,/缺原始证明新闻/);
  assert.deepEqual(mixed.event.newsEvidenceIds,[],'one missing original hash cannot masquerade as a complete news proof');
});

test('personal news summaries reach the unchanged subscription only with actual selected symbols or industries',async()=>{
  const time=at('2026-11-30T08:50:01');
  for(const mode of ['holdings-only','watchlist-only','industries-only']) {
    const preferences=readAssistantPreferences({enabled:true,mode,industries:['银行']});
    let article={title:'银行公司发布原公告',source:'issuer-original',publishedAt:time-2000,receivedAt:time-1000,
      codes:['600000'],sectors:['银行'],evidenceId:'c'.repeat(64)};
    const runtime=createInvestmentAssistantRuntime({
      now:()=>time,preferences:()=>preferences,session:()=>session(time),
      authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
      buildReport:scheduled=>{
        const built=report(scheduled,{now:time,session:session(time),news:{neutral:[article]}});
        return {...built,event:{...built.event,authorization:{authorized:true,allowHoldings:true,allowWatchlist:true},
          holdings:['600000'],watchlist:['600000']}};
      },
      // Isolated policy fixture only: the production news journal and policy
      // are checked separately by the root integration before real dispatch.
      review:(event,{report:scheduled})=>({decision:'allow',ruleVersion:'test-contract-only',
        eventId:event.eventId,category:'B',priority:'P2',expiresAt:scheduled.expiresAt,
        privacy:'private',reasonCodes:['TEST_ONLY']}),
      readLog:()=>[],appendLog:()=>{throw Error('preview must not write');},send:()=>{throw Error('preview must not send');}
    });
    let preview=await runtime.preview();assert.equal(preview.reports[0].status,'approved',mode);
    article={...article,codes:['000001'],sectors:['保险']};
    preview=await runtime.preview();assert.equal(preview.reports[0].reason,'preference-denied',mode);
    article={...article,codes:['600000','000001'],sectors:['银行','保险']};
    preview=await runtime.preview();assert.equal(preview.reports[0].reason,'preference-denied',mode+' mixed unrelated tags');
  }
});

test('real center/schedule/runtime composition reaches review with matching identity and enforces actual subscription',async()=>{
  const time=at('2026-11-30T08:50:01');
  let preferences=readAssistantPreferences({enabled:true}),authorized=true,sends=0;
  const logs=[];
  const holdings=[{code:'600000',name:'浦发银行',alerts:['原账户集中度观察'],...source(time)}];
  const runtime=createInvestmentAssistantRuntime({
    now:()=>time,preferences:()=>preferences,session:()=>session(time),
    authority:()=>({primary:true,privateReady:true,revision:1,epoch:1}),
    buildReport:scheduled=>{
      const built=report(scheduled,input(time,{holdings}));
      return {...built,event:{...built.event,authorization:{authorized,allowHoldings:authorized}}};
    },
    // This isolated fixture exercises the adapter contract. It does not stand
    // in for the external production A/B/C policy or any real gateway.
    review:(event,{report:scheduled})=>({decision:'allow',ruleVersion:'test-contract-only',
      eventId:event.eventId,category:'B',priority:'P2',expiresAt:scheduled.expiresAt,
      privacy:'private',reasonCodes:['TEST_ONLY']}),
    readLog:({eventId})=>logs.filter(row=>row.eventId===eventId),
    appendLog:row=>{logs.push(row);return true;},
    send:(_text,options)=>{sends++;assert.equal(options.beforeSend().ok,true);options.onReceipt({ok:true,status:'accepted',msg:'ok'});}
  });
  const scheduled=assistantSchedule(preferences,{now:time,session:session(time)}).reports[0];
  assert.equal(scheduled.key,'premarket');
  const expected=createHash('sha256').update(scheduled.dedupeKey).digest('hex');
  let preview=await runtime.preview();
  assert.equal(preview.reports[0].eventId,expected);assert.equal(preview.reports[0].status,'approved');
  assert.equal(logs.length,0);assert.equal(sends,0);
  authorized=false;
  preview=await runtime.preview();assert.equal(preview.reports[0].reason,'preference-denied');
  authorized=true;preferences=readAssistantPreferences({enabled:true,categories:{portfolio:false}});
  preview=await runtime.preview();assert.equal(preview.reports[0].reason,'preference-denied');
  preferences=readAssistantPreferences({enabled:false});
  assert.equal((await runtime.preview()).reports.length,0);
  preferences=readAssistantPreferences({enabled:true});
  const sent=await runtime.tick();assert.equal(sent.dispatched,1);assert.equal(sends,1);
  assert.ok(logs.length>=3);assert.ok(logs.every(row=>row.eventId===expected&&row.receiverConfirmed===false));
  assert.equal(logs.at(-1).status,'gateway-accepted');
  await runtime.tick();assert.equal(sends,1);
});

test('source fields never mutate and invalid clocks fail visibly',()=>{
  const snapshot=input(now,{sectors:[{name:'银行',pct:1,...source()}]}),before=JSON.stringify(snapshot);
  build(snapshot);report(plan(),snapshot);assert.equal(JSON.stringify(snapshot),before);
  for(const bad of [0,-1,NaN,Infinity,now+.5,null]) {
    assert.throws(()=>build({now:bad}),/时钟/);
    assert.throws(()=>report(plan(),{now:bad}),/时钟/);
  }
});
