'use strict';

// Actual server adapters, original immutable-news gate/journal and original
// Feishu queue. The policy provider and transport are isolated samples only;
// no real gateway, market fetch, account or phone receipt is exercised here.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto');
const {createRequire}=require('node:module');
const Journal=require('../src/core/news-evidence-journal');
const {assessNews}=require('../src/core/news-sentiment');
const {createQueue}=require('../feishuq');
const {createAssistantPolicyBridge}=require('../src/server/investment-assistant-policy');
const {createAssistantSendAuthority}=require('../src/server/assistant-send-authority');
const {createInvestmentAssistantRuntime}=require('../src/server/investment-assistant-runtime');
const {buildAssistantScheduledReport}=require('../src/core/investment-assistant-center');
const {validateAssistantPreferences}=require('../src/core/investment-assistant-preferences');
const serverPath=require.resolve('../server.js'),serverSource=fs.readFileSync(serverPath,'utf8');
const serverRequire=createRequire(serverPath),NOW=Date.parse('2026-11-30T00:50:00Z');
function fn(name){
  const start=serverSource.indexOf('function '+name+'('),end=serverSource.indexOf('\n}\n',start)+2;
  assert.ok(start>=0&&end>start,name+' must remain a real server function');
  return serverSource.slice(start,end);
}
function actual(name,deps){return new Function(...Object.keys(deps),fn(name)+'\nreturn '+name+';')(...Object.values(deps));}
function fixture(t){
  const directory=fs.mkdtempSync(path.join(os.tmpdir(),'assistant-news-recheck-')),root=path.join(directory,'private');
  t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
  const f={time:NOW,rows:[],pushes:[],transports:[],waits:[],newsChecks:[],policyCalls:[],historyPrepares:[],ruleDecision:'allow',rulePriority:'P3',captured:null};
  class Clock extends Date{constructor(...args){super(...(args.length?args:[f.time]));}static now(){return f.time;}}
  const original={schemaVersion:1,source:'eastmoney-fast-news',eventId:'isolated-news-1',sourceRevisionId:'edition-1',
    kind:'original',supersedes:null,url:'https://example.test/isolated-news',title:'公司中标项目（隔离样例）',
    body:'隔离样例原始公告摘要',securities:['600000'],publishedAt:NOW-1000,receivedAt:NOW,revisedAt:null};
  const put=input=>Journal.appendBatch(root,[input],{now:f.time}).results[0];
  const first=put(original);
  const row={id:original.eventId,title:original.title,summary:original.body.slice(0,90),
    type:assessNews(original.title,original.body).type,publishedAt:original.publishedAt,receivedAt:original.receivedAt,
    codes:original.securities.slice(),sectors:[],newsEvidence:{eventHash:first.eventHash,sourceRevisionId:original.sourceRevisionId,
      sequence:first.sequence,recordedAt:NOW},unrelatedSecret:'not-part-of-the-frozen-news-contract'};
  const S={config:{},candidatePool:[],sectors:[],news:{goodAll:[row],badAll:[],neutralAll:[],evidenceRejected:new Set()}};
  const start=serverSource.indexOf('let newsEvidenceCache='),end=serverSource.indexOf('const HOLIDAY_BUF_CAP',start);
  assert.ok(start>=0&&end>start);
  const originalGate=new Function('fs','NEWS_EVIDENCE_ROOT','S','require','Date',
    serverSource.slice(start,end)+'\nreturn {newsDecisionAllowsItem,newsEvidenceCurrent};')(
      fs,root,S,name=>name==='./src/core/news-evidence-journal'
        ?{...Journal,readJournal:directory=>Journal.readJournal(directory,{now:f.time})}:serverRequire(name),Clock);
  const newsDecisionAllowsItem=item=>{f.newsChecks.push(item);return originalGate.newsDecisionAllowsItem(item);};
  const bridge=createAssistantPolicyBridge({config:()=>S.config,deliveryReview:text=>({ok:true,text,canRecommend:false}),
    loadRules:()=>({ruleVersion:'isolated-news-rule-v1',fingerprint:'a'.repeat(64),sourceKind:'isolated-fixture',
      admission:{preparePushPolicy(text,options){
        f.policyCalls.push({text,options});
        if(f.ruleDecision==='unknown')return {};
        return {ok:true,policy:{schemaVersion:1,messageId:'b'.repeat(64),category:'B01',priority:f.rulePriority,
          generatedAt:options.pushPolicy.generatedAt,expiresAt:options.pushPolicy.expiresAt,
          eventId:options.pushPolicy.eventId,eventVersion:null,phase:'first',severity:'info',
          privateChannel:true,sensitiveKind:options.sensitiveKind,bypassOrdinaryQuota:f.rulePriority==='P0',urgent:f.rulePriority==='P0',purpose:'assistant-summary'}};
      },reviewPushPolicy:()=>f.ruleDecision==='deny'?{ok:false,reason:'ISOLATED_RULE_DENIAL'}:{ok:true}},
      content:{reviewPushContent:text=>({ok:true,text})}})});
  const preferences=validateAssistantPreferences({enabled:true});
  const HD={raw:{items:[]}},fastStockWatch={read:()=>f.watchlist};f.watchlist=[];
  const review=actual('reviewInvestmentAssistantEvent',{investmentAssistantPolicy:bridge,newsDecisionAllowsItem,HD,fastStockWatch});
  const session=now=>{const d=new Date(now+28800000);return {day:d.toISOString().slice(0,10),minute:d.getUTCHours()*60+d.getUTCMinutes(),openDay:true,calendarKnown:true};};
  const snapshot=actual('investmentAssistantSnapshot',{Date:Clock,S,HD,fastStockWatch,require:serverRequire,
    investmentAssistantPreferences:()=>preferences,investmentAssistantSession:session,newsDecisionAllowsItem,taskState:()=>({})});
  const queue=createQueue((text,done)=>{f.transports.push(text);done(true,'ok');},{now:()=>f.time,minGap:0,
    sleep:(_delay,callback)=>f.waits.push(callback),setTimer:()=>1,clearTimer:()=>{}});
  const pushAll=(text,force,options)=>{
    f.pushes.push({text,force,options});let localReview;
    queue.send(text,(ok,msg)=>options.onReceipt({ok,msg,...(localReview?{localReview}:{})}),{beforeSend(){
      const checked=options.beforeSend();if(checked?.ok!==true)localReview=checked;return checked;
    }});
    return true;
  };
  const runtimeFactory=actual('investmentAssistantRuntime',{_investmentAssistantRuntime:null,
    createInvestmentAssistantRuntime:deps=>{f.captured=deps;return createInvestmentAssistantRuntime({...deps,now:()=>f.time});},
    investmentAssistantPreferences:()=>preferences,investmentAssistantSession:session,isReplica:()=>false,privReady:()=>true,
    userConfigStore:{verify:()=>1},require:()=>({noticeAuthorityVersion:()=>1}),investmentAssistantSnapshot:snapshot,
    buildAssistantScheduledReport,reviewInvestmentAssistantEvent:review,
    investmentAssistantSendAuthority:createAssistantSendAuthority({review,now:()=>f.time}),
    readAssistantDispatchLog:({day,eventId})=>f.rows.filter(row=>row.day===day&&row.eventId===eventId),
    // This news/queue fixture has an isolated in-memory ledger. Do not
    // fabricate coverage for the real stored archive.
    prepareInvestmentAssistantRuleHistory:(report,eventId,at)=>{
      assert.equal(eventId,crypto.createHash('sha256').update(report.dedupeKey).digest('hex'));
      assert.equal(at,f.time);f.historyPrepares.push({report,eventId,at});return true;
    },
    appendInvestmentAssistantLog:record=>{f.rows.push(structuredClone(record));return true;},
    pushAll,_pushLast:{},sendResultUnknown:actual('sendResultUnknown',{})});
  f.runtime=runtimeFactory();f.review=review;f.originalGate=originalGate;f.row=row;f.S=S;f.root=root;f.original=original;
  f.preferences=preferences;f.HD=HD;f.fastStockWatch=fastStockWatch;
  f.dispatch=()=>{assert.equal(f.waits.length,1);f.waits.shift()();};
  f.revise=patch=>{
    f.time+=1000;
    const latest=Journal.readJournal(root,{now:f.time}).at(-1);
    return put({...original,sourceRevisionId:'edition-'+(latest.sequence+1),kind:'revised',supersedes:latest.eventHash,
      receivedAt:f.time,revisedAt:f.time,...patch});
  };
  f.context=event=>({now:f.time,eventId:event.eventId,text:f.pushes[0]?.text||'隔离新闻摘要',report:{expiresAt:NOW+300000}});
  return f;
}

