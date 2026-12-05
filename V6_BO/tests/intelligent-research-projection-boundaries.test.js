'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const K=require('../src/strategy/kline-bar-validation');
const {projectEventReview:project}=require('../src/core/event-path-review');
const {buildDailyConclusion:daily}=require('../src/core/research-daily-conclusion');
const E=require('../src/core/research-explanation-contract');
const {marketStateAt}=require('../src/core/research-state-review');
const t=Date.parse('2026-12-03T15:30:00+08:00'),at=t+10000,day='2026-12-03',h=x=>x.repeat(64);
test('K-line aliases agree, explicit zero stays valid, missing row cannot masquerade as untagged legacy',()=>{
 const bar={open:10,high:11,low:9,close:10,volume:0};
 assert.equal(K.completeOHLCV({...bar,vol:'0'}),true);
 assert.equal(K.completeOHLCV({...bar,vol:1}),false);
 assert.equal(K.completeOHLCV({...bar,vol:' '}),false);
 assert.equal(K.completeOHLCV({...bar,volume:null,vol:10}),true);
 assert.equal(K.barOwnersMatch({symbol:'600000'},[bar]),true);
 assert.equal(K.barOwnersMatch({symbol:'600000'},Array(1)),false);
 assert.equal(K.barOwnersMatch({},[null]),false);
 assert.equal(K.barOwnersMatch(null,[bar]),false);
});
const event=(p={})=>({id:'event-1',source:'public-document',sourceUrl:'https://example.org/disclosure',revision:1,symbol:'600000',publishedAt:t,firstKnownAt:t+1000,recordedAt:t+2000,title:'政策文件',bodyScope:'declared-body',body:'甲发布：适用于产品甲。',policyApplicability:{entityId:'product:alpha',productId:'alpha',clause:'适用于产品甲'},...p});
const relation=(p={})=>({id:'business-1',source:'company-disclosure',sourceUrl:'https://example.org/company',revision:1,publishedAt:t-10000,firstKnownAt:t-9000,recordedAt:t-8000,from:'600000',to:'product:alpha',productId:'alpha',relation:'supplier',relationClass:'business',bodyScope:'declared-body',documentText:'公司主营产品甲。',businessClause:'主营产品甲',validFrom:t-20000,validUntil:null,...p});
const run=(events=[event()],relations=[relation()],more={})=>project({events,relations,asOf:at,...more});
test('visible duplicate or withdrawn event/relationship identity cannot generate support; future revision remains invisible',()=>{
 assert.equal(run().rows[0].policy.status,'declared-path-review');
 assert.equal(run([event(),event({retracted:true})]).rows.length,0);
 assert.equal(run([event()],[relation(),relation({retracted:true})]).rows[0].policy.status,'unknown');
 assert.equal(run([event()],[relation(),relation({recordedAt:at+1})]).rows[0].policy.status,'declared-path-review');
});
test('an explicit unresolved archive hash cannot borrow a caller-provided body, sparse holdings unknown',()=>{
 assert.equal(run([event({evidenceId:h('a')})]).rows[0].policy.status,'unknown');
 const a={status:'observed-account',sourceAt:at-10,positions:Array(1)};
 assert.equal(run([event()],[relation()],{account:a}).holdingsStatus,'unknown');
});
const row=(symbol,id)=>({symbol,name:'合成样本',rank:1,status:'selected',stages:[{stage:'risk',status:'pass'}],researchContext:{status:'recorded',sourceAsOf:t,strategyVersion:'v1',signalId:id,horizon:5,expiresAt:at+10000,selection:{watchEligible:true},reviewPriority:{lane:'observed-watch',missing:[],riskReasons:[]},conditions:{waiting:[],invalidation:['原条件失效']},risks:[],evidenceReferences:['market','sector'].map(kind=>({kind,source:'tencent',observedAt:t,knownAt:t,tradeDate:day,status:'observed-unverified'}))}});
const screen=rows=>({kind:'screen',hash:h('a'),sequence:1,recordedAt:t+1,data:{asOf:t,rows}});
test('daily report retains denominator but does not present duplicate stock or signal as a second candidate',()=>{
 const a=row('600000','s1'),b=row('600001','s2');
 assert.equal(daily([screen([a,b])],{asOf:at}).priority.length,2);
 for(const pair of [[a,{...a}],[a,row('600001','s1')]]){
  const s=daily([screen(pair)],{asOf:at});assert.equal(s.coverage.input,2);assert.equal(s.priority.length,0);assert.equal(s.watch.length,0);assert.equal(s.coverage.unknown,2);
 }
});
test('declared market trade date alone cannot make a prior-day archive current',()=>{
 const e={kind:'analysis',hash:h('b'),recordedAt:t-86400000+1,data:{symbol:'600000',asOf:t-86400000,tradeDate:day,regime:'index-up'}};
 assert.equal(daily([e],{asOf:at}).market.status,'historical-or-unknown');
});
const c={id:'condition-1',system:'gpt',version:'v1',value:10,threshold:9,op:'>',unit:'CNY',status:'pass'};
const n={id:'n1',source:'tencent',field:'close',value:10,unit:'CNY',status:'observed'};
const e={hash:h('c'),recordedAt:t+1,data:{symbol:'600000',asOf:t,tradeDate:day,provider:'tencent',regime:'index-up',conditions:[c],evidence:[n],systems:[{id:'gpt',version:'v1',verdict:'pass'}]}};
const review={runId:e.hash,rows:[{conditionId:c.id,version:'v1',status:'support',correctionRequired:false,refs:[{id:n.id,ref:'original',knownAt:t}]}]};
test('research layers exclude duplicate node/condition/review, mismatched version and future reference',()=>{
 const build=(event=e,r=review)=>E.buildResearchLayers({event,review:r,asOf:at});
 assert.equal(build().facts.length,1);
 assert.equal(build().computations.length,1);
 assert.equal(build({...e,data:{...e.data,evidence:[n,{...n,value:20}]}}).facts.length,0);
 assert.equal(build({...e,data:{...e.data,conditions:[c,{...c}]} }).facts.length,0);
 for(const rows of [[...review.rows,...review.rows],[{...review.rows[0],version:'v2'}],[{...review.rows[0],refs:[{...review.rows[0].refs[0],knownAt:t+1}]}]])
  assert.equal(build(e,{...review,rows}).facts.length,0);
});
const sample={runId:h('d'),system:'gpt',horizon:5,status:'paper-estimate',netReturnPct:-2,entryOutcomeRunId:h('e'),exitOutcomeRunId:h('f'),signalRecordedAt:t-3000,entryOutcomeRecordedAt:t-2000,exitOutcomeRecordedAt:t-1000};
const group={cohortBasis:'same-version-condition-regime',provider:'tencent',regime:'index-up',system:'gpt',version:'v1',conditionSignature:h('1'),horizon:5,modeled:1,samples:[sample]};
test('counterexamples require original group identity, mature time, and unique counted samples',()=>{
 const calc=g=>E.buildCounterEvidence({event:e,review,asOf:at,similar:{runId:e.hash,symbol:e.data.symbol,asOf:at,groups:[g]}}).directions.find(x=>x.id==='counterExamples');
 assert.equal(calc(group).found,1);
 for(const s of [{...sample,system:'fourteen'},{...sample,horizon:1},{...sample,signalRecordedAt:t},{...sample,netReturnPct:-101}])assert.equal(calc({...group,samples:[s]}).checked,0);
 assert.equal(calc({...group,samples:[sample,sample]}).checked,0);
});
test('market adaptation never treats malformed or superseded status as a frozen valid state',()=>{
 const m={date:day,source:'tencent',trend:'多头',adv:200,dec:100,knownAt:t-1000,availableAt:t-500,recordedAt:t};
 assert.ok(marketStateAt(m,day,t+1000));
 for(const extra of [{simulated:'true'},{conflict:1},{superseded:true},{evidenceStatus:' SUPERSEDED '},{quoteStatus:'stale'}])assert.equal(marketStateAt({...m,...extra},day,t+1000),null);
});
