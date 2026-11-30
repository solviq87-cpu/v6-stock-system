'use strict';

const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const centerPath=require.resolve('../src/core/investment-assistant-center');
let center=require(centerPath);
if(process.env.FAYO_ASSISTANT_CENTER_SOURCE){
  const original=new Module(centerPath,module);original.filename=centerPath;
  original.paths=Module._nodeModulePaths(path.dirname(centerPath));
  original._compile(fs.readFileSync(process.env.FAYO_ASSISTANT_CENTER_SOURCE,'utf8'),centerPath);center=original.exports;
}
const {buildAssistantScheduledReport}=center;
const {readAssistantPreferences,assistantSubscription}=require('../src/core/investment-assistant-preferences');
const now=Date.parse('2026-11-30T08:50:00+08:00');
const source={source:'original-provider',sourceAt:now-1000,receivedAt:now,tradeDate:'2026-11-30'};
const plan={key:'premarket',day:'2026-11-30',dueAt:now,expiresAt:now+300000,researchOnly:false};
const news=(title,code,evidenceId)=>({title,codes:[code],sectors:['银行'],publishedAt:now-60000,receivedAt:now-5000,
  source:'original-news',evidenceId:evidenceId.repeat(64)});
function snapshot(patch={},input={}){
  return {now,session:{day:'2026-11-30',minute:530,openDay:true,calendarKnown:true},
    market:{...source,mood:{mood:'原市场观察'}},
    sectors:[{...source,name:'银行',pct:1},{...source,name:'煤炭',pct:2}],
    news:{good:[news('原甲公司公告','000001','a'),news('原乙公司公告','600000','b')]},
    preferences:readAssistantPreferences({enabled:true,...patch}),...input};
}

test('a category selection removes only its original report entries and source identities',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({categories:{sector:false}}));
  assert.equal(result.ready,true);
  assert.doesNotMatch(result.text,/银行：原涨跌幅|煤炭：原涨跌幅/);
  assert.ok(!result.event.contentCategories.includes('sector'));
  assert.ok(result.event.sourceRefs.every(ref=>ref.kind!=='sector'));
  assert.match(result.text,/原市场观察|原甲公司公告/);
});

test('disabling market keeps a factual news summary without borrowing the omitted market source',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({categories:{market:false,sector:false}}));
  assert.equal(result.ready,true);assert.equal(result.event.kind,'news');
  assert.doesNotMatch(result.text,/原市场观察/);
  assert.deepEqual(result.event.contentCategories,['news']);
  assert.deepEqual(result.event.newsEvidenceIds,['a'.repeat(64),'b'.repeat(64)]);
});

test('a news category toggle cannot be bypassed by the containing research card',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({categories:{news:false}}));
  assert.equal(result.ready,true);assert.doesNotMatch(result.text,/原甲公司公告|原乙公司公告/);
  assert.deepEqual(result.event.newsEvidenceIds,[]);
  assert.ok(!result.event.contentCategories.includes('news'));
  assert.deepEqual(result.event.codes,[]);
});

test('industry mode clips original report entries instead of blocking the entire mixed report',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({mode:'industries-only',industries:['银行']}));
  assert.equal(result.ready,true);assert.match(result.text,/银行：原涨跌幅/);
  assert.doesNotMatch(result.text,/煤炭|原市场观察/);
  assert.deepEqual(result.event.sectors,['银行']);
  assert.ok(result.event.sourceRefs.every(ref=>ref.kind!=='market'));
});

test('watchlist clipping preserves only the visible original headline codes and evidence hashes',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({mode:'watchlist-only'},
    {subscriptionWatchlist:[{code:'000001'}]}));
  assert.equal(result.ready,true);assert.match(result.text,/原甲公司公告/);
  assert.doesNotMatch(result.text,/原乙公司公告|原市场观察|银行：原涨跌幅/);
  assert.deepEqual(result.event.codes,['000001']);
  assert.deepEqual(result.event.newsEvidenceIds,['a'.repeat(64)]);
});

test('a personal mode with an unavailable original selection cannot infer it from one displayed stock',()=>{
  const result=buildAssistantScheduledReport(plan,snapshot({mode:'watchlist-only'}));
  assert.equal(result.ready,false);assert.equal(result.reason,'NO_VERIFIABLE_SOURCE_SNAPSHOT');
});

test('saved disabled or unrelated modes produce no report while unspecified compatibility remains',()=>{
  for(const patch of [{enabled:false},{mode:'risk-only'},{mode:'important-opportunities'}]){
    const result=buildAssistantScheduledReport(plan,snapshot(patch));
    assert.equal(result.ready,false);
  }
  const original=snapshot();delete original.preferences;
  assert.equal(buildAssistantScheduledReport(plan,original).ready,true);
});

test('horizon preference keeps broad market, news and original holding risk observations',()=>{
  for(const investmentHorizon of ['unspecified','intraday','short','medium','long']){
    const result=buildAssistantScheduledReport(plan,snapshot({investmentHorizon},
      {holdings:[{...source,code:'000001',name:'原持仓',alerts:['原风险条件']}]}));
    assert.equal(result.ready,true);assert.match(result.text,/原市场观察/);
    assert.match(result.text,/原持仓：原账户风险观察/);
    assert.equal(result.authorizesDelivery,false);assert.equal(result.canTrade,false);
  }
});

test('a full headline scope cannot be shortened to its first 32 or only valid codes',()=>{
  for(const codes of [[...new Array(32).fill('000001'),'600000'],['000001','unknown'],['000001',null]]){
    const p=readAssistantPreferences({enabled:true,mode:'watchlist-only'});
    const result=buildAssistantScheduledReport(plan,{...snapshot(),market:null,sectors:[],preferences:p,
      subscriptionWatchlist:[{code:'000001'}],news:{neutral:[{...news('完整原标题涉及多个标的','000001','a'),codes}]}});
    assert.equal(result.ready,false,JSON.stringify(codes));
  }
});

test('a full headline industry scope cannot drop unknown or later original industries',()=>{
  for(const sectors of [[...new Array(32).fill('银行'),'煤炭'],['银行',null]]){
    const result=buildAssistantScheduledReport(plan,{...snapshot({mode:'industries-only',industries:['银行']}),market:null,sectors:[],
      news:{neutral:[{...news('完整原新闻行业范围','000001','a'),sectors}]}});
    assert.equal(result.ready,false);
  }
});

test('a sector-only selection passes the final original subscription without requiring market or research categories',()=>{
  const p=readAssistantPreferences({enabled:true,categories:{market:false,research:false,news:false,portfolio:false,stock:false}});
  const result=buildAssistantScheduledReport(plan,{...snapshot(),market:null,news:{},preferences:p});
  assert.equal(result.ready,true);assert.equal(result.event.center,'sector');
  assert.equal(assistantSubscription(p,{...result.event,authorization:{authorized:true}}).matches,true);
});

test('a portfolio-only selection passes the final original subscription without an unrelated research switch',()=>{
  const p=readAssistantPreferences({enabled:true,categories:{market:false,sector:false,research:false,news:false,stock:false}});
  const result=buildAssistantScheduledReport(plan,{...snapshot(),market:null,sectors:[],news:{},preferences:p,
    holdings:[{...source,code:'000001',name:'原持仓',alerts:['原独立风险条件']} ]});
  assert.equal(result.ready,true);assert.equal(result.event.center,'portfolio');
  assert.equal(assistantSubscription(p,{...result.event,authorization:{authorized:true,allowHoldings:true}}).matches,true);
});