test('the real root preview and queue use one review hook and freeze only actually rendered news evidence',async t=>{
  const f=fixture(t),view=await f.runtime.preview();
  assert.equal(f.captured.review,f.review);assert.equal(view.reports[0].policyApproved,true);
  assert.equal(f.rows.length,0);assert.equal(f.pushes.length,0);assert.equal(f.transports.length,0);assert.equal(f.historyPrepares.length,0);
  const previews=f.policyCalls.length;await f.runtime.tick();
  assert.ok(f.policyCalls.length>previews);assert.equal(f.pushes.length,1);assert.equal(f.transports.length,0);assert.equal(f.historyPrepares.length,1);
  const event=f.pushes[0].options.assistantEvent;
  assert.deepEqual(event.newsEvidenceIds,[f.row.newsEvidence.eventHash]);assert.equal(event.newsEvidenceRows.length,1);
  assert.equal(Object.isFrozen(event),true);assert.equal(Object.isFrozen(event.newsEvidenceRows),true);
  assert.equal(Object.isFrozen(event.newsEvidenceRows[0].newsEvidence),true);
  assert.equal(JSON.stringify(event).includes('not-part-of-the-frozen-news-contract'),false);
  const checks=f.newsChecks.length;f.dispatch();assert.ok(f.newsChecks.length>checks);
  assert.equal(f.transports.length,1);assert.equal(f.rows.at(-1).status,'gateway-accepted');
  assert.equal(f.rows.at(-1).receiverConfirmed,false);
});

test('a same-title journal revision blocks the already frozen queued summary without waiting for source refresh',async t=>{
  const f=fixture(t);await f.runtime.tick();assert.equal(f.pushes.length,1);
  const frozen=f.pushes[0].options.assistantEvent,hash=frozen.newsEvidenceIds[0],before=JSON.stringify(frozen);
  const next=f.revise({body:'保持标题不变，只修订原始正文'});
  assert.equal(f.row.title,f.original.title);assert.equal(f.row.newsEvidence.eventHash,hash);
  assert.notEqual(next.eventHash,hash);assert.equal(JSON.stringify(frozen),before);
  assert.equal(f.review(frozen,f.context(frozen)).decision,'deny');
  f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
  assert.equal(f.rows.at(-1).receiverConfirmed,false);
});

test('a terminal retraction invalidates the frozen queue even when the old title and positive cache remain',async t=>{
  const f=fixture(t);await f.runtime.tick();
  f.revise({kind:'retracted'});assert.equal(f.S.news.goodAll[0].title,f.original.title);
  f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
});

test('unknown intake or a damaged original journal blocks dispatch of the earlier approved summary',async t=>{
  for(const variant of ['unknown-intake','damaged-journal']){
    const f=fixture(t);await f.runtime.tick();assert.equal(f.pushes.length,1);
    if(variant==='unknown-intake')f.S.news.evidenceIntake={status:'unknown'};
    else fs.writeFileSync(path.join(f.root,'000001.json'),'{}');
    const event=f.pushes[0].options.assistantEvent,result=f.review(event,f.context(event));
    assert.equal(result.decision,'deny');assert.deepEqual(result.reasonCodes,['NEWS_EVIDENCE_CHANGED_OR_UNAVAILABLE']);
    f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
  }
});

test('news identity sets cannot omit, duplicate, replace or carry extra unbound evidence rows',async t=>{
  const f=fixture(t);await f.runtime.tick();const event=f.pushes[0].options.assistantEvent;
  const extra={...structuredClone(event.newsEvidenceRows[0]),newsEvidence:{eventHash:'c'.repeat(64),sourceRevisionId:'different'}};
  const variants=[{newsEvidenceIds:[]},{newsEvidenceIds:undefined},{newsEvidenceIds:['invalid']},
    {newsEvidenceRows:[]},{newsEvidenceRows:[...event.newsEvidenceRows,extra]},
    {newsEvidenceRows:[extra]},{newsEvidenceIds:[...event.newsEvidenceIds,...event.newsEvidenceIds],
      newsEvidenceRows:[...event.newsEvidenceRows,...event.newsEvidenceRows]},
    {newsEvidenceRows:[{...structuredClone(event.newsEvidenceRows[0]),summary:'same-title injected content'}]}];
  for(const change of variants){
    const changed={...structuredClone(event),...change},result=f.review(changed,f.context(changed));
    assert.equal(result.decision,'deny');assert.deepEqual(result.reasonCodes,['NEWS_EVIDENCE_CHANGED_OR_UNAVAILABLE']);
  }
  assert.equal(f.transports.length,0);
});

test('a non-allow original rule result is never rescued or replaced by the news allowlist',async t=>{
  const f=fixture(t);await f.runtime.tick();const event=f.pushes[0].options.assistantEvent;
  for(const decision of ['deny','unknown']){
    f.ruleDecision=decision;const checks=f.newsChecks.length,result=f.review(event,f.context(event));
    assert.equal(result.decision,decision);assert.equal(f.newsChecks.length,checks);
    assert.notDeepEqual(result.reasonCodes,['NEWS_EVIDENCE_CHANGED_OR_UNAVAILABLE']);
  }
  f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
});

test('root forwards all four exact priorities and the same source policy; a true enqueue return is not receipt',t=>{
  const f=fixture(t),receipts=[];
  for(const priority of ['P0','P1','P2','P3']){
    f.rulePriority=priority;
    const event={eventId:'a'.repeat(64),judgedAt:NOW,center:'market'},report={expiresAt:NOW+300000};
    const text='隔离契约正文',policy=f.review(event,{text,report,now:NOW,eventId:event.eventId});
    const sourcePolicy=policy.sourcePolicy;
    const result=f.captured.send(text,{private:true,assistantEventId:event.eventId,assistantEvent:event,
      assistantReport:report,assistantPolicy:policy,expiresAt:report.expiresAt,
      beforeSend:()=>({ok:true}),onReceipt:r=>receipts.push(r)});
    const sent=f.pushes.at(-1);assert.equal(result,undefined);assert.equal(sent.force,false);
    assert.equal(sent.options.priority,priority);assert.equal(sent.options.pushPolicy,sourcePolicy);
    assert.equal(sent.options.sensitiveKind,sourcePolicy.sensitiveKind);
    assert.equal(sent.options.private,true);assert.equal(sent.options.public,false);
  }
  assert.equal(receipts.length,0);assert.equal(f.transports.length,0);assert.equal(f.rows.length,0);
});

// New recovery-candidate guards: portfolio/watchlist changes do not necessarily
// change the user configuration revision, so the queued body needs a live recheck.
test('removing the covered stock from current holdings revokes a previously reviewed personal summary',async t=>{
  const f=fixture(t);f.preferences.mode='holdings-only';f.HD.raw.items=[{code:'600000'}];
  await f.runtime.tick();assert.equal(f.pushes.length,1);
  const event=f.pushes[0].options.assistantEvent;
  assert.equal(event.subscriptionMode,'holdings-only');assert.deepEqual(event.codes,['600000']);
  f.HD.raw.items=[];
  const verdict=f.review(event,f.context(event));
  assert.equal(verdict.decision,'deny');assert.deepEqual(verdict.reasonCodes,['PERSONAL_SCOPE_CHANGED_OR_UNAVAILABLE']);
  f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
});

test('removing a watchlist stock or failing to read its authority stops queued dispatch without public fallback',async t=>{
  for(const broken of [false,true]){
    const f=fixture(t);f.preferences.mode='watchlist-only';f.watchlist=[{code:'600000'}];
    await f.runtime.tick();assert.equal(f.pushes.length,1);
    if(broken)f.fastStockWatch.read=()=>{throw Error('isolated read fault');};else f.watchlist=[];
    f.dispatch();assert.equal(f.transports.length,0);assert.equal(f.rows.at(-1).status,'revoked');
    assert.equal(f.pushes[0].options.public,false);assert.equal(f.rows.at(-1).receiverConfirmed,false);
  }
});

test('the assistant queue bridge requires the original gateway acknowledgement and preserves uncertain reservations',async t=>{
  const outcomes=[
    [{ok:true},'unknown'],
    [{ok:true,status:'accepted'},'unknown'],
    [{ok:true,msg:'success'},'unknown'],
    [{ok:true,msg:' OK '},'unknown'],
    [{ok:true,msg:'ok',status:'unknown'},'unknown'],
    [{ok:false,status:'unknown',localReview:{ok:false,why:'unconfirmed'}},'unknown'],
    [{ok:true,msg:'ok',gatewayAccepted:false},'unknown'],
    [{ok:true,msg:'ok',notSent:true},'unknown'],
    [{ok:true,msg:'ok',error:'timeout'},'unknown'],
    [{ok:true,msg:'ok',code:9499},'unknown'],
    [{ok:true,msg:'ok',receiverConfirmed:true},'unknown'],
    [{ok:true,msg:'ok',messageId:'0'.repeat(64)},'unknown'],
    [{ok:false,msg:'ok'},'unknown'],
    [{ok:false,msg:'code=9499 too many requests'},'failed'],
    [{ok:false,msg:'送达结果未知：超时'},'unknown'],
    [{ok:true,msg:'ok'},'gateway-accepted'],
    [{ok:true,msg:'ok',status:'accepted',gatewayAccepted:true},'gateway-accepted']
  ];
  for(const [receipt,expected] of outcomes){
    const f=fixture(t);await f.runtime.tick();
    assert.equal(f.rows.at(-1).status,'sending');
    f.pushes[0].options.onReceipt(receipt); // Actual root send adapter → runtime classifier → dispatch log.
    const terminal=f.rows.at(-1);
    assert.equal(terminal.status,expected,JSON.stringify(receipt));
    assert.equal(terminal.gatewayAccepted,expected==='gateway-accepted'?true:expected==='failed'?false:null);
    assert.equal(terminal.receiverConfirmed,false);
    const retry=await f.runtime.tick();
    assert.equal(retry.dispatched,0);assert.equal(f.pushes.length,1);
    assert.equal(f.transports.length,0);assert.equal(f.rows.length,3);
  }
});
